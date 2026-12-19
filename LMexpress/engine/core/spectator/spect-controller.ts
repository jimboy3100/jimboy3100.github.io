// @ts-check
/* spect-controller.js: the spectator and Full Map mode controller (_lmSpecSetMode, the Full Map crowd and
 * missing-tile checks, _lmSpecLocal, _lmSpecReconcile, addSpect).
 * Moved unchanged from LMexpress/engine/core/world/world-session.js (#80 B1).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

    // The unavailable-mode notice has one visible instance, even on repeated hotkeys.
    var modeOffToast: LmJQuery | undefined;
    window._lmMergeDescriptors(LM, {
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
         * Both modes are open to every player: no licence or clan tag (owner 2026-12-07). */
        /** @param {string} mode */
        _lmSpecSetMode(mode: string) {
            if (mode !== 'ingame' && mode !== 'full') mode = 'off';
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
                    if (!modeOffToast || !modeOffToast[0] || !modeOffToast[0].isConnected) {
                        modeOffToast = toastr.warning(lmT('pkg.fmg4w.fullMapModeOff'));
                    }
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
            var fmOn = mode === 'full';
            window.lmSpecMode = mode;
            window.fullSpectator = fmOn;
            window.ingameSpectator = mode === 'ingame';
            if (window.LM) {
                window.LM.presenceFeatures = window.LM.presenceFeatures || {};
                window.LM.presenceFeatures.fullMap = fmOn;
            }
            if (window._lmHooks) window._lmHooks.emit('presenceFeatures', { fullMap: fmOn });
            /* MB-R40 (here and in the close loops below, as flushSpecsData): a close that throws (its
             * socket is closed anyway, Spect.closeConnection) is reported and does not stop the
             * loop: it skipped the connections after it and the compaction of spects. The kept
             * ones stay in the same array (lmSpects.retain, STATE-12) */
            lmSpects.retain((s) => {
                if (s.player) return true;
                /* a follow view has its own owner (_lmFollowSync): no mode closes it (a multibox
                 * start turns the in-game spectator off, _lmMbStart) */
                if (s._lmFollow !== undefined) return true;
                if ((s.tile != null ? 'full' : 'ingame') === mode) return true;
                _lmSpecClose(s);
                return false;
            }, 'spec-mode ' + mode);
            /* no unit left: a stale "a multibox player exists" made the next death spawn one */
            /* its one writer (mb-players.js, core bundle core-01, before this file: #266 FX-MB-20) */
            lmMbSyncExists();
            /* Reconcile whenever a spectator mode is requested (_lmSpecReconcile is idempotent and
             * fills any missing Full Map slots or ensures the single in-game spectator exists). */
            if (mode !== 'off') this.addSpect();
        },
        /* Full Map only on a server with at most LM_FULLMAP_MAX_PLAYERS players (owner: its 15 extra
         * connections must not overload a crowded server), counted from the whole agar.io leaderboard
         * (opcode 53 lists every player) or battleRoyale.players in Battle Royale (opcode 178). Once over,
         * it opens again at LM_FULLMAP_REOPEN_PLAYERS or fewer (no flapping at the limit). _lmFullMapCrowd:
         * undefined until the first population packet of a server, then true / false; the grid is re-checked
         * on crowd transitions and with missing slots outside retry cooldown. An empty list is a count only
         * when a population packet of this connection arrived (_lmLbSeq): 0 players, the grid may open; stale
         * counts from prior connections never decide. */
        _lmFullMapCrowdCheck() {
            if (this._lmLbSeq !== (this._connectSeq || 0)) return;
            var n = this.gameMode === ':battleroyale'
                ? (this.battleRoyale && Number.isFinite(this.battleRoyale.players) ? this.battleRoyale.players : 0)
                : (this.leaderboard ? this.leaderboard.length : 0);
            var max = typeof LM_FULLMAP_MAX_PLAYERS === 'number' ? LM_FULLMAP_MAX_PLAYERS : 180;
            var reopen = typeof LM_FULLMAP_REOPEN_PLAYERS === 'number' ? LM_FULLMAP_REOPEN_PLAYERS : 170;
            /* During an active Battle Royale round players only get eliminated, so an already-unlocked
             * round does not re-lock or flap from falling player counts. */
            var crowd = (this.gameMode === ':battleroyale' && !this._lmFullMapWaitRound() && this._lmFullMapCrowd === false)
                ? false
                : (this._lmFullMapCrowd === true ? n > reopen : n > max);
            var changed = crowd !== this._lmFullMapCrowd;
            this._lmFullMapCrowd = crowd;
            /* the follow views run where Full Map is refused, also with Full Map off */
            this._lmFollowKick();
            if (window.lmSpecMode !== 'full') return;
            if (changed || (!crowd &&
                !((this._lmSpecRetryAt || 0) > Date.now()) && this._lmFullMapMissing())) {
                this._lmSpecReconcile();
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
        /* Teams: no Full Map grid until a recording shows it works there (owner) */
        _lmFullMapModeOff() {
            return this.gameMode === ':teams';
        },
        /* #317: in Battle Royale lobby/countdown Full Map stays requested but pending until the round
         * is confirmed active: opcode 177 started, active opcode 178 ring (state > 0 with radius > 0),
         * or same-connection phaseId >= 3 when not waiting/starting/in countdown. */
        _lmFullMapWaitRound() {
            if (this.gameMode !== ':battleroyale') return false;
            var br = this.battleRoyale;
            /* eliminated while the round goes on (op 180, _lmBrSpecSeq): the grid is for watching the rest of it */
            if (this._lmBrSpecSeq === (this._connectSeq || 0) && br && br.players > 1) return false;
            var ph = this._lmBrPhaseSeq === (this._connectSeq || 0) ? this.battleRoyalePhase : null;
            var pid = ph ? (ph.phaseId || 0) : 0;
            if ((pid === 1 || pid === 2) && !(br && br.started)) return true;
            if (br && br.started) return false;
            if (br && br.state > 0 && br.radius > 0) return false;
            if (pid >= 3 && !(br && br.countdown)) return false;
            return true;
        },
        /* a replay or Practice session (no game server to spectate) */
        _lmSpecLocal() {
            var ws = typeof this.ws === 'string' ? this.ws : '';
            return !!((window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn ||
                (typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : ws.indexOf('replay') >= 0) || ws.indexOf('lm-practice:') === 0);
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
            var mode = window.lmSpecMode, i;
            /* MB-R26: mode 'off' — close all residual non-player spectator connections that
             * somehow survived. A mode switch to 'off' (_lmSpecSetMode) already closes them,
             * but a reconciliation call in mode 'off' should clean up any leak. */
            if (mode !== 'ingame' && mode !== 'full') {
                if (mode === 'off' || !mode) lmSpects.retain(_lmSpecKeepOwn, 'reconcile off');
                return 0;
            }
            /* a replay or Practice is no game server: open nothing and keep the mode quietly (the
             * "private server" toast turned Full Map off, so it stayed off back on agar.io; an
             * in-game spectator threw on every Practice border or connected to the replay URL).
             * A spectator of the live server still open here is closed: the connection flush of
             * Practice and of the replay join closes them all, this keeps it so if a way in skips it
             * (its cells would be drawn over the replay or the arena); multibox units stay */
            /* Sigmally / Senpa / Raga.pw the same: spect.js has no protocol for them (addSpect hides the buttons);
             * delt.io too: only Delta's own player sockets (at most 2 players, owner 2026-12-15), no spectators.
             * An Expanding Land private room too: its URL holds a spent single-use ticket (a spectator
             * opening it was refused and retried every 3 min for ever) */
            if (this._lmSpecLocal() || this.serverType === 'sigmally' || this.serverType === 'senpa' || this.serverType === 'raga' || this.serverType === 'deltio' ||
                (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws))) {
                lmSpects.retain(_lmSpecKeepUnits, 'reconcile local');
                return 0;
            }
            if (mode === 'ingame') {
                /* Share live main-connection eligibility across modes: never open ordinary spectator while main socket is disconnected. */
                if (!this.isSocketOpen() || !this._lmConnIs('live')) {
                    lmSpects.retain(_lmSpecKeepOwn, 'reconcile ingame disconnected');
                    return 0;
                }
                /* MB-R27: close any Full Map tiles that shouldn't be here in in-game mode,
                 * and enforce exactly one ordinary spectator (close extras). MB-R40: a close that
                 * throws still compacts the list (lmSpects.retain) */
                var _igOrd: Spect | null = null;
                lmSpects.retain((s) => {
                    if (s._lmFollow !== undefined) return true;
                    if (!s.player && s.tile != null) { _lmSpecClose(s); return false; }
                    if (!s.player) {
                        /* second ordinary spectator: close it */
                        if (_igOrd) { _lmSpecClose(s); return false; }
                        _igOrd = s;
                    }
                    return true;
                }, 'reconcile ingame');
                if (!_igOrd) addSpectator();
                return 0;
            }
            /* Full Map on and the player moved to Teams, or the server has too many
             * players or no current-generation count yet (_lmFullMapCrowdCheck): its tiles close
             * quietly, the mode stays and the grid opens again when eligible (FFA, Experimental,
             * Party or Battle Royale; few enough players). MB-R27: an ordinary spectator closes too. */
            if (this._lmFullMapModeOff() || !this.integrity || this._lmFullMapWaitRound() ||
                this._lmLbSeq !== (this._connectSeq || 0) || this._lmFullMapCrowd !== false) {
                lmSpects.retain(_lmSpecKeepOwn, 'reconcile crowd');
                return 0;
            }
            if (!this.mapOffsetFixed || !this.isSocketOpen() || !this._lmConnIs('live')) return 0;
            var plan = typeof lmFullMapTilePlan === 'function' ? lmFullMapTilePlan() : null;
            if (!plan) {
                this._lmSpecSetMode('off');
                return 0;
            }
            var max = typeof LM_FULLMAP_MAX === 'number' ? LM_FULLMAP_MAX : 15;
            var n = plan.tiles.length, have = this._lmSpecHave || (this._lmSpecHave = []), open = 0;
            for (i = 0; i < n; i++) have[i] = false;
            lmSpects.retain((s) => {
                if (s._lmFollow !== undefined) return true;
                if (!s.player && s.tile != null) {
                    if (!(s.tile >= 0 && s.tile < n) || have[s.tile]) {
                        _lmSpecClose(s);
                        return false;
                    }
                    var pt = plan ? plan.tiles[s.tile] : null;
                    if (pt && (s.staticX !== pt.x || s.staticY !== pt.y)) {
                        s.staticX = pt.x;
                        s.staticY = pt.y;
                    }
                    have[s.tile] = true;
                    open++;
                } else if (!s.player) {
                    /* MB-R27: ordinary spectators do not belong in Full Map mode.
                     * Close them so they do not count against the tile limit. */
                    _lmSpecClose(s);
                    return false;
                }
                return true;
            }, 'reconcile full');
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
        addSpect() {
            /* #137 gap 1: the multibox units kept across the main connection's reconnect take its new border
             * first (world-session.js _lmMbReattach), before the borders below that units kept pending. Only
             * at a border of the current connection (_lmServerBorderNow): with the socket lost the kept map
             * stays fixed, and a spectator toggle (_lmSpecSetMode) re-anchored to the old centre and dropped
             * the anchor, so the reconnect's new border moved nothing */
            if (this._lmMbAnchor && this.mapOffsetFixed && this._lmServerBorderNow() && typeof this._lmMbReattach === 'function') this._lmMbReattach();
            /* a unit / spectator border that came before the main one (spect.js setMapOffset) */
            var pend = this.mapOffsetFixed && window.spects;
            if (pend) for (var pi = 0; pi < pend.length; pi++) {
                var pb = pend[pi] && pend[pi]._lmPendingBorder;
                if (pb && typeof pend[pi].setMapOffset === 'function') pend[pi].setMapOffset(pb[0], pb[1], pb[2], pb[3]);
            }
            /* no spectator on Sigmally / Senpa / Raga.pw / delt.io (_lmSpecReconcile opens nothing there) */
            var noSp = this.serverType === 'sigmally' || this.serverType === 'senpa' || this.serverType === 'raga' || this.serverType === 'deltio';
            if (typeof lmWorldDom === 'function') lmWorldDom('specShow', noSp);
            this._lmSpecReconcile();
            this._lmFollowKick();
        },
        /* Follow views (#137 gap 2; design: multibox README "Follow views"): where Full Map is refused
         * on this connection (Teams, _lmFullMapModeOff; more than
         * LM_FULLMAP_MAX_PLAYERS players by this connection's own leaderboard, _lmFullMapCrowd) and
         * only on agar.io (integrity: the free spectator and its transform are Full Map's), with the
         * main socket live and its border known. Not where no spectator runs (_lmSpecReconcile: a
         * replay, Practice, Sigmally / Senpa, a private room). Full Map on or off does not matter: the
         * grid does not open here. */
        _lmFollowWhere() {
            if (!this.integrity || !this.mapOffsetFixed || !this.isSocketOpen() || !this._lmConnIs('live')) return false;
            if (this._lmSpecLocal() || this.serverType === 'sigmally' || this.serverType === 'senpa' ||
                (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws))) return false;
            return this._lmFullMapModeOff() || (this._lmLbSeq === (this._connectSeq || 0) && this._lmFullMapCrowd === true);
        },
        /* The one owner of the follow views (one round every LM_FOLLOW_TICK_MS on the shared net tick,
         * after the players' sends: _lmFollowKick). Settings "Follow views" (spectFollowViews 1 or 4)
         * gives each own player that many free spectators centred on it (lmFollowPlan), P1 (this
         * connection) then P2-P6 in slot order, at most LM_FOLLOW_MAX together: a player whose 4 do
         * not fit any more gets 1, then none (slot order, not the player in control: a Tab never moves
         * views between players). A living player's views follow its centre: a view is moved once its
         * place is LM_FOLLOW_STEP off (its tile tick sends the new target at once, _lmTileTick); a dead
         * player's views close on the next round; the last valid centre of a living player may be held
         * for LM_FOLLOW_LINGER_MS. A unit whose
         * socket is not open (lost, reconnecting, removed) or a player gone closes its views at once.
         * Off, or Full Map not refused here (_lmFollowWhere): every follow view closes. Its state is
         * its own (the views' _lmFollow, _lmFollowSeen of this connection, _lmFollowRetryAt): no Full
         * Map tile, slot, grid, retry or health counts a follow view, and no spectator mode, multibox
         * start or stop closes one (the server change / lost connection flush closes all). A view that
         * failed, was refused (114) or asked for a captcha keeps its place until its player's views
         * close; a view that cannot be made holds the opening for 3 s, doubled up to 3 min. Bounded:
         * one pass over spects and at most LM_FOLLOW_MAX views a round; nothing waits on it. Returns
         * how many views it opened. */
        _lmFollowSync(now?: number) {
            now = now || performance.now();
            var per = _lmFollowPer(), list = window.spects || [], i;
            var seen = this._lmFollowSeen || (this._lmFollowSeen = new Map<string, LmFollowSeen>());
            var conn = +(this._connectSeq || 0);
            if (this._lmFollowConn !== conn) { seen.clear(); this._lmFollowConn = conn; }
            /* per player key, the views it gets this round (0: its views close) */
            var want = new Map<string, number>();
            if (per > 0 && this._lmFollowWhere()) {
                var left = typeof LM_FOLLOW_MAX === 'number' ? LM_FOLLOW_MAX : 8;
                /* P1's own centre (viewXTrue / viewYTrue, as lmPlayerPoint's main player): playerX / playerY is
                 * the camera, which follows the player you control or the middle of the players */
                if (this.play) left -= _lmFollowNote(want, seen, 'p1:' + (+this._lmLife || 0), !!(this.playerCells && this.playerCells.length > 0), this.viewXTrue, this.viewYTrue, per, left, now);
                /* the units in slot order, the first open one of each slot (#240: every slot there can be,
                 * LM_MB_MAX_PLAYERS; one pass over spects, then the slots; the views stay within LM_FOLLOW_MAX) */
                var bySlot = this._lmFollowBySlot || (this._lmFollowBySlot = [] as (LmMbUnit | undefined)[]), top = 0;
                bySlot.length = 0;
                var maxSlot = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
                for (i = 0; i < list.length; i++) {
                    var u = list[i];
                    var us = u ? u.slotId : 0;
                    if (!u || u.player !== true || !(us >= 2 && us <= maxSlot) || bySlot[us] || u._lmRemoved || !u.isSocketOpen() || u.active !== true) continue;
                    bySlot[us] = u;
                    if (us > top) top = us;
                }
                for (var slot = 2; slot <= top; slot++) {
                    var su = bySlot[slot];
                    if (!su) continue;
                    left -= _lmFollowNote(want, seen, 'u' + slot + ':' + su.slotEpoch + ':' + (+su._lmLife || 0), su._lmCentreOk(), su.playerX, su.playerY, per, left, now);
                }
                bySlot.length = 0;
            }
            seen.forEach(function (_e, k) { if (!want.has(k)) seen.delete(k); });
            var view = lmServerViewSize(LM_SPECT_FREE_SCALE), buf = this._lmFollowBuf || (this._lmFollowBuf = [] as number[]);
            var have = this._lmFollowHave || (this._lmFollowHave = new Set<string>()), step = LM_FOLLOW_STEP;
            have.clear();
            /* the views kept move to their place; the others close and leave spects */
            lmSpects.retain(function (s) {
                var f = s._lmFollow;
                if (f === undefined) return true;
                var n = want.get(f.key) || 0, e = seen.get(f.key), id = f.key + '#' + f.idx;
                if (!(f.idx < n) || !e || have.has(id)) { _lmSpecClose(s); return false; }
                have.add(id);
                lmFollowPlan(e.x, e.y, n, view[0], view[1], LM_WORLD_SIZE, buf);
                var x = buf[2 * f.idx], y = buf[2 * f.idx + 1];
                if (s.staticX == null || s.staticY == null || Math.abs(x - s.staticX) > step || Math.abs(y - s.staticY) > step) {
                    s.staticX = x;
                    s.staticY = y;
                }
                return true;
            }, 'follow');
            var made = 0;
            if (want.size && !((this._lmFollowRetryAt || 0) > now)) {
                var failed = false;
                want.forEach((n, key) => {
                    var e = seen.get(key);
                    if (failed || !e) return;
                    lmFollowPlan(e.x, e.y, n, view[0], view[1], LM_WORLD_SIZE, buf);
                    for (var k = 0; k < n && !failed; k++) {
                        if (have.has(key + '#' + k)) continue;
                        try {
                            addFollowSpectator(key, k, buf[2 * k], buf[2 * k + 1]);
                            have.add(key + '#' + k);
                            made++;
                        } catch (err) {
                            /* one socket failure is not repeated for every view this round */
                            failed = true;
                            this._lmFollowFailures = Math.min(7, (this._lmFollowFailures || 0) + 1);
                            this._lmFollowRetryAt = now + Math.min(180000, 3000 * Math.pow(2, this._lmFollowFailures - 1));
                            console.error('[SPECT] follow view ' + key + '#' + k + ' could not be opened:', err);
                        }
                    }
                });
                if (!failed) this._lmFollowFailures = 0;
            }
            /* off and nothing left: the net tick entry goes (Settings or a leaderboard starts it again) */
            if (!per && !have.size && this._lmFollowTick) {
                lmNetTick.remove(this._lmFollowTick);
                this._lmFollowTick = 0;
            }
            return made;
        },
        /* starts the follow views' round (_lmFollowSync) on the shared net tick when the setting is on
         * and it is not running (addSpect, every leaderboard, the setting's change); it stops itself */
        _lmFollowKick() {
            if (this._lmFollowTick || !_lmFollowPer() || typeof lmNetTick === 'undefined' || typeof addFollowSpectator !== 'function') return;
            this._lmFollowTick = lmNetTick.add(() => { this._lmFollowSync(); }, LM_FOLLOW_TICK_MS, lmNetTick.RANK_TILE);
        },
        /* #186 MB-R06: immediately close follow views bound to a dead or disconnected player's life.
         * Full Map tiles (tile != null) and in-game spectator (_lmFollow === undefined) are never touched. */
        _lmFollowRetire(keyPrefix?: string): number {
            if (!keyPrefix) return 0;
            var closed = 0, seen = this._lmFollowSeen;
            var matches = function (k: string): boolean {
                return k === keyPrefix || k.indexOf(keyPrefix + ':') === 0;
            };
            if (seen) {
                var followSeen = seen;
                followSeen.forEach(function (_v, k) {
                    if (matches(k)) followSeen.delete(k);
                });
            }
            lmSpects.retain(function (s) {
                var f = s && s._lmFollow;
                if (f === undefined) return true;
                if (!matches(f.key)) return true;
                _lmSpecClose(s);
                closed++;
                return false;
            }, 'follow retire');
            return closed;
        }
    });
    /* the follow views' round (ms), how far a view's place moves before it is sent again (world
     * units; the tile tick sends a changed target at once) and how long a dead player's views stay */
    var LM_FOLLOW_TICK_MS = 250, LM_FOLLOW_STEP = 48, LM_FOLLOW_LINGER_MS = 5000;
    /* Settings "Follow views" (spectFollowViews): 0 off, 1 or 4 per player */
    function _lmFollowPer(): number {
        var v = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? +defaultmapsettings.spectFollowViews : 0;
        return v === 4 ? 4 : v === 1 ? 1 : 0;
    }
    /* One player's round: alive with a centre, its views follow it (seen: its world centre, now);
     * a living player with a temporarily unavailable centre stays at its last place for LM_FOLLOW_LINGER_MS; then, or never seen alive on this
     * connection, it has none. Its count: per while left allows, else 1, else 0. Returns it. */
    function _lmFollowNote(want: Map<string, number>, seen: Map<string, LmFollowSeen>, key: string, alive: boolean,
        px: number, py: number, per: number, left: number, now: number): number {
        var e = seen.get(key);
        if (alive && Number.isFinite(px) && Number.isFinite(py)) {
            /* the drawn centre (Rotate Map undone) -> canonical world, as a tile's place */
            var x = (lmDisplayFlip(px, 0) - lmMainCentre(0)) * lmMainScale(0), y = (lmDisplayFlip(py, 1) - lmMainCentre(1)) * lmMainScale(1);
            if (Number.isFinite(x) && Number.isFinite(y)) {
                if (!e) seen.set(key, e = { x: x, y: y, at: now });
                else { e.x = x; e.y = y; e.at = now; }
            }
        }
        if (!e || now - e.at > LM_FOLLOW_LINGER_MS) return 0;
        var n = left >= per ? per : left >= 1 ? 1 : 0;
        if (n) want.set(key, n);
        return n;
    }
    /* MB-R40: a close that throws (its socket is closed anyway, Spect.closeConnection) is reported
     * and stops no loop */
    function _lmSpecClose(s: Spect): void {
        try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
    }
    /* a lmSpects.retain predicate: the multibox units stay, every spectator connection closes */
    function _lmSpecKeepUnits(s: Spect): boolean {
        if (s.player) return true;
        _lmSpecClose(s);
        return false;
    }
    /* the same, the follow views kept too (their owner, _lmFollowSync, closes them): spectator mode
     * off and the Full Map grid held closed (where the follow views run) */
    function _lmSpecKeepOwn(s: Spect): boolean {
        return s._lmFollow !== undefined || _lmSpecKeepUnits(s);
    }
    /* the follow views' setting changed: start their round at once (it closes them when off) */
    if (window._lmHooks) window._lmHooks.on('settingApplied', function lmFollowApplied(d) {
        if (d && d.key === 'spectFollowViews' && window.legendmod && typeof window.legendmod._lmFollowKick === 'function') window.legendmod._lmFollowKick();
    });
    window._lmCore_spect_controller = true;
})();
