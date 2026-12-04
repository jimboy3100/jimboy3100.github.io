// @ts-check
/* world-session.js: world flush (flushCellsData) and the multibox / spectator socket stops (_lmMbStop, flushSpecsData).
 * Extracted from LMexpress/engine/core/world/economy-handlers.js; the spectator mode controller moved to
 * spectator/spect-controller.js, the map borders to world/map-bounds.js and isInView to world/world-state.js (#80 B1).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = window.application;
    var drawRender = window.drawRender;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /** @param {boolean=} preserveMapGeometry */
        flushCellsData(preserveMapGeometry?: boolean) {
            /*
             * Called without an argument only for connection changes (connect,
             * socket error/close). Packet-driven flushes (ClearAll 18/20,
             * Expanding Land respawn) pass a boolean and must keep the multibox
             * and spectator sockets alive.
             */
            var _connectionLevelFlush = arguments.length === 0;
            preserveMapGeometry = preserveMapGeometry === true;
            this.time = Date.now(); // prevent stale timestamp on first frame after switch
            if (!LM.isLegendWorld) {
                this.mapOffsetFixed = false;
                LM.mapOffsetFixed = false;
                if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = false;
            }
            if (_connectionLevelFlush) {
                /* back to P1 through the selection operation (automatic, no spawn: lmSetMbUnit) */
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
                else lmSetMbUnit(0);
                /* the Expanding Land spawn gate (onPlay) waits for opcode 32 of this connection:
                 * left on, it dropped the next connection's world updates for up to 3 s and its
                 * opcode 32 wiped that world */
                this._spawnTransitGate = false;
                if (this._spawnGateTimer) {
                    clearTimeout(this._spawnGateTimer);
                    this._spawnGateTimer = null;
                }
            }
            /* the life ends with its connection (server change, lost connection, practice arena):
             * the score (best mass of the life) was only reset by a death, so the next life showed
             * and recorded the old life's best; its start is cleared at once (the 1 s check misses
             * a spawn on the new connection within a second) */
            if (_connectionLevelFlush && this === window.legendmod) {
                this.playerScore = 0;
                this.playerMass = 0;
                if (window.application) window.application._lmLifeStartAt = 0;
                lmTimeAlive(this, -1);
            }
            /* cell identities (updateCells _lmIdMem) belong to this connection; the Expanding Land
             * respawn wipe (true) keeps them: the server still counts those cells as ours */
            if (_connectionLevelFlush && this._lmCellIdentity) {
                /* elsewhere they exist only from a multibox death switch on this connection */
                if (_isExpandingLandClient(this)) this._lmCellIdentity.clear();
                else this._lmCellIdentity = null;
            }
            /* the colour remembered per nick (updateCells, spect.js) belongs to this server: on the
             * next one the same nick is mostly someone else, and a colour once wrong (black) stayed
             * for the whole page session. A respawn on this server keeps it. */
            if (_connectionLevelFlush) this.cellcolors = Object.create(null);
            /* Reset camera so the render view doesn't stay at the old server's position.
             * Without this, the camera drifts slowly (1/30 per frame) to the new view
             * which causes "ghost" old content when the tab is backgrounded. */
            if (typeof drawRender !== 'undefined') {
                drawRender.camX = 0;
                drawRender.camY = 0;
                /* Invalidate cached grid pattern — canvas context may change on reconnect */
                drawRender._staticGridPattern = null;
            }
            /* A ClearAll packet or a respawn flush clears only this socket's world: the multibox
             * and spectator sockets stay open and their servers cleared nothing (each sends a
             * pellet, a virus, a name once), so their cells stay, as the spawn gate keeps them.
             * Dropped here, a static Full Map tile showed no food, viruses or names again. */
            var _lmKeepSp = !_connectionLevelFlush && this === window.legendmod;
            /** @param {LmCell | null | undefined} c */
            var _lmIsSp = function (c: LmCell | null | undefined) { return c && typeof c.spectator === 'number' && c.spectator > 0; };
            if (_lmKeepSp) {
                var _lmKeptIdx = /** @type {Record<string, LmCell>} */ (({}) as Record<string, LmCell>);
                for (var _lmKi in this.indexedCells) {
                    if (_lmIsSp(this.indexedCells[_lmKi])) _lmKeptIdx[_lmKi] = this.indexedCells[_lmKi];
                }
                this.indexedCells = _lmKeptIdx;
                this.cells = lmIdxFilter(this.cells || [], '_cellsIdx', _lmIsSp);
            } else {
                this.indexedCells = {};
                this.cells = [];
            }
            /* the jelly point grid (and the frame's jelly list) still hold the old world's
             * cells; a tab that is hidden or disconnected may not draw another frame */
            if (typeof this.clearJellyIndex === 'function') this.clearJellyIndex();
            if (typeof drawRender !== 'undefined' && drawRender && drawRender._jellyCellsScratch) drawRender._jellyCellsScratch.length = 0;
            if (_lmKeepSp) this.playerCells = lmIdxClear(this.playerCells, '_playerIdx');
            else this.playerCells = [];
            if (!_lmKeepSp) this.playerCellsMulti = []; //for multi fix
            this.playerCellIDs = [];
            if (this._playerCellIDSet) this._playerCellIDSet.clear();
            /* the Sticky cell target (a cell id) was of this world: the next one (a server change,
             * ClearAll, a respawn wipe) reuses ids, and its ring and right-button aim went to
             * whatever cell got that id */
            if (this === window.legendmod) this.selected = null;
            /* the merge timing of the cells that left ends here, also when no accepted update
             * follows (ClearAll, a respawn flush, a connection change; the units: their own flush) */
            if (window.MergeTimerController && typeof window.MergeTimerController.reset === 'function') window.MergeTimerController.reset();
            /* Clear stale server-color → team-color mappings to prevent
             * colors from a previous server leaking into a new one */
            if (this._colorByRawMap) this._colorByRawMap.clear();
            if (this._colorByRawNick) this._colorByRawNick.clear();
            /* LB-R18: a new connection (connect() and Practice raise _connectSeq before this) drops
             * the old list's expiry timer; a closed socket keeps it, so its emptied list blanks the
             * data column once */
            if (this._lmLbExpT && this._lmLbExpSeq !== (this._connectSeq || 0)) {
                clearTimeout(this._lmLbExpT);
                this._lmLbExpT = null;
            }
            this.ghostCells = [];
            if (_lmKeepSp) {
                this.food = lmIdxClear(this.food, '_foodIdx');
                /* the other connections' pellets stay in the food list, this socket's go */
                if (typeof lmFoodRebuild === 'function') lmFoodRebuild();
                this.viruses = lmIdxFilter(this.viruses || [], '_virusIdx', _lmIsSp);
            } else {
                this.food = [];
                this.foodMulti = []; //for multi fix
                /* every connection's cells left the world above: per-connection index and food list too */
                if (typeof lmObsResetAll === 'function') lmObsResetAll();
                this.viruses = [];
            }
            /* The main observation store was replaced above; invalidate published viewport coverage
             * immediately instead of letting the previous bounding box linger until the next frame. */
            if (this === window.legendmod) {
                this.srvViewMinX = this.srvViewMinY = this.srvViewMaxX = this.srvViewMaxY = NaN;
                if (typeof _lmFoodBox !== 'undefined') {
                    _lmFoodBox.arr = null;
                    _lmFoodBox.len = 0;
                    _lmFoodBox.ok = false;
                    _lmFoodBox.rev++;
                }
            }
            this.removedCells = [];
            /* Only a connection-level flush resets the multibox units. A ClearAll packet or
             * the Expanding Land respawn flush keeps their sockets, so their own-cell IDs
             * and spectate state must survive (they come back only with opcode 32). */
            if (_connectionLevelFlush && typeof spects !== "undefined" && spects) {
                for (var s = 0; s < spects.length; s++) {
                    /* one that throws must not keep the flush below (flushSpecsData) from closing them all */
                    if (spects[s] && typeof spects[s].flushCellsData === "function") {
                        try { spects[s].flushCellsData(); } catch (e) { console.error('[SPECT] flush of connection ' + spects[s].number + ' failed:', e); }
                    }
                }
            }
            /*
             * A ClearAll packet is primarily an entity-store reset.
             *
             * Expanding Land has a dynamic authoritative border.  During an
             * in-session tab resync, resetting that border to ±7071 corrupts the
             * current tier until the server happens to resize the map again.
             *
             * Real connection/server changes still call flushCellsData() without
             * preserveMapGeometry, so stale borders are still removed there.
             */
            /* agar.io sends its full border only at the handshake: a ClearAll on the same socket
             * keeps it (the view rects that follow used to become the map) */
            var _lmKeepFull = !preserveMapGeometry && !_connectionLevelFlush && !LM.isLegendWorld && this.connectionIntegrity &&
                this.serverType !== 'deltio' && this._lmFullBorderNow();
            if (_lmKeepFull) {
                this._lmApplyFullBorder(_lmKeepFull.minX, _lmKeepFull.minY, _lmKeepFull.maxX, _lmKeepFull.maxY);
                this.mapOffsetFixed = true;
                if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = true;
                this.viewX = this.mapMidX;
                this.viewY = this.mapMidY;
            } else if (!preserveMapGeometry) {
                if (this.connectionIntegrity) {
                    this.mapMinX = 0;
                    this.mapMinY = 0;
                    this.mapMaxX = 14142;
                    this.mapMaxY = 14142;
                    this.mapMidX = 7071;
                    this.mapMidY = 7071;
                    this.mapOffsetX = -7071;
                    this.mapOffsetY = -7071;
                } else {
                    this.mapMinX = -7071;
                    this.mapMinY = -7071;
                    this.mapMaxX = 7071;
                    this.mapMaxY = 7071;
                    this.mapMidX = 0;
                    this.mapMidY = 0;
                    this.mapOffsetX = 0;
                    this.mapOffsetY = 0;
                }

                this.viewX = (this.mapMinX + this.mapMaxX) / 2;
                this.viewY = (this.mapMinY + this.mapMaxY) / 2;
            }
            this.Waves = [];

            //for SPECT
            //this.ghostCellsStep = 0;
            if (_connectionLevelFlush) {
                this.flushSpecsData();
            }
        },
        /* Ends multibox: closes the multibox units only (player true) and gives the focus back to
         * the main player. Full Map tiles and the in-game spectator stay open, and so does the
         * main connection's own state (flushSpecsData, which closes everything, is for a server
         * change or a lost main connection). With the main player not in a game the menu opens,
         * as after the death of the last player. Their slots are freed (application.mbDisable). */
        _lmMbStop() {
            var mbApp = window.application;
            if (mbApp) {
                if (typeof mbApp._lmMbAskEnd === 'function' && (mbApp._lmMbAskSlot || mbApp._lmMbAskToast)) mbApp._lmMbAskEnd(false);
                mbApp._lmMbPlain = 0;
            }
            var sp = window.spects || [], keep = /** @type {LmMbUnit[]} */ (([]) as LmMbUnit[]), closed = 0, gone = /** @type {LmMbUnit[]} */ (([]) as LmMbUnit[]);
            /* the units' lives end here without terminate: lifeEnd when one was the player you
             * steer, or a unit lived and the main player does not (nothing of ours lives after) */
            var lifeEnd = typeof lmMbSteersLiving === 'function' && lmMbSteersLiving();
            for (var i = 0; i < sp.length; i++) {
                var s = sp[i];
                if (!s) continue;
                if (!s.player) { keep.push(s); continue; }
                if (lmMbAlive(s) && !this.play) lifeEnd = true;
                s._lmRemoved = true;
                try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                gone.push(s);
                closed++;
            }
            if (keep.length !== sp.length) window.spects = keep;
            if (typeof lmMbPlayers !== 'undefined') lmMbPlayers.releaseAll();
            /* lmMbSyncExists: the one writer of multiBoxPlayerExists (no unit is left) */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else { this.multiBoxPlayerExists = false; if (window.legendmod) window.legendmod.multiBoxPlayerExists = false; }
            /* back to P1 through the selection operation (automatic, no spawn: lmSetMbUnit) */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'stop');
            else lmSetMbUnit(0);
            /* Pause, permanent feed, the aim lock, the phone's held Feed: not taken over by P1 */
            if (lifeEnd && window.application && typeof window.application._lmLifeInputEnd === 'function') window.application._lmLifeInputEnd(true);
            for (var g = 0; g < gone.length; g++) if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerRemoved', gone[g], 'disabled');
            if (closed && !this.play && window.application && typeof window.application.showMenu === 'function') window.application.showMenu();
            return closed;
        },
        flushSpecsData() {
            var mbApp = window.application;
            if (mbApp) {
                if (typeof mbApp._lmMbAskEnd === 'function' && (mbApp._lmMbAskSlot || mbApp._lmMbAskToast)) mbApp._lmMbAskEnd(false);
                mbApp._lmMbPlain = 0;
            }
            this._lmSpecRetryAt = 0;
            this._lmSpecRetryFailures = 0;
            this.isSpectateEnabled = false;
            this.isFreeSpectate = false;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            var gone = /** @type {LmMbUnit[]} */ (([]) as LmMbUnit[]);
            if (window.spects) {
                /* every connection runs its closing path (socket, timers, generation): one that
                 * throws left the ones after it open on the old server, still in spects */
                window.spects.forEach((spect) => {
                    if (!spect) return;
                    if (spect.player) { spect._lmRemoved = true; gone.push(spect); }
                    try { spect.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + spect.number + ' failed:', e); }
                })
                window.spects = [];
            }
            /* every player slot is free again (the profiles keep their slots, application.mbSlots) */
            if (typeof lmMbPlayers !== 'undefined') lmMbPlayers.releaseAll();
            /* No multibox player exists any more; a stale true made every later
             * death silently spawn a new multibox unit instead of the death menu.
             * lmMbSyncExists is its one writer. */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else { this.multiBoxPlayerExists = false; if (window.legendmod) window.legendmod.multiBoxPlayerExists = false; }
            /* every unit is closed: a focus left on one froze the main cell and camera
             * (HUD "[MB 2/1]"); back to P1 through the selection operation (automatic: lmSetMbUnit) */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
            else lmSetMbUnit(0);
            /* a server change or a lost main connection (flushCellsData of the main connection, which
             * also ends the main player's life and already gave it the focus) with multibox units:
             * every life of ours ended, so the Pause, permanent feed, aim lock and the phone's held
             * Feed of the unit you steered are not taken over by the next life (a main player alone
             * keeps its old behaviour) */
            if (gone.length && window.application && typeof window.application._lmLifeInputEnd === 'function') window.application._lmLifeInputEnd(true);
            for (var g = 0; g < gone.length; g++) if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerRemoved', gone[g], 'closed');
        }
    });
    window._lmCore_world_session = true;
})();
