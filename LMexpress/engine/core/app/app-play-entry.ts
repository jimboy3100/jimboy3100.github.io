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
                this.connect();
                var app = this;
                setTimeout(function () {
                    app.sendPartyData();
                }, 1000);
            }
        },
        onPlay() {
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
            var _lmInReplay = String(legendmod.ws || '').indexOf('replay') !== -1;
            if (!_lmInReplay && !legendmod.play && (_lmIsLegend || legendmod._isWorldSpectating)) {
                legendmod._spawnTransitGate = true;
                /* Keep the multibox/spectator units' cells (spectator > 0): their sockets are not
                 * respawning, and wiping them made a living unit look dead (playerCellsMulti stale). */
                legendmod.cells = lmIdxFilter(legendmod.cells, '_cellsIdx', function (c) { return c && typeof c.spectator === 'number' && c.spectator > 0; });
                /** @type {Record<string, LmCell>} */
                var _lmKeptCells: Record<string, LmCell> = {};
                for (var _lmK in legendmod.indexedCells) {
                    if (legendmod.indexedCells[_lmK] && legendmod.indexedCells[_lmK].spectator > 0) _lmKeptCells[_lmK] = legendmod.indexedCells[_lmK];
                }
                legendmod.indexedCells = _lmKeptCells;
                legendmod.removedCells = [];
                legendmod.food = lmIdxClear(legendmod.food, '_foodIdx');
                if (typeof lmFoodRebuild === 'function') lmFoodRebuild(); /* the units' pellets stay in the food list, the main socket's go */
                /* the units' viruses stay listed (spect.js lists a virus once, when it is added) */
                legendmod.viruses = lmIdxFilter(legendmod.viruses, '_virusIdx', function (c) { return c && typeof c.spectator === 'number' && c.spectator > 0; });
                legendmod.playerCells = lmIdxClear(legendmod.playerCells, '_playerIdx');
                if (legendmod._cellsDirty !== undefined) legendmod._cellsDirty = true;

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
                        String(legendmod.ws || '').indexOf('replay') === -1) application.sendResyncRequest();
                }, 3000);
            }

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
            /* Spectating needs the main socket's cell updates (see onPlayerDeath). */
            window.mainPlayerDeadMbActive = false;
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
            this.setParty();
            if (this.isSocketOpen()) this.join();
            else {
                this.connect();
                var app = this;
                setTimeout(function () {
                    app.join();
                    app.sendPlayerJoin();
                }, 1000);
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
            var app = this;
            clearTimeout(this._lmCreateTimer);
            this._lmCreateTimer = setTimeout(function () {
                app.create();
            }, 100);
        },
        onCreate() {
            this._lmCreateTries = 0;
            this.create();
        },
    });
    window._lmCore_app_play_entry = true;
})();
