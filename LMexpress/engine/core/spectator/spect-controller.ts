// @ts-check
/* spect-controller.js: the spectator and Full Map mode controller (_lmSpecSetMode, the Full Map crowd and
 * missing-tile checks, _lmSpecLocal, _lmSpecReconcile, addSpect, _lmSpecEligible).
 * Moved unchanged from LMexpress/engine/core/world/world-session.js (#80 B1).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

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
        }
    });
    window._lmCore_spect_controller = true;
})();
