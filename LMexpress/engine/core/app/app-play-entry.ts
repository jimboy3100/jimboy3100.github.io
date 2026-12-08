// @ts-check
/* app-play-entry.js — The menu's game entry actions: Play, Spectate, Join and Create (play, onPlay,
 * onSpectate, join, onJoin, create, onCreate).
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 A9: menu state and user actions
 * apart); loaded right after it, so the application object keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.8 Game Flow ─── */
        _lmCancelPendingJoin() {
            this._lmJoinToken = (this._lmJoinToken || 0) + 1;
            this._lmCreateTries = 0;
            this._lmRelayJoin = null;
            if (this._lmCreateTimer) { clearTimeout(this._lmCreateTimer); this._lmCreateTimer = 0; }
        },
        /* The team relay opened (app-ppv7.js connect: its onopen, after the party data and a living
         * player's spawn): the join the relay missed while it was down or connecting goes out now, once
         * (#136 join timer, LM-R01). It is the one pending relay join, kept for the intent and the game
         * connection it was made for: a newer Play, Spectate, Join or Create (_lmCancelPendingJoin, a new
         * onJoin), the game connection closing (ws-close.js) or another server or connection drops it; a
         * relay that fails and opens again on its retry still gets it. Nothing in the game waits for it. */
        _lmRelayJoinReady() {
            var j = this._lmRelayJoin;
            if (!j || !this.isSocketOpen()) return;
            this._lmRelayJoin = null;
            if (this._lmJoinToken !== j.token || (j.ws && this.ws !== j.ws)) return;
            if (legendmod && ((legendmod._connectSeq || 0) !== j.seq || legendmod._lmConnState === 'idle' || legendmod._lmConnState === 'practice')) return;
            this.sendPlayerDeath();
            this.sendPlayerJoin();
        },
        play() {
            if (window.noOgarioSocket) {
                console.log('New Socket 3 data sent');
                if (window.noOgarioSocket) {
                    //Socket3.send(JSON.stringify({ com: "sendPlayerSkinURL", nick: ogarcopythelb.nick, token: application.serverToken, tag: ogarcopythelb.clanTag, skin: ogarcopythelb.skinURL, color: ogarcopythelb.color, id: customLMID, x: application.getPlayerX(), y: application.getPlayerY(), mass: legendmod.playerMass}));
                    /* where you are and that player's mass (lmMyPosition, as sendSocket3Position), not
                     * the camera; the frame of getPlayerX/Y (mapOffsetX/Y added) */
                    var _lmMe = typeof lmMyPosition === 'function' ? lmMyPosition() : null;
                    var temp = {
                        com: "sendPlayerSkinURL",
                        nick: ogarcopythelb.nick,
                        token: application.serverToken,
                        tag: ogarcopythelb.clanTag,
                        skin: ogarcopythelb.skinURL,
                        color: ogarcopythelb.color,
                        //id: customLMID,
                        //id: application.playerID,
                        id: window.unescape(window.encodeURIComponent(application.lastSentNick)),
                        x: _lmMe ? _lmMe.x + ogario.mapOffsetX : application.getPlayerX(),
                        y: _lmMe ? _lmMe.y + ogario.mapOffsetY : application.getPlayerY(),
                        mass: _lmMe ? _lmMe.mass : application.getMass()
                    };
                    if (Socket3 && Socket3.readyState === 1) {
                        Socket3.send(JSON.stringify({
                            //"toH": "legendmod",
                            "toH": $("#server-token").val() + "3",
                            "msg": temp
                        }));
                    }

                }
            }
            this.setPlayerSettings();
            this.setParty();
            if (this.isSocketOpen()) this.sendPartyData();
            else {
                /* the relay is down or connecting: its onopen sends the party data as they are then
                 * (app-ppv7.js connect), and a living player's spawn; no timer sends them again (it
                 * sent the Delta room twice, or nothing when the relay opened after it) and the game's
                 * Play waits for none of it (#136 join timer, LM-R01). A relay join still pending is
                 * superseded by this Play. */
                this._lmJoinToken = (this._lmJoinToken || 0) + 1;
                this._lmRelayJoin = null;
                this.connect();
            }
        },
        onPlay() {
            if (this._lmCancelPendingJoin) this._lmCancelPendingJoin();
            //                this.play(), this.hideMenu(), window.addKeyListeners && window.addKeyListeners(), defaultmapsettings.autoHideFood && (i.showFood = true), window['ga'] && window['ga']('create', 'UA-92655864-7', 'auto', 'ogarioTracker'), window['ga'] && window['ga']('ogarioTracker.send', 'pageview');

            /* ── Grey-cell fix: spawn transit gate ──
             * The server does NOT send ClearAll (opcode 0x12) during
             * World-Spectate → Play because that triggers a client reconnect.
             * Instead it sets force_full_diff on the next tick.  But between
             * clicking Play and receiving opcode 32 (spawn), regular cell
             * updates (opcode 16) can inject stale spectate-viewport cells
             * that appear grey (no color data in UPDATE-only records).
             *
             * Fix: gate all opcode-16 processing until opcode 32 arrives.
             * At opcode-32 time we flush everything, so the very next
             * cell update (the server's force_full_diff) starts from a
             * clean slate with full ADD records including color/skin/name.
             *
             * Only for a dead player on Expanding Land (or in World Spectate):
             * on other servers, or when Play is pressed while alive, no
             * opcode 32 may follow, and the gate would blank the world for 3s.
             * Never in a replay: Play spawns nobody there, and the gate emptied
             * the replayed world and dropped its cell updates (opcode 16) for 3s. */
            var _lmIsLegend = legendmod.serverType === "expandingland" || !!legendmod.isLegendWorld || _lmAddrHostIs(this.ws, ["legendmod.ml", "expanding.land"]);
            var _lmInReplay = typeof lmIsReplayConn === 'function' ? lmIsReplayConn(legendmod) : String(legendmod.ws || '').indexOf('replay') !== -1;
            if (!_lmInReplay && !legendmod.play && (_lmIsLegend || legendmod._isWorldSpectating)) {
                legendmod._spawnTransitGate = true;
                /* the main connection's world goes through the world reset (world-session.js, scope
                 * 'main-only'): the multibox/spectator units' cells (spectator > 0) stay, their sockets
                 * are not respawning, and wiping them made a living unit look dead (playerCellsMulti
                 * stale); their pellets stay in the food list and their viruses stay listed (spect.js
                 * lists a virus once, when it is added); what each main player cell was added with is
                 * kept in the cell identities (the identity keep rule) */
                legendmod._lmWorldReset('main-only', 'spawn gate');

                /* Safety timeout: auto-clear the gate after 3s in case the server
                 * never responds with opcode 32 (e.g. spawn failure, packet loss).
                 * Without this, a failed spawn would permanently block cell updates.
                 * A refused join (room full, join throttle, failed spawn: no opcode 32) let the
                 * server re-send its view under the gate, which dropped it: the server counts
                 * those cells as known and sends no pellet, virus or still mass again. Still
                 * dead on the same socket, the timer asks Expanding Land for a resync (opcode
                 * 206: ClearAll, the border and every cell added again). */
                if (legendmod._spawnGateTimer) clearTimeout(legendmod._spawnGateTimer);
                var _lmGateSocket = legendmod.socket;
                legendmod._spawnGateTimer = setTimeout(function () {
                    var _lmGateWasOn = !!legendmod._spawnTransitGate;
                    legendmod._spawnTransitGate = false;
                    legendmod._spawnGateTimer = null;
                    if (_lmGateWasOn && !legendmod.play && _lmGateSocket && legendmod.socket === _lmGateSocket &&
                        !(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(legendmod) : String(legendmod.ws || '').indexOf('replay') !== -1)) application.sendResyncRequest();
                }, 3000);
            }

            /* the dead P1's Play from the menu (the user's, or the one auto-respawn pressed) is on the
             * way: the switch keys press no second one for it before P1 spawns (lmMbPlayers.noteP1Play,
             * #120); not a Play while P1 plays (back to the game) nor in a replay */
            if (!_lmInReplay && !legendmod.play && legendmod.socket && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.noteP1Play === 'function') lmMbPlayers.noteP1Play();
            if (legendmod) legendmod._lmLastSpawnDispatch = null;
            this.play();
            if (!this._lmBackgroundPlayDispatch) this.hideMenu();
            /* agar.io's own key handler is not installed (window.addKeyListeners below spectateBlind) */
            /* the food Auto hide food hid comes back; food the player hid himself stays hidden */
            if (defaultmapsettings.autoHideFood && ogario._lmFoodAutoHid) {
                ogario.showFood = true
                ogario._lmFoodAutoHid = false;
            };

        },
        onSpectate() {
            if (this._lmCancelPendingJoin) this._lmCancelPendingJoin();
            /* Spectating needs the main socket's cell updates (see onPlayerDeath). */
            if (window.lmMbPlayers) window.lmMbPlayers.setMainHeld(false, 'spectate');
            this.onJoin();
            this.sendPlayerJoin();
            this.hideMenu();
            /* agar.io's own key handler is not installed (window.addKeyListeners below spectateBlind) */
            if (defaultmapsettings.autoHideFood && ogario.showFood) {
                ogario.showFood = false;
                ogario._lmFoodAutoHid = true;
            }
        },
        join() {
            this.setParty();
            this.setPlayerSettings();
            this.sendPartyData();
            this.sendPlayerDeath();
        },
        onJoin() {
            var _joinTok = this._lmJoinToken = (this._lmJoinToken || 0) + 1;
            this._lmRelayJoin = null;
            this.setParty();
            if (this.isSocketOpen()) this.join();
            else {
                /* the relay is down or connecting: the join (death, then join state) waits for its
                 * open (_lmRelayJoinReady), for this intent and game connection only; a timer sent it
                 * 1 s later into a relay that was not open yet, and it was lost (#136 join timer) */
                this.setPlayerSettings();
                this._lmRelayJoin = { token: _joinTok, seq: legendmod ? (legendmod._connectSeq || 0) : 0, ws: this.ws };
                this.connect();
                /* a relay that opened at once (its wrapper) takes it now */
                if (this._lmRelayJoinReady) this._lmRelayJoinReady();
            }
        },
        create() {
            this.setParty()
            if (this.partyToken) {
                this._lmCreateTries = 0;
                this.onJoin();
                return;
            }
            /* One pending poll at a time, and give up after ~10 s without a party token. */
            if ((this._lmCreateTries = (this._lmCreateTries || 0) + 1) > 100) {
                this._lmCreateTries = 0;
                return;
            }
            var app = this, _crTok = this._lmJoinToken || 0, _crSeq = legendmod ? (legendmod._connectSeq || 0) : 0, _crWs = this.ws;
            clearTimeout(this._lmCreateTimer);
            this._lmCreateTimer = setTimeout(function () {
                app._lmCreateTimer = 0;
                if ((app._lmJoinToken || 0) !== _crTok) return;
                if (legendmod && (legendmod._connectSeq || 0) !== _crSeq) return;
                if (_crWs && app.ws !== _crWs) return;
                app.create();
            }, 100);
        },
        onCreate() {
            if (this._lmCancelPendingJoin) this._lmCancelPendingJoin();
            this._lmCreateTries = 0;
            this.create();
        },
    });
    window._lmCore_app_play_entry = true;
})();
