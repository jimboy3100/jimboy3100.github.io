// @ts-check
/* world-session.js — World flush, full-map / spectator orchestration, map borders & viewport bounds.
 * Extracted from LMexpress/engine/core/world/economy-handlers.js.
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
            var _lmIsSp = function (c: LmCell | null | undefined) { return c && c.spectator > 0; };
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
        /* Spectator toggles: the spectator mode, set here only: 'off', 'ingame' (one spectator following the cursor)
         * or 'full' (the Full Map tiles). window.lmSpecMode holds it, window.fullSpectator /
         * ingameSpectator follow it for their readers. The two are exclusive: pressing the active
         * mode's hotkey or button turns it off, pressing the other one switches to it (Full Map
         * already shows what the in-game spectator would; with the flags set independently,
         * in-game on then Full Map on opened no grid, and in-game off then closed the grid).
         * A change closes only the spectators of another role (tile set: Full Map tile; no tile:
         * the in-game spectator), never a multibox unit, and leaves the main connection's own
         * spectate state alone (it went through flushSpecsData when no unit was open). Full Map is
         * checked before anything closes: refused (a private server: the toast; a replay or
         * Practice: quietly), the previous mode stays (the in-game spectator was closed first).
         * Without the spectator licence (_lmSpecEligible) no mode goes on, quietly: the hotkey set
         * the mode with its buttons hidden and nothing opened, and the grid opened at the next
         * border packet once the licence or clan tag was there, without a key press. */
        /** @param {string} mode */
        _lmSpecSetMode(mode: string) {
            if (mode !== 'ingame' && mode !== 'full') mode = 'off';
            if (mode !== 'off' && !this._lmSpecEligible()) {
                if (mode === 'full') toastr.warning(lmT(
                    typeof lmWorldDom !== 'function'
                        ? 'pkg.fmg4w.fmNotReady'
                        : 'pkg.fmg4w.fmNotEligible'));
                return;
            }
            /* MB-R28 (removed): the in-game spectator is now compatible with
             * multibox units — the tests explicitly verify that the spectator
             * starts beside a unit and the multibox switch keys skip it.
             * Full Map is likewise compatible (it feeds the dedup engine). */
            if (mode === 'full' && window.lmSpecMode !== 'full') {
                if (this._lmSpecLocal()) {
                    toastr.warning(lmT('pkg.fmg4w.fmLocal'));
                    return;
                }
                if (this._lmFullMapModeOff()) {
                    toastr.warning(lmT('pkg.fmg4w.fullMapModeOff'));
                    return;
                }
                if (!this.integrity) {
                    toastr.error(lmT('game2.spPrivateNoFull'));
                    return;
                }
                if (typeof lmFullMapTilePlan !== 'function') {
                    toastr.error(lmT('pkg.fmg4w.fmNotReady'));
                    return;
                }
                if (!lmFullMapTilePlan()) {
                    toastr.error(lmT('pkg.fmg4w.fmPlanUnavailable'));
                    return;
                }
            }
            if (mode !== window.lmSpecMode) {
                this._lmSpecRetryAt = 0;
                this._lmSpecRetryFailures = 0;
            }
            window.lmSpecMode = mode;
            window.fullSpectator = mode === 'full';
            window.ingameSpectator = mode === 'ingame';
            /* MB-R40 (here and in the close loops below, as flushSpecsData): a close that throws (its
             * socket is closed anyway, Spect.closeConnection) is reported and does not stop the
             * loop: it skipped the connections after it and the compaction of spects */
            var sp = window.spects || [], keep = [], units = 0;
            for (var i = 0; i < sp.length; i++) {
                var s = sp[i];
                if (!s) continue;
                if (s.player) { keep.push(s); units++; continue; }
                if ((s.tile != null ? 'full' : 'ingame') === mode) { keep.push(s); continue; }
                try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
            }
            if (keep.length !== sp.length) window.spects = keep;
            /* no unit left: a stale "a multibox player exists" made the next death spawn one */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else if (!units && this.multiBoxPlayerExists) {
                this.multiBoxPlayerExists = false;
                if (window.legendmod) window.legendmod.multiBoxPlayerExists = false;
            }
            /* Reconcile whenever a spectator mode is requested (_lmSpecReconcile is idempotent and
             * fills any missing Full Map slots or ensures the single in-game spectator exists). */
            if (mode !== 'off') this.addSpect();
        },
        /* Full Map only on a server with at most LM_FULLMAP_MAX_PLAYERS players (owner: its 15 extra
         * connections must not overload a crowded server), counted as the whole agar.io leaderboard
         * (opcode 53 lists every player; the bots panel counts the same). Once over, it opens again at
         * LM_FULLMAP_REOPEN_PLAYERS or fewer (no flapping at the limit). _lmFullMapCrowd: undefined
         * until the first leaderboard of a server, then true / false; the grid is re-checked on crowd
         * transitions and when eligible with missing slots outside retry cooldown. An empty list is a
         * count only when a whole board of this connection came with nobody in it (opcode 53, _lmLbSeq):
         * 0 players, the grid may open; stale boards from prior connections never decide. */
        _lmFullMapCrowdCheck() {
            if (this._lmLbSeq !== (this._connectSeq || 0)) return;
            var n = this.leaderboard ? this.leaderboard.length : 0;
            var max = typeof LM_FULLMAP_MAX_PLAYERS === 'number' ? LM_FULLMAP_MAX_PLAYERS : 180;
            var reopen = typeof LM_FULLMAP_REOPEN_PLAYERS === 'number' ? LM_FULLMAP_REOPEN_PLAYERS : 170;
            var crowd = this._lmFullMapCrowd === true ? n > reopen : n > max;
            var changed = crowd !== this._lmFullMapCrowd;
            this._lmFullMapCrowd = crowd;
            if (window.lmSpecMode !== 'full') return;
            if (changed || (!crowd && this._lmSpecEligible() &&
                !((this._lmSpecRetryAt || 0) > Date.now()) && this._lmFullMapMissing())) {
                this._lmSpecReconcile();
            } else if (!this._lmSpecEligible()) {
                this._lmSpecSetMode('off');
                if (typeof lmWorldDom === 'function') lmWorldDom('specStatus');
            }
        },
        /* At most 15 slots; retained failed/refused/captcha objects occupy
         * their slots. No allocations and no per-frame caller. */
        _lmFullMapMissing() {
            var plan = typeof lmFullMapTilePlan === 'function' ? lmFullMapTilePlan() : null;
            if (!plan) return false;
            var list = window.spects || [], seen = 0;
            for (var i = 0; i < list.length; i++) {
                var s = list[i];
                if (s && !s.player && typeof s.tile === 'number' && Number.isInteger(s.tile) &&
                    s.tile >= 0 && s.tile < plan.tiles.length) seen |= (1 << s.tile);
            }
            return seen !== ((1 << plan.tiles.length) - 1);
        },
        /* Teams and Battle Royale: no Full Map grid until a recording shows it works there (owner) */
        _lmFullMapModeOff() {
            return this.gameMode === ':teams' || this.gameMode === ':battleroyale';
        },
        /* a replay or Practice session (no game server to spectate) */
        _lmSpecLocal() {
            var ws = typeof this.ws === 'string' ? this.ws : '';
            return !!((window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn ||
                ws.indexOf('replay') >= 0 || ws.indexOf('lm-practice:') === 0);
        },
        /* Opens what the spectator mode lacks (LM.addSpect: every main border packet and mode
         * change). In-game: one in-game spectator if there is none. Full Map: once the main border
         * is fixed, a tile for every planned index without a spectator, at most LM_FULLMAP_MAX
         * spectator sockets; a tile whose index left the plan is closed. A tile that gave up
         * (failed), was refused (114) or asked for a captcha (85) keeps its slot and is not opened
         * again here (a failed one retries itself every 3 min, spect.js onclose, and
         * window.lmFullMapRetry reconnects it at once; off / on starts over). It
         * checked only "is any spectator open": one lost tile was never replaced, and with a tile
         * removed (captcha) the grid stayed one short. */
        _lmSpecReconcile() {
            var mode = window.lmSpecMode, sp = window.spects || [], i, s;
            if ((mode === 'full' || mode === 'ingame') && !this._lmSpecEligible()) {
                this._lmSpecSetMode('off');
                if (mode === 'full' && typeof lmWorldDom === 'function') lmWorldDom('specStatus');
                return 0;
            }
            /* MB-R26: mode 'off' — close all residual non-player spectator connections that
             * somehow survived. A mode switch to 'off' (_lmSpecSetMode) already closes them,
             * but a reconciliation call in mode 'off' should clean up any leak. */
            if (mode !== 'ingame' && mode !== 'full') {
                if (mode === 'off' || !mode) {
                    var _offKeep = [];
                    for (i = 0; i < sp.length; i++) {
                        s = sp[i];
                        if (s && !s.player) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } }
                        else if (s) _offKeep.push(s);
                    }
                    if (_offKeep.length !== sp.length) window.spects = _offKeep;
                }
                return 0;
            }
            /* a replay or Practice is no game server: open nothing and keep the mode quietly (the
             * "private server" toast turned Full Map off, so it stayed off back on agar.io; an
             * in-game spectator threw on every Practice border or connected to the replay URL).
             * A spectator of the live server still open here is closed: the connection flush of
             * Practice and of the replay join closes them all, this keeps it so if a way in skips it
             * (its cells would be drawn over the replay or the arena); multibox units stay */
            /* Sigmally / Senpa the same: spect.js has no protocol for them (addSpect hides the buttons).
             * An Expanding Land private room too: its URL holds a spent single-use ticket (a spectator
             * opening it was refused and retried every 3 min for ever) */
            if (this._lmSpecLocal() || this.serverType === 'sigmally' || this.serverType === 'senpa' ||
                (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws))) {
                var lk = [];
                for (i = 0; i < sp.length; i++) {
                    s = sp[i];
                    if (s && !s.player) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } }
                    else if (s) lk.push(s);
                }
                if (lk.length !== sp.length) window.spects = lk;
                return 0;
            }
            if (mode === 'ingame') {
                /* MB-R27: close any Full Map tiles that shouldn't be here in in-game mode,
                 * and enforce exactly one ordinary spectator (close extras). MB-R40: the kept
                 * ones go to a new list (nulls written into the live spects stayed there when a
                 * close threw before the compaction) */
                var _igKeep = [], _igOrd = null;
                for (i = 0; i < sp.length; i++) {
                    s = sp[i];
                    if (!s) continue;
                    if (!s.player && s.tile != null) {
                        try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                        continue;
                    }
                    if (!s.player) {
                        /* second ordinary spectator: close it */
                        if (_igOrd) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } continue; }
                        _igOrd = s;
                    }
                    _igKeep.push(s);
                }
                if (_igKeep.length !== sp.length) window.spects = _igKeep;
                if (!_igOrd) addSpectator();
                return 0;
            }
            /* Full Map on and the player moved to Teams / Battle Royale, or the server has too many
             * players or no current-generation count yet (_lmFullMapCrowdCheck): its tiles close
             * quietly, the mode stays and the grid opens again when eligible (FFA, Experimental or
             * Party; few enough players). MB-R27: an ordinary spectator closes too. */
            if (this._lmFullMapModeOff() || !this.integrity ||
                this._lmLbSeq !== (this._connectSeq || 0) || this._lmFullMapCrowd !== false) {
                var kept = [];
                for (i = 0; i < sp.length; i++) {
                    s = sp[i];
                    if (s && !s.player) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } }
                    else if (s) kept.push(s);
                }
                if (kept.length !== sp.length) window.spects = kept;
                return 0;
            }
            if (!this.mapOffsetFixed || !this.isSocketOpen() || !this._lmConnIs('live')) return 0;
            var plan = typeof lmFullMapTilePlan === 'function' ? lmFullMapTilePlan() : null;
            if (!plan) {
                this._lmSpecSetMode('off');
                return 0;
            }
            var max = typeof LM_FULLMAP_MAX === 'number' ? LM_FULLMAP_MAX : 15;
            var n = plan.tiles.length, have = this._lmSpecHave || (this._lmSpecHave = []), keep = [], open = 0;
            for (i = 0; i < n; i++) have[i] = false;
            for (i = 0; i < sp.length; i++) {
                s = sp[i];
                if (!s) continue;
                if (!s.player && s.tile != null) {
                    if (!(s.tile >= 0 && s.tile < n) || have[s.tile]) {
                        try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                        continue;
                    }
                    have[s.tile] = true;
                    open++;
                } else if (!s.player) {
                    /* MB-R27: ordinary spectators do not belong in Full Map mode.
                     * Close them so they do not count against the tile limit. */
                    try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                    continue;
                }
                keep.push(s);
            }
            if (keep.length !== sp.length) window.spects = keep;
            var before = open;
            if ((this._lmSpecRetryAt || 0) > Date.now()) return 0;
            for (i = 0; i < n && open < max; i++) {
                var tile = plan.tiles[i].index;
                if (have[tile]) continue;
                try {
                    var made = addFullSpectator(tile);
                    if (!made || made.player || made.tile !== tile) {
                        throw new Error('Full Map tile creation returned no matching spectator');
                    }
                    have[tile] = true;
                    open++;
                } catch (e) {
                    /* A constructor that throws cleans up its own partial socket.
                     * Stop this round: one global socket failure must not fan
                     * out into 15 failures. Retry only on existing events. */
                    this._lmSpecRetryFailures = Math.min(7, (this._lmSpecRetryFailures || 0) + 1);
                    this._lmSpecRetryAt = Date.now() +
                        Math.min(180000, 3000 * Math.pow(2, this._lmSpecRetryFailures - 1));
                    console.error('[SPECT] Full Map tile ' + tile + ' creation failed:', e);
                    return open - before;
                }
            }
            if (open === n) {
                this._lmSpecRetryAt = 0;
                this._lmSpecRetryFailures = 0;
            }
            return open - before;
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
        },
        /* A map border is four finite numbers with max above min on both axes. */
        /**
         * @param {number} minX
         * @param {number} minY
         * @param {number} maxX
         * @param {number} maxY
         */
        _lmBorderValid(minX: number, minY: number, maxX: number, maxY: number) {
            return Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY) &&
                maxX - minX >= 1 && maxY - minY >= 1;
        },
        /* Opcode 64 (map border), plain and compressed. The server's raw border is kept as a frozen
         * snapshot of this connection (_lmServerBorder, epoch = connect sequence); the beacon and the
         * tab-return restore re-apply only that, never a box derived from food, camera or viewport.
         * A NaN, infinite, reversed or empty border is dropped before mapSize or the tier change. */
        /**
         * @param {number} minX
         * @param {number} minY
         * @param {number} maxX
         * @param {number} maxY
         * @param {string=} src
         */
        _lmOnServerBorder(minX: number, minY: number, maxX: number, maxY: number, src?: string) {
            if (!this._lmBorderValid(minX, minY, maxX, maxY)) {
                if (!(this._lmBorderWarnAt > Date.now() - 5000)) {
                    this._lmBorderWarnAt = Date.now();
                    console.warn('[Protocol] Ignoring an invalid map border:', minX, minY, maxX, maxY);
                }
                return false;
            }
            this.viewMinX = minX; this.viewMinY = minY; this.viewMaxX = maxX; this.viewMaxY = maxY;
            this._lmServerBorder = Object.freeze({ minX: minX, minY: minY, maxX: maxX, maxY: maxY, epoch: this._connectSeq || 0 });
            this.setMapOffset(minX, minY, maxX, maxY);
            /* Bot frame: the player's own connection only (a multibox unit or spectator has its own frame).
             * agar.io gives every connection its own map: the full border is 14073..14210 wide and high
             * (a scale per axis) with its own centre, and playing connections also get small view-rect
             * borders (about 4250 x 2560) that are not the map. The first border wider and taller than
             * 14000 on this connection is its map; the bots get the mouse and the ghost cells in canonical
             * units, (raw - centre) * 14142.135623730952 / width, and map them into their own map. */
            if (maxX - minX > 14000 && maxY - minY > 14000 && window.userBots && this === window.legendmod &&
                !(window.userBots.offsetFixed && window.userBots.offsetSeq === (this._connectSeq || 0))) {
                window.userBots.offsetX = (minX + maxX) / 2;
                window.userBots.offsetY = (minY + maxY) / 2;
                window.userBots.scaleX = 14142.135623730952 / (maxX - minX);
                window.userBots.scaleY = 14142.135623730952 / (maxY - minY);
                window.userBots.offsetSeq = this._connectSeq || 0;
                window.userBots.offsetFixed = true;
                /* this server is ready: bots stopped by the server change start again here (once) */
                if (window._lmBotsResume && typeof window._lmBotsTryResume === 'function') setTimeout(window._lmBotsTryResume, 0);
            }
            return true;
        },
        /* this connection's last valid border, or null (none yet, or from an earlier socket) */
        _lmServerBorderNow() {
            var b = this._lmServerBorder;
            return b && b.epoch === (this._connectSeq || 0) ? b : null;
        },
        /* Re-derive the map from the snapshot. always=false: only when the map no longer matches it
         * (offset, size or bounds), so a normal tab return leaves the camera and map alone. */
        /**
         * @param {string=} why
         * @param {boolean=} always
         */
        _lmReapplyServerBorder(why?: string, always?: boolean) {
            var b = this._lmServerBorderNow();
            if (!b) return false;
            if (!always && this.mapOffsetFixed && this.mapOffset === 0 && this.mapSize === ~~(b.maxX - b.minX) &&
                this.mapMinX === b.minX && this.mapMinY === b.minY && this.mapMaxX === b.maxX && this.mapMaxY === b.maxY) return false;
            if (!this.isLegendWorld) this.mapOffsetFixed = false;
            this.setMapOffset(b.minX, b.minY, b.maxX, b.maxY);
            return true;
        },
        /*
         * agar.io's full map border (the first opcode 64 over 14000 x 14000; it comes twice at the
         * handshake and never changes; the ~4250 x 2560 view rects sent while playing never count).
         * Every connection gets its own offset, mirror and scale per axis: borders 14073..14211
         * wide and 14072..14199 high, so the real edges are used, not mapOffset 7071 - right
         * (which put mapMinX 47.6 off the real edge on a 14189.6 wide border). Cells stay in the
         * raw frame; raw + mapOffsetX is the centred coordinate (map centre 0) the minimap,
         * sectors, death markers, waves and the team relay use; mapMidX/Y = the exact centre, so
         * Rotate Map (translateX/Y) mirrors about it; mapSize / mapOffset stay 14142 / 7071 (the
         * minimap and sector scale; an edge is at most 0.2% past it). C and k of spect.js's
         * transform: world = k * (raw - C), the full map 14142.1356 wide edge to edge.
         * Kept for the connection (_lmFullBorder): a ClearAll restores it (flushCellsData).
         */
        /**
         * @param {number} left
         * @param {number} top
         * @param {number} right
         * @param {number} bottom
         */
        _lmApplyFullBorder(left: number, top: number, right: number, bottom: number) {
            this.mapOffsetX = -(left + right) / 2;
            this.mapOffsetY = -(top + bottom) / 2;
            this.mapMinX = left;
            this.mapMinY = top;
            this.mapMaxX = right;
            this.mapMaxY = bottom;
            this.mapMidX = (left + right) / 2;
            this.mapMidY = (top + bottom) / 2;
            this._lmBorderCX = (left + right) / 2;
            this._lmBorderCY = (top + bottom) / 2;
            this._lmBorderKX = 14142.135623730952 / (right - left);
            this._lmBorderKY = 14142.135623730952 / (bottom - top);
            this._lmFullBorder = Object.freeze({ minX: left, minY: top, maxX: right, maxY: bottom, epoch: this._connectSeq || 0 });
        },
        /* this connection's agar.io full border, or null (none yet, or from an earlier socket) */
        _lmFullBorderNow() {
            var b = this._lmFullBorder;
            return b && b.epoch === (this._connectSeq || 0) ? b : null;
        },
        /**
         * @param {number} left
         * @param {number} top
         * @param {number} right
         * @param {number} bottom
         */
        setMapOffset(left: number, top: number, right: number, bottom: number) {
            /* a NaN, infinite, reversed or empty border changes nothing (see _lmOnServerBorder) */
            if (!this._lmBorderValid(left, top, right, bottom)) return;
            /* LMEvents 'connectionReady': once per connection, at its first map border (it comes
             * right after the handshake on every server type), sent after this packet is read:
             * { server: host, mode: game mode, session: lmSessionType() } */
            if (this === window.legendmod && this._lmReadySeq !== this._connectSeq) {
                this._lmReadySeq = this._connectSeq;
                var _lmRdy = this, _lmRdySeq = this._connectSeq;
                setTimeout(function () {
                    if (_lmRdy._connectSeq !== _lmRdySeq || !window.LMEvents._has('connectionReady')) return;
                    window.LMEvents.emit('connectionReady', {
                        server: typeof _lmHostOnly === 'function' ? _lmHostOnly(_lmRdy.ws) : '',
                        mode: String(_lmRdy.gameMode || '').replace(/^:/, ''),
                        session: typeof window.lmSessionType === 'function' ? window.lmSessionType() : ''
                    });
                }, 0);
            }
            var temp, temp2;
            var _srvTok = typeof lmWorldDom === 'function' ? lmWorldDom('token') : '';
            if (typeof _srvTok === 'string' && _srvTok.includes('replay^')) {
                temp = _srvTok.replace('replay^', '').split('(')[0].split('.lm')[0];
                if (temp.length === 7) {
                    temp2 = true;
                }
            }

            var pWidth = Math.abs(right - left);
            var pHeight = Math.abs(bottom - top);

            if (LM.isLegendWorld) {
                /* Expanding Land: dynamic sizing from border values */
                var newMapSize = ~~pWidth;
                this.mapOffset = 0;
                LM.mapOffset = 0;
                this.mapSize = newMapSize;

                /* The server uses a circular map: border diameter = 2 * size / √π.
                 * Convert back to the internal map size before comparing
                 * against tier thresholds so the display matches the server. */
                var internalSize = newMapSize * Math.sqrt(Math.PI) / 2;
                var tierSizes = [7071, 10000, 14142, 20000, 28284, 40000, 56569, 80000, 113137, 160000, 226274, 320000, 452548];
                var derivedTier = 0;
                for (var ti = tierSizes.length - 1; ti >= 0; ti--) {
                    if (internalSize >= tierSizes[ti] - 2) { derivedTier = ti; break; }
                }
                LM.mapTier = derivedTier;
            } else if ((this.connectionIntegrity && this.serverType !== 'deltio') || temp2) {
                /* agar.io standard server: hardcoded 14142 */
                this.mapSize = 14142;
                this.mapOffset = this.mapSize / 2;
                LM.mapOffset = this.mapOffset;
            } else {
                /*
                 * MultiOgar / generic private servers:
                 *
                 * Opcode 64 is the authoritative border for THIS connection.
                 *
                 * NEVER inherit mapSize from the previous arena.
                 * In particular, switching from Expanding Land can leave mapSize at
                 * 80000 / 160000 / etc. The old "only grow" test then makes a normal
                 * MultiOgar map appear in the bottom-right corner.
                 */
                if (
                    Number.isFinite(pWidth) &&
                    pWidth > 0 &&
                    Number.isFinite(pHeight) &&
                    pHeight > 0
                ) {
                    this.mapSize = Math.max(pWidth, pHeight);
                }

                this.mapOffset = this.mapSize / 2;
                LM.mapOffset = this.mapOffset;
            }

            /*
             * Every opcode-64 packet from a generic MultiOgar/private server is an
             * authoritative map-border packet.
             */
            var isGenericPrivate =
                !LM.isLegendWorld &&
                (!this.connectionIntegrity || this.serverType === 'deltio') &&
                !temp2;

            /*
             * Official agar.io (as in Delta): only a border larger than
             * 14000 x 14000 is the full map, and once it is fixed later opcode 64
             * packets on this connection are ignored (agar.io also sends smaller
             * ones during play, which shifted the offset).
             */
            var isFullPacket = LM.isLegendWorld ||
                ((this.connectionIntegrity && this.serverType !== 'deltio')
                    ? (!this.mapOffsetFixed && pWidth > 14000 && pHeight > 14000)
                    : (isGenericPrivate ||
                        (pWidth > 6000 && pHeight > 6000) ||
                        (pWidth >= (this.mapSize - 500))));

            if (!this.mapOffsetFixed || isFullPacket) {
                if (LM.isLegendWorld) {
                    /* Expanding Land: centred coordinates, every border packet taken as it is, so the
                     * map grows and shrinks with the server. Kept apart from the agar.io branch below,
                     * whose offset math with mapOffset 0 gives min = max (an EL replay with a
                     * 7-character token, or an EL socket counted as integrity). The minimap omits
                     * LM.mapOffset for EL. */
                    this.mapOffsetX = this.mapSize / 2;
                    this.mapOffsetY = this.mapSize / 2;
                    this.mapMinX = left;
                    this.mapMinY = top;
                    this.mapMaxX = right;
                    this.mapMaxY = bottom;
                    /* spect.js: Expanding Land units share this frame (no centre or scale needed) */
                    this._lmBorderCX = this._lmBorderCY = this._lmBorderKX = this._lmBorderKY = null;
                } else if ((this.connectionIntegrity && this.serverType !== 'deltio') || temp2) {
                    var _lmFull = isFullPacket ? null : this._lmFullBorderNow();
                    if (isFullPacket) {
                        this._lmApplyFullBorder(left, top, right, bottom);
                    } else if (_lmFull) {
                        /* a view rect after a ClearAll (mapOffsetFixed off): the full border stays */
                        this._lmApplyFullBorder(_lmFull.minX, _lmFull.minY, _lmFull.maxX, _lmFull.maxY);
                        this.mapOffsetFixed = true;
                    } else {
                        /* no full border on this connection yet (a replay that starts later):
                         * provisional from this one, as before */
                        this.mapOffsetX = this.mapOffset - right;
                        this.mapOffsetY = this.mapOffset - bottom;
                        this.mapMinX = -this.mapOffset - this.mapOffsetX;
                        this.mapMinY = -this.mapOffset - this.mapOffsetY;
                        this.mapMaxX = this.mapOffset - this.mapOffsetX;
                        this.mapMaxY = this.mapOffset - this.mapOffsetY;
                    }
                } else {
                    var currentWidth =
                        (this.mapMaxX != null && this.mapMinX != null)
                            ? (this.mapMaxX - this.mapMinX)
                            : 0;

                    if (
                        isGenericPrivate ||
                        !this.mapOffsetFixed ||
                        pWidth >= currentWidth
                    ) {
                        /*
                         * Private servers derive their origin from the actual
                         * border packet. Their minimap adds LM.mapOffset, so
                         * hardcoding another half-map here double-shifts
                         * coordinates toward the lower-right.
                         * Centre each axis on its own midpoint. Same value as
                         * mapOffset - right/bottom for the axis equal to mapSize,
                         * but a shorter axis of a non-square border was
                         * bottom-aligned before.
                         */
                        this.mapOffsetX =
                            -(left + right) / 2;
                        this.mapOffsetY =
                            -(top + bottom) / 2;
                        this._lmBorderCX = (left + right) / 2;
                        this._lmBorderCY = (top + bottom) / 2;
                        this._lmBorderKX = this._lmBorderKY = 1;

                        this.mapMinX = left;
                        this.mapMinY = top;
                        this.mapMaxX = right;
                        this.mapMaxY = bottom;
                    }
                }
                this.mapMidX = (this.mapMaxX + this.mapMinX) / 2;
                this.mapMidY = (this.mapMaxY + this.mapMinY) / 2;
                if (!this.mapOffsetFixed) {
                    this.viewX = (right + left) / 2;
                    this.viewY = (bottom + top) / 2;
                }
                if (isFullPacket) {
                    this.mapOffsetFixed = true;
                }
            }

            /* Synchronize legendmod (LM) map boundary state */
            LM.mapSize = this.mapSize;
            LM.mapOffset = this.mapOffset;
            LM.mapOffsetX = this.mapOffsetX;
            LM.mapOffsetY = this.mapOffsetY;
            LM.mapMinX = this.mapMinX;
            LM.mapMinY = this.mapMinY;
            LM.mapMaxX = this.mapMaxX;
            LM.mapMaxY = this.mapMaxY;
            LM.mapMidX = this.mapMidX;
            LM.mapMidY = this.mapMidY;
            LM.mapOffsetFixed = this.mapOffsetFixed;
            if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = this.mapOffsetFixed;
            this.addSpect();
        },
        addSpect() {
            /* a unit / spectator border that came before the main one (spect.js setMapOffset) */
            var pend = this.mapOffsetFixed && window.spects;
            if (pend) for (var pi = 0; pi < pend.length; pi++) {
                var pb = pend[pi] && pend[pi]._lmPendingBorder;
                if (pb && typeof pend[pi].setMapOffset === 'function') pend[pi].setMapOffset(pb[0], pb[1], pb[2], pb[3]);
            }
            if (this._lmSpecEligible()) {
                /* no spectator on Sigmally / Senpa (_lmSpecReconcile opens nothing there) */
                var noSp = this.serverType === 'sigmally' || this.serverType === 'senpa';
                if (typeof lmWorldDom === 'function') lmWorldDom('specShow', noSp);
                this._lmSpecReconcile();
            } else {
                if (typeof lmWorldDom === 'function') lmWorldDom('specHide');
                /* the licence or the clan tag went away while a mode was on: its spectators closed
                 * with the hidden buttons (they stayed open with no button to turn them off, and
                 * the grid opened again once the licence came back); multibox units stay */
                if (window.lmSpecMode === 'full' || window.lmSpecMode === 'ingame') this._lmSpecSetMode('off');
            }
        },
        /* The spectator modes (in-game spectator, Full Map) are for a licence or the clan tag with
         * a '?' in the nick: the gate of the buttons (addSpect) and of the mode (_lmSpecSetMode) */
        _lmSpecEligible() {
            return !!(window.proLicenceUID ||
                (typeof lmWorldDom === 'function' && lmWorldDom('specAuth')));
        },
        /**
         * @param {number} x
         * @param {number} y
         * @param {number} size
         */
        isInView(x: number, y: number, size: number) {
            var x2s = this.canvasWidth / 2 / this.scale;
            var y2s = this.canvasHeight / 2 / this.scale;
            //console.log("x:" + x + " y:" + y + " i:" + i  + " result:" + !(x + i < this.viewX - s || y + i < this.viewY - o || x - i > this.viewX + s || y - i > this.viewY + o));
            if (x + size < this.viewX - x2s || y + size < this.viewY - y2s || x - size > this.viewX + x2s || y - size > this.viewY + y2s) {
                return false;
            } else {
                return true;
            }
            //return !(x + size < this.viewX - x2s || y + size < this.viewY - y2s || x - size > this.viewX + x2s || y - size > this.viewY + y2s);
        }
    });
    window._lmCore_world_session = true;
})();
