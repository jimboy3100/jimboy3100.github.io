// @ts-check
/* proto-arena.js: the packet rate (countPps), the compressed world update (handleSubmessage, opcode
 * 255) and the protobuf (102) arena responses: safe area, arena phase and game over. Moved unchanged
 * from world/packet-dispatcher.js (ARCH-A5); loaded just after proto-skins.js.
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /* #233: the world-update arrival gaps of one connection, for its own signal bars (application
         * _lmMbSignalBars): P1 in countPps below, every Spect (a Multibox unit, a Full Map tile) when its
         * update is applied (spect.js updateCells), on the performance.now() clock. A fixed ring of the
         * last 64 gaps, made once per connection; a new socket starts it again. Per update one
         * subtraction and one store, nothing allocated (LM-R01); the average and jitter are worked out
         * only when read (_lmWuGapStats). */
        _lmWuGapStep(c: LmWuGapOwner, at: number): void {
            var g = c._lmWuGap;
            if (!g) g = c._lmWuGap = { gaps: new Float64Array(64), i: 0, n: 0, last: 0, sock: null };
            if (g.sock !== c.socket) { g.sock = c.socket; g.i = 0; g.n = 0; g.last = 0; }
            if (g.last > 0 && at >= g.last) {
                g.gaps[g.i] = at - g.last;
                g.i = (g.i + 1) % g.gaps.length;
                if (g.n < g.gaps.length) g.n++;
            }
            g.last = at;
        },
        /* null: no update yet on this connection's present socket. n: the gaps measured (0 after its first
         * update: avg and jitter are then 0, unknown, and only age counts); avg: the mean gap (ms); jitter:
         * the mean distance of a gap from it (ms); age: since the last update (ms, at now), measured from
         * the first update on, so a connection that stalls after one update is still seen (DLM-R06) */
        _lmWuGapStats(c: LmWuGapOwner, now: number): LmWuGapStats | null {
            var g = c._lmWuGap;
            if (!g || g.sock !== c.socket || !(g.last > 0)) return null;
            var age = Math.max(0, now - g.last);
            if (!g.n) return { n: 0, avg: 0, jitter: 0, age: age };
            var n = g.n, s = 0, d = 0, k;
            for (k = 0; k < n; k++) s += g.gaps[k]!;
            var avg = s / n;
            for (k = 0; k < n; k++) d += Math.abs(g.gaps[k]! - avg);
            return { n: n, avg: avg, jitter: d / n, age: age };
        },
        /** window.agarioLEVEL of the raw account response (packet-dispatcher.js), through its owner lmIdentitySet (agar-identity.js, STATE-9b). */
        _lmSetAgarioLevel(level: number) {
            window.lmIdentitySet({ agarioLEVEL: level }, 'raw-102');
        },
        countPps() {
            const Time = Date.now();
            if (!this.ppsLastRequest) {
                this.ppsLastRequest = Time;
            }
            if (Time - this.ppsLastRequest >= 1000) {
                this.pps = this.totalPackets;
                this.totalPackets = 0;
                this.ppsLastRequest = Time;
            }
            this.totalPackets++;
            /* P1's own arrival gaps (#233 signal bars) */
            this._lmWuGapStep(this, performance.now());
        },
        /** @param {DataView | LmPacketBuffer} message */
        handleSubmessage(message: DataView | LmPacketBuffer) {
            var e = 0;

            var _dmFz = window.clientProfiler && window.clientProfiler.freeze, _dmTok = 0, _dmFail = false;
            try { if (_dmFz && (_dmFz.diagnosticOnly || _dmFz.on) && _dmFz.enterScope) _dmTok = _dmFz.enterScope(39, 0); } catch (eScopeD) { }
            try {
                message =
                    this.decompressMessage(/** @type {DataView} */ ((message) as DataView));
            } catch (error) {
                _dmFail = true;
                console.warn(
                    "[LM] Rejected invalid compressed packet:",
                    error
                );
                /* not a valid packet (lastValidPacket stays) */
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
            } finally {
                try { if (_dmFz && _dmFz.leaveScope) _dmFz.leaveScope(_dmTok, _dmFail); } catch (eScopeDEnd) { }
            }

            if (!message || message.length < 1) {
                console.warn(
                    "[LM] Rejected empty decompressed packet"
                );
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
            }

            var innerOpcode = message.readUInt8(e++);
            this._lmLastRxSubOp = innerOpcode;
            /* AP-23: protocol inventory of the inner opcodes (off: this one check) */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length); } catch (eA) { } }
            switch (innerOpcode) {
                case 16:
                    /* Same as uncompressed opcode 16: agar.io sends most cell updates
                     * here, so the dead main client's viewport must be dropped too. */
                    var wuSock = this.socket, wuSeq = this._connectSeq;
                    var _lmMbHeldZ = !!(window.mainPlayerDeadMbActive && this._lmKeepMainSuppressed());
                    if (this.socket !== wuSock || this._connectSeq !== wuSeq) break;
                    if (_lmMbHeldZ || this._spawnTransitGate) {
                        if (!this._lmCellIdentityScan(message, e)) {
                            this._lmWuIncomplete('compressed opcode 16');
                            break;
                        }
                        if (this.socket === wuSock && this._connectSeq === wuSeq && this._lmND) this._lmWuRx();
                        break;
                    }
                    var _tPkt = performance.now();
                    var _wuFz = window.clientProfiler && window.clientProfiler.freeze, _wuTok = 0, _wuFail = false;
                    try { if (_wuFz && (_wuFz.diagnosticOnly || _wuFz.on) && _wuFz.enterScope) _wuTok = _wuFz.enterScope(1, 0); } catch (eScope) { }
                    var accepted = false;
                    try {
                        accepted = this.updateCells(message, e);
                    } catch (eUpd) {
                        _wuFail = true;
                        throw eUpd;
                    } finally {
                        try { if (_wuFz && _wuFz.leaveScope) _wuFz.leaveScope(_wuTok, _wuFail); } catch (eScopeEnd) { }
                    }
                    /* #146 RA-01-03 / RA-04-02: a superseded or aborted update returned without committing. */
                    if (!accepted) {
                        if (this.socket === wuSock && this._connectSeq === wuSeq && this._lmAbortPkt) this._lmAbortPkt();
                        break;
                    }
                    if (this.socket !== wuSock || this._connectSeq !== wuSeq) break;
                    if (this._lmND) this._lmWuRx();
                    this.countPps();
                    try { if (window.clientProfiler) window.clientProfiler.recordPacket(performance.now() - _tPkt); } catch (e) { }
                    /* the main role's world update in the role timing (profiler.js clientProfiler.net) */
                    if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.apply(this, _tPkt); } catch (e) { } }
                    break;
                case 64:
                    /* a cut-short or invalid border is rejected whole instead of half-stored (#146 RA-04-03) */
                    if (message.length < e + 32 ||
                        !this._lmOnServerBorder(message.readDoubleLE(e), message.readDoubleLE(e + 8), message.readDoubleLE(e + 16), message.readDoubleLE(e + 24), 'compressed')) {
                        if (this._lmRejectPkt) this._lmRejectPkt();
                        break;
                    }
                    break;
                default:
                    if (this._lmIgnorePkt) this._lmIgnorePkt();
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Unknown sub opcode:', message.readUInt8(0));
            }
        },
        /* #80 C4: Battle Royale current safe area (unpackageMessage case 66) */
        _lmProtoSafeArea(saMsg) {
            /* Battle Royale current safe area. The original client's type is 66 (there is
             * no type 24, so the old case never ran) and the circle is nested:
             * area.center.x / .y and area.radius. Kept as data only: whether web servers
             * send it and in which coordinates is not verified, so nothing draws it; the BR
             * ring of opcode 178 is the one drawn. */
            try {
                var saArea = saMsg && saMsg.area, saCenter = saArea && saArea.center;
                /* AP-13: protobufjs reads a field that is not on the wire from the prototype
                 * (0); a decoded one is an own property, a sent 0 too. The original client
                 * writes x, y and radius always (protohx writeToBuffer): a missing one is a
                 * broken message, not a centre or radius of 0. */
                var saOwn = Object.prototype.hasOwnProperty;
                if (saArea && saCenter && saOwn.call(saCenter, 'x') && saOwn.call(saCenter, 'y') && saOwn.call(saArea, 'radius') &&
                    typeof saCenter.x === 'number' && Number.isFinite(saCenter.x) && typeof saCenter.y === 'number' && Number.isFinite(saCenter.y) &&
                    typeof saArea.radius === 'number' && Number.isFinite(saArea.radius) && saArea.radius >= 0) {
                    this._lmNativeSafeArea = { seq: this._connectSeq || 0, at: performance.now(),
                        x: saCenter.x, y: saCenter.y, radius: saArea.radius };
                }
            } catch (saErr) {
                console.warn("[LM] Error parsing Battle Royale safe area:", saErr);
            }
        },
        /* #80 C4: Battle Royale arena phase (unpackageMessage case 68) */
        _lmProtoArenaPhase(brp) {
            // Battle Royale arena phase update
            /* AP-13: phaseId is the original client's Phase_id_enum (agario/mc/agario.js):
             * 1 waiting, 2 starting, 3 initial, 4 countdown, 5 shrink. The existing banner
             * (visual-config.js) presents these phases; the main connection only. */
            try {
                if (this === window.legendmod) {
                    /* #311: an absent phase must clear the existing banner as well as state. */
                    var phase = brp || null;
                    LM.battleRoyalePhase = phase;
                    LM._lmBrPhaseSeq = LM._connectSeq || 0;
                    console.log("[LM] Battle Royale Arena Phase updated:", phase);
                    this._lmUiDocEvent('battleRoyalePhaseUpdate', phase);
                    if (window.lmSpecMode === 'full' && LM.gameMode === ':battleroyale' && typeof LM._lmSpecReconcile === 'function') {
                        LM._lmSpecReconcile();
                    }
                }
            } catch (brpErr) {
                console.warn("[LM] Error parsing Battle Royale arena phase:", brpErr);
            }
        },
        /* #266 FX-MB-12: the one cancel of the Expanding Land game-over card put off until the death cinematic's
         * UI lock ends (one per death): its timer and its stats (window._elGameOverStatsTimer and
         * _elPendingGameSessionStats stay its public view). A new life calls it (the P1 spawn, app-life-events;
         * a unit's first own cell, spect/unit-own), and so do a new card and the put-off card when it runs. The
         * console switch window._forceGameOverStats is not touched: the death that uses it consumes it. */
        _lmElGameOverCancel(): void {
            if (window._elGameOverStatsTimer != null) clearTimeout(window._elGameOverStatsTimer);
            window._elGameOverStatsTimer = null;
            window._elPendingGameSessionStats = null;
        },
        /* #80 C4: game over, unchanged order of its state, timers and events (unpackageMessage case 62) */
        _lmProtoGameOver(u, fromPrevLife, accountOk) {
            /*
             * GAME OVER authoritative source for stats, level,
             * challenges and Expanding Land death notification.
             */


            if (!u) {
                console.warn(
                    '[LM GAMEOVER] Opcode 62 contained no gameOverField.'
                );

                return;
            }

            /* Expanding Land killer info (lmKiller, sent only after our opcode 240 caps):
             * the server's "Eaten by" for the Game Over card. Skipped when my own multibox
             * unit ate my cell just before (the server sees that unit as another player). */
            if (!fromPrevLife && u.lmKiller && !(Date.now() - (this._lmKillerMultiAt || 0) < 3000)) {
                var beforeKiller = this._lmKiller;
                var killerAt = Date.now(), killerSeq = this._connectSeq || 0, killerLife = this._lmLife || 0;
                var killerNick = String(u.lmKiller.nick || ''), killerVirus = !!u.lmKiller.virus;
                /* field 5 (newer servers): the eating cell's id, for "Watch killer" */
                var killerId = (Number(u.lmKiller.cellId) >>> 0) || undefined;
                // Keep the record object held by the open card, the witnessed
                // incarnation and the original expiry for a repeated report.
                var sameKiller = beforeKiller && beforeKiller.seq === killerSeq && beforeKiller.life === killerLife &&
                    beforeKiller.cellId === killerId && beforeKiller.nick === killerNick && beforeKiller.virus === killerVirus &&
                    killerAt >= beforeKiller.at;
                if (sameKiller && beforeKiller &&
                    (beforeKiller.server || (killerId && beforeKiller.finalEat && beforeKiller.cellRef && killerAt - beforeKiller.at < 3000))) {
                    beforeKiller.server = true;
                    beforeKiller.mass = Number(u.lmKiller.mass) || 0;
                    beforeKiller.bot = !!u.lmKiller.bot;
                } else {
                    // A current same-id/name lookup cannot prove an incarnation.
                    this._lmKiller = { nick: killerNick, mass: Number(u.lmKiller.mass) || 0, virus: killerVirus,
                        bot: !!u.lmKiller.bot, server: true, at: killerAt, seq: killerSeq, life: killerLife, cellId: killerId };
                }
            }


            /*
             * EXPANDING LAND START FX IMMEDIATELY
             *
             * Game Over may beat the final opcode-16 remove packet.
             *
             * Start from the last live snapshot now.
             *
             * The post-remove trigger may call the same function
             * later, but duplicate calls are ignored.
             */
            if (
                !fromPrevLife &&
                _isExpandingLandClient(
                    this
                )
            ) {
                _rememberExpandingLandPlayerVisual(
                    this
                );


                _startExpandingLandDeathVisual(
                    this,
                    'gameOverField case 62'
                );
            }


            /* Only apply persistent account mutations (stats, XP, level, challenges, products, potions)
             * when the account context at receipt still matches the active account (LM-B27). */
            this._lmGoPotion = '';
            if (accountOk !== false) {
                /* Only a game over that carries userStats replaces them (official setUserStats);
                 * an empty one used to reset the stats panel to zeros. */
                if (u.userStats) {
                    if (this.user) this.user['stats'] = u.userStats;
                    this.displayStats(
                        u.userStats
                    );
                }

                var challengeFinalLevel = null;

                /* Extract finalLevel from gameSessionStats if available */
                if (u.gameSessionStats && u.gameSessionStats.finalLevel !== undefined && u.gameSessionStats.finalLevel !== null) {
                    var sessionFinalLevel = Number(u.gameSessionStats.finalLevel);
                    if (Number.isFinite(sessionFinalLevel)) challengeFinalLevel = sessionFinalLevel;
                }

                if (u.xpLevelUpdates && u.xpLevelUpdates.length) {
                    /* The official client applies every update and keeps the last one. */
                    var iXp = u.xpLevelUpdates[u.xpLevelUpdates.length - 1];
                    var gLevel = Number(iXp.finalLevel) || 1;
                    var gXp = Number(iXp.finalXpForLevel) || 0;
                    challengeFinalLevel = gLevel;

                    var gcEntry = window.getAgarXpEntry ? window.getAgarXpEntry(gLevel) : null;
                    var gNextXp = (gcEntry && gcEntry['xpToNextLevel'] > 0)
                        ? gcEntry['xpToNextLevel'] : this.agarExp(gLevel);
                    var exp = gLevel >= 150 ? 100 : ~~(gXp * 100 / gNextXp);

                    if (this.user) {
                        this.user.level = gLevel;
                        this.user.xp = gXp;
                        this.user.nextLevelXp = gNextXp;
                    }
                    /* updateOfficialXpPanel reads these; without them the XP text kept the pre-game values. */
                    window.lmIdentitySet({ agarioLEVEL: gLevel, agarioXP: gXp, agarioNextXP: gNextXp }, 'game-over');
                    window.updateOfficialXpPanel(gLevel, exp);
                }

                /* ═══ CHALLENGES ═══ */
                /* Cache for lazy modal evaluation */
                if (!fromPrevLife) window._lmLastGameOverField = u;
                try {
                    if (typeof window.evaluateAgarChallenges === 'function') {
                        window.evaluateAgarChallenges(
                            u.gameSessionStats || {},
                            { gameEnded: true, finalLevel: challengeFinalLevel }
                        );
                    }
                } catch (challengeEvaluationError) {
                    console.error('[LM CHALLENGES] Game-over evaluation failed:', challengeEvaluationError);
                }

                this.updateProducts(u.productUpdates);
                if (u.potionInfo && u.potionInfo.newUserPotion) {
                    this.newPotion(u.potionInfo.newUserPotion);
                }
                /* #322: the game over card's potion line (official: won a potion, or every slot is full) */
                this._lmGoPotion = u.potionInfo && u.potionInfo.newUserPotion ? 'won' : u.potionInfo && u.potionInfo.wouldHaveWonPotion ? 'full' : '';
            }

            /*
             * ========================================================
             * GAME-OVER SESSION STATS
             * ========================================================
             *
             * Normal servers:
             *      show immediately, exactly as before.
             *
             * Expanding Land:
             *      if the death cinematic is active, keep the
             *      authoritative protobuf stats and show them
             *      automatically when the cinematic lock expires.
             *
             * IMPORTANT:
             *
             * Do NOT depend on updateCells() reaching a second
             * callback to display these stats.
             *
             * case 62 is the authoritative owner of
             * gameSessionStats, therefore it also owns the
             * guaranteed delayed presentation.
             */
            if (
                !fromPrevLife &&
                u.gameSessionStats &&
                typeof this._lmEmitGameStats === 'function'
            ) {
                /* #186 R09: emit gameStats immediately on authoritative receipt, independent of partial/EL modal gating or early play=true timing. */
                this._lmEmitGameStats(u.gameSessionStats);
            }
            if (
                !fromPrevLife &&
                (
                    defaultmapsettings
                        .gameOverStats ||
                    window
                        ._forceGameOverStats
                ) &&
                u.gameSessionStats
            ) {
                var _gameOverStatsData =
                    u.gameSessionStats;


                var _gameOverStatsForced =
                    !!window
                        ._forceGameOverStats;
                /* the console switch, consumed here by the death that uses it (the queued Expanding Land
                 * card keeps its own copy): a leftover flag showed the card on a later death with the
                 * setting off */
                window._forceGameOverStats = false;

                /* A partial Multibox death must never queue the session-ending card, while still emitting gameStats (#186 MB-R03). */
                var _lmPartialScope = (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') ||
                    (typeof legendmod !== 'undefined' && legendmod && legendmod._lmPartialDeathLife !== undefined && legendmod._lmPartialDeathLife === (+legendmod._lmLife || 0));
                if (_lmPartialScope) {
                    if (typeof this._lmEmitGameStats !== 'function' && (!legendmod || !legendmod.play)) this.showSessionStats(_gameOverStatsData);
                    return;
                }

                var _isElGameOver =
                    typeof legendmod !==
                        'undefined' &&
                    legendmod &&
                    _isExpandingLandClient(
                        legendmod
                    );


                var _elStatsLockUntil =
                    Number(
                        window
                            ._elDeathUiLockedUntil
                    ) || 0;


                /*
                 * Normal servers or Expanding Land after the
                 * cinematic lock has already finished.
                 */
                if (
                    !_isElGameOver ||
                    _elStatsLockUntil <=
                        Date.now()
                ) {
                    if (
                        typeof legendmod === 'undefined' ||
                        !legendmod ||
                        !legendmod.play
                    ) {
                        /* #311: only the current official Battle Royale packet can supply its reason.
                         * Never use cached game-over data, a generic disconnect or a nickname. */
                        var brReason = this === window.legendmod && this.serverType === 'agario' &&
                            !this.isLegendWorld && this.gameMode === ':battleroyale' && !window._lmReplayQuiet &&
                            Object.prototype.hasOwnProperty.call(u, 'gameType') && u.gameType === 6 &&
                            Object.prototype.hasOwnProperty.call(u, 'reason') && typeof u.reason === 'number' &&
                            Number.isInteger(u.reason) && u.reason >= 1 && u.reason <= 6 ? u.reason : undefined;
                        this.showSessionStats(
                            _gameOverStatsData, brReason
                        );
                    }
                    /* an earlier death's put-off card is over */
                    this._lmElGameOverCancel();
                }

                /*
                 * Expanding Land cinematic still running.
                 */
                else {
                    /* only one put-off card may exist for one death */
                    this._lmElGameOverCancel();
                    window
                        ._elPendingGameSessionStats =
                        _gameOverStatsData;


                    /*
                     * Wait until AFTER the death cinematic/UI
                     * lock expires.
                     *
                     * Add 40 ms so the ordinary death menu has
                     * one frame to finish its own DOM changes.
                     */
                    var _elStatsDelay =
                        Math.max(
                            0,
                            _elStatsLockUntil -
                            Date.now()
                        ) +
                        40;


                    var conn = this;
                    var seq = conn._connectSeq, sock = conn.socket, life = conn._lmLife;
                    var data = _gameOverStatsData, forced = _gameOverStatsForced;
                    var owns = function () {
                        return window.legendmod === conn &&
                            conn._connectSeq === seq && conn.socket === sock && conn._lmLife === life;
                    };
                    var timer = setTimeout(function () {
                        if (!owns() || window._elGameOverStatsTimer !== timer ||
                            window._elPendingGameSessionStats !== data) return;

                        conn._lmElGameOverCancel();

                        var _lmDelayedPartial = (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') ||
                            (conn._lmPartialDeathLife !== undefined && conn._lmPartialDeathLife === (+conn._lmLife || 0));
                        if (conn.play || _lmDelayedPartial || (!defaultmapsettings.gameOverStats && !forced)) {
                            if (typeof conn._lmEmitGameStats !== 'function' && !conn.play && _lmDelayedPartial) conn.showSessionStats(data);
                            return;
                        }
                        /* the effective auto-respawn policy (#270 RESP-03), as the card's own (showSessionStats) */
                        /* #276 A4-HUD-08: not when its Play found no button (_lmAutoRespRefused): the death menu comes */
                        var _lmAutoDue = window.application && typeof window.application._lmAutoRespawnDue === 'function' ? window.application._lmAutoRespawnDue() && !window.application._lmAutoRespRefused : !!defaultmapsettings.autoResp;
                        if (!_lmAutoDue && (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue())) {
                            if (!owns()) return;
                            /* the death screen: the menu owner (#266 FX-UI-01) */
                            if (window.application) window.application.showMenu(0, 'death');
                        }
                        if (!owns()) return;
                        conn.showSessionStats(data);
                        console.log('[EL GAMEOVER] Session stats shown after death cinematic');
                    }, _elStatsDelay);
                    window._elGameOverStatsTimer = timer;


                    console.log(
                        '[EL GAMEOVER] Session stats queued for after death cinematic'
                    );
                }
            }
        }
    });
    window._lmCore_proto_arena = true;
})();
