// @ts-check
/* proto-arena.js: the packet rate (countPps), the compressed world update (handleSubmessage, opcode
 * 255) and the protobuf (102) arena responses: safe area, arena phase and game over. Moved unchanged
 * from world/packet-dispatcher.js (ARCH-A5); loaded just after proto-skins.js.
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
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
        },
        /** @param {DataView | LmPacketBuffer} message */
        handleSubmessage(message: DataView | LmPacketBuffer) {
            var e = 0;

            try {
                message =
                    this.decompressMessage(/** @type {DataView} */ ((message) as DataView));
            } catch (error) {
                console.warn(
                    "[LM] Rejected invalid compressed packet:",
                    error
                );
                /* not a valid packet (lastValidPacket stays) */
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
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
            /* AP-23: protocol inventory of the inner opcodes (off: this one check) */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length);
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
                    var wuBad = this._lmWuBadN, pktBad = this._lmBadPktN || 0, pktIgn = this._lmIgnPktN || 0;
                    var _tPkt = performance.now();
                    var accepted = this.updateCells(message, e);
                    /* #146 RA-01-03: a superseded update returned without committing. */
                    if (this.socket !== wuSock || this._connectSeq !== wuSeq) break;
                    if (!accepted) {
                        if (this._lmWuBadN === wuBad && (this._lmBadPktN || 0) === pktBad && (this._lmIgnPktN || 0) === pktIgn && this._lmIgnorePkt) this._lmIgnorePkt();
                        break;
                    }
                    if (this._lmND) this._lmWuRx();
                    this.countPps();
                    if (window.clientProfiler) window.clientProfiler.recordPacket(performance.now() - _tPkt);
                    /* the main role's world update in the role timing (profiler.js clientProfiler.net) */
                    if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.apply(this, _tPkt);
                    break;
                case 64:
                    /* a cut-short border is dropped whole instead of half-stored */
                    if (message.length < e + 32 || this._lmOnServerBorder(message.readDoubleLE(e), message.readDoubleLE(e + 8), message.readDoubleLE(e + 16), message.readDoubleLE(e + 24), 'compressed') === false) {
                        if (this._lmRejectPkt) this._lmRejectPkt();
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
             * send it and in which coordinates is not verified, so LM.safeAreaRing (the
             * minimap ring) stays fed by nothing, as before; the BR ring of opcode 178 is
             * the one drawn. */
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
             * 1 waiting, 2 starting, 3 initial, 4 countdown, 5 shrink. The banner
             * (visual-config.js) shows "shrinking" for 5 only; the main connection only. */
            try {
                if (brp && this === window.legendmod) {
                    LM.battleRoyalePhase = brp;
                    console.log("[LM] Battle Royale Arena Phase updated:", brp);
                    this._lmUiDocEvent('battleRoyalePhaseUpdate', brp);
                }
            } catch (brpErr) {
                console.warn("[LM] Error parsing Battle Royale arena phase:", brpErr);
            }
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
                this._lmKiller = { nick: String(u.lmKiller.nick || ''), mass: Number(u.lmKiller.mass) || 0, virus: !!u.lmKiller.virus, bot: !!u.lmKiller.bot, server: true, at: Date.now() };
                /* field 5 (newer servers): the eating cell's id, for "Watch killer" */
                if (u.lmKiller.cellId) this._lmKiller.cellId = Number(u.lmKiller.cellId) >>> 0;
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
            if (accountOk !== false) {
                /* Only a game over that carries userStats replaces them (official setUserStats);
                 * an empty one used to reset the stats panel to zeros. */
                if (u.userStats) {
                    if (this.user) this.user.stats = u.userStats;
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
                    var gNextXp = (gcEntry && gcEntry.xpToNextLevel > 0)
                        ? gcEntry.xpToNextLevel : this.agarExp(gLevel);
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
                /* consumed here (the queued Expanding Land path keeps its own copy):
                 * a leftover flag showed the card on a later death with the setting off */
                window._forceGameOverStats = false;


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
                        this.showSessionStats(
                            _gameOverStatsData
                        );
                    }


                    window
                        ._forceGameOverStats =
                        false;


                    window
                        ._elPendingGameSessionStats =
                        null;


                    window
                        ._elPendingGameSessionStatsForced =
                        false;
                }

                /*
                 * Expanding Land cinematic still running.
                 */
                else {
                    window
                        ._elPendingGameSessionStats =
                        _gameOverStatsData;


                    window
                        ._elPendingGameSessionStatsForced =
                        _gameOverStatsForced;


                    /*
                     * Only one delayed game-stats callback may
                     * exist for one death.
                     */
                    if (
                        window
                            ._elGameOverStatsTimer
                    ) {
                        clearTimeout(
                            window
                                ._elGameOverStatsTimer
                        );


                        window
                            ._elGameOverStatsTimer =
                            null;
                    }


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


                    window
                        ._elGameOverStatsTimer =
                        setTimeout(
                            function () {
                                window
                                    ._elGameOverStatsTimer =
                                    null;


                                var _pendingStats =
                                    window
                                        ._elPendingGameSessionStats;


                                var _pendingForced =
                                    !!window
                                        ._elPendingGameSessionStatsForced;


                                if (
                                    !_pendingStats
                                ) {
                                    return;
                                }


                                /*
                                 * A new life invalidates the previous
                                 * death modal.
                                 */
                                if (
                                    typeof legendmod !==
                                        'undefined' &&
                                    legendmod &&
                                    legendmod.play
                                ) {
                                    window
                                        ._elPendingGameSessionStats =
                                        null;


                                    window
                                        ._elPendingGameSessionStatsForced =
                                        false;


                                    return;
                                }


                                /*
                                 * Respect the setting at DISPLAY
                                 * time too.
                                 */
                                if (
                                    !defaultmapsettings
                                        .gameOverStats &&
                                    !_pendingForced
                                ) {
                                    window
                                        ._elPendingGameSessionStats =
                                        null;


                                    window
                                        ._elPendingGameSessionStatsForced =
                                        false;


                                    window
                                        ._forceGameOverStats =
                                        false;


                                    return;
                                }


                                /*
                                 * Consume before showing so another
                                 * death-finalization path cannot show
                                 * the same stats twice.
                                 */
                                window
                                    ._elPendingGameSessionStats =
                                    null;


                                window
                                    ._elPendingGameSessionStatsForced =
                                    false;


                                window
                                    ._forceGameOverStats =
                                    false;


                                /*
                                 * The cinematic is finished.
                                 *
                                 * The menu only where the death screen
                                 * (own-cell-lifecycle.js) opens it too: not
                                 * with Auto respawn on (its spawn is on the
                                 * way) and not while a multibox unit of ours
                                 * still plays (lmMbDeathMenuDue). The card
                                 * itself is on the page body either way.
                                 */
                                if (!defaultmapsettings.autoResp && (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue())) {
                                    $('#overlays')
                                        .stop(
                                            true,
                                            true
                                        )
                                        .show();


                                    $('#main-panel')
                                        .stop(
                                            true,
                                            true
                                        )
                                        .show();
                                }


                                legendmod
                                    .showSessionStats(
                                        _pendingStats
                                    );


                                console.log(
                                    '[EL GAMEOVER] Session stats shown after death cinematic'
                                );
                            },
                            _elStatsDelay
                        );


                    console.log(
                        '[EL GAMEOVER] Session stats queued for after death cinematic'
                    );
                }
            }
        }
    });
    window._lmCore_proto_arena = true;
})();
