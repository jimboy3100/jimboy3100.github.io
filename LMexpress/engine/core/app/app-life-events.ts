// @ts-check
/* app-life-events.js — The main player's life events: spawn and death (onPlayerSpawn, onPlayerDeath)
 * and the input a life ends (held feed, macro, line split, scan trick: _lmLifeInputEnd, _lmFocusInputEnd).
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 A9: menu state and user actions
 * apart); loaded right after it, so the application object keeps its member order.
 */
(function () {
    var drawRender = window.drawRender;
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* #253 ROOT-A02-10 / ROOT-A01-03, #266 FX-BOOT-10: P1's life state and its one writer. One lmStateCell
         * 'p1.life' ('lobby' before a life and after one left without a death, 'alive', 'dead') and the life's
         * start, _lmLifeStartAt (its public field: the time alive, the mass history, and the life the spawn event,
         * the recorder and the multibox HUD were sent for). Steps: 'spawn' (onPlayerSpawn: a life without a start
         * yet starts its clock now, a second spawn report of the same life keeps it; true: a new start), 'death'
         * (onPlayerDeath) and 'end' (a life left without a death: flushData, _lmP1LifeEnd). Each end clears the
         * start at once: the 1 s check that cleared it whenever P1 did not play (core-init.ts) is gone. Without
         * lmStateCell (a test that loads this file alone) the state is a plain field. */
        _lmP1LifeTo(next: LmP1LifeState, step: LmP1LifeStep): boolean {
            var cell = this._lmP1LifeCell;
            if (cell === undefined) {
                cell = this._lmP1LifeCell = typeof window.lmStateCell === 'function' ? window.lmStateCell<LmP1LifeState>('p1.life', 'lobby', {
                    table: [['*', 'spawn', 'alive'], ['*', 'death', 'dead'], ['*', 'end', 'lobby']]
                }) : null;
            }
            if (cell) cell.set(next, step);
            else this._lmP1LifeSt = next;
            if (next !== 'alive') {
                this._lmLifeStartAt = 0;
                return false;
            }
            if (this._lmLifeStartAt) return false;
            this._lmLifeStartAt = Date.now();
            this._lmMassHist = []; this._lmMassStride = 1; this._lmMassAcc = 0; this._lmMassAccN = 0;
            return true;
        },
        _lmP1Life(): LmP1LifeState {
            return this._lmP1LifeCell ? this._lmP1LifeCell.get() : (this._lmP1LifeSt || 'lobby');
        },
        /* the main connection's flush ended P1's life without a death (a server change, a lost connection, the
         * practice arena: world-session.ts flushCellsData): the life ends, and with it its spawn in progress
         * (spawn entry and colour retries) and the auto-respawn's menu timer */
        _lmP1LifeEnd() {
            this._lmSpawnEntryOwner = null;
            this._lmSpawnTries = 0;
            this._lmP1LifeTo('lobby', 'end');
            if (typeof this._lmMenuCancelPending === 'function') this._lmMenuCancelPending();
        },
        onPlayerSpawn() {
            /* a spawn Replay Studio handles again to rebuild (lmReplayChatCut): the playing state
             * only, no spawn handling, effects, events or retries */
            if (window._lmReplayQuiet) { ogario.play = true; return; }
            var app = this;
            var spawnConn = window.legendmod;
            if (!spawnConn) return;
            var spawnSeq = spawnConn._connectSeq, spawnSock = spawnConn.socket;
            var spawnLife = spawnConn._lmLife, spawnGen = app._lmSpawnGen || 0;
            var previous = app._lmSpawnEntryOwner;
            if (previous && previous.conn === spawnConn && previous.seq === spawnSeq &&
                previous.sock === spawnSock && previous.life === spawnLife &&
                previous.deathGen === spawnGen) return;

            var owner = {
                conn: spawnConn, seq: spawnSeq, sock: spawnSock,
                life: spawnLife, deathGen: spawnGen
            };
            app._lmSpawnEntryOwner = owner;
            ogario.play = true;
            app._lmSpawnTries = 0;
            var sameSpawnOwner = function () {
                return app._lmSpawnEntryOwner === owner &&
                    window.legendmod === spawnConn && spawnConn._connectSeq === spawnSeq &&
                    spawnConn.socket === spawnSock && spawnConn._lmLife === spawnLife &&
                    (app._lmSpawnGen || 0) === spawnGen && !!ogario.play;
            };
            /* a new life (_lmLife counted by the spawn): its death is handled however soon it comes
             * (onPlayerDeath merges only the reports of the same life's death) */
            if (window.legendmod) legendmod._lmKiller = null;
            if (window.legendmod) { legendmod._lmSpecLb = null; legendmod._lmSpecCell = null; }
            this._lmP1LifeTo('alive', 'spawn');
            /* the previous life's time alive is over: this one counts from its first own cell */
            if (spawnConn._lmAliveEnd) lmTimeAlive(spawnConn, -1);
            if (!sameSpawnOwner()) return;
            if (window._lmRecLive) {
                app._lmRecSpawnLife = app._lmLifeStartAt || 0;
                window._lmRecEv('s', 0);
            }
            if (!sameSpawnOwner()) return;
            if (typeof app._lmQuickNotifySpawn === 'function') app._lmQuickNotifySpawn(spawnConn);
            if (!sameSpawnOwner()) return;

            var go = spawnConn._lmGameOverCard;
            if (go) go.onSpawn();
            if (!sameSpawnOwner()) return;


            /*
             * NEW EXPANDING LAND LIFE
             *
             * Never carry the previous death's visual, modal or UI lock
             * into the next spawn.
             */
            if (
                typeof legendmod !==
                    'undefined' &&
                legendmod &&
                _isExpandingLandClient(
                    legendmod
                )
            ) {
                /* the death cinematic, its screen shake, overlay frame and UI lock: their one owner
                 * (render-pixi-deathfx.js, #266 FX-RENDER-27) */
                if (typeof window.lmClearElDeathEffects === 'function') window.lmClearElDeathEffects();


                window
                    ._elPendingGameSessionStats =
                    null;


                window
                    ._elPendingGameSessionStatsForced =
                    false;


                /*
                 * A new life invalidates any Game Stats callback
                 * belonging to the previous death.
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


                if (
                    window.drawRender &&
                    window.drawRender
                        .overlayCanvas
                ) {
                    window
                        .drawRender
                        .overlayCanvas
                        .style
                        .display =
                        'none';
                }
            }


            if (!sameSpawnOwner()) return;
            var _drSpawn = (typeof drawRender !== 'undefined' && drawRender) || (typeof window !== 'undefined' && window.drawRender);
            if (_drSpawn && typeof _drSpawn._lmOnMainSpawnAck === 'function') {
                _drSpawn._lmOnMainSpawnAck(spawnConn, app);
            }
            if (!sameSpawnOwner()) return;
            if (window.legendmod) {
                window.legendmod._lmPartialDeathLife = undefined;
                window.legendmod._lmGameStatsSeen = null;
            }
            if (typeof window.lmClearElDeathEffects === 'function') window.lmClearElDeathEffects();
            if (window.lmMbPlayers) {
                window.lmMbPlayers.setMainHeld(false, 'spawn'); // Re-enable main client cell updates
                if (typeof window.lmMbPlayers.settleP1Focus === 'function') window.lmMbPlayers.settleP1Focus();
            }
            if (this._lmMmView) this._lmMmView.at = 0;
            if (!sameSpawnOwner()) return;

            app.sendPlayerSpawn();
            if (!sameSpawnOwner()) return;
            if (window.LMEvents._has('spawn')) {
                app._lmEvSpawnLife = app._lmLifeStartAt || 0;
                window.LMEvents.emit('spawn', { time: Date.now() });
            }
            if (!sameSpawnOwner()) return;
            /* P1's life for the multibox player events (once per life, LM._lmLife) */
            if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerSpawned', spawnConn);
            if (!sameSpawnOwner()) return;
            LegendModSpawn();
            if (!sameSpawnOwner()) return;

            var colorDone = false;
            function completeWithColor() {
                if (!sameSpawnOwner() || colorDone || !ogario.playerColor) return;
                colorDone = true;
                app._lmSpawnTries = 0;
                if (typeof app.sendPlayerUpdate === 'function') app.sendPlayerUpdate();
                if (!ogarcopythelb.skinURL) app.clearOwnCustomSkin(ogarcopythelb.nick, ogario.playerColor);
                if (!sameSpawnOwner()) return;
                if (!(defaultmapsettings.ownVanillaSkin && (!ogarcopythelb.skinURL || ogarcopythelb.skinURL === ''))) {
                    app.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor, ogarcopythelb.skinURL);
                }
                if (!sameSpawnOwner()) return;

                // Force re-register skins for main player and all multibox profiles on spawn
                setTimeout(function () {
                    if (!sameSpawnOwner()) return;
                    // Main player skin
                    /* MB-R02: only a skin P1's profile still has (as spect.js case 103): a swap in these
                     * 200 ms gave it to another player, often with the same nick, and P1's cells showed
                     * it by their nick until P1 died (_lmRefreshP1ProfileSkin had cleared it) */
                    var _p1Prof = profiles[app.selectedProfile];
                    if (ogarcopythelb.nick && ogarcopythelb.skinURL && (!_p1Prof || _p1Prof.skinURL === ogarcopythelb.skinURL)) {
                        app.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor || '#000000', ogarcopythelb.skinURL);
                        if (!sameSpawnOwner()) return;
                        if (typeof core !== 'undefined' && core && typeof core.registerSkin === 'function') {
                            core.registerSkin(ogarcopythelb.nick, null, ogarcopythelb.skinURL, null);
                        }
                    }
                    // All mbSlots profile skins: the units' (slot 2 on) only by their link, as their
                    // cells carry them; under the profile's nick they replaced the main player's skin.
                    // P1, P2 and the slots Add Player may open (lmMbCapacity) or open now: a slot above
                    // the capacity keeps its profile but plays nobody (a preload, not a participation state)
                    if (!sameSpawnOwner()) return;
                    if (app.mbSlots) {
                        var _msCap = typeof lmMbCapacity === 'function' ? lmMbCapacity() : 2;
                        for (var _ms = 0; _ms < app.mbSlots.length; _ms++) {
                            if (!sameSpawnOwner()) return;
                            if (_ms >= 2 && _ms + 1 > _msCap && !(typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers.get(_ms + 1))) continue;
                            var _prof = profiles[/** @type {ProfileId} a slot without one (null) finds no profile */ ((app.mbSlots[_ms]) as ProfileId)];
                            if (_ms > 0) {
                                if (_prof && _prof.skinURL && typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(_prof.skinURL);
                                continue;
                            }
                            if (_prof && _prof.nick && _prof.skinURL) {
                                app.cacheCustomSkin(_prof.nick, _prof.color || '#000000', _prof.skinURL);
                                if (!sameSpawnOwner()) return;
                                if (typeof core !== 'undefined' && core && typeof core.registerSkin === 'function') {
                                    core.registerSkin(_prof.nick, null, _prof.skinURL, null);
                                }
                            }
                        }
                    }
                }, 200);
            }
            /* Wait only for the first own cell (playerColor) on retry, without repeating spawn entry notifications,
             * follow resets, Game Over timer resets, spawn-effect acknowledgements, or main-held writes (#146 LM-B81). */
            var localTries = 0;
            function waitForPlayerColor() {
                if (!sameSpawnOwner() || colorDone) return;
                if (ogario.playerColor) { completeWithColor(); return; }
                if (localTries >= 50) {
                    app._lmSpawnTries = 0;
                    return;
                }
                app._lmSpawnTries = ++localTries;
                setTimeout(waitForPlayerColor, 100);
            }
            waitForPlayerColor();
        },
        /* late (#232 ARCH-03 D5): Expanding Land's deferred death of the ended life, finalised
         * because a respawn was acknowledged first (own-cell-lifecycle.ts _lmElDeathFlush): its
         * consequences, but no auto-respawn (the player respawns already) */
        onPlayerDeath(late?: boolean) {
            /* Cancels a pending onPlayerSpawn() retry and pending spawn effect from this life. */
            this._lmSpawnGen = (this._lmSpawnGen || 0) + 1;
            this._lmMetaSentKey = null;
            this._lmSpawnEntryOwner = null;
            this._lmSpawnTries = 0;
            var _drDeath = (typeof drawRender !== 'undefined' && drawRender) || (typeof window !== 'undefined' && window.drawRender);
            if (_drDeath && typeof _drDeath._lmClearPendingSpawn === 'function') _drDeath._lmClearPendingSpawn(1);
            /* #232 ARCH-03: one death per life. updateCells (last own cell removed) and the official
             * game-over packet (protobuf 62) both report the same death, at any interval: it is handled
             * once, for the life it ends (the main connection's _lmLife, counted at each spawn). A
             * later report of that life is dropped however late it comes (no 3 s window any more); a
             * new life's death, however soon after its spawn, is always handled. flushData (the life
             * ended without a death: a server change, a replay's world reset) clears the record. */
            var _lmDeathConn = window.legendmod || null, _lmDeathLife = _lmDeathConn ? (+_lmDeathConn._lmLife || 0) : 0;
            var _lmDeathDone = this._lmDeathOf;
            var _lmDeathSeen = !!_lmDeathDone && _lmDeathDone.conn === _lmDeathConn && _lmDeathDone.life === _lmDeathLife;
            this._lmDeathOf = { conn: _lmDeathConn, life: _lmDeathLife };
            /* a death Replay Studio handles again to rebuild (lmReplayChatCut): the playing state
             * only, no death handling, events or respawn. That life's death is skipped over, not
             * pending: a later report of it (the other packet) is not handled either */
            if (window._lmReplayQuiet) {
                ogario.play = false; ogario.playerColor = null; ogario.playerMass = 0; ogario.playerScore = 0;
                this._lmP1LifeTo('dead', 'death');
                return;
            }
            if (_lmDeathSeen) return;
            var _lmNow = Date.now();
            /* this life's time alive: first own cell to none left (the game-over packet can come
             * before the last cell goes; the life ends here then) */
            var _lmAliveMs = lmTimeAlive(window.legendmod, 0, _lmNow);
            //
            pauseVideos();
            /* a practice arena life (LMexpress/modules/practice.js) is not a game: no session stats,
             * personal bests or match history for it. Nor is a death in a replay (Replay Studio
             * handles it again at every seek and every step played backwards) */
            var _lmPracticeLife = !!(window.LMPractice && window.LMPractice.on) || !!window._lmEvReplayOn;
            /* session summary: this life's best mass and time alive */
            if (!_lmPracticeLife) try { _lmSessionStats({ best: ogario.playerScore, ms: _lmAliveMs }); } catch (e) { }
            if (!_lmPracticeLife) {
                try {
                    this._lmNewBest = _lmPersonalBests({ best: ogario.playerScore, ms: _lmAliveMs });
                    this._lmNewBest.at = Date.now();
                    if ((this._lmNewBest.mass || this._lmNewBest.time) && window.LMEvents._has('personalBest')) {
                        window.LMEvents.emit('personalBest', {
                            time: _lmNow, mass: Math.round(+ogario.playerScore || 0), msAlive: _lmAliveMs,
                            massRecord: !!this._lmNewBest.mass, timeRecord: !!this._lmNewBest.time
                        });
                    }
                    if (window.legendmod && typeof legendmod._lmRefreshBestRow === 'function') legendmod._lmRefreshBestRow();
                } catch (e) { }
            }
            /* match history (every life but practice): one record per life (server host only, no tokens) */
            if (!_lmPracticeLife) {
                try {
                    var _lmMhK = lmKillerShown(_lmNow);
                    _lmMatchHistory(/** @type {LmMatchRecord} P1's record has no slot (none shown) */ (({
                        t: _lmNow,
                        mass: Math.round(+ogario.playerScore || 0),
                        ms: Math.min(_lmAliveMs, 6 * 3600 * 1000),
                        /* mass 0: not known (the recap named another player than _lmKiller) */
                        killer: _lmMhK ? { nick: _lmMhK.nick.slice(0, 40), mass: ~~/** @type {number} ~~null is 0: not known */ ((_lmMhK.mass) as number), virus: _lmMhK.virus } : null,
                        server: _lmHostOnly(window.legendmod && legendmod.ws),
                        mode: String(($('#gamemode option:selected').text() || '').trim() || $('#gamemode').val() || '').slice(0, 30)
                    }) as LmMatchRecord));
                    _lmMatchHistoryRefreshOpen();
                } catch (e) { }
            }
            if (window._lmRecLive) window._lmRecEv('d', +ogario.playerScore || 0);
            /* #253 ROOT-A02-02: P1 no longer plays before the death is announced, also when the
             * game-over packet comes before the last own cell goes (as _lmOwnDeathCheck's order),
             * so death / playerDied listeners and their living count see it dead */
            ogario.play = false;
            if (window.LMEvents._has('death')) {
                /* unit 0: the main player; scope 'unit' while a multibox unit still lives (no Game
                 * Over: only the main player was lost), 'all' when nothing of ours lives */
                window.LMEvents.emit('death', {
                    time: _lmNow,
                    mass: Math.round(+ogario.playerScore || 0),
                    msAlive: _lmAliveMs,
                    unit: 0,
                    scope: lmDeathScope(0)
                });
            }
            if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerDied', window.legendmod, 'death', { mass: Math.round(+ogario.playerScore || 0), msAlive: _lmAliveMs, scope: lmDeathScope(0) });
            /* steering a living multibox unit: Pause, permanent feed and the keys go on with it */
            var _lmSteer = +/** @type {number} +null is 0: the main player */ ((window.multiboxPlayerEnabled) as number) ? getActiveSpect(+/** @type {number} */ ((window.multiboxPlayerEnabled) as number)) : null;
            var _lmSteerOn = !!(_lmSteer && lmMbAlive(_lmSteer));
            this._lmP1LifeTo('dead', 'death');
            if (window.lmMbPlayers && typeof window.lmMbPlayers.clearP1Focus === 'function') window.lmMbPlayers.clearP1Focus();
            if (this._lmMmView) this._lmMmView.at = 0;
            ogario.playerColor = null;
            ogario.foodIsHidden = false;
            ogario.playerMass = 0;
            ogario.playerScore = 0;
            ogario.playerSplitCells = 0;
            if (!_lmSteerOn) this._lmLifeInputEnd();
            //this.showMenu(300);
            this.sendPlayerDeath();
            /* where P1 died (its last own centre), not playerX/Y: the camera, between the players
             * with "View on middle of the players" */
            var _lmDp = (typeof lmPlayerPoint === 'function' && lmPlayerPoint(true, false, { x: 0, y: 0, mass: 0 })) || { x: ogario.playerX, y: ogario.playerY };
            this.updateDeathLocations(_lmDp.x, _lmDp.y);
            this.unlockButtons();
            /* the merge timer and the cell timer stop with the life (mergetimer.js, anti.js) */
            if (window._lmHooks) window._lmHooks.emit('lifeEnded', { conn: window.legendmod });

            /* #186 MB-R06: retire follow views bound to P1's ended life immediately on confirmed death. */
            if (typeof legendmod !== 'undefined' && legendmod && typeof legendmod._lmFollowRetire === 'function') {
                legendmod._lmFollowRetire('p1:' + (+legendmod._lmLife || 0));
            }
            /* P1 view eligibility follows its death, not the focus-switch preference. */
            if (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') {
                legendmod._lmPartialDeathLife = +legendmod._lmLife || 0;
                // Flush main client's cells (spectator=0 or undefined) so its dead viewport stops
                /* Its pellets and viruses go too (as the spawn flush in onPlay): left in LM.food /
                 * LM.viruses without an index entry, the server's later remove records could not
                 * find them (ghosts for good) and a pellet sent again was there twice.
                 * The socket stays open and the server still counts the other cells as ours: it
                 * sends them later as plain updates, without colour or name, so what they were
                 * added with is kept in the connection's cell identities (updateCells _lmIdMem,
                 * kept current while dropped by _lmCellIdentityScan). Expanding Land keeps them
                 * anyway; on agar.io (same record format) they start here. */
                /* The world reset's scope 'main-only' (world-session.js) applies that identity keep
                 * rule, keeps the units' cells, pellets, viruses and fading removed cells, and drops
                 * an empty entry (null hole) with the main connection's cells (it threw here and the
                 * switch to the living unit stopped half way). */
                legendmod._lmWorldReset('main-only', 'main death beside a living unit');
                // Flag to suppress main client adding spectator cells
                if (window.lmMbPlayers) window.lmMbPlayers.setMainHeld(true, 'main death, unit lives');
            }

            // Auto-switch to surviving multibox spect if any (only when "Auto-switch focus after death" is on)
            /* also with it off while you already steer a living unit (lmMbSteersLiving: a background
             * death of the main player): that unit keeps the focus and the dead main viewport is
             * flushed the same way, no respawn of the main player behind it (autoResp) */
            if ((defaultmapsettings.mbSwitchAfterDeath || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) && typeof spects !== 'undefined' && spects && spects.length > 0) {
                /* the living unit you control keeps the focus, else the first living unit in slot
                 * order (P2, P3 ...); never a spectator */
                var _lmMbU = typeof lmMbUnits === 'function' ? lmMbUnits() : spects, _lmMbF = getActiveSpect(+/** @type {number} +null is 0: the main player */ ((window.multiboxPlayerEnabled) as number) || 0);
                if (lmMbAlive(_lmMbF)) _lmMbU = [/** @type {LmMbUnit} lmMbAlive: not null */ ((_lmMbF) as LmMbUnit)];
                /* one that can be steered first (lmMbCanSteer); a living one with its orientation not
                 * verified yet only when no other lives, and it takes the focus once its place is
                 * known (lmMbFocusLater): the focus never goes to a unit the camera and the cursor
                 * cannot place */
                else if (typeof lmMbCanSteer === 'function') _lmMbU = _lmMbU.filter(lmMbCanSteer).concat(_lmMbU.filter(function (u) { return !lmMbCanSteer(u); }));
                for (var _i = 0; _i < _lmMbU.length; _i++) {
                    /* a living unit, never a spectator */
                    if (lmMbAlive(_lmMbU[_i])) {
                        /* multiboxPlayerEnabled is the unit number, not index + 1 (units can be spliced) */
                        if (_lmMbU[_i] === _lmMbF || typeof lmMbCanSteer !== 'function' || lmMbCanSteer(_lmMbU[_i])) lmMbPlayers.selectPlayer(_lmMbU[_i], 'death');
                        else lmMbFocusLater(_lmMbU[_i]);
                        console.log('[MB] Main player died, auto-switched to spect ' + window.multiboxPlayerEnabled);

                        if ((typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() :
                            (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.autoResp === true && defaultmapsettings.mbAutoRespawn === true)) &&
                            !window._lmReplayQuiet && !late &&
                            typeof this.autoResp === 'function') {
                            this.autoResp();
                        }

                        return; // don't show menu or autoResp
                    }
                }
            }

            // No surviving spects — solo death handling
            if (!late) this.autoResp();
        },
        /* The life of the player you control ended (the main player's or a multibox unit's,
         * spect.js terminate), or nothing of ours lives any more: Pause (R) and permanent feed end
         * with it and the spectate key handler is set again. Not called while you steer another
         * player that still lives: its Pause, feed and keys go on. Also when that life ends without
         * a death (lost: its socket closed, it was removed, Multibox turned off or the server
         * changed, spect.js terminate / LM._lmMbStop / LM.flushSpecsData): the player the focus
         * moved to does not take them over. A crazy double split's aim lock goes too, and with
         * lost the phone's held Feed follows the lifeInputEnd hook (LMmobile.js feedLost; a death
         * ends it itself, feedDeath; it would have followed the focus to that player). Held keys and buttons stay held: their
         * actions are bound to the player they started on (window.core.act). */
        _lmLifeInputEnd(lost) {
            /* Invalidate the old physical feed presses even before their key/button up. A fresh
             * press in the next life must not be masked by a still-active old feed loop. The
             * phone's intentional same-player continuation is handled by its existing hooks. */
            window._lmFeedInputEpoch = (window._lmFeedInputEpoch || 0) + 1;
            if (!(typeof window._lmMobileFeedHeld === 'function' && window._lmMobileFeedHeld())) {
                this._lmHeldFeedTok = (this._lmHeldFeedTok || 0) + 1;
                this.macroFeedActive = false;
                if (this.macroFeedTimer != null) {
                    clearTimeout(this.macroFeedTimer);
                    this.macroFeedTimer = null;
                }
            }
            /* Pause (R) ends with the life: after a respawn the new cell was still
             * held at the old target, with the pause HUD shown. */
            if (this.pause) this.setPause(false);
            /* Permanent feed (toggle) ends with the life too: it kept ejecting while dead
             * and fed the new cell away right after respawn */
            this._lmPermFeedTok = null; // also cancels a send in progress, before its timer exists
            if (this.feedIntervalPerm != null) {
                clearTimeout(this.feedIntervalPerm);
                this.feedIntervalPerm = null;
            }
            if (window._lmLockBy) {
                window._lmLockBy = null;
                window.lockPosition = false;
            }
            if (window._lmHooks) window._lmHooks.emit('lifeInputEnd', { lost: lost === true });
            resetonkeydown();
        },
        /* The player you control changed (lmSetMbUnit: the switch keys, a roster choice, the switch
         * after a death, a removed unit): what is held ends on the player switched away from and
         * nothing of it goes on with the one switched to. As at the end of a life (Pause, permanent
         * feed, the crazy split's aim lock, the phone's held Feed), and the held macro feed and bot
         * feed loops, dance, Limit position, Scan Trick and a running line split. The keys, mouse
         * and pad buttons and the finger stay held (keyBlind, holdActive): that gives no new press,
         * so the action starts on the new player only when pressed again. Split macros and other
         * bound actions are refused by window.core.act / _lmMacroSame (focus). */
        _lmFocusInputEnd() {
            this._lmLifeInputEnd(true);
            if (this.macroFeedActive) {
                this.macroFeedActive = false;
                if (this.macroFeedTimer != null) {
                    clearTimeout(this.macroFeedTimer);
                    this.macroFeedTimer = null;
                }
            }
            if (this.macrobotFeedActive) this.macrobotFeed(false);
            var lm = window.legendmod;
            if (lm) {
                lm.dance = false;
                if (lm.lineSplitActive && typeof lm.stopLineSplit === 'function') lm.stopLineSplit();
                if (lm.scanTrickHeld && typeof lm.setScanTrickHeld === 'function') lm.setScanTrickHeld(false);
            }
            window.followStraight = false;
        },
    });
    window._lmCore_app_life_events = true;
})();
