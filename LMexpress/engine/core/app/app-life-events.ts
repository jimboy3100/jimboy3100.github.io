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
        onPlayerSpawn() {
            /* a spawn Replay Studio handles again to rebuild (lmReplayChatCut): the playing state
             * only, no spawn handling, effects, events or retries */
            if (window._lmReplayQuiet) { ogario.play = true; this._lmLastDeathAt = 0; return; }
            ogario.play =
                true;
            if (typeof this._lmQuickNotifySpawn === 'function') this._lmQuickNotifySpawn(window.legendmod);
            /* a new life: its death must be handled even within 3 s of the previous one
             * (the 3 s window only merges the two reports of the SAME death; a spawn-kill
             * got no death handling: no auto-respawn, no menu) */
            this._lmLastDeathAt = 0;
            if (window.legendmod) legendmod._lmKiller = null;
            if (window.legendmod) { legendmod._lmSpecLb = null; legendmod._lmSpecCell = null; }
            if (!this._lmLifeStartAt) { this._lmLifeStartAt = Date.now(); this._lmMassHist = []; this._lmMassStride = 1; this._lmMassAcc = 0; this._lmMassAccN = 0; }
            /* the previous life's time alive is over: this one counts from its first own cell */
            if (window.legendmod && legendmod._lmAliveEnd) lmTimeAlive(legendmod, -1);

            /* The Game Over card (screen centre, top z-index) took the mouse and stayed for 12 s
             * after a quick respawn. Keep it readable but let the mouse through to the game (its
             * close button stays clickable) and close it 3 s after spawning. It belongs to the
             * protocol object (window.legendmod.showSessionStats), whose timer is replaced here. */
            var _lmGoCard = document.getElementById('lm-gameover-modal');
            if (_lmGoCard && _lmGoCard.dataset.lmInteracted !== '1') {
                _lmGoCard.style.pointerEvents = 'none';
                var _lmGoX = document.getElementById('lm-go-close');
                if (_lmGoX) _lmGoX.style.pointerEvents = 'auto';
                if (window.legendmod) {
                    if (window.legendmod._gameOverDismissTimer) clearTimeout(window.legendmod._gameOverDismissTimer);
                    window.legendmod._gameOverDismissTimer = setTimeout(function () {
                        window.legendmod._gameOverDismissTimer = null;
                        var _lmGoNow = /** @type {HTMLElement} null is not _lmGoCard (compared next) */ ((document.getElementById('lm-gameover-modal')) as HTMLElement);
                        if (_lmGoNow === _lmGoCard && _lmGoNow.parentNode) {
                            _lmGoNow.style.transition = 'opacity .3s';
                            _lmGoNow.style.opacity = '0';
                            setTimeout(function () { if (_lmGoNow === document.getElementById('lm-gameover-modal') && _lmGoNow.parentNode) _lmGoNow.parentNode.removeChild(_lmGoNow); }, 350);
                        }
                    }, 3000);
                }
            }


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
                window
                    ._elDeathUiLockedUntil =
                    0;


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


                _elDeathVisual =
                    null;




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


            if (window.lmMbPlayers) window.lmMbPlayers.setMainHeld(false, 'spawn'); // Re-enable main client cell updates
            if (ogario.playerColor) {
                this._lmSpawnTries = 0;
                this.sendPlayerSpawn();
                if (!ogarcopythelb.skinURL) this.clearOwnCustomSkin(ogarcopythelb.nick, ogario.playerColor);
                if (!(defaultmapsettings.ownVanillaSkin && (!ogarcopythelb.skinURL || ogarcopythelb.skinURL === ''))) {
                    this.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor, ogarcopythelb.skinURL);
                }
            } else {
                /* Wait for the first own cell (playerColor), but stop after a death or ~5 s. */
                const app = this;
                const spawnGen = app._lmSpawnGen || 0;
                /* and stop when the connection was replaced or the life ended without a death
                 * (a server change, reconnect, Practice or Replay: closeConnection and the world
                 * reset need not call onPlayerDeath). Its retry set play again, cleared the new
                 * connection's follow and started a life there with no spawn (#146 LM-B81). */
                const spawnConn = window.legendmod;
                const spawnSeq = spawnConn ? spawnConn._connectSeq : 0;
                const spawnSock = spawnConn ? spawnConn.socket : null;
                app._lmSpawnTries = (app._lmSpawnTries || 0) + 1;
                if (app._lmSpawnTries > 50) {
                    app._lmSpawnTries = 0;
                    return;
                }
                setTimeout(() => {
                    if ((app._lmSpawnGen || 0) !== spawnGen) return;
                    var conn = window.legendmod;
                    if (conn !== spawnConn || (conn && (conn._connectSeq !== spawnSeq || conn.socket !== spawnSock)) || !ogario.play) {
                        app._lmSpawnTries = 0;
                        return;
                    }
                    app.onPlayerSpawn();
                }, 100);
                return;
            }
            if (window.LMEvents._has('spawn') && this._lmEvSpawnLife !== this._lmLifeStartAt) {
                this._lmEvSpawnLife = this._lmLifeStartAt;
                window.LMEvents.emit('spawn', { time: Date.now() });
            }
            /* P1's life for the multibox player events (once per life, LM._lmLife) */
            if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerSpawned', window.legendmod);
            if (window._lmRecLive && this._lmRecSpawnLife !== this._lmLifeStartAt) {
                this._lmRecSpawnLife = this._lmLifeStartAt;
                window._lmRecEv('s', 0);
            }
            LegendModSpawn();


            /*
             * ============================================================
             * DO NOT START THE SERVER-JOIN WORLD ENTRANCE HERE
             * ============================================================
             *
             * The original working server-join effect is already triggered
             * by the LW beacon.
             *
             * Keep only the separate player-centered spawn burst here,
             * exactly as the working morning version did.
             */


            /* Expanding Land: trigger spawn burst animation, at P1's own centre (lmPlayerPoint(true),
             * in the frame of getPlayerX/Y: mapOffsetX/Y added), not getPlayerX/Y: that is the
             * camera, which with "View on middle of the players" sits between the players */
            if (typeof drawRender !== 'undefined' && drawRender.triggerSpawnEffect) {
                var _app = this;
                var _lmSpawnPt = function () {
                    var p = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, { x: 0, y: 0, mass: 0 }) : null;
                    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x + (ogario.mapOffsetX || 0), y: p.y + (ogario.mapOffsetY || 0) };
                    return { x: _app.getPlayerX ? _app.getPlayerX() : 0, y: _app.getPlayerY ? _app.getPlayerY() : 0 };
                };
                var _spawnAt = _lmSpawnPt();
                /* Position may be 0 on first frame — retry after a short delay, for this life only: a
                 * death, another life or a stop of play since (a reconnect, replay, practice) drew the
                 * burst at the next life's place and colour (#146 LM-COMB-SPAWN-01) */
                if (_spawnAt.x === 0 && _spawnAt.y === 0) {
                    var _burstGen = _app._lmSpawnGen || 0, _burstLife = _app._lmLifeStartAt;
                    setTimeout(function () {
                        if ((_app._lmSpawnGen || 0) !== _burstGen || _app._lmLifeStartAt !== _burstLife || !ogario.play) return;
                        var at = _lmSpawnPt();
                        drawRender.triggerSpawnEffect(at.x, at.y, ogario.playerColor || '#00ccff');
                    }, 150);
                } else {
                    drawRender.triggerSpawnEffect(_spawnAt.x, _spawnAt.y, ogario.playerColor || '#00ccff');
                }
            }

            // Force re-register skins for main player and all multibox profiles on spawn
            var self = this;
            setTimeout(function () {
                // Main player skin
                /* MB-R02: only a skin P1's profile still has (as spect.js case 103): a swap in these
                 * 200 ms gave it to another player, often with the same nick, and P1's cells showed
                 * it by their nick until P1 died (_lmRefreshP1ProfileSkin had cleared it) */
                var _p1Prof = profiles[self.selectedProfile];
                if (ogarcopythelb.nick && ogarcopythelb.skinURL && (!_p1Prof || _p1Prof.skinURL === ogarcopythelb.skinURL)) {
                    self.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor || '#000000', ogarcopythelb.skinURL);
                    if (typeof core !== 'undefined' && core && typeof core.registerSkin === 'function') {
                        core.registerSkin(ogarcopythelb.nick, null, ogarcopythelb.skinURL, null);
                    }
                }
                // All mbSlots profile skins: the units' (slot 2 on) only by their link, as their
                // cells carry them; under the profile's nick they replaced the main player's skin.
                // P1, P2 and the slots Add Player may open (lmMbCapacity) or open now: a slot above
                // the capacity keeps its profile but plays nobody (a preload, not a participation state)
                if (self.mbSlots) {
                    var _msCap = typeof lmMbCapacity === 'function' ? lmMbCapacity() : 2;
                    for (var _ms = 0; _ms < self.mbSlots.length; _ms++) {
                        if (_ms >= 2 && _ms + 1 > _msCap && !(typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers.get(_ms + 1))) continue;
                        var _prof = profiles[/** @type {ProfileId} a slot without one (null) finds no profile */ ((self.mbSlots[_ms]) as ProfileId)];
                        if (_ms > 0) {
                            if (_prof && _prof.skinURL && typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(_prof.skinURL);
                            continue;
                        }
                        if (_prof && _prof.nick && _prof.skinURL) {
                            self.cacheCustomSkin(_prof.nick, _prof.color || '#000000', _prof.skinURL);
                            if (typeof core !== 'undefined' && core && typeof core.registerSkin === 'function') {
                                core.registerSkin(_prof.nick, null, _prof.skinURL, null);
                            }
                        }
                    }
                }
            }, 200);
        },
        onPlayerDeath() {
            /* Cancels a pending onPlayerSpawn() retry from this life. */
            this._lmSpawnGen = (this._lmSpawnGen || 0) + 1;
            this._lmSpawnTries = 0;
            /* a death Replay Studio handles again to rebuild (lmReplayChatCut): the playing state
             * only, no death handling, events or respawn */
            if (window._lmReplayQuiet) {
                ogario.play = false; ogario.playerColor = null; ogario.playerMass = 0; ogario.playerScore = 0;
                this._lmLifeStartAt = 0;
                return;
            }
            /* updateCells (last own cell removed) and the official game-over packet
             * (protobuf 62) both report the same death; handle it once. */
            var _lmNow = Date.now();
            if (this._lmLastDeathAt && _lmNow - this._lmLastDeathAt < 3000 && !ogario.play) return;
            this._lmLastDeathAt = _lmNow;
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
            this._lmLifeStartAt = 0;
            ogario.play = false;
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
                        legendmod._lmMultiCellsSeenAt = Date.now();
                        if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.autoResp === true &&
                            defaultmapsettings.mbAutoRespawn === true && !window._lmReplayQuiet &&
                            typeof this.autoResp === 'function') {
                            this.autoResp();
                        }

                        return; // don't show menu or autoResp
                    }
                }
            }

            // No surviving spects — solo death handling
            this.autoResp();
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
