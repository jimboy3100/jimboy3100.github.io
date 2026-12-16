// @ts-check
/* cell-motion.js — Motion of a cell: update, the removal and its animation (removeCell), the
 * interpolation (moveCell), the removed fade end and the view tests (update .. isInV on the prototype).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
 */
(function () {
    var LM = window.legendmod;
    (/** @this {LmCell} */ function (this: LmCell) {
        /* the last step of removeCell's memberships (_lmLeaveLists) */
        var LM_LEAVE_LAST = 8;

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
        /* #119 F2: a step that throws (a callback of another module) stops the removal half way: the
         * cell, marked removed, stayed in LM.cells, playerCells, playerCellIDs and indexedCells (a
         * removed own cell kept the camera, mass and life going). Its memberships are then left anyway,
         * each step on its own (_lmLeaveLists), and the first error is thrown; it plays no fade. */
        this.removeCell = function (this: LmCell, eaten?: boolean): void {
            try {
                this._lmRemoveRun(eaten);
            } catch (e) {
                this._lmLeaveAll(eaten);
                throw e;
            }
        };
        /* #253 WE-11: the cell's live retirement on a fault path, the one copy (removeCell's fault and a
         * spect.js source clear whose removeCell threw, unit-socket.js _lmClearSourceObservations): every
         * membership one step at a time (_lmLeaveLists; a step that throws does not stop the next), the
         * frame's own-cell proxy relation and its lookup (only its own entry). It plays no fade: the visual
         * lifetime (removedCells) is only for a removal that ran whole. Each part can run again. */
        /** @this {LmCell} @param {boolean} [eaten] */
        this._lmLeaveAll = function (this: LmCell, eaten?: boolean): void {
            for (var k = 0; k <= LM_LEAVE_LAST; k++) {
                try { this._lmLeaveLists(eaten, k, k); } catch (e2) { /* the first error is the one thrown */ }
            }
            if (this._lmOwnProxy) this._lmOwnProxy = null;
            if (LM.indexedCells[this.id] === this) delete LM.indexedCells[this.id];
        };
        /* removeCell's steps */
        /** @this {LmCell} @param {boolean} [eaten] */
        this._lmRemoveRun = function (this: LmCell, eaten?: boolean): void {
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
            this._lmLeaveLists(eaten, 0, LM_LEAVE_LAST);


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
                        color: fadeProxy.color, _lmProfileSkin: fadeProxy._lmProfileSkin, _lmSrvSkin: fadeProxy._lmSrvSkin,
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
                /* its fade is drawn by Canvas2D (or the PixiJS removed planner): the GL ownership
                 * the last GL frame left on it ends with its life, here, once (it made cell.draw
                 * skip the body in the first, most opaque, frame of the fade) (#266 FX-RENDER-21) */
                this._webglRendered = false;
                if (this._webglCellIdx !== undefined) this._webglCellIdx = undefined;
                if (this._webglZ !== undefined) this._webglZ = undefined;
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
        /* The memberships removeCell leaves, steps from..to (0..LM_LEAVE_LAST; each can run again:
         * a list it already left, an owner or index it already dropped changes nothing): removeCell
         * runs them all at once, and after a fault one at a time. */
        /** @this {LmCell} @param {boolean | undefined} eaten @param {number} from @param {number} to */
        this._lmLeaveLists = function (this: LmCell, eaten: boolean | undefined, from: number, to: number): void {
            /* a cell that can be a player gone: the ghosts held near it are judged again (mb-ghosts.js) */
            if (from <= 0 && 0 <= to && lmIdxRemove(LM.cells, this, '_cellsIdx') && typeof _lmGhostHold !== 'undefined') _lmGhostHold.mark(this);
            if (from <= 1 && 1 <= to) lmIdxRemove(LM.viruses, this, '_virusIdx');
            if (from <= 2 && 2 <= to) lmIdxRemove(LM.food, this, '_foodIdx');
            if (from <= 3 && 3 <= to) lmIdxRemove(LM.foodMulti, this, '_foodMultiIdx');
            if (from <= 4 && 4 <= to) lmIdxRemove(LM.playerCellsMulti, this, '_playerMultiIdx');
            /* a multibox unit's own cell leaves that unit's own index and ids (spect.js
             * _lmOwnDrop; nothing when spect.js took it out already) */
            if (from <= 5 && 5 <= to && this._lmOwner && typeof this._lmOwner._lmOwnDrop === 'function') this._lmOwner._lmOwnDrop(this);
            /* the reconciled food list (another connection's copy is drawn from now on; not
             * after an eat: the pellet is gone, its other copies leave the list with it) and
             * the per-connection index of spect.js cells */
            if (from <= 6 && 6 <= to && this._lmFoodEnt && typeof lmFoodRemove === 'function') lmFoodRemove(this, eaten);
            if (from <= 7 && 7 <= to && this._lmObsSet) lmObsUntrack(this);

            /* Main player's cells. */
            if (from <= 8 && 8 <= to && lmIdxRemove(LM.playerCells, this, '_playerIdx')) {
                LM.removePlayerCell = true;
                var cells = LM.playerCellIDs.indexOf(this.id);
                if (cells !== -1) {
                    quickSwapDelete(LM.playerCellIDs, cells);
                    if (LM._playerCellIDSet) LM._playerCellIDSet.delete(this.id);
                }
                /* the last own cell gone: the time alive stops here (not at the later death handling) */
                if (!LM.playerCells.length) lmTimeAlive(LM, 0);
            }
        };
        /** @this {LmCell} */
        this.moveCell = function (this: LmCell): void {
            /* Every copy moves from its own connection's packets. Spectator and multibox copies
             * used to be snapped onto the main socket's cell with the same raw id (x, y, size,
             * targets, alpha): a different cell where the ids are per connection, and the
             * unit's own cells took another cell's position and size. */

            var anim =
                this._deathSlowMo
                    ? _DEATH_SLOWMO_ANIM
                    : (defaultmapsettings.animation || 120);

            /* the frame's motion time (LM._lmMoveT, the display refresh's time; never past LM.time,
             * else LM.time: a caller without one), from the time this cell's glide starts (_lmMoveFrom) */
            var at = LM._lmMoveT;
            var now = at !== undefined && at <= LM.time ? at : LM.time;
            var time =
                now - this._lmMoveFrom(now);
            /* the time of the frame that moved it last ("Suck animation" below) */
            var movedBefore = this._lmMovedAt;
            this._lmMovedAt = now;

            var delay = time / anim;

            if (delay < 0) {
                delay = 0;
            } else if (delay > 1) {
                delay = 1;
            }


            /*
             * Position interpolation.
             *
             * Start from initial captured coords if available.
             */
            if (
                this.startX != null &&
                this.targetX != null
            ) {
                this.x =
                    this.startX +
                    (this.targetX - this.startX) * delay;

                this.y =
                    this.startY! +
                    (this.targetY - this.startY!) * delay;
            } else {
                this.x +=
                    (this.targetX - this.x) * delay;

                this.y +=
                    (this.targetY - this.y) * delay;
            }


            /*
             * Size interpolation.
             *
             * _deathSlowMo must shrink to targetSize=0 smoothly over the 600 ms,
             * even if defaultmapsettings.suckAnimation is enabled.
             */
            if (this._deathSlowMo) {
                if (
                    this.startSize != null &&
                    this.targetSize != null
                ) {
                    this.size =
                        this.startSize +
                        (this.targetSize - this.startSize) * delay;
                } else {
                    this.size +=
                        (this.targetSize - this.size) * delay;
                }
                if (this.size < 0) this.size = 0;
            } else if (!defaultmapsettings.suckAnimation) {
                if (
                    this.startSize != null &&
                    this.targetSize != null
                ) {
                    this.size =
                        this.startSize +
                        (this.targetSize - this.startSize) * delay;
                } else {
                    this.size +=
                        (this.targetSize - this.size) * delay;
                }
            } else {
                /* time is the total time since the last update, not a frame delta: clamp the
                 * factor so it never exceeds 1 (it overshot and diverged after ~0.8-1.6 s).
                 * That factor is the step of one 60 fps frame. Taken once per drawn frame, the size
                 * closed its gap faster the higher the refresh rate (83 ms into a change: 28 % of it at
                 * 60 Hz, 50 % at 144 Hz, 68 % at 240 Hz) and a long frame (a missed refresh) took a
                 * short frame's step. Now a frame takes its share (dt / 16.667, capped at 100 ms like
                 * the camera; the first move one 60 fps step) of the step of the 60 fps frame with the
                 * same middle: the same step as before at 60 fps, the same curve at every refresh rate
                 * and under uneven frames (glbatch.js --self-test, #233 DLM-10). A second move in the
                 * same frame takes no second step. */
                var suckDt = movedBefore === undefined ? 16.667 : Math.min(100, Math.max(0, now - movedBefore));
                var suckF = suckDt / 16.667;
                /* the factor of the 60 fps frame with this frame's middle (time itself at 60 fps) */
                var suckK = Math.min(1, Math.max(0, (suckF === 1 ? time : time + (16.667 - suckDt) / 2) / 800));
                if (suckF !== 1) suckK = suckF > 0 ? 1 - Math.pow(1 - suckK, suckF) : 0;
                this.size +=
                    (this.targetSize - this.size) * suckK;

                if (this.size < 0) this.size = 0;
            }


            /*
             * ============================================================
             * REMOVED-CELL FADE PROGRESS
             * ============================================================
             *
             * draw() renders removed cells using:
             *
             *      style.globalAlpha *= 1 - this.alpha;
             *
             * Therefore this.alpha is NOT the actual visible opacity.
             *
             * It is the removal/fade PROGRESS:
             *
             *      delay = 0.00  -> visible alpha = 1.00
             *      delay = 0.25  -> visible alpha = 0.75
             *      delay = 0.50  -> visible alpha = 0.50
             *      delay = 0.75  -> visible alpha = 0.25
             *      delay = 1.00  -> visible alpha = 0.00
             *
             * This must also apply to _deathSlowMo.
             *
             * The cinematic player therefore simultaneously:
             *
             *      moves toward the eater
             *      shrinks from startSize -> 0
             *      fades from 100% -> 0%
             *
             * over _DEATH_SLOWMO_ANIM (600 ms).
             *
             * NEVER set this.alpha = 1.0 for _deathSlowMo here:
             *
             *      1 - 1.0 = 0
             *
             * which makes the dying cell completely invisible immediately.
             */
            this.alpha =
                delay;


            if (!this.removed) {
                return;
            }


            /*
             * Cleanup from removedCells once the interpolation/fade has
             * completely finished.
             */
            if (delay >= 1) this._lmDropRemoved();
        };
        /* Leave removedCells in O(1) (swap with the last entry). */
        /** @this {LmCell} */
        this._lmDropRemoved = function (this: LmCell): void {
            lmIdxRemove(LM.removedCells, this, '_removedIdx');
        };
        /* The time the glide from startX / startY / startSize starts, for the frame's motion time now:
         * the packet's stamp (updateTime), except for a packet handled after the display refresh began
         * (stamped later than now; the packets handled before the frame callback, which delay it, are):
         * its start is the place the last frame drew the cell at (the packet handler takes x, y and
         * size), so the glide starts at that frame's time (_lmMovedAt) and this frame takes its step.
         * With the stamp the cell stood still in this frame and took a double step in the next, in a
         * busy world after nearly every packet (#142: with it the crowd and Full Map scenes had long
         * jelly buffer uploads and frame-time tails). Kept per stamp (_lmFromUt), so a glide never
         * steps back; a cell not drawn yet starts at its first place, as before. */
        /** @this {LmCell} @param {number} now @returns {number} */
        this._lmMoveFrom = function (this: LmCell, now: number): number {
            var ut = this.updateTime || this.time, from = this._lmFrom;
            if (this._lmFromUt !== ut || from === undefined) {
                var drawn = this._lmMovedAt;
                from = this._lmFrom = ut > now && drawn !== undefined && drawn < ut ? drawn : ut;
                this._lmFromUt = ut;
            }
            return from;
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
