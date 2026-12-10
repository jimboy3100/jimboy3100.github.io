// @ts-check
/* unit-transform.js: the orientation, calibration and transform members of Spect
 * (GhostFix .. setMapOffset: the orientation vote, the raw/world transform, the food-anchor
 * calibration and the map border).
 * Moved unchanged out of the Spect class of LMexpress/engine/spect.js (ARCH-A11: the Spect unit
 * splits at its member boundaries); loaded right after spect.js, so these members are on
 * Spect.prototype before any unit or tile exists. Declared in developers/types/spect.d.ts
 * (interface Spect). At load it only merges them into Spect.prototype: it creates no
 * connection and reads no state.
 */
(function () {
    window._lmMergeDescriptors(Spect.prototype, {
        /* Kept for older callers: orientation now comes from detectOrientation(). */
        GhostFix() {
            this.detectOrientation();
        },

        /** border known and orientation verified (or a conflicted player) @returns {boolean} */
        /*
         * Offset and orientation known: positions (and the camera) can be trusted.
         * A spectator connection only once its orientation is VERIFIED (or nothing to verify);
         * a multibox unit also while CONFLICTED (it was verified on this socket: it keeps its
         * place, controls and camera while it is checked again). A PROVISIONAL unit (not
         * verified yet, the orientation a guess) has no place on this map: not for the camera,
         * the minimap and the cells round it, its own cells are drawn only where the main
         * connection confirms them (most unit sockets have a mirrored frame: the camera and its
         * cells were at the mirrored place until it was verified, 0.2 - 2.8 s), its first spawn
         * waits for it (_lmSpawnHold) and its cursor holds (_lmAimSend). Its own cell seen by the
         * main connection verifies it within two updates (lmMbFrameHide, _lmOwnCellVote). No
         * timeout ever accepts an unverified orientation: it was taken for good after 10 s
         * without top-player data, and a wrong guess was never corrected.
         */
        transformReady(): boolean {
            if (!this.mapOffsetFixed) return false;
            if (!this.integrity || this._lmSameFrame || this._lmOri === 'VERIFIED') return true;
            return this.player === true && this._lmOri === 'CONFLICTED';
        },

        /** border known and orientation verified, for the reconciliation @returns {boolean} */
        /*
         * May this connection's cells and pellets take part in the cross-connection
         * reconciliation (twins, the shared food list, the food reference)? Only with its
         * transform verified: border known and orientation VERIFIED (or nothing to verify:
         * private servers, Expanding Land). PROVISIONAL and CONFLICTED sources must not
         * hide, replace or be matched with another connection's copies; a multibox unit in
         * those states draws its own cells (PROVISIONAL: only where the main connection has a
         * copy at its place; CONFLICTED: not where it has one at a mirrored place, lmMbFrameHide).
         */
        _lmFeedOk(): boolean {
            /* #116 A2: a passive tile quarantined (a lost delta, the queue's shed rule) feeds nothing */
            if (this._lmTileQuarantined()) return false;
            if (!this.mapOffsetFixed) return false;
            return !this.integrity || this._lmSameFrame || this._lmOri === 'VERIFIED';
        },

        /** @param {'WAITING_BORDER' | 'PROVISIONAL' | 'VERIFIED' | 'CONFLICTED'} state */
        _lmOriSet(state: 'WAITING_BORDER' | 'PROVISIONAL' | 'VERIFIED' | 'CONFLICTED') {
            var changed = state !== this._lmOri;
            if (changed) {
                /* residual evidence is per transform state; d is verified again after a new orientation or a conflict (d itself stays) */
                this._lmXfRev = (this._lmXfRev || 0) + 1;
                this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[]);
                if (state !== 'VERIFIED') this.foodCalibrated = false;
                if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
                /* the food list adds the pellets kept out while not fed when it sees the feed state
                 * change (ogario.v4.js lmFoodFrame), but that runs only from drawFood: with no frame
                 * between (hidden tab, food hidden) a round trip through CONFLICTED lost them for good */
                if (typeof _lmFood !== 'undefined' && _lmFood) _lmFood.feed.delete(this.number);
            }
            this._lmOri = state;
            this.ghostFixed = state === 'VERIFIED';
            if (this.player === true && this.active === true && this.transformReady() &&
                typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmOnUnitSpawn === 'function') {
                drawRender._lmOnUnitSpawn(this);
            }
            /* RA-06-01: clear derived food links as soon as the source no longer feeds. */
            if (changed && state !== 'VERIFIED' && typeof lmFoodSyncSource === 'function') lmFoodSyncSource(this.number);
            /* MB-R14: record when CONFLICTED was entered so the vote function
             * can reset calibration after a timeout. */
            if (state === 'CONFLICTED') {
                /* a monotonic stamp: a wall clock gone back kept the 10 s reset from ever coming */
                if (!this._lmOriConflictAt) this._lmOriConflictAt = performance.now() || 1;
            } else {
                this._lmOriConflictAt = 0;
            }
            if (changed && this.player === true && this.active === true && this.transformReady() &&
                typeof this._lmScheduleReadyFocus === 'function') {
                this._lmScheduleReadyFocus();
            }
        },

        /** @returns {number} */
        _lmOriIndex(): number {
            return (this.fixX < 0 ? 1 : 0) + (this.fixY < 0 ? 2 : 0);
        },

        /** @param {number} c a candidate of LM_ORI @param {string} why */
        /*
         * One decisive observation (top players or shared food) for candidate c of LM_ORI.
         * PROVISIONAL / CONFLICTED: 2 in a row verify it (3 for a candidate other than the
         * last verified one when CONFLICTED); VERIFIED: one against it makes it CONFLICTED
         * (the cells stay where they are until a candidate is verified again).
         */
        _lmOriVote(c: number, why: string) {
            /* MB-R14: if CONFLICTED for more than 10 s (alternating votes preventing
             * a streak), reset calibration to PROVISIONAL so the evidence rules are
             * reapplied cleanly. The timeout does NOT manufacture evidence; it just
             * clears the stricter 3-vote requirement for a different candidate. */
            if (this._lmOri === 'CONFLICTED' && this._lmOriConflictAt &&
                performance.now() - this._lmOriConflictAt > 10000) {
                console.warn('[SPECT] Unit ' + this.number + ': CONFLICTED for >10 s, resetting to PROVISIONAL (' + why + ')');
                this._lmOriSet('PROVISIONAL');
                this._lmOriStreakC = -1;
                this._lmOriStreakN = 0;
                /* fall through: this vote counts as the first observation under PROVISIONAL */
            }
            if (this._lmOriStreakC === c) this._lmOriStreakN++;
            else { this._lmOriStreakC = c; this._lmOriStreakN = 1; }
            if (this._lmOri === 'VERIFIED') {
                if (c !== this._lmOriIndex()) {
                    this._lmOriSet('CONFLICTED');
                    console.warn('[SPECT] Unit ' + this.number + ': ' + why + ' disagree with the verified orientation; checking again');
                }
                return;
            }
            var need = this._lmOri === 'CONFLICTED' && c !== this._lmOriVerifiedC ? 3 : 2;
            if (this._lmOriStreakN < need) return;
            this._lmApplyTransform(LM_ORI[c][0], LM_ORI[c][1], this.fix3x, this.fix3y);
            this._lmOriVerifiedC = c;
            this._lmOriSet('VERIFIED');
            console.log('[SPECT] Unit ' + this.number + ' orientation vs main (x, y):', LM_ORI[c][0], LM_ORI[c][1], '(verified by ' + why + ')');
        },

        /** @param {number} m 0 none, 1 x, 2 y, 3 both mirrored */
        /*
         * Its own cells as the main connection sees them (lmMbFrameHide): a main copy of the same
         * server name and size only at its own place (m 0) or only at the place mirrored on x (1),
         * on y (2) or on both (3), and every own cell with such a copy agreeing. One vote for that
         * orientation per world update of this unit while it is not VERIFIED: a unit's new cell is
         * in the main view whenever the players are close, so it is verified within two updates
         * (top players and shared food took 0.2 - 2.8 s).
         */
        _lmOwnCellVote(m: number) {
            if (!this.mapOffsetFixed || !this.integrity || this._lmSameFrame || this._lmOri === 'VERIFIED' || !(m >= 0 && m <= 3)) return;
            var w = this._lmWorldAt || 0;
            if (!w || w === this._lmOwnVoteW) return;
            this._lmOwnVoteW = w;
            this._lmOriVote(this._lmOriIndex() ^ m, 'its own cell on the main connection');
        },

        /*
         * Is this connection's map mirrored compared with the main one?
         *
         * agar.io can give each connection a mirrored map (per axis). The top players
         * (opcode 69 "ghost cells") are the same players on both connections. Both lists go
         * to world coordinates (k * (raw - C) on each connection, main: rawX/rawY)
         * and each of the 4 candidates is scored by the players that pair up one-to-one by
         * mass AND place (lmGhostOrientationCounts); pairing by mass alone could take the
         * wrong one. Only lists received within LM_GHOST_MAX_DT of each other are compared
         * (players move: the place tolerance grows with the gap by the measured speed bound),
         * each pair of lists once, only players with one candidate of their mass in reach
         * count, a candidate must clearly win (players near a centre line fit both signs), and
         * votes are LM_GHOST_VOTE_GAP apart. Evaluated again on every new pair, also once
         * verified.
         *
         * Private servers don't mirror: nothing to detect there.
         */
        detectOrientation() {
            if (!this.mapOffsetFixed || this._lmSameFrame) return;
            if (!this.integrity) {
                if (this._lmOri !== 'VERIFIED') this._lmOriSet('VERIFIED');
                return;
            }
            var mainList = legendmod.ghostCells, mine = this.ghostCells;
            /* the main list's time is a Date.now() stamp, this one's a performance.now() one: compared
             * on the wall clock (#125 NET-10); ts0 (as stored) keeps each pair of lists once */
            var tm = legendmod.ghostCellsTime || 0, ts0 = this._lmGhostTime || 0;
            if (!mainList || !mainList.length || !mine || !mine.length || !tm || !ts0) return;
            var ts = ts0 + Spect._lmWallOff();
            var rawDt = Math.abs(tm - ts);
            var _sk = this._lmGhostSkew;
            var skewDt = _sk && _sk.samples >= 3 && _sk.jitterEma <= 450 ? Math.abs((ts - _sk.skewEma) - tm) : rawDt;
            var dt = Math.min(rawDt, skewDt);
            if (dt > LM_GHOST_MAX_DT || rawDt > LM_GHOST_MAX_DT * 2) return;
            var moveDt = Math.min(Math.max(dt, Math.min(rawDt, LM_GHOST_MAX_DT)), LM_GHOST_MAX_DT);
            var last = this._lmGhostPair;
            if (last && (last[0] === tm || last[1] === ts0)) return;
            this._lmGhostPair = [tm, ts0];
            var cmx = lmMainCentre(0), cmy = lmMainCentre(1), mkx = lmMainScale(0), mky = lmMainScale(1);
            var cx = -this.mapOffsetX, cy = -this.mapOffsetY, kx = this._lmKX || 1, ky = this._lmKY || 1;
            var ref = [], obs = [], i;
            for (i = 0; i < mainList.length; i++) {
                var m = mainList[i];
                if (m && Number.isFinite(m.rawX) && Number.isFinite(m.rawY) && m.mass > 0) ref.push({ x: (Number(m.rawX) - cmx) * mkx, y: (Number(m.rawY) - cmy) * mky, mass: m.mass });
            }
            for (i = 0; i < mine.length; i++) {
                var g = mine[i];
                if (g && Number.isFinite(g.x) && Number.isFinite(g.y) && g.mass > 0) obs.push({ x: kx * (g.x - cx), y: ky * (g.y - cy), mass: g.mass });
            }
            if (!ref.length || !obs.length) return;
            var counts = lmGhostOrientationCounts(ref, obs, LM_GHOST_TOL0 + LM_GHOST_SPEED * moveDt, LM_GHOST_MASS, true);
            this._lmGhostCounts = counts;
            var c = lmDecideOrientation(counts, 2, 2, 0.5);
            if (c < 0) return;
            /* the same players a second later are not a second confirmation */
            if (this._lmGhostVoteT && Math.abs(tm - this._lmGhostVoteT) < LM_GHOST_VOTE_GAP) return;
            this._lmGhostVoteT = tm;
            this._lmOriVote(c, counts[c] + ' top players');
        },

        /** @param {number} fixX @param {number} fixY */
        /* Legacy setter: set the orientation and move the cells already placed. */
        setOrientation(fixX: number, fixY: number) {
            this._lmApplyTransform(fixX, fixY, this.fix3x, this.fix3y);
            this._lmOriVerifiedC = this._lmOriIndex();
            this._lmOriSet('VERIFIED');
        },

        /** @returns {LmSpectXf} */
        /* the current transform as a snapshot (see lmXfFwd / lmXfInv) */
        _lmXf(): LmSpectXf {
            return {
                ok: !!this.mapOffsetFixed, same: !!this._lmSameFrame,
                cx: -this.mapOffsetX, cy: -this.mapOffsetY, sx: this.fixX, sy: this.fixY, dx: this.fix3x, dy: this.fix3y,
                kx: this._lmKX || 1, ky: this._lmKY || 1, mx: lmMainCentre(0), my: lmMainCentre(1), mkx: lmMainScale(0), mky: lmMainScale(1)
            };
        },

        /** @param {number} sx @param {number} sy @param {number} dx @param {number} dy */
        /* new s and d: every cell already placed is reprojected */
        _lmApplyTransform(sx: number, sy: number, dx: number, dy: number) {
            if (sx === this.fixX && sy === this.fixY && dx === this.fix3x && dy === this.fix3y) return;
            var old = this._lmXf();
            /* pending residual evidence was measured under the old transform; a new orientation needs d verified again */
            this._lmXfRev = (this._lmXfRev || 0) + 1;
            this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[]);
            if (sx !== this.fixX || sy !== this.fixY) this.foodCalibrated = false;
            this.fixX = sx;
            this.fixY = sy;
            this.fix3x = dx;
            this.fix3y = dy;
            if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
            this._lmReproject(old);
        },

        /** @param {LmSpectXf} oldT */
        /*
         * Put this connection's cells where the current transform says. The target (the
         * last packet's position) comes from the raw value stored at decode time
         * (_lmRawX/_lmRawY); the drawn and start positions of the running interpolation, and
         * every position of a cell animating its removal (it moves to its eater), are mapped
         * from the old transform to the new one. Both are affine, so this is exact for
         * points between start and target too. Rotate Map is applied the same way by both.
         * This replaces moveExistedCells / _lmRawOf, which rebuilt raw values from drawn ones.
         */
        _lmReproject(oldT: LmSpectXf) {
            var newT = this._lmXf(), gen = this.connectionGeneration;
            /** @param {number} v @returns {number} */
            var mapX = function (v: number): number { return lmXfFwd(lmXfInv(v, 0, oldT), 0, newT); };
            /** @param {number} v @returns {number} */
            var mapY = function (v: number): number { return lmXfFwd(lmXfInv(v, 1, oldT), 1, newT); };
            /* velocity (units per ms, used to extrapolate between packets) follows the linear
             * part of the map only: a flip negates it, a scale scales it, a shift leaves it */
            var kvx = mapX(1) - mapX(0), kvy = mapY(1) - mapY(0);
            if (typeof _lmMbEase !== 'undefined' && typeof _lmMbEase.reproject === 'function') {
                var source = this.number;
                _lmMbEase.reproject(kvx, kvy, function (cell) {
                    return (cell._lmSrc === source || cell.spectator === source) &&
                        (cell._lmGen === undefined || cell._lmGen === gen);
                });
            }
            this._lmForEachUnitCell(function (cell) {
                /* a cell of an earlier socket (its removal fade) was drawn under that socket's
                 * transform, not this one's: it keeps its drawn place until the fade ends */
                if (cell._lmGen !== undefined && cell._lmGen !== gen) return;
                if (cell._lmVX) cell._lmVX *= kvx;
                if (cell._lmVY) cell._lmVY *= kvy;
                var live = !cell.removed && cell._lmGen === gen;
                if (Number.isFinite(cell.x)) cell.x = mapX(cell.x);
                if (Number.isFinite(cell.y)) cell.y = mapY(cell.y);
                if (Number.isFinite(cell.startX)) cell.startX = mapX(cell.startX!);
                if (Number.isFinite(cell.startY)) cell.startY = mapY(cell.startY!);
                if (typeof cell.oldX === 'number' && Number.isFinite(cell.oldX)) cell.oldX = mapX(cell.oldX);
                if (typeof cell.oldY === 'number' && Number.isFinite(cell.oldY)) cell.oldY = mapY(cell.oldY);
                if (live && Number.isFinite(cell._lmRawX)) cell.targetX = lmXfFwd(cell._lmRawX!, 0, newT);
                else if (Number.isFinite(cell.targetX)) cell.targetX = mapX(cell.targetX);
                if (live && Number.isFinite(cell._lmRawY)) cell.targetY = lmXfFwd(cell._lmRawY!, 1, newT);
                else if (Number.isFinite(cell.targetY)) cell.targetY = mapY(cell.targetY);
                /* the jelly perimeter (its points and the centre of its last step, which the next step lays
                 * it out around) is drawn too: moved with the cell, as Rotate Map moves it (#146 LM-B48) */
                var pts = cell.points;
                for (var pj = 0; pts && pj < pts.length; pj++) {
                    var jp = pts[pj];
                    if (!jp) continue;
                    if (Number.isFinite(jp.x)) jp.x = mapX(jp.x);
                    if (Number.isFinite(jp.y)) jp.y = mapY(jp.y);
                }
                if (Number.isFinite(cell._lmJellyCX)) cell._lmJellyCX = mapX(cell._lmJellyCX);
                if (Number.isFinite(cell._lmJellyCY)) cell._lmJellyCY = mapY(cell._lmJellyCY);
                if (typeof lmJellyReindexAfterTransform === 'function') lmJellyReindexAfterTransform(cell, kvx, kvy, cell.x, cell.y);
            });
            /* the unit's centre (the mean of its own cells, drawn under the old transform) moves with
             * them (affine: exact): left, the cursor loop sent it (hold, keep moving, pause) through
             * the new transform until the next update recomputed it, the mirrored place for a
             * provisional guess turned round. A centre of an earlier life or socket (no own cell of
             * this socket now) stays as it is. */
            var own = this.player && typeof this.getOwnPlayerCells === 'function' ? this.getOwnPlayerCells() : null;
            if (own && own.length && own[0] && own[0]._lmGen === gen && Number.isFinite(this.playerX) && Number.isFinite(this.playerY)) {
                this.playerX = mapX(this.playerX);
                this.playerY = mapY(this.playerY);
            }
            if (typeof lmFoodSyncSource === 'function') lmFoodSyncSource(this.number);
        },

        /** @param {(cell: LmCell) => void} fn */
        /* Every cell of this unit, including those still animating their removal: its own
         * index (lmObsOfSource, ogario.v4.js) and the short list of removed cells, not a scan
         * of every cell of the world (an older core without the index: the scan). */
        _lmForEachUnitCell(fn: (cell: LmCell) => void) {
            var n = this.number;
            /** @param {LmCell | null | undefined} c @returns {boolean | null | undefined} */
            var mine = function (c: LmCell | null | undefined): boolean | null | undefined { return c && (c._lmSrc === n || c.spectator === n); };
            var own = typeof lmObsOfSource === 'function' ? lmObsOfSource(n) : undefined;
            if (own !== undefined) {
                if (own) own.forEach(function (c) { if (mine(c)) fn(c); });
            } else {
                var cells = legendmod.indexedCells;
                if (cells) {
                    for (var id in cells) {
                        if (!Object.prototype.hasOwnProperty.call(cells, id)) continue;
                        if (mine(cells[id])) fn(cells[id]);
                    }
                }
            }
            var removed = legendmod.removedCells;
            if (removed) {
                for (var r = 0; r < removed.length; r++) {
                    if (mine(removed[r])) fn(removed[r]);
                }
            }
        },

        /** @param {number} x @returns {number} */
        /* the contract itself (no Rotate Map): this connection's raw <-> world */
        rawToWorldX(x: number): number { return this._lmSameFrame ? (x - lmMainCentre(0)) * lmMainScale(0) : lmRawToWorld(x, -this.mapOffsetX, this.fixX, this.fix3x, this._lmKX || 1); },
        /** @param {number} y @returns {number} */
        rawToWorldY(y: number): number { return this._lmSameFrame ? (y - lmMainCentre(1)) * lmMainScale(1) : lmRawToWorld(y, -this.mapOffsetY, this.fixY, this.fix3y, this._lmKY || 1); },
        /** @param {number} x @returns {number} */
        worldToRawX(x: number): number { return this._lmSameFrame ? x / lmMainScale(0) + lmMainCentre(0) : lmWorldToRaw(x, -this.mapOffsetX, this.fixX, this.fix3x, this._lmKX || 1); },
        /** @param {number} y @returns {number} */
        worldToRawY(y: number): number { return this._lmSameFrame ? y / lmMainScale(1) + lmMainCentre(1) : lmWorldToRaw(y, -this.mapOffsetY, this.fixY, this.fix3y, this._lmKY || 1); },
        /** @param {number} x @returns {number} */
        /* a point in the main client's raw frame WITHOUT Rotate Map -> the integer raw position
         * this connection sends */
        mainToRawX(x: number): number { return this.mapOffsetFixed ? Math.round(this.worldToRawX((x - lmMainCentre(0)) * lmMainScale(0))) : x; },
        /** @param {number} y @returns {number} */
        mainToRawY(y: number): number { return this.mapOffsetFixed ? Math.round(this.worldToRawY((y - lmMainCentre(1)) * lmMainScale(1))) : y; },
        /** @param {number} x @returns {number} */
        /* inverse of mainToRawX: a raw position of this socket -> the main client's raw frame WITHOUT Rotate Map */
        rawToMainX(x: number): number { return !this.mapOffsetFixed || this._lmSameFrame ? x : this.rawToWorldX(x) / lmMainScale(0) + lmMainCentre(0); },
        /** @param {number} y @returns {number} */
        rawToMainY(y: number): number { return !this.mapOffsetFixed || this._lmSameFrame ? y : this.rawToWorldY(y) / lmMainScale(1) + lmMainCentre(1); },

        /** its raw coordinate on an axis mapped into the main display space @param {number} x @returns {number} */
        /*
         * This connection's raw coordinates -> the main client's drawn coordinates:
         * world = s * k * (raw - C) + d, to the main frame (/ main k + main centre), then the main client's
         * Rotate Map flip. Same arithmetic as lmXfFwd(x, axis, this._lmXf()), written out
         * on its own fields (developers/tests/debugviewports.js runs it alone). Until the
         * orientation is verified the provisional one is used; a later decision reprojects.
         * Each property of LM is read once (twice every record of every spect.js connection:
         * they were read up to 11 times a call, each a lookup by name in LM's properties).
         */
        getX(x: number): number {
            if (this.mapOffsetFixed) {
                var res = x;
                if (!this._lmSameFrame) {
                    var k = legendmod._lmBorderKX, c = legendmod._lmBorderCX;
                    res = (this.fixX * (this._lmKX || 1) * (x + this.mapOffsetX) + this.fix3x) /
                        (typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1) +
                        (this._lmServerType === 'expandingland' ? lmMainCentre(0) : (typeof c === 'number' && Number.isFinite(c) ? c : -legendmod.mapOffsetX));
                }
                var W = window.legendmod, v = W && W.vector, a = v && v[W.vnr];
                if (a && a[0]) {
                    res = legendmod.mapMaxX - (res - legendmod.mapMinX);
                }
                return res;
            }
            return x;
        },

        /** @param {number} y @returns {number} */
        getY(y: number): number {
            if (this.mapOffsetFixed) {
                var res = y;
                if (!this._lmSameFrame) {
                    var k = legendmod._lmBorderKY, c = legendmod._lmBorderCY;
                    res = (this.fixY * (this._lmKY || 1) * (y + this.mapOffsetY) + this.fix3y) /
                        (typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1) +
                        (this._lmServerType === 'expandingland' ? lmMainCentre(1) : (typeof c === 'number' && Number.isFinite(c) ? c : -legendmod.mapOffsetY));
                }
                var W = window.legendmod, v = W && W.vector, a = v && v[W.vnr];
                if (a && a[1]) {
                    res = legendmod.mapMaxY - (res - legendmod.mapMinY);
                }
                return res;
            }
            return y;
        },

        /** @param {number} x @returns {number} */
        /* Drawn coordinates (cursor, unit centre) -> the integer raw position sent to this
         * connection: the exact inverse of getX, rounded once (setInt32 truncated it, up to
         * 1 unit toward 0). */
        convertX(x: number): number {
            if (!this.mapOffsetFixed) return x; /* getX is the identity until then too */
            return Math.round(lmXfInv(x, 0, this._lmXf()));
        },

        /** @param {number} y @returns {number} */
        convertY(y: number): number {
            if (!this.mapOffsetFixed) return y;
            return Math.round(lmXfInv(y, 1, this._lmXf()));
        },

        /** @param {number} rawX @param {number} rawY @param {number} size @param {number} now @param {LmCell | null} [cell]
         * @returns {LmFoodAnchor | undefined} */
        /* a new food pellet seen by this connection: its authoritative raw place, for the checks
         * (see lmAnchorLive); the newest LM_ANCHOR_MAX, oldest replaced first */
        _lmAnchorPush(rawX: number, rawY: number, size: number, now: number, cell?: LmCell | null): LmFoodAnchor | undefined {
            if (!this._lmAnchors) return;
            var a = { sourceId: this.number, generation: this.connectionGeneration, rawId: cell ? cell._lmRawId : null,
                rawX: rawX, rawY: rawY, size: size, observedAt: now, alive: true, cell: cell || null, voted: false };
            if (this._lmAnchors.length < LM_ANCHOR_MAX) this._lmAnchors.push(a);
            else {
                var old = this._lmAnchors[this._lmAnchorNext];
                if (old) { old.alive = false; old.cell = null; }
                this._lmAnchors[this._lmAnchorNext] = a;
                this._lmAnchorNext = (this._lmAnchorNext + 1) % LM_ANCHOR_MAX;
            }
            return a;
        },

        /** @param {number} now */
        /*
         * Orientation and d from stationary food this connection shares with the main one or
         * with any connection whose orientation is verified (lmFoodReference). This replaces
         * calibrateWithFood, which matched food by id (ids need not be shared between
         * connections), used drawn positions, took the mean of 4 pellets, accepted up to 64
         * units and compared only with the main connection. Food is matched here by its
         * authoritative position (raw -> world) and size, one-to-one. For each of the 4
         * candidates: the inliers around the median residual; a clear winner with >= 8 is one
         * orientation vote (against any verified connection). With the orientation verified, on
         * every live anchor: >= 8 inliers (within 2 units of the median residual), at least half
         * the matches, and no second cluster of half their support; the median of two such checks
         * >= 1 s apart under the same transform and main frame (a change drops the pending one)
         * that agree within 1 unit either verifies d (|median| <= 1: agar.io's case, d stays 0)
         * or corrects it and reprojects the cells from raw. Only the main food and connections
         * whose d is verified can correct d; any verified connection can verify it (|median| <= 1
         * against it), so d is verified across the thin overlaps of neighbouring tiles, but a
         * neighbour with a wrong d neither sets nor moves it. Every second until the orientation
         * is verified, every 3 s until d is, then every 15 s as a watch; one odd pellet moves
         * nothing.
         * REVISED 2026-11-30 (GP-09): a Full Map tile's 15 s watch runs in its own slot of a 15 s grid
         * shared by all connections (number % 16 times Spect._lmCalibSlot, 60 ms, after the grid's start), once
         * per period: the tiles open together and verify within the same second, so every 15 s all 15
         * watches ran within 30-40 ms (up to 9 checks, 11-19 ms of work in one frame:
         * developers/bench/calibbench.js). The 16 slots span 960 ms, inside the reference's 1 s life
         * (lmFoodReference is still built once a round), and a watch never waits longer than 15 s after
         * the one before (the first after d is verified may come sooner). The checks before that (1 s, 3 s)
         * and a unit's (a player's own placement) keep their time.
         */
        _lmCalibrate(now: number) {
            if (!this.mapOffsetFixed || this._lmSameFrame || !this._lmAnchors || this._lmAnchors.length < 8) return;
            var every = this._lmOri !== 'VERIFIED' ? 1000 : this.foodCalibrated ? 15000 : 3000;
            if (every === 15000 && !this.player) {
                var off = (this.number % 16) * Spect._lmCalibSlot;
                if (Math.floor((now - off) / every) === Math.floor(((this._lmCalibAt || 0) - off) / every)) return;
            } else {
                /* now is a wall-clock stamp (this.time): a clock gone back runs the check at once
                 * (as lmFoodReference rebuilds) instead of stalling it until the clock caught up */
                var since = now - (this._lmCalibAt || 0);
                if (since >= 0 && since < every) return;
            }
            this._lmCalibAt = now;
            /* a check that runs (lmCounters calibChecks, GP-09's measure) */
            if (window.lmCounters) window.lmCounters.inc('calibChecks');
            /* every live anchor (at most LM_ANCHOR_MAX), newest first (the ring is in arrival
             * order: no sort); the newest 128 no orientation vote used yet are the evidence for the
             * next vote. A d check on a slice of them split the thin overlap with a neighbour
             * (~13-26 shared pellets) below 8 matches per check. */
            var A = this._lmAnchors, len = A.length, gen = this.connectionGeneration;
            var raw = this._lmCalRaw || (this._lmCalRaw = /** @type {LmFoodAnchor[]} */ (([]) as LmFoodAnchor[])), fresh = this._lmCalFresh || (this._lmCalFresh = /** @type {LmFoodAnchor[]} */ (([]) as LmFoodAnchor[]));
            raw.length = 0;
            fresh.length = 0;
            var start = len < LM_ANCHOR_MAX ? len - 1 : (this._lmAnchorNext - 1 + len) % len;
            for (var i = 0; i < len; i++) {
                var a = A[(start - i + len) % len];
                if (!lmAnchorLive(a, gen)) continue;
                raw.push(a);
                if (!a.voted && fresh.length < 128) fresh.push(a);
            }
            if (raw.length < 8) return;
            var ref = lmFoodReference(now);
            if (!ref.grid.n) return;
            if (this.integrity && fresh.length >= 8) {
                var stats = [], inl = [0, 0, 0, 0];
                for (var c = 0; c < 4; c++) {
                    stats[c] = this._lmCalStats(ref, fresh, c);
                    inl[c] = stats[c].inl;
                }
                this._lmFoodCounts = inl;
                var win = lmDecideOrientation(inl, 8, 4, 0.25);
                if (win >= 0) {
                    /* these pellets were this vote's evidence: the next vote needs other ones */
                    var w = stats[win];
                    for (var r = 0; r < w.res.length; r++) {
                        var e = w.res[r];
                        if (Math.max(Math.abs(e[0] - w.mx), Math.abs(e[1] - w.my)) <= 2) fresh[e[2]].voted = true;
                    }
                    this._lmOriVote(win, inl[win] + ' shared food pellets');
                    ref = lmFoodReference(now);
                }
            }
            if (this._lmOri !== 'VERIFIED') return;
            /** @param {LmRobustOffset} st @returns {boolean} */
            var ok = function (st: LmRobustOffset): boolean { return st.inl >= 8 && st.inl >= st.n * 0.5 && st.alt < Math.max(4, st.inl / 2); };
            /* against the main food and the connections whose d is verified: may correct d; else
             * against every verified connection: may only verify it (vonly) */
            var cur = this._lmCalStats(ref, raw, this._lmOriIndex(), true), vonly = false;
            if (!ok(cur)) {
                cur = this._lmCalStats(ref, raw, this._lmOriIndex(), false);
                if (!ok(cur) || Math.abs(cur.mx) > 1 || Math.abs(cur.my) > 1) return;
                vonly = true;
            }
            /* a snap pairs only with one of the same transform revision and main frame */
            var rev = this._lmXfRev || 0, m0 = lmMainCentre(0), m1 = lmMainCentre(1), k0 = lmMainScale(0), k1 = lmMainScale(1);
            var snaps = this._lmCalibSnaps = this._lmCalibSnaps.filter(function (q) { return q.rev === rev && q.m0 === m0 && q.m1 === m1 && q.k0 === k0 && q.k1 === k1; });
            snaps.push({ x: cur.mx, y: cur.my, n: cur.inl, vonly: vonly, rev: rev, m0: m0, m1: m1, k0: k0, k1: k1 });
            if (snaps.length > 2) snaps.shift();
            if (snaps.length < 2) return;
            if (Math.abs(snaps[0].x - snaps[1].x) > 1 || Math.abs(snaps[0].y - snaps[1].y) > 1) {
                snaps.shift();
                return;
            }
            var mx = (snaps[0].x + snaps[1].x) / 2, my = (snaps[0].y + snaps[1].y) / 2;
            if ((snaps[0].vonly || snaps[1].vonly) && (Math.abs(mx) > 1 || Math.abs(my) > 1)) {
                snaps.shift();
                return;
            }
            this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[]);
            if (Math.abs(mx) <= 1 && Math.abs(my) <= 1) {
                if (!this.foodCalibrated) {
                    console.log('[SPECT] Unit ' + this.number + ' placement verified on shared food: residual', mx.toFixed(2), my.toFixed(2), '(' + snaps[0].n + ', ' + snaps[1].n + ' pellets)');
                }
                this.foodCalibrated = true;
                return;
            }
            this._lmApplyTransform(this.fixX, this.fixY, this.fix3x + mx, this.fix3y + my);
            this.foodCalibrated = true;
            console.log('[SPECT] Unit ' + this.number + ' food calibration (fix3x, fix3y):', this.fix3x.toFixed(2), this.fix3y.toFixed(2));
        },

        /** @param {LmFoodRefBuilt} ref @param {LmFoodAnchor[]} anchors @param {number} c @param {boolean} [needD] @returns {LmCalStats} */
        /* Residuals of anchors (world under orientation candidate c) against the reference;
         * the observation objects are reused between calls. */
        _lmCalStats(ref: LmFoodRefBuilt, anchors: LmFoodAnchor[], c: number, needD?: boolean): LmCalStats {
            var cx = -this.mapOffsetX, cy = -this.mapOffsetY, sx = LM_ORI[c][0], sy = LM_ORI[c][1];
            var kx = this._lmKX || 1, ky = this._lmKY || 1;
            var pool = this._lmCalPool || (this._lmCalPool = /** @type {LmAnchorObs[]} */ (([]) as LmAnchorObs[])), obs = this._lmCalObs || (this._lmCalObs = /** @type {LmAnchorObs[]} */ (([]) as LmAnchorObs[]));
            obs.length = 0;
            for (var j = 0; j < anchors.length; j++) {
                var o = pool[j] || (pool[j] = { x: 0, y: 0, size: 0 });
                o.x = lmRawToWorld(anchors[j].rawX, cx, sx, this.fix3x, kx);
                o.y = lmRawToWorld(anchors[j].rawY, cy, sy, this.fix3y, ky);
                o.size = anchors[j].size;
                obs.push(o);
            }
            var res = lmAnchorResiduals(ref.grid, obs, 24, this.number, needD);
            var st = /** @type {LmCalStats} its residuals are set below */ ((lmRobustOffset(res)) as LmCalStats);
            st.res = res;
            return st;
        },

        /** @param {number[]} [out] @param {boolean} [anyAge] @returns {number[] | null} */
        /*
         * This connection's server view in world coordinates: its camera (opcode 17, raw) and
         * the measured view for its scale (lmServerViewSize): where a pellet's centre is seen (a
         * bigger cell is sent while its circle reaches into it, up to radius - 10 past). null until
         * the border and a camera are known, and while the camera is not fresh (_lmCamFresh) unless
         * anyAge (Show viewports draws an old one as "stale").
         */
        _lmServerViewWorld(out?: number[], anyAge?: boolean): number[] | null {
            if (!this.mapOffsetFixed || !this._lmCamAt || !Number.isFinite(this.viewX) || !Number.isFinite(this.viewY)) return null;
            if (!anyAge && !this._lmCamFresh()) return null;
            var v = lmServerViewSize(this.scale, _lmSvSize);
            var x = this.rawToWorldX(this.viewX), y = this.rawToWorldY(this.viewY);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            var o = out || [0, 0, 0, 0];
            o[0] = x - v[0] / 2; o[1] = y - v[1] / 2; o[2] = x + v[0] / 2; o[3] = y + v[1] / 2;
            return o;
        },

        /** @param {number} left @param {number} top @param {number} right @param {number} bottom */
        /*
         * This connection's map offset, from its own border packet (opcode 64).
         *
         * Every agar.io connection gets its own coordinate offset (and a MultiOgar
         * server that scrambles coordinates does the same per client), so a unit's
         * raw coordinates are not the main client's. The offset used to be copied
         * from the main client whenever the main one was known, which left the unit
         * thousands of units off, often outside the map, until 4 shared food cells
         * were seen (never, when the units were far apart).
         *
         * agar.io also sends smaller borders during play: as on the main client,
         * only the full map (over 14000 x 14000) is used there, and the first one
         * fixes the offset for this connection.
         */
        /** @param {number} l @param {number} t @param {number} r @param {number} b @returns {boolean} */
        _lmAcceptBorder(l: number, t: number, r: number, b: number): boolean {
            /* as setMapOffset: a span that overflows (-1e308 .. 1e308) is no border either, nor one whose
             * centre does (-1e308 .. -9e307: the sum is -Infinity, the frame's offset and camera Infinity) */
            if (!Number.isFinite(l) || !Number.isFinite(t) ||
                !Number.isFinite(r) || !Number.isFinite(b) ||
                !(r - l >= 1 && r - l < Infinity && b - t >= 1 && b - t < Infinity) ||
                !Number.isFinite(l + r) || !Number.isFinite(t + b)) return false;
            this.viewMinX = l;
            this.viewMinY = t;
            this.viewMaxX = r;
            this.viewMaxY = b;
            this.setMapOffset(l, t, r, b);
            return true;
        },

        /** @param {number} left @param {number} top @param {number} right @param {number} bottom */
        _lmSetElBorder(left: number, top: number, right: number, bottom: number) {
            if (!legendmod.mapOffsetFixed) {
                this._lmPendingBorder = [left, top, right, bottom];
                return;
            }
            const wasFixed = this.mapOffsetFixed;
            const wasReady = typeof this.transformReady === 'function' && this.transformReady();
            const old = this._lmXf();
            const cx = (left + right) / 2;
            const cy = (top + bottom) / 2;
            const same = Math.abs(cx - lmMainCentre(0)) < 1e-6 &&
                         Math.abs(cy - lmMainCentre(1)) < 1e-6;
            const changed = !wasFixed || old.same !== same ||
                (!same && (old.cx !== cx || old.cy !== cy));
            this._lmPendingBorder = null;
            this._lmSameFrame = same;
            this.mapSize = Math.max(right - left, bottom - top);
            this.mapOffset = 0;
            this.mapOffsetX = -cx;
            this.mapOffsetY = -cy;
            this.mapMinX = left;
            this.mapMinY = top;
            this.mapMaxX = right;
            this.mapMaxY = bottom;
            this._lmKX = this._lmKY = 1;
            if (!wasFixed && !this._lmCamAt) {
                this.viewX = cx;
                this.viewY = cy;
            }
            this.mapOffsetFixed = true;
            /* performance.now(), the clock of _lmTileRaw's now (#125 NET-10) */
            if (!wasFixed) this._lmOffsetFixedAt = performance.now();
            this._lmOriSet('VERIFIED');
            this._lmOriVerifiedC = this._lmOriIndex();
            if (changed) {
                if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
                this._lmReproject(old);
            }
            if (!wasReady && this.player === true && this.active === true && this.transformReady() &&
                typeof this._lmScheduleReadyFocus === 'function') {
                this._lmScheduleReadyFocus();
            }
            if (!this.integrity) {
                if (this.player) {
                    this._lmUnitSync('hello');
                    this._lmTryElInitialSpawn();
                } else if (!wasFixed) {
                    this.sendSpectate();
                    if (this.staticX != null && this.staticY != null) {
                        this.startStaticPositionController();
                        this.sendFreeSpectate(true);
                    }
                }
            }
        },

        setMapOffset(left: number, top: number, right: number, bottom: number) {
            /* four finite numbers with max at least 1 above min on both axes and a finite span, as the
             * main client's _lmBorderValid: Math.abs took a reversed border (min > max) and fixed a frame
             * from it; -1e308 .. 1e308 fixed one of scale 0 (_lmKX: LM_WORLD_SIZE / Infinity); a centre that
             * overflows (-1e308 .. -9e307) one at an infinite offset (mapOffsetX/Y, the camera, every cell) */
            if (!(Number.isFinite(left) && Number.isFinite(top) && Number.isFinite(right) && Number.isFinite(bottom) &&
                right - left >= 1 && bottom - top >= 1 && right - left < Infinity && bottom - top < Infinity &&
                Number.isFinite(left + right) && Number.isFinite(top + bottom))) return;
            if (this._lmServerType === 'expandingland' || (this._lmServerType == null && legendmod.isLegendWorld)) {
                this._lmServerType = 'expandingland';
                this._lmSetElBorder(left, top, right, bottom);
                return;
            }
            var pWidth = right - left;
            var pHeight = bottom - top;
            if (this.mapOffsetFixed) return;
            var fullMap = pWidth > 14000 && pHeight > 14000;
            var official = this.integrity && !legendmod.isLegendWorld && legendmod.serverType !== 'deltio';
            if (official && !fullMap) return;
            /* main border not known yet (server switch: the main waits for its old socket while this
             * one is already in): the frame would be taken from the main's fallback centre and scale,
             * and nothing moved its cells when the real one came (thousands of units off for their
             * life). Kept until the main border is fixed: LM.addSpect applies it. */
            if (official && !legendmod.mapOffsetFixed) {
                this._lmPendingBorder = [left, top, right, bottom];
                return;
            }
            this._lmPendingBorder = null;

            this.mapSize = (official || fullMap) ? 14142 : pWidth;
            this.mapOffset = this.mapSize / 2;
            /* C = the exact centre of the full border on every server (mapOffsetX = -C).
             * On agar.io this was mapOffset - right like the main client's mapOffsetX:
             * 0.068 off the centre (the border is 14142.1356 wide), the same on both
             * connections until this one is mirrored, then 0.14 off on that axis. getX
             * adds the main client's exact centre (LM._lmBorderCX/CY). */
            this.mapOffsetX = -(left + right) / 2;
            this.mapOffsetY = -(top + bottom) / 2;
            /* k: agar.io scales every connection per axis; the full border spans the whole map */
            this._lmKX = official ? LM_WORLD_SIZE / pWidth : 1;
            this._lmKY = official ? LM_WORLD_SIZE / pHeight : 1;
            this.mapMinX = left;
            this.mapMinY = top;
            this.mapMaxX = right;
            this.mapMaxY = bottom;

            /* the map centre is only a start: a camera (opcode 17) that came before the border is
             * kept (replaced by the centre, it put the view and "arrived" thousands of units off) */
            if (!this._lmCamAt) {
                this.viewX = (right + left) / 2;
                this.viewY = (bottom + top) / 2;
            }
            var placedBefore = this._lmXf(); /* identity: cells that came before the border */
            var wasReady = typeof this.transformReady === 'function' && this.transformReady();
            this.mapOffsetFixed = true;
            if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
            this._lmOffsetFixedAt = performance.now();
            /* no mirroring to find on private servers and Expanding Land; on agar.io the
             * orientation starts as not mirrored (PROVISIONAL) until it is verified */
            this._lmOriSet(!this.integrity || this._lmSameFrame ? 'VERIFIED' : 'PROVISIONAL');
            if (this._lmOri === 'VERIFIED') this._lmOriVerifiedC = this._lmOriIndex();
            this._lmReproject(placedBefore);
            console.log('[SPECT] Unit ' + this.number + ' map centre (x, y):', -this.mapOffsetX, -this.mapOffsetY,
                '| main:', lmMainCentre(0), lmMainCentre(1));
            /* Ghost cells may already be here. */
            this.detectOrientation();
            if (!wasReady && this.player === true && this.active === true && this.transformReady() &&
                typeof this._lmScheduleReadyFocus === 'function') {
                this._lmScheduleReadyFocus();
            }

            if (!this.integrity) {
                if (this.player) {
                    /* the socket's first spawn (as agar.io's hello, 242) */
                    this._lmSpawn('hello');
                } else if (!this.player) {
                    this.sendSpectate();
                }
                if (this.staticX != null && this.staticY != null) {
                    this.startStaticPositionController();
                    if (!this.player) {
                        this.sendFreeSpectate(true);
                    }
                }
            }
        },
    });
})();
