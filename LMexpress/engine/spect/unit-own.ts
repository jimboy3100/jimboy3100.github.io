// @ts-check
/* unit-own.js: the own-cell bookkeeping of Spect (getOwnPlayerCells,
 * _lmOwnsId .. recalculatePlayerMass: the own ids and cells, their adoption and release, the
 * unit's mass and position). The playerCellIDs accessors stay in the class.
 * Moved unchanged out of the Spect class of LMexpress/engine/spect.js (ARCH-A11: the Spect unit
 * splits at its member boundaries); loaded right after unit-transform.js, so these members are on
 * Spect.prototype before any unit or tile exists. Declared in developers/types/spect.d.ts
 * (interface Spect). At load it only merges them into Spect.prototype: it creates no
 * connection and reads no state.
 */
(function () {
    window._lmMergeDescriptors(Spect.prototype, {
        /** its own cells (_lmAdoptOwn / _lmOwnDrop), the index itself: read only
         * @returns {LmCell[]} */
        /* This unit's own cells: its own index, kept by _lmAdoptOwn / _lmOwnDrop (no scan of
         * playerCellsMulti, no new array). Callers only read it. */
        getOwnPlayerCells(): LmCell[] {
            return this._lmOwn || (this._lmOwn = []);
        },

        /** the id is one the server gave it on this socket (a Set lookup)
         * @param {CellId | number} id @returns {boolean} */
        _lmOwnsId(id: CellId | number): boolean {
            return !!this._lmOwnIds && this._lmOwnIds.has(id);
        },

        /** @param {CellId} id */
        /* Opcode 32: the id is this unit's on this socket. Its cell is adopted at once when its
         * record came first; else updateCells adopts it when it comes. */
        _lmOwnAdd(id: CellId) {
            if (!this._lmOwnsId(id)) {
                if (!this._lmOwnIdList) this.playerCellIDs = [];
                this._lmOwnIds.add(id);
                this._lmOwnIdList.push(id);
            }
            const cell = legendmod.indexedCells['' + id];
            if (cell) this._lmAdoptOwn(cell);
        },

        /** @param {CellId} id */
        /* An own id gone before its cell came (eaten or removed while unknown here) */
        _lmOwnForget(id: CellId) {
            if (!this._lmOwnIds || !this._lmOwnIds.delete(id)) return;
            const list = this._lmOwnIdList, i = list ? list.indexOf(id) : -1;
            if (i !== -1) list.splice(i, 1);
        },

        /* MB-R06: re-apply the profile skin to every live own cell.
         * Called when the player's assigned profile changes mid-game. */
        _lmRefreshProfileSkin() {
            var prof = typeof profiles !== 'undefined' && profiles ? profiles[lmUnitProfileIdx(this)] : null;
            var own = this.getOwnPlayerCells();
            if (!own || !own.length) return;
            var url = prof && prof.skinURL ? prof.skinURL : '';
            for (var i = 0; i < own.length; i++) {
                var c = own[i];
                if (!c || c.removed || c._lmOwner !== this) continue;
                if (url) {
                    c.skin = url;
                    c._lmProfileSkin = true;
                    lmPreloadUnitSkin(url);
                } else {
                    /* MB-R06: as at adoption (_lmAdoptOwn) with this profile: the skin the server
                     * gave the cell (kept there), not '' (the guard then hid every skin until the
                     * next death); the profile guard only for a profile (no profile: the default
                     * look, MB-R10) */
                    c.skin = c._lmSrvSkin !== undefined ? c._lmSrvSkin : '';
                    c._lmProfileSkin = !!prof;
                }
                /* MB-R06: only refresh the skin. Color and targetNick are
                 * server-authoritative (Teams mode assigns a team colour;
                 * nick requires a server round-trip via sendNick). Setting
                 * them here would show values not sent to the server. */
            }
        },

        /** @param {LmCell | null | undefined} cell @returns {boolean} */
        /*
         * One own cell joins this unit: its index, the aggregate playerCellsMulti, the profile look
         * and, the first one, the life. From the new-cell record and from opcode 32 (whichever comes
         * second). Only a live cell of this connection's current socket under an id it was given:
         * an old socket's or a removed record is never taken, an adopted one is not taken twice.
         */
        _lmAdoptOwn(cell: LmCell | null | undefined): boolean {
            if (!cell || cell.removed || cell._lmOwner || cell.isFood || cell.isVirus || cell.isEjected ||
                cell.spectator !== this.number || cell._lmGen !== this.connectionGeneration || !this._lmOwnsId(cell.id)) return false;
            /* the lifecycle gate (lmMbPlayers.unitCan): a late own cell of a unit removed or failed, or no
             * longer in its slot, is not taken (no life, no ALIVE) */
            if (!this.active && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.unitCan === 'function' && !lmMbPlayers.unitCan(this, 'own cell', lmMbPlayers.ST.ALIVE)) return false;
            const idx = lmSpectIdx();
            cell._lmOwner = this;
            idx.push(this.getOwnPlayerCells(), cell, '_lmOwnIdx');
            cell.isPlayerCell = true;
            cell.isPlayerCellMulti = true;
            cell.invisible = false;
            var _mbProf = profiles[lmUnitProfileIdx(this)];
            /* Teams: the server's team colour, like the main connection (not the
             * food colour of "one colour for spectator cells") */
            if (legendmod.gameMode === ':teams') {
                if (cell._lmRawColor) cell.color = cell._lmRawColor;
                this.playerColor = cell.color;
            } else if (_mbProf) {
                /* a profile without a colour: the server's colour (it was drawn black) */
                if (_mbProf.color) cell.color = _mbProf.color;
                else if (cell._lmRawColor) cell.color = cell._lmRawColor;
                if (cell.color) this.playerColor = cell.color;
            }
            /* the nick shown is the one this unit spawned with (handleSendNick); the profile's
             * only when none was sent (a unit spawned by an older caller) */
            if (this.nick == null && _mbProf && _mbProf.nick) this.nick = _mbProf.nick;
            if (this.nick) cell.targetNick = this.nick;
            /* the server's skin, for a later profile without one (_lmRefreshProfileSkin) */
            cell._lmSrvSkin = cell.skin;
            if (_mbProf) {
                if (_mbProf.skinURL) {
                    cell.skin = _mbProf.skinURL;
                    cell._lmProfileSkin = true;
                    lmPreloadUnitSkin(_mbProf.skinURL);
                } else {
                    /* MB-R02 fix: an empty profile skin is an explicit choice.
                     * Without _lmProfileSkin = true, the skin resolver could assign
                     * another player's skin registered under the same nickname. */
                    cell._lmProfileSkin = true;
                }
            }

            idx.push(legendmod.playerCellsMulti, cell, '_playerMultiIdx');
            if (!this.active) {
                this._lmElSpawnNotice = null;
                this._lmClearElStartupTimer();
                /* the 25 s grace is over, or began before a wall clock set back (it lasted the whole jump) */
                if (this._lmWantFocusAt &&
                    (Date.now() - this._lmWantFocusAt >= 25000 || Date.now() < this._lmWantFocusAt)) {
                    this._lmFocusOnSpawn = false;
                    this._lmFocusWait = 0;
                    this._lmWantFocusAt = 0;
                    if (!this._lmSpawnedOnce) this._lmFocusClaimed = true;
                }
                console.log('[SPECT] Player cell is active (unit ' + this.number + ')')
                this.active = true
                /* a new life of this unit (lifeGeneration), committed with its written state before the
                 * effects and notifications of the life start below (#253 ROOT-A02-03: as terminate
                 * commits a death first), so none of them sees the new active with the old life */
                this._lmLife = (this._lmLife || 0) + 1
                this._lmDeadIdle = false
                /* the last death's auto-respawn fallback has nothing left to do */
                if (this._lmAutoRespTimer) this._lmCancelAutoResp()
                this._lmRespAuth = null
                this._lmPendingSelAuth = null
                /* lifecycle: its first own cell, a life */
                this._lmUnitSync('own cell')
                /* A living secondary player ends the all-dead session's automatic modal and holds a dead main client. */
                if (legendmod._lmGameOverCard) legendmod._lmGameOverCard.retire();
                if (window._elGameOverStatsTimer != null) clearTimeout(window._elGameOverStatsTimer);
                window._elGameOverStatsTimer = null;
                window._elPendingGameSessionStats = null;
                window._elPendingGameSessionStatsForced = false;
                window._forceGameOverStats = false;
                if (typeof window.lmClearElDeathEffects === 'function') window.lmClearElDeathEffects();
                else {
                    if (typeof drawRender !== 'undefined' && drawRender && typeof drawRender.resetDeathScreen === 'function') drawRender.resetDeathScreen();
                    window._elDeathUiLockedUntil = 0;
                }
                if (window.application && window.application._lmMmView) window.application._lmMmView.at = 0;
                if (typeof legendmod !== 'undefined' && legendmod && !legendmod.play && window.lmMbPlayers && !window.mainPlayerDeadMbActive) {
                    if (typeof legendmod._lmWorldReset === 'function') legendmod._lmWorldReset('main-only', 'unit spawn while main dead');
                    window.lmMbPlayers.setMainHeld(true, 'unit spawn while main dead');
                    legendmod._lmMultiCellsSeenAt = Date.now();
                }
                // A first living secondary unit starts the team life while P1 stays dead.
                if (typeof lmDeathScope === 'function' && lmDeathScope(this.number) === 'all' &&
                    window.application && typeof window.application.sendPlayerSpawn === 'function') {
                    window.application.sendPlayerSpawn(true);
                }
                /* its time alive starts with its first own cell (until terminate) */
                if (typeof lmTimeAlive === 'function') lmTimeAlive(this, 1)
                /* the grace of the unit in focus ends with its spawn; a unit chosen that waits to take
                 * the focus (lmMbPendingUnit) keeps its mark until it takes it (beforecalculation) */
                if (window.multiboxPlayerEnabled === this.number) this._lmWantFocusAt = 0
                this.sendCursor()
                loadMultiCellSkin(this)
                if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerSpawned', this)
            }
            if (this.player === true && this.active === true && typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmOnUnitSpawn === 'function') {
                drawRender._lmOnUnitSpawn(this);
            }
            return true;
        },

        /** @param {LmCell} cell @returns {boolean} */
        /* An own cell leaves: its index, playerCellsMulti and playerCellIDs, exactly once (every
         * removal path comes here: eats, the remove list, removeCell() in ogario.v4.js). */
        _lmOwnDrop(cell: LmCell): boolean {
            if (!cell || cell._lmOwner !== this) return false;
            const idx = lmSpectIdx();
            cell._lmOwner = null;
            /* MB-R34: clear ownership flags so a removed / reused cell is not
             * mistaken for a multibox player cell by later code paths.
             * isPlayerCell too (_lmAdoptOwn set it): left on, the next record re-flagged the cell as
             * a unit cell without owner (drawn twice, profile colour, own-cell labels). */
            this._lmClearOwnFlags(cell);
            idx.remove(this.getOwnPlayerCells(), cell, '_lmOwnIdx');
            idx.remove(legendmod.playerCellsMulti, cell, '_playerMultiIdx');
            this._lmOwnForget(cell.id);
            /* its merge countdown goes with it (the unit's other pieces keep theirs) */
            if (window.MergeTimerController && typeof window.MergeTimerController.forgetCell === 'function') window.MergeTimerController.forgetCell(cell);
            return true;
        },

        /* All own cells and ids go (ClearAll, flush, closed socket): also cells the world dropped
         * without removeCell() (the main connection's flush), O(own cells) */
        /** @param {boolean} [keepWorld] ClearOwned, not a world flush. */
        _lmOwnClear(keepWorld?: boolean) {
            const own = this.getOwnPlayerCells(), idx = lmSpectIdx();
            for (let i = own.length - 1; i >= 0; i--) {
                const c = own[i];
                if (!c) continue;
                if (c._lmOwner === this) c._lmOwner = null;
                /* ClearOwned keeps this cell live, without its former profile appearance. */
                if (keepWorld && !c.removed && typeof lmMbReleaseOwnLook === 'function') lmMbReleaseOwnLook(c);
                this._lmClearOwnFlags(c);
                c._lmOwnIdx = -1;
                if (legendmod.playerCellsMulti) idx.remove(legendmod.playerCellsMulti, c, '_playerMultiIdx');
            }
            own.length = 0;
            this.playerCellIDs = [];
            /* and this unit's merge timing (the other units and the main player keep theirs) */
            if (window.MergeTimerController && typeof window.MergeTimerController.resetOwner === 'function') window.MergeTimerController.resetOwner(this);
            this._lmEvMergeN = 0;
            if (this.player && typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmClearPendingUnit === 'function') drawRender._lmClearPendingUnit(this);
        },

        /** @param {LmCell} cell */
        _lmClearOwnFlags(cell: LmCell) {
            cell.isPlayerCellMulti = false;
            cell.isPlayerCell = false;
            cell._lmProfileSkin = false;
        },

        /** @returns {Map<number, LmCell> | null} */
        /* This connection's raw id -> cell index (lmObsIds, ogario.v4.js), or null (an older core:
         * the lookups go through LM.indexedCells). After LM.indexedCells was replaced (a flush keeps
         * the connections' cells) each entry is checked once against it: one no longer stored there
         * is looked up there again, as before. Long sessions: each entry's check reads the index
         * through Reflect.get, not a keyed load of its new id string (as _lmCellOf): Chrome 158 kept
         * every such string in the callback's feedback, one per raw map entry for every replacement of
         * the index (a main player's death beside a living unit, Play, a ClearAll), never released
         * (24090 strings after the start of the offline bench world b1000-f10000-s3). */
        _lmIdsFor(): Map<number, LmCell> | null {
            const ids = typeof lmObsIds === 'function' ? lmObsIds(this.number) : null;
            if (!ids) return null;
            const idx = legendmod.indexedCells;
            if (this._lmIdxSeen !== idx) {
                ids.forEach(function (c, raw) { if (!idx || Reflect.get(idx, '' + c.id) !== c) ids.delete(raw); });
                this._lmIdxSeen = idx;
            }
            return ids;
        },

        /** @param {Map<number, LmCell> | null} ids @param {number} rawId @param {CellId} id @returns {LmCell | null} */
        /* The cell this connection has under a raw id (id: its unit id), or null: the index first,
         * LM.indexedCells for one it does not hold. #116 A4: only a live observation of this socket
         * (this source, this generation, this raw id): an old raw map entry or an object of another
         * source or socket is never this one's cell (an eat or removal of it took the wrong object),
         * and a stale entry of the raw map is dropped. The raw map holds the object LM.indexedCells
         * holds under id (lmObsTrack and the index are written together at its record; _lmIdsFor
         * drops the entries of a replaced index; the record path never overwrites a live entry of
         * another observation), so a hit costs no id string (PERF-06b); a miss checks the index. */
        _lmCellOf(ids: Map<number, LmCell> | null, rawId: number, id: CellId): LmCell | null {
            const gen = this.connectionGeneration;
            if (ids !== null) {
                const c = ids.get(rawId);
                if (c !== undefined) {
                    if (!c.removed && c.spectator === this.number && c._lmGen === gen && c._lmRawId === rawId) return c;
                    ids.delete(rawId);
                }
            }
            /* Long sessions: read through Reflect.get, not a keyed load here. Each miss makes a new
             * id string (a unit id is above 2^32: no array index), and Chrome 158's keyed load kept
             * every such string in this function's own feedback: 570000 of them, 8 MB in one array
             * plus 9 MB of strings after 150 s of a 3-connection Multibox world, never released (heap
             * snapshot, offline bench b1000-f10000-s3). Reflect.get is the same [[Get]] on the plain index object */
            const current = Reflect.get(legendmod.indexedCells, '' + id) as LmCell | undefined;
            if (!current || current.removed || current.spectator !== this.number || current._lmGen !== gen || current._lmRawId !== rawId) return null;
            if (ids !== null) ids.set(rawId, current);
            return current;
        },

        /** @param {LmCell} cell */
        /* A pellet of this connection gone (eaten, out of its view): kept for its next pellet
         * (_lmRenew runs the constructor on it again) by the rules of the shared pellet pool
         * (cell-pool.js lmPelletPut: at most LM_PELLET_POOL, only when nothing holds it any more, its
         * food anchor let go, no connection's after, so a second release finds it so). A cell that
         * cannot be made new (a test's stand-in) never gets there. */
        _lmFoodRelease(cell: LmCell) {
            let pool = this._lmFoodPool;
            if (pool === undefined) pool = this._lmFoodPool = /** @type {LmCell[]} */ (([]) as LmCell[]);
            if (cell.spectator === this.number && typeof cell._lmRenew === 'function') lmPelletPut(pool, cell);
        },

        /** @param {number} id the raw id @returns {CellId} */
        newID(id: number): CellId {
            //return id
            /* see LM_UNIT_ID_STEP in ogario.v4.js: agar.io ids go past 1e9 */
            return lmUnitCellId(id, this.number)
        },

        /** @param {LmCell[]} [ownCells] */
        calculatePlayerMassAndPosition(ownCells?: LmCell[]) {

            let size = 0;
            let targetSize = 0;
            let x = 0;
            let y = 0;
            ownCells = ownCells || this.getOwnPlayerCells();
            const playersLength = ownCells.length;
            /* optional 16-pieces sounds of this unit, by its own cells (lmPieceSound) */
            if (this.player && typeof lmPieceSound === 'function') lmPieceSound(this, playersLength, this.active === true);
            /* no own cell (none yet, or all gone before terminate): no stale mass, size or split numbers */
            if (!playersLength) {
                this.playerSize = this.playerMass = this.playerMinMass = this.playerMaxMass = this.playerSplitCells = 0;
                this.STE = this.MTE = this.BMTE = this.BSTE = this.TTE = this.PTE = 0;
                this._lmEvMergeN = 0;
                if (this.player && typeof legendmod !== 'undefined' && legendmod && typeof legendmod._lmStepGameplayCues === 'function') {
                    legendmod._lmStepGameplayCues(this, false, 0, 0, 0, undefined, undefined, false, 'u' + this.number, this._lmLife || 0);
                }
                return;
            }
            let validCount = 0;
            for (let length = 0; length < playersLength; length++) {
                const n = ownCells[length];
                if (!n || n.removed || !Number.isFinite(n.x) || !Number.isFinite(n.y) ||
                    !Number.isFinite(n.size) || !Number.isFinite(n.targetSize) || n.size <= 0 || n.targetSize <= 0) {
                    continue;
                }
                size += n.size;
                targetSize += n.targetSize * n.targetSize;
                x += n.x;
                y += n.y;
                validCount++;
            }
            /* The camera (which player, both, zoom) is decided in one place,
             * drawRender.getMultiboxFrame(), from playerX/Y. This used to write the
             * main view centre too, differently from what the camera showed. */
            if (validCount > 0) {
                this.playerX = x / validCount;
                this.playerY = y / validCount;
                /* the centre of this life (_lmCentreOk): the cursor loop does not aim from the last one's */
                this._lmCentreLife = this._lmLife;
            } else {
                this.playerSize = this.playerMass = this.playerMinMass = this.playerMaxMass = this.playerSplitCells = 0;
                this.STE = this.MTE = this.BMTE = this.BSTE = this.TTE = this.PTE = 0;
                this._lmEvMergeN = 0;
                if (this.player && typeof legendmod !== 'undefined' && legendmod && typeof legendmod._lmStepGameplayCues === 'function') {
                    legendmod._lmStepGameplayCues(this, false, 0, 0, 0, undefined, undefined, false, 'u' + this.number, this._lmLife || 0);
                }
                return;
            }

            this.playerSize = size;
            this.playerMass = ~~(targetSize / 100);
            this.recalculatePlayerMass(ownCells);
            const _lmUnitMergedN = this._lmEvMergeN || 0;
            if (_lmUnitMergedN) this._lmEvMergeN = 0;
            if (this.player && typeof legendmod !== 'undefined' && legendmod && typeof legendmod._lmStepGameplayCues === 'function') {
                const _lmUnitReady = this.active === true && (typeof this.transformReady !== 'function' || this.transformReady());
                legendmod._lmStepGameplayCues(this, _lmUnitReady, playersLength, this.playerMass, _lmUnitMergedN, this.playerX, this.playerY, true, 'u' + this.number, this._lmLife || 0);
            }
            /* No 10 ms timer chain any more: setView() calls this every frame
             * (LM.updateMultiboxUnitPositions), also while the main player is dead. */
        },

        /** @param {LmCell[]} [ownCells] */
        /* ownCells: this unit's own cells when the caller has them (every frame from
         * calculatePlayerMassAndPosition), else they are collected. Smallest and biggest in one pass:
         * it copied and sorted the cells every frame for two values. */
        recalculatePlayerMass(ownCells?: LmCell[]) {
            this.playerScore = Math.max(this.playerScore, this.playerMass);
            /* always, as the main player's (player-metrics.js): every stats line value and helper
             * reads these (#210 SET-R01); one pass over the unit's own cells */
            {
                const cells = ownCells || this.getOwnPlayerCells();
                const CellLength = cells.length;
                let minS = Infinity, maxS = -Infinity, validCells = 0;
                for (let i = 0; i < CellLength; i++) {
                    const cell = cells[i];
                    if (!cell || cell.removed || !Number.isFinite(cell.size)) continue;
                    const s = cell.size;
                    if (s < minS) minS = s;
                    if (s > maxS) maxS = s;
                    validCells++;
                }
                if (validCells > 0) {
                    this.playerMinMass = ~~(minS * minS / 100);
                    this.playerMaxMass = ~~(maxS * maxS / 100);
                } else {
                    this.playerMinMass = 0;
                    this.playerMaxMass = 0;
                }
                this.playerSplitCells = validCells;
            }
            const mass = (legendmod.selectBiggestCell ? this.playerMaxMass : this.playerMinMass) || 0;
            /* the main player's formula (recalculatePlayerMass in ogario.v4.js): the unit's HUD showed
             * other split / move-to-eat numbers for the same mass */
            lmApplyMassThresholds(this, mass, defaultmapsettings);
        },
    });
})();
