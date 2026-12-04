// @ts-check
/* ws-client.js — WebSocket lifecycle, nick/position/accessToken senders, LZ4 decompression.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (connect..handleMessage).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        connect(t) {
            //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Connecting to game server:', t);

            /* Pre-flight: determine server type early so we can gate login.
             * This duplicates the detection below but runs BEFORE anything else. */
            /* Official agar.io and Expanding Land are recognised by the URL's host name (the
             * domain itself or a subdomain), never by URL text: wss://agar.io.example.tld or
             * wss://example.tld/?agario.miniclippt counted as agar.io and got the login token. */
            var _lmHost = _lmAddrParts(t).host;
            var _lmOfficialHost = _lmAddrHostIs(t, ['agar.io', 'miniclippt.com']);
            /* the only hosts that may get a login token after an Expanding Land beacon */
            var _lmElHost = _lmAddrHostIs(t, ['expanding.land', 'legendmod.ml']);
            var _lmProxyTail = !_lmOfficialHost ? String(t || '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '') : '';
            /** @type {LmServerType} */
            var _earlyType: LmServerType = _lmAddrHostIs(t, 'miniclippt.com') ? 'agario'
                : (_lmAddrHostIs(t, 'imsolo.pro') || _lmHost === 'imsolo.pro.replay') ? 'imsolo'
                    : _lmAddrHostIs(t, 'agar2.com') ? 'agar2'
                        : _lmAddrHostIs(t, 'sigmally.com') ? 'sigmally'
                            /* delt.io game servers (Delta's server, its agar.io-compatible legacy protocol) */
                            : _lmAddrHostIs(t, 'delt.io') ? 'deltio'
                                : _lmElHost ? 'expandingland'
                                    /* older/proxied official URLs: integrity is already true for these,
                                     * and as 'private' the split hotkeys sent Imsolo opcodes 26-28/32 to agar.io */
                                    : _lmOfficialHost ? 'agario'
                                        : _lmAddrHostIs(t, 'garix.io') ? 'garix'
                                            : _lmAddrHostIs(t, ['senpa.io', 'mi.com']) ? 'senpa'
                                                : /(?:^|[^a-z0-9.-])garix\.io(?:$|[^a-z0-9.-])/i.test(_lmProxyTail) ? 'garix'
                                                    : /(?:^|[^a-z0-9.-])(?:senpa\.io|mi\.com)(?:$|[^a-z0-9.-])/i.test(_lmProxyTail) ? 'senpa'
                                                        : 'private';

            /*
             * Keep a pending World Spectate request only for the exact
             * Expanding Land URL that the user requested.
             *
             * A region, mode, or server change invalidates the request before
             * any delayed logout or connection work begins.
             */
            var _preserveWorldSpectatePending =
                this._worldSpectatePending ===
                true &&
                this._worldSpectatePendingUrl ===
                t &&
                _earlyType ===
                'expandingland';

            if (
                !_preserveWorldSpectatePending
            ) {
                this._lmClearWorldSpectatePending();
            }

            /* Account-domain boundary:
             * official Agar.io and Expanding Land use different authoritative
             * accounts and UIDs. Crossing that boundary must complete logout
             * before the new socket is opened. Same-domain region, mode and
             * reconnect changes preserve the current account session. */
            var _resumeAccountDomainSwitch =
                this._resumeAccountDomainSwitchTarget === t;
            this._resumeAccountDomainSwitchTarget = '';

            if (
                !_resumeAccountDomainSwitch &&
                this._accountDomainSwitchTimer
            ) {
                clearTimeout(this._accountDomainSwitchTimer);
                this._accountDomainSwitchTimer = null;
            }

            var _previousType = this.serverType || '';
            /* The account domain of the last real connection. Guessing it from leftover
             * UIDs (window.agarioUID stays set) made every Expanding Land reconnect look like
             * an agar.io -> EL switch: logout, reconnect, login, logout... ("Logged out!" spam).
             * The UID guess is only used before the first connection of the page. */
            var _previousDomain = this._lmLastAccountDomain ? this._lmLastAccountDomain :
                _previousType === 'agario'
                    ? 'official'
                    : _previousType === 'expandingland'
                        ? 'expandingland'
                        : window.expandingLandUID
                            ? 'expandingland'
                            : window.agarioUID
                                ? 'official'
                                : null;
            /** @type {'official' | 'expandingland' | null} */
            var _nextDomain: 'official' | 'expandingland' | null =
                _earlyType === 'agario'
                    ? 'official'
                    : _earlyType === 'expandingland'
                        ? 'expandingland'
                        : null;
            var _crossingAccountDomain = Boolean(
                !_resumeAccountDomainSwitch &&
                _previousDomain &&
                _nextDomain &&
                _previousDomain !== _nextDomain
            );
            /* A replay (wss://imsolo.pro.replay) reaches no server: keep the account logged in. */
            var _joiningUnsupportedServer =
                _earlyType !== 'agario' &&
                _earlyType !== 'expandingland' &&
                _lmHost !== 'imsolo.pro.replay';

            if (_crossingAccountDomain || _joiningUnsupportedServer) {
                var _isLoggedIn = Boolean(
                    window.agarioUID ||
                    window.expandingLandUID ||
                    (
                        window._lwAuth &&
                        window._lwAuth.state === 'logged_in'
                    ) ||
                    (
                        window.master &&
                        (
                            window.master.context === 'facebook' ||
                            window.master.context === 'google'
                        )
                    )
                );

                if (_isLoggedIn && typeof window.logout === 'function') {
                    var _logoutReason = _crossingAccountDomain
                        ? 'account-domain switch'
                        : 'unsupported server';

                    console.log(
                        '[LW] Auto-logout before ' +
                        _logoutReason +
                        ', reconnecting in 500ms'
                    );

                    if (_crossingAccountDomain) {
                        if (typeof window._clearAccountDomainRuntime === 'function') {
                            window._clearAccountDomainRuntime(
                                _previousDomain
                            );
                        } else {
                            window.lastLeaguesResponse =
                                null;

                            window.currentLeaguesResponse =
                                null;

                            window.lastWeekLeaguesResponse =
                                null;

                            window._leagueCurrentUserIdentity =
                                null;
                        }

                        if (_previousDomain === 'expandingland') {
                            window.expandingLandUID = '';
                        }
                    }

                    /*
                     * Both unsupported-server and account-domain switches are
                     * intentional logout operations. The existing logout
                     * wrapper must therefore execute its cleanup branch rather
                     * than its unexpected-disconnect recovery branch.
                     */
                    var _wasDirectMasterTarget = Boolean(
                        this === window.legendmod &&
                        _earlyType === 'agario' &&
                        !this._lmAutoReconnect &&
                        window.master &&
                        (t !== window.master.ws ||
                            (window.master._lmDirectGen === window.master.connectionGeneration &&
                             window.master._lmDirectWs === t))
                    );
                    window._isChangingToPrivateServer = true;

                    window.logout();

                    /* the player's choice wins over a pending auto-reconnect of the old server
                     * (it fired in the 500 ms wait and reopened the old server) */
                    if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
                    if (this._lmConnFxTimer) { clearTimeout(this._lmConnFxTimer); this._lmConnFxTimer = null; }
                    if (this._lmLoginTimer) { clearTimeout(this._lmLoginTimer); this._lmLoginTimer = null; }
                    this._lmReconnWs = null;
                    this._lmReconnGaveUpWs = null;

                    var self = this;
                    var resumeSeq = this._connectSeq;
                    var _lmQuickResume = Boolean(window.application && window.application._lmQuickConnecting);
                    var masterGen = (_wasDirectMasterTarget && window.master && typeof window.master.connectionGeneration === 'number')
                        ? window.master.connectionGeneration : null;
                    var resumeTimer =
                        setTimeout(function () {
                            if (self._accountDomainSwitchTimer !== resumeTimer) return;
                            self._accountDomainSwitchTimer = null;
                            if (self._connectSeq !== resumeSeq) return;
                            if (masterGen !== null && window.master && window.master.connectionGeneration !== masterGen) return;

                            if (_crossingAccountDomain) {
                                self._resumeAccountDomainSwitchTarget = t;
                            }

                            if (_wasDirectMasterTarget && window.master && typeof window.master.connectionGeneration === 'number') {
                                window.master.connectionGeneration++;
                                window.master.curValidFindServer++;
                                clearTimeout(window.master.findServerTimer);
                                window.master.findServerTimer = null;
                                window.master._lmFindGaveUp = false;
                                if (typeof window.master._lmResetRealmRecovery === 'function') window.master._lmResetRealmRecovery(true);
                                window.master._lmDirectGen = window.master.connectionGeneration;
                                window.master._lmDirectWs = t;
                                window.master._lastConnectAt = Date.now();
                            }

                            console.log(
                                '[LW] Logout complete, now connecting to: ' +
                                t
                            );
                            if (_lmQuickResume && window.application) window.application._lmQuickConnecting = true;
                            try {
                                self.connect(t);
                            } finally {
                                if (_lmQuickResume && window.application) window.application._lmQuickConnecting = false;
                            }
                        }, 500);
                    this._accountDomainSwitchTimer = resumeTimer;

                    return;
                }
            }
            if (_nextDomain) this._lmLastAccountDomain = _nextDomain;
            if (_earlyType !== 'agario') {
                if ($('#region').length && $('#region option[value="Private"]').length === 0) {
                    $('#region').append('<option value="Private" data-i18n="game1.region.private">' + _lmG1e(lmT('game1.region.private')) + '</option>');
                }
                $('#region').val('Private');
                _lmSyncPrivateList(t);
            }

            var app = this;
            if (this._lmConnFxTimer) {
                clearTimeout(this._lmConnFxTimer);
                this._lmConnFxTimer = null;
            }
            /*
             * ═══════════════════════════════════════════════════════════════
             * RESET MAP ORIENTATION STATE FOR THE NEW ARENA
             * ═══════════════════════════════════════════════════════════════
             *
             * A VNR transformation belongs to ONE Agar.io arena coordinate
             * system only.
             *
             * Never carry:
             *
             *      vnr
             *      bgpi
             *      manualRotation
             *      manualRotationLocked
             *
             * into another connection.
             *
             * Different Agar.io arena connections can expose different
             * mirrored coordinate orientations, so the new arena must be
             * detected independently.
             */


            /*
             * Start with canonical unmirrored local coordinates.
             */
            window.legendmod.vnr =
                0;


            /*
             * bgpi = 4 means:
             *
             *      orientation/quadrant not yet safely known
             *
             * calculatebgpi() will replace it after receiving enough valid
             * raw server-coordinate information.
             */
            window.legendmod.bgpi =
                4;

            window.legendmod.lbgpi =
                4;


            /*
             * Canonical immutable VNR lookup table.
             *
             * Do NOT mutate an individual row to represent state.
             *
             * Current state lives exclusively in legendmod.vnr.
             */
            window.legendmod.vector = [
                [
                    0,
                    0
                ],
                [
                    1,
                    0
                ],
                [
                    1,
                    1
                ],
                [
                    0,
                    1
                ]
            ];


            /*
             * No automatic/manual orientation has yet been established for
             * this arena.
             */
            window.legendmod.setrot =
                false;

            window.legendmod.rotcnt =
                0;

            window.legendmod.delstate =
                -1;


            /*
             * CRITICAL:
             *
             * Manual rotation applies only to the arena in which the user
             * selected it.
             *
             * Without this reset:
             *
             *      arena A:
             *          user manually rotates
             *          manualRotationLocked = true
             *
             *      arena B:
             *          updatevnr()
             *          sees manualRotationLocked
             *          returns forever
             *
             * and automatic friend/minimap orientation would silently stop
             * working after switching servers.
             */
            window.manualRotation =
                undefined;

            window.manualRotationLocked =
                false;


            /*
             * Allow a new Multi-Viewport warning in the new arena.
             */
            window.announceSpectNotifOnce =
                false;


            /*
             * Cancel any pending automatic reconnect timer belonging to the
             * previous connection before beginning the new one.
             */
            if (
                this._reconnTimer
            ) {
                clearTimeout(
                    this._reconnTimer
                );

                this._reconnTimer =
                    null;
            }

            /* a new connection: the 'online' listener no longer reopens a given-up server */
            this._lmReconnGaveUpWs = null;

            /* Keep the backoff state for our own auto-reconnects; reset it for user connects. */
            if (this._lmAutoReconnect) {
                this._lmAutoReconnect = false;
            } else {
                this._reconnAttempts = 0;
                this._reconnStartTime = 0;
            }

            /*
             * Capture the old socket BEFORE closeConnection() nulls it.
             * If we're switching between two agario arena servers, we need
             * to wait for the old socket's TCP close to reach the server
             * before authenticating on the new one. Otherwise the backend
             * sees two concurrent authenticated sessions and fires
             * disconnect reason 3 ("logged in elsewhere").
             */
            var _oldSocket = this.socket;
            var _needCloseWait = Boolean(
                _oldSocket &&
                _oldSocket.readyState <= WebSocket.OPEN &&
                this.serverType === 'agario' &&
                _earlyType === 'agario'
            );

            /*
             * Connection sequence: a delayed resume from an older connect()
             * (the close-wait below) must not open a second agar.io socket.
             */
            this._connectSeq = /** @type {ConnectionGeneration} */ (((this._connectSeq || 0) + 1) as ConnectionGeneration);
            var _connectSeq = this._connectSeq;
            if (window.application && typeof window.application._lmQuickOnConnect === 'function') {
                window.application._lmQuickOnConnect(this, _connectSeq, t);
            }
            this._lmConnTo('connecting', 'connect');
            this._lmLastDisconnect = null;
            window._lmLastDisconnect = null;
            this.closeConnection();
            this.flushCellsData();
            /* no replay plays on a new connection: playReplayLM sets it once the replay connection
             * has the joined recording (replay^<key> of a recording no longer in memory leaves it
             * null, so Replay Studio stops instead of driving the replay before into the emptied world) */
            this.playingReplayServer = null;
            this.protocolKey = null;
            this.clientKey = null;
            /* Recomputed in _finishConnect; Garix/Sigmally/Senpa return before it. */
            this.connectionIntegrity = false;
            /* Set by a main death while a multibox unit lives; it drops every opcode 16
             * of the main socket, so it must not survive into a new connection. */
            window.mainPlayerDeadMbActive = false;
            this.accessTokenSent = false;
            this._lmAuthSentSeq = _connectSeq;
            /* Account requests wait for this connection's login response (type 11). */
            this.loginConfirmed = false;
            this._questActivationSent = {};
            this.connectionOpened = false;
            this._connOpenTime = 0;
            if (this === window.legendmod && this._lmND) {
                this._lmND.live = false;
                this._lmND.seq = _connectSeq;
                this._lmND.openAt = 0;
                this._lmND.sent254 = false;
                this._lmND.sent255 = false;
                this._lmND.rx241 = false;
                this._lmND.keyFailed = false;
                this._lmND.keyReady = false;
                this._lmND.worldApplied = false;
            }
            this.mapOffsetFixed = false;
            /* a new connection has no border yet: never re-apply the previous server's one */
            this._lmServerBorder = null;
            this._lmBorderCX = this._lmBorderCY = this._lmBorderKX = this._lmBorderKY = null;
            this._lmFullBorder = null;
            this.isLegendWorld = false; // reset Expanding Land state on new connection
            LM.isLegendWorld = false;    // ALSO reset on the LM object (separate from legendmod)
            var _fxSeq = this._connectSeq;
            var _fxTarget = t;
            var fxTimer = setTimeout(function () {
                if (app._lmConnFxTimer !== fxTimer) return;
                app._lmConnFxTimer = null;
                if (app._connectSeq !== _fxSeq || app._lmConnState === 'practice' || app._lmConnState === 'idle' || app._lmConnState === 'closing') return;
                application.Socket3connect(_fxTarget);
                pauseVideos();
                if (typeof Universalchatfix === 'function') {
                    Universalchatfix();
                    preEmbPassword();
                }
            }, 100);
            this._lmConnFxTimer = fxTimer;
            /* the Expanding Land beacon / border mode outlived it on a connect that bypassed the
             * menu (server search, a URL): back to the selected mode, and the beacon sets it again */
            if (this.gameMode === ':expandingland' || this.gameMode === ':teams') {
                var _lmGmSel = typeof $ === 'function' ? $('#gamemode').val() : '';
                this.gameMode = typeof _lmGmSel === 'string' && _lmGmSel.charAt(0) === ':' ? _lmGmSel : ':ffa';
            }

            /*
             * ============================================================
             * EXPANDING LAND — SERVER-JOIN ENTRANCE
             * ============================================================
             *
             * This is the original working joining effect from the morning
             * version.
             *
             * It is deliberately independent from:
             *
             *      opcode 200
             *      player spawn
             *      map expansion state
             *
             * Every new websocket connection rearms it.
             */
            LM._elWorldEntrance =
                null;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;

            /* no Expanding Land map event (zone, deformation) of the server before */
            this._lmResetMapEvent();
            this._lmClearServerCounts();
            this.leaderboard = [];
            /* LB-R15: a new server has no rank for us until its first board */
            this.playerPosition = 0;
            /* a new server: Full Map waits for its player count (_lmFullMapCrowdCheck) */
            this._lmFullMapCrowd = undefined;
            /* Clear leaderboard/team-board DOM immediately so stale
             * Expanding Land "Players: X Bots: Y" text does not persist
             * in the HUD while the new server handshake completes. */
            application.displayLeaderboard('');
            // Garix state reset
            this.garixTabID1 = 0;
            this.garixTabID2 = 0;
            this.garixProtocol = 6;
            this.garixHandshakeDone = false;
            this.garixPingCounter = 0;
            this._garixCaptchaWarned = false;
            // Sigmally state reset
            this._lmResetSigHandshake();
            this.sigPingId = 0;
            // Senpa state reset
            this._senpaClients = {};
            this._senpaPlayers = {};
            this._senpaMyClientID = -1;
            this._senpaSpectate = false;
            this._senpaAuthSent = false;
            this._clearKeepalives();
            this.ws = t;
            this.integrity = _lmOfficialHost; // 2026 JIMBOY3100 (agar.io / miniclippt.com host names only)
            this._lmElTokenHost = _lmElHost;
            /* bots button and panel: shown on agar.io only (every server switch passes here) */
            if (this === window.legendmod) application.displayPartyBots();
            this.serverType = _earlyType;

            if (_preserveWorldSpectatePending) {
                this._worldSpectatePending = true;
                this._worldSpectatePendingUrl = t;
            } else {
                this._lmClearWorldSpectatePending();
            }

            /* Enable/disable social login buttons based on server type.
             * Only original agario and expandingland servers support login.
             * We disable (not hide) the buttons so users can still see them. */
            if (this.serverType === 'agario' || this.serverType === 'expandingland') {
                $('.btn-fb, .btn-discord, .btn-gplus, #gplusLogin').prop('disabled', false);
            } else {
                $('.btn-fb, .btn-discord, .btn-gplus, #gplusLogin').prop('disabled', true);
            }

            if (this.serverType === 'expandingland') {
                /* LegendWorld: show both Spectate and World Spectate buttons.
                 * Force-set text + tooltip on World Spectate — agar.io's native
                 * btn-full-map-spec injection overwrites content with glyphicon-globe
                 * and data-original-title="Spectate". We override it here. */
                $(".btn-spectate").show();
                var $wsBtn = $(".btn-full-map-spec");
                var specH = $(".btn-spectate").outerHeight();
                $wsBtn.html(_lmG1s('game1.menu.worldSpectate'))
                    .attr("title", lmT('game1.menu.worldSpectate')).attr("data-i18n-title", 'game1.menu.worldSpectate')
                    .attr("data-original-title", lmT('game1.menu.worldSpectate'));
                if (specH && specH > 0) {
                    $wsBtn.css({ "height": specH + "px", "line-height": specH + "px", "padding-top": "0", "padding-bottom": "0" });
                }
                $wsBtn.show();
            } else {
                /* Other servers: only regular spectate, hide world spectate */
                $(".btn-spectate").show();
                $(".btn-full-map-spec").hide();
            }
            this.imsoloPlayerID = null; // for Imsolo/Agar2 PlayerID (0xFA)
            this.imsoloGhostCells = [];
            this.imsoloPlayersByID = new Map();
            this.protocolFamily = null;
            /* Per-server chat/friend state: only some servers set these, so a
             * value from the previous server must not survive a switch. */
            this.chatableServer = false;
            this.fbOnline = [];
            /* A new server is a new Battle Royale lobby. */
            /* the old arena's ring, its target and the last game's ranks go too: they stayed drawn
             * until the next opcode 178 (maxRadius is not per lobby and stays) */
            if (this.battleRoyale) {
                var _lmBr = this.battleRoyale;
                _lmBr.joined = false; _lmBr.started = false; _lmBr.countdown = false; _lmBr.players = 0; _lmBr.shrinkTime = 0; _lmBr.timeLeft = 0;
                _lmBr.state = 0; _lmBr.startTime = 0; _lmBr.x = 0; _lmBr.y = 0; _lmBr.radius = 0;
                _lmBr.targetX = 0; _lmBr.targetY = 0; _lmBr.targetRadius = 0; _lmBr.rank = []; _lmBr.playerRank = 0;
            }
            /* AP-13: the native phase (type 68) was the old server's: its banner goes too */
            if (this === window.legendmod && this.battleRoyalePhase) { this.battleRoyalePhase = null; try { document.dispatchEvent(new CustomEvent('battleRoyalePhaseUpdate', { detail: null })); } catch (e) { } }
            this.imsoloPartyFriend = null;
            if (this.arrowFB && this.arrowFB[0]) this.arrowFB[0].visible = false;
            /* a new game server: running bots stop here and follow once it is ready (_lmBotsTryResume) */
            window._lmBotsStop(true)
            window.userBots.isAlive = false
            window.userBots.macroFeedInterval = null
            if (this.serverType === 'garix') {
                // Generate fingerprint lazily on first Garix connection
                var self = this;
                (async function () {
                    await LM._generateGarixFingerprint();
                    /* A newer connect() ran during the await: do not open a second socket. */
                    if (self._connectSeq !== _connectSeq || self.serverType !== 'garix') return;
                    if (self.garixFingerprint) {
                        self.socket = new WebSocket(t, [self.garixFingerprint]);
                    } else {
                        self.socket = new WebSocket(t);
                    }
                    self.socket.binaryType = 'arraybuffer';
                    if (window.application && typeof window.application._lmQuickOnSocket === 'function') {
                        window.application._lmQuickOnSocket(self, _connectSeq, self.socket);
                    }
                    /* events of a replaced socket / older connect() do not reach app */
                    var _gxSock = self.socket;
                    var _gxLive = function () { if (self.socket === _gxSock && self._connectSeq === _connectSeq) return true; window.lmCounters && window.lmCounters.inc('obsoleteSocketCallbacks'); return false; };
                    self.socket.onopen = function () { if (_gxLive()) app.onOpen(); };
                    self.socket.onmessage = function (t) { if (_gxLive()) app.onMessage(t); };
                    self.socket.onerror = function (t) { if (_gxLive()) app.onError(t); };
                    self.socket.onclose = function (t) { if (_gxLive()) app.onClose(t); };
                    self._lmConnWatch(self.socket, 'open');
                    /* Run the same post-connect setup that non-Garix path does */
                    application.getWS(self.ws);
                    application.sendServerJoin();
                    application.sendServerData();
                    application.displayLeaderboard('');
                    application.setAnimatedRainbowColor();
                    if (window.master && window.master.onConnect) window.master.onConnect();
                    self.play = false;
                    self.totalPlayerMass = parseInt(/** @type {string} */ ((localStorage.getItem("totalPlayerMass")) as string), 10) || 0; /* none stored: parseInt(null) is NaN, so 0 */
                    self.replayfunctions();
                })();
                return;
            }

            if (this.serverType === 'sigmally') {
                // Sigmally: standard WebSocket, no fingerprint needed
                // Handshake is hello-based (sent from onOpen), not 254/255
                var self = this;
                self.socket = new WebSocket(t);
                self.socket.binaryType = 'arraybuffer';
                if (window.application && typeof window.application._lmQuickOnSocket === 'function') {
                    window.application._lmQuickOnSocket(self, _connectSeq, self.socket);
                }
                /* events of a replaced socket / older connect() do not reach app */
                var _sgSock = self.socket;
                var _sgLive = function () { if (self.socket === _sgSock && self._connectSeq === _connectSeq) return true; window.lmCounters && window.lmCounters.inc('obsoleteSocketCallbacks'); return false; };
                self.socket.onopen = function () { if (_sgLive()) app.onOpen(); };
                self.socket.onmessage = function (t) { if (_sgLive()) app.onMessage(t); };
                self.socket.onerror = function (t) { if (_sgLive()) app.onError(t); };
                self.socket.onclose = function (t) { if (_sgLive()) app.onClose(t); };
                self._lmConnWatch(self.socket, 'open');
                application.getWS(self.ws);
                application.sendServerJoin();
                application.sendServerData();
                application.displayLeaderboard('');
                application.setAnimatedRainbowColor();
                if (window.master && window.master.onConnect) window.master.onConnect();
                self.play = false;
                self.totalPlayerMass = parseInt(/** @type {string} */ ((localStorage.getItem("totalPlayerMass")) as string), 10) || 0; /* none stored: parseInt(null) is NaN, so 0 */
                self.replayfunctions();
                /* Sigmally can require a captcha before play (Delta ProtocolSigmally.captchaFlow2:
                 * GET https://<host>/server/recaptcha/v3 -> {version: none|turnstile|v2|v3}).
                 * Legend Mod has no widget for Sigmally's site keys, so it only tells the user
                 * why a spawn may be ignored. Runs alongside the connection, never delays or
                 * changes it; a failed or blocked request is ignored. */
                try {
                    var _lmSigSocket = self.socket;
                    var _lmCaptchaUrl = new URL(t);
                    _lmCaptchaUrl.protocol = 'https:';
                    _lmCaptchaUrl.port = '';
                    _lmCaptchaUrl.pathname = '/server/recaptcha/v3';
                    _lmCaptchaUrl.search = '';
                    _lmCaptchaUrl.hash = '';
                    if (/** @type {typeof fetch | undefined} */ ((window.fetch) as typeof fetch | undefined)) { /* an old browser may lack it */
                        fetch(_lmCaptchaUrl.toString(), { credentials: 'omit' }).then(function (r) { return r.json(); }).then(function (res) {
                            var version = res && res.version ? String(res.version) : 'none';
                            if (version === 'none' || self.socket !== _lmSigSocket) return;
                            console.warn('%c[Sigmally]%c This server asks for a captcha (' + version + '); Legend Mod cannot solve it, so spawning may be ignored', 'color:#3af', 'color:inherit');
                            if (window.toastr) toastr.warning('<b>[Sigmally]:</b> ' + lmT('game1.sigmally.captcha'));
                        }).catch(function () { });
                    }
                } catch (eCaptcha) { }
                return;
            }

            if (this.serverType === 'senpa') {
                // Senpa: requires WASM module for anti-cheat protocol
                // Delta rewrites mi.com → senpa.io (mi.com is an alias)
                t = t.replace('mi.com', 'senpa.io');
                this.ws = t;
                var self = this;
                // Senpa client/player stores
                self._senpaClients = {};  // clientID -> {name, color, team, isBot}
                self._senpaPlayers = {};  // playerID -> {clientID, color, skin}
                self._senpaMyClientID = -1;
                self._senpaSpectate = false;
                self._senpaAuthSent = false;

                /* The WASM load is async: a later connect() (another server, or another
                 * Senpa room) must win, and an old socket's callbacks must not reach app. */
                function _senpaLive() {
                    return self._connectSeq === _connectSeq && self.serverType === 'senpa';
                }
                /* the WASM module did not load (toast: the first try only) or has no create(): this
                 * connect never opens a socket, so it fails as one that never opened (connecting >
                 * closing > reconnect-wait, the usual retries; it stayed connecting for good) */
                /** @param {string} msg @param {boolean} toast */
                function _senpaFail(msg: string, toast: boolean) {
                    console.error('%c[Senpa]%c ' + msg, 'color:#fa3', 'color:inherit');
                    if (!_senpaLive()) return;
                    if (toast && window.toastr && !self._reconnAttempts) toastr.error(msg);
                    if (self._lmConnState === 'connecting') self.onClose({ code: 1006, reason: msg });
                }
                function _senpaDoConnect() {
                    if (!_senpaLive()) return;
                    var SenpaModule = window._SenpaModule;
                    if (!SenpaModule || !SenpaModule.create) {
                        _senpaFail('WASM module not loaded or missing create()', false);
                        return;
                    }
                    /* Query as Delta / the official client: po = page host, tid = 32-hex id made once per session. */
                    if (!window._senpaTid) {
                        var tidBytes = crypto.getRandomValues(new Uint8Array(16));
                        window._senpaTid = Array.prototype.map.call(tidBytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
                    }
                    var senpaPo = location.host || 'unknown';
                    if (location.pathname.startsWith('/web/mobile') && !senpaPo.startsWith('mobile.')) senpaPo += '/mobile';
                    var senpaUrl = t + '?' + new URLSearchParams({ po: senpaPo, tid: window._senpaTid }).toString();
                    // Module.create() wraps WebSocket with anti-cheat WASM layer
                    /** @type {WebSocket | null} the WASM socket (a WebSocket-like object of senpa_module.js) */
                    var senpaSock: WebSocket | null = null;
                    /* not ours either once the connection watchdog closed it (_lmConnWatchClosed): it stays
                     * app.socket, as after any close, but onClose already ran for it */
                    var _senpaOurs = function () {
                        return _senpaLive() && (senpaSock === null || (self.socket === senpaSock && self._lmConnWatchClosed !== senpaSock));
                    };
                    senpaSock = SenpaModule.create(
                        senpaUrl,
                        /** @param {unknown} a */
                        function onOpen(a: unknown) {
                            // Defer to microtask so socket is fully initialized
                            queueMicrotask(function() { if (_senpaOurs()) app.onOpen(); });
                        },
                        /** @param {LmSocketClose} a */
                        function onClose(a: LmSocketClose) {
                            if (_senpaOurs()) app.onClose(a);
                        },
                        /** @param {ArrayBuffer} a the frame's bytes */
                        function onMessage(a: ArrayBuffer) {
                            if (!_senpaOurs()) return;
                            // WASM passes raw data, wrap in MessageEvent
                            var msg = { data: a };
                            app.onMessage(msg);
                        },
                        /** @param {unknown} a */
                        function onError(a: unknown) {
                            if (_senpaOurs()) app.onError(a);
                        }
                    );
                    self.socket = senpaSock;
                    if (window.application && typeof window.application._lmQuickOnSocket === 'function') {
                        window.application._lmQuickOnSocket(self, _connectSeq, self.socket);
                    }
                    /* a socket that never opens is closed after 10 s, as on the other servers (_lmConnWatch:
                     * the state decides when the WASM socket has no readyState); not when create() already
                     * reported a close (onClose ran) */
                    if (self._lmConnState === 'connecting') self._lmConnWatch(senpaSock, 'open');
                    // Wrap send to go through WASM socket
                    var _origSenpaSend = self.socket && self.socket.send ? self.socket.send.bind(self.socket) : null;
                    if (_origSenpaSend) {
                        self._senpaSend = _origSenpaSend;
                    }
                }

                // Lazy-load the WASM module if not already loaded
                if (window._SenpaModule && window._SenpaModule.create) {
                    _senpaDoConnect();
                } else {
                    /* Load the script once (shared promise); every connect() waits on it. */
                    if (!window._senpaModuleLoad) {
                        console.log('%c[Senpa]%c Loading WASM module...', 'color:#fa3', 'color:inherit');
                        window._senpaModuleLoad = /** @type {Promise<void>} */ ((new Promise(function (resolve, reject) {
                            var script = document.createElement('script');
                            script.src = 'https://www.legendmod.ml/LMexpress/engine/senpa_module.js';
                            script.onload = function() {
                                // WASM module needs time to initialize (onRuntimeInitialized)
                                var _waitStart = Date.now();
                                var _waitForInit = setInterval(function() {
                                    if (window._SenpaModule && window._SenpaModule.create) {
                                        clearInterval(_waitForInit);
                                        console.log('%c[Senpa]%c WASM module ready', 'color:#fa3', 'color:inherit');
                                        resolve();
                                    } else if (Date.now() - _waitStart > 10000) {
                                        clearInterval(_waitForInit);
                                        reject(new Error(lmT('game1.senpa.noInit')));
                                    }
                                }, 100);
                            };
                            script.onerror = function() {
                                reject(new Error(lmT('game1.senpa.noLoad')));
                            };
                            document.head.appendChild(script);
                        })) as Promise<void>);
                        /* A failed load may be retried by the next connect(). */
                        window._senpaModuleLoad.catch(function () {
                            window._senpaModuleLoad = null;
                        });
                    }
                    window._senpaModuleLoad.then(_senpaDoConnect, /** @param {Error} err */ function (err: Error) {
                        _senpaFail(err.message, true);
                    });
                }

                application.getWS(self.ws);
                application.sendServerJoin();
                application.sendServerData();
                application.displayLeaderboard('');
                application.setAnimatedRainbowColor();
                if (window.master && window.master.onConnect) window.master.onConnect();
                self.play = false;
                self.totalPlayerMass = parseInt(/** @type {string} */ ((localStorage.getItem("totalPlayerMass")) as string), 10) || 0; /* none stored: parseInt(null) is NaN, so 0 */
                self.replayfunctions();
                return;
            }

            /*
             * Agario-to-agario server switch: wait for the old socket's
             * close frame to reach the server before creating the new one.
             * This prevents the brief dual-session overlap that triggers
             * disconnect reason 3 ("logged in elsewhere").
             *
             * Non-agario paths and first connections (_needCloseWait=false)
             * proceed immediately.
             */
            /* _needCloseWait: _oldSocket is there */
            if (_needCloseWait && /** @type {WebSocket} */ ((_oldSocket) as WebSocket).readyState !== WebSocket.CLOSED) {
                var _self = this;
                var _connectUrl = t;
                var _resumed = false;

                function _resumeConnect() {
                    if (_resumed) return;
                    _resumed = true;
                    clearTimeout(_fallbackTimer);
                    /** @type {WebSocket} */ ((_oldSocket) as WebSocket).onclose = null;
                    /* A newer connect() already replaced this one. */
                    if (_self._connectSeq !== _connectSeq) return;
                    //console.log('[LM] Old socket closed, creating new connection to: ' + _connectUrl);
                    _self._finishConnect(_connectUrl, app);
                }

                /** @type {WebSocket} */ ((_oldSocket) as WebSocket).onclose = _resumeConnect;
                var _fallbackTimer = setTimeout(_resumeConnect, 300);
                return;
            }

            this._finishConnect(t, app);

        },
        /*
         * _finishConnect — create the WebSocket and run post-connect setup.
         *
         * Extracted from connect() so it can be called either immediately
         * (non-agario, first connection) or after the old agario socket's
         * onclose fires (agario-to-agario server switch).
         */
        _finishConnect(url, app) {
            /* Never leave a previous game socket alive and bound to our handlers. */
            if (this.socket) {
                try {
                    this.socket.onopen = null;
                    this.socket.onmessage = null;
                    this.socket.onerror = null;
                    this.socket.onclose = null;
                    this.socket.close();
                } catch (e) { }
            }
            this.socket = new WebSocket(url);
            if (window.application && typeof window.application._lmQuickOnSocket === 'function') {
                window.application._lmQuickOnSocket(this, this._connectSeq || 0, this.socket);
            }
            /* events of a replaced socket / older connect() do not reach app (socket and _connectSeq) */
            var _lmSock = this.socket;
            var _lmSeq = this._connectSeq;
            var _lmLive = function () { if (app.socket === _lmSock && app._connectSeq === _lmSeq) return true; window.lmCounters && window.lmCounters.inc('obsoleteSocketCallbacks'); return false; };
            /* _lwIntegrity: play.html's P2P WebSocket proxy marks its hash:// sockets false (no keys) */
            this.connectionIntegrity = typeof this.socket._lwIntegrity === "boolean" ? this.socket._lwIntegrity : (Boolean(this.integrity) || this.serverType === 'deltio');
            this.socket.binaryType = 'arraybuffer';
            var _lmOpenAddr = _lmAddrParts(url), _lmOpenHost = _lmOpenAddr.host, _lmOpenPath = _lmOpenAddr.path;
            /* the replay URL reaches no server: its late error/close must not wipe a replay
             * that is already playing (connection-level flush of border, own cells, cells) */
            var _lmReplaySock = _lmOpenHost === 'imsolo.pro.replay';
            /* a socket that never opens is closed after 10 s (delt.io 8 s), every server type (_lmConnWatch) */
            if (!_lmReplaySock) this._lmConnWatch(this.socket, 'open');
            this.socket.onopen = function () {
                if (!_lmLive()) return;
                app.onOpen();
                if (window.master && window.master.onConnect) {
                    window.master.onConnect();
                }
                if (_lmOpenPath.indexOf('/el-room/') !== -1 && typeof window._lmRoomOnOpen === 'function') {
                    try { window._lmRoomOnOpen(url); } catch (e) { }
                }
                try { window._lmLastServerSet && window._lmLastServerSet(url); } catch (e) { }
            };
            if (_lmReplaySock) this._lmConnTo('replay', 'replay url');
            this.socket.onmessage = function (t) {
                /* a message still queued from a replaced socket (map border, cells) is not this server's */
                if (!_lmLive()) return;
                app.onMessage(t);
            };
            this.socket.onerror = function (t) {
                if (_lmReplaySock || !_lmLive()) return;
                /* Enhanced delt.io error logging */
                if (app.serverType === 'deltio') {
                    console.error('%c[delt.io]%c WebSocket error on ' + (app.ws || url), 'color:#e44', 'color:inherit', t);
                }
                app.onError(t);
            };
            this.socket.onclose = function (t) {
                if (_lmReplaySock || !_lmLive()) return;
                /* Enhanced delt.io close logging */
                if (app.serverType === 'deltio') {
                    var _dtCode = t ? t.code : '?';
                    var _dtReason = t && t.reason ? t.reason : 'no reason';
                    var _dtClean = t ? t.wasClean : false;
                    console.warn('%c[delt.io]%c Connection closed: code=' + _dtCode + ' reason="' + _dtReason + '" clean=' + _dtClean + ' url=' + (app.ws || url), 'color:#e44', 'color:inherit');
                }
                app.onClose(t);
            };
            // Imsolo/Agar2 heartbeat: send 0xFE every 2 seconds to keep connection alive
            if (this.imsoloHeartbeatInterval) clearInterval(this.imsoloHeartbeatInterval);
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                var self = this;
                var hbSocket = this.socket;
                this.imsoloHeartbeatInterval = setInterval(function () {
                    if (self.socket === hbSocket && hbSocket.readyState === WebSocket.CONNECTING) {
                        return; // slow handshake: wait instead of stopping the heartbeat for good
                    }
                    if (self.socket === hbSocket && hbSocket.readyState === WebSocket.OPEN) {
                        var hb = self.createView(1);
                        hb.setUint8(0, 254); // 0xFE
                        self.sendMessage(hb);
                    } else {
                        clearInterval(self.imsoloHeartbeatInterval);
                    }
                }, 2000);
            }
            // delt.io heartbeat: send 0xFE every 3 seconds to keep connection alive
            if (this._deltioHeartbeatInterval) clearInterval(this._deltioHeartbeatInterval);
            if (this.serverType === 'deltio') {
                var self = this;
                var hbSocket = this.socket;
                this._deltioHeartbeatInterval = setInterval(function () {
                    if (self.socket === hbSocket && hbSocket.readyState === WebSocket.CONNECTING) {
                        return; // still connecting, wait
                    }
                    if (self.socket === hbSocket && hbSocket.readyState === WebSocket.OPEN) {
                        var hb = self.createView(1);
                        hb.setUint8(0, 254); // 0xFE keepalive
                        self.sendMessage(hb);
                    } else {
                        clearInterval(self._deltioHeartbeatInterval);
                        self._deltioHeartbeatInterval = null;
                    }
                }, 3000);
            }
            application.getWS(this.ws);
            application.sendServerJoin();
            application.sendServerData();
            application.displayLeaderboard('');
            application.setAnimatedRainbowColor();

            this.play = false //fix

            this.totalPlayerMass = parseInt(/** @type {string} */ ((localStorage.getItem("totalPlayerMass")) as string), 10) || 0; /* none stored: parseInt(null) is NaN, so 0 */
            this.replayfunctions();
        },
        /* Connection watchdog of the main connection (a multibox unit or spectator is a Spect, spect.js,
         * with its own sockets and handlers: it never calls this). A black-holed server left the player
         * waiting for the OS TCP timeout (minutes) while connecting, or for ever in handshaking. Phase
         * 'open' (_finishConnect and the Garix / Sigmally / Senpa sockets): still CONNECTING after 10 s
         * (delt.io 8 s, as before; Senpa's WASM socket may have no readyState: the state connecting
         * alone decides); phase 'data' (onOpen): no server message 15 s after the socket opened (the
         * first message clears it, onMessage). Then the socket is closed through onClose, the usual
         * retry path (connecting / handshaking > closing by socket close). Only for the socket and
         * connect() that armed it; never for the replay URL (not armed, no server) or Practice (its
         * stand-in socket; closeConnection clears it). No socket or phase: clears the timer. */
        /** @param {WebSocket | null} [sock] @param {'open' | 'data'} [phase] */
        _lmConnWatch(sock?: WebSocket | null, phase?: 'open' | 'data') {
            if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
            if (!sock || !phase || /** @type {WebSocket & { _lmPractice?: boolean }} */ ((sock) as WebSocket & { _lmPractice?: boolean })._lmPractice) return;
            var app = this, seq = this._connectSeq;
            var ms = phase === 'open' ? (this.serverType === 'deltio' ? 8000 : 10000) : 15000;
            var watchTimer = setTimeout(function () {
                if (app._lmConnWatchTimer !== watchTimer) return;
                app._lmConnWatchTimer = null;
                if (app.socket !== sock || app._connectSeq !== seq) return;
                if (phase === 'open' ? !(app._lmConnState === 'connecting' && (typeof sock.readyState !== 'number' || sock.readyState === WebSocket.CONNECTING)) : app._lmConnState !== 'handshaking') return;
                var why = phase === 'open' ? 'connection timeout: not open after ' + ms / 1000 + ' s' : 'no data from the server ' + ms / 1000 + ' s after it opened';
                console.warn('[LM] ' + (app.ws || '') + ': ' + why + ', closing and retrying');
                /* its handlers dropped before onClose, as closeConnection does; it stays app.socket, as after
                 * any close (the play gate reads its readyState: 'closed' until the retry, lmPlayBlockReason).
                 * A Senpa WASM socket's callbacks are closures (_senpaOurs: app.socket is that socket), so
                 * its own close callback after close() would run onClose a second time: _lmConnWatchClosed
                 * marks it closed here. ws stays for the retry, target for master */
                try { sock.onopen = null; sock.onmessage = null; sock.onerror = null; sock.onclose = null; } catch (e) { }
                app._lmConnWatchClosed = sock;
                try { sock.close(); } catch (e) { }
                app.onClose({ code: 4408, reason: why, target: sock });
            }, ms);
            this._lmConnWatchTimer = watchTimer;
        },
        onOpen() {
            //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Game server socket open');
            if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
            /* Track when the connection opened — only reset reconnect counter
             * after the connection has been stable for ≥5 seconds.
             * This prevents the counter from resetting on flapping connections
             * (open → immediate close → open → immediate close loops). */
            this._connOpenTime = Date.now();
            if (this === window.legendmod) this._lmResetFreezeDetector();
            /* a new connection: the play gate's view of it starts again (lmPlayBlockReason) */
            if (this === window.legendmod) this._lmNetDiagStart();
            var self = this;
            if (this._reconnStabilityTimer) clearTimeout(this._reconnStabilityTimer);
            /* delt.io needs 30s stability before resetting reconnect counter;
             * other servers use 5s (they tend to be more stable). */
            var _stabilityDelay = this.serverType === 'deltio' ? 30000 : 5000;
            var _stableSocket = this.socket;
            var _stableSeq = this._connectSeq;
            var _stableTimer = setTimeout(function () {
                if (self._reconnStabilityTimer !== _stableTimer) return;
                self._reconnStabilityTimer = null;
                if (self.socket !== _stableSocket || self._connectSeq !== _stableSeq) return;
                if (typeof self.isSocketOpen === 'function' && !self.isSocketOpen()) return;
                var _hasRealmAuth = !!(
                    self.accessTokenSent ||
                    (window.master && (window.master.accessToken || window.master.context)) ||
                    window.loggedIn
                );
                var _freshWorldUpdate =
                    typeof self._lmLastWorldUpdate === 'number' &&
                    self._lmLastWorldUpdate > 0 &&
                    (!self._connOpenTime || self._lmLastWorldUpdate >= self._connOpenTime);
                var _diagWorld = !!(self._lmND && (!self._lmND.seq || self._lmND.seq === (_stableSeq || 0)) && self._lmND.worldApplied);
                var _hasWorld = _freshWorldUpdate || _diagWorld;
                var _hasValidTraffic = typeof self.lastValidPacket === 'number' && self.lastValidPacket > 0 && (!self._connOpenTime || self.lastValidPacket >= self._connOpenTime);
                var _realmReady = _hasRealmAuth ? (self.loginConfirmed === true) : _freshWorldUpdate;
                var _stableReady = self.integrity && self.serverType !== 'deltio' && self.serverType !== 'expandingland'
                    ? (_hasWorld || self.loginConfirmed === true)
                    : (_hasWorld || _hasValidTraffic);
                if (_stableReady) {
                    self._reconnAttempts = 0;
                    self._reconnStartTime = 0;
                }
                if (self === window.legendmod && window.master && typeof window.master._lmResetRealmRecovery === 'function') {
                    /* AUTH-R01: opening a socket for 5 s without world data or server login
                     * is not recovery; require loginConfirmed for accounts or a fresh world
                     * update on this socket for guests before rearming the reason-11 budget. */
                    if (_realmReady) {
                        window.master._lmResetRealmRecovery();
                    }
                }
                if (_stableReady && self.serverType === 'deltio') {
                    console.log('%c[delt.io]%c Connection stable for 30s — reconnect counter reset', 'color:#0a0', 'color:inherit');
                }
            }, _stabilityDelay);
            this._reconnStabilityTimer = _stableTimer;
            this.time = Date.now();
            this._lmConnTo('handshaking', 'socket open');
            this._lmConnWatch(this.socket, 'data');
            if (!window.customProtol) window.customProtol = 6
            if (!window.customClient) window.customClient = 1

            // ===== Sigmally Handshake: send "SIG 0.0.1\0" =====
            if (this.serverType === 'sigmally') {
                var hello = 'SIG 0.0.1';
                var hBuf = new ArrayBuffer(hello.length + 1);
                var hArr = new Uint8Array(hBuf);
                for (var hi = 0; hi < hello.length; hi++) hArr[hi] = hello.charCodeAt(hi);
                hArr[hello.length] = 0; // null terminator
                /** @type {WebSocket} */ ((this.socket) as WebSocket).send(hBuf); /* the socket that just opened */
                this.connectionOpened = true;
                // Start Sigmally ping interval (every 5 seconds)
                var self = this;
                if (this.sigPingInterval) clearInterval(this.sigPingInterval);
                this.sigPingInterval = setInterval(function () {
                    if (self.isSocketOpen() && self.sigOpcodeMap && self.sigHandshakeDone) {
                        var pw = new ArrayBuffer(3);
                        var pv = new DataView(pw);
                        pv.setUint8(0, self.sigOpcodeMap[254]);
                        pv.setUint16(1, (self.sigPingId = (self.sigPingId + 1) % 65536), true);
                        self.socket.send(pw);
                        self.pingTime = Date.now();
                    }
                }, 5000);
                console.log('%c[Sigmally]%c Handshake: sent hello "' + hello + '"', 'color:#3af', 'color:inherit');
            }
            // ===== Senpa Handshake: server sends init first, no client hello =====
            else if (this.serverType === 'senpa') {
                this.connectionOpened = true;
                // Start Senpa ping interval (every 5 seconds)
                var self = this;
                if (this._senpaPingInterval) clearInterval(this._senpaPingInterval);
                this._senpaPingInterval = setInterval(function () {
                    if (self.isSocketOpen()) {
                        var pw = new ArrayBuffer(1);
                        var pv = new DataView(pw);
                        pv.setUint8(0, 30); // Senpa ping opcode
                        self.socket.send(pw);
                        self.pingTime = Date.now();
                    }
                }, 5000);
                console.log('%c[Senpa]%c Connected, waiting for server init', 'color:#fa3', 'color:inherit');
            }
            // ===== Garix Handshake: opcode 171 instead of 254/255 =====
            else if (this.serverType === 'garix') {
                this.garixProtocol = 1;
                this.garixClientTime = Math.floor(Date.now() / 1000);
                var gView = this.createView(9);
                gView.setUint8(0, 171); // 0xAB
                gView.setUint32(1, this.garixProtocol, true);
                gView.setUint32(5, this.garixClientTime, true);
                this.sendBuffer(gView);
                this.connectionOpened = true;
                /* Keepalive from onOpen, as Delta does: waiting for DualInfo (161)
                 * let the server drop the client after 8 s when 161 was late. */
                this._startGarixPing();
                console.log('%c[Garix]%c Handshake step 1: sent opcode 171 (proto=' + this.garixProtocol + ' time=' + this.garixClientTime + ')', 'color:#f8a', 'color:inherit');
            } else {
                // ===== Standard Handshake: 0xFE + 0xFF =====
                var view = this.createView(5);
                view.setUint8(0, 254);
                if (!this.connectionIntegrity) {
                    view.setUint32(1, window.customProtol, true);
                    window.gameBots.protocolVersion = window.customProtol
                } else {
                    /* master.protocolVersion is the one source (setProtocolVersion changes only it;
                     * spect.js reads it too): the player's copy follows it at every handshake, and
                     * the in-page bots get the version the player sent */
                    if (window.master && window.master.protocolVersion != null) this.protocolVersion = window.master.protocolVersion;
                    view.setUint32(1, this.protocolVersion, true);
                    window.gameBots.protocolVersion = this.protocolVersion;
                }
                //			
                //if (LM.ws.includes("imsolo.pro") || window.protocol6){ view.setUint32(1, 6, true); } //protocol 6 and 5
                //else if (window.protocol5){ view.setUint32(1, 5, true); } // Protocol 5


                var _ok254 = this.sendMessage(view);
                if (this._lmND && (!this._lmND.seq || this._lmND.seq === (this._connectSeq || 0))) {
                    this._lmND.sent254 = _ok254 === true;
                }
                view = this.createView(5);
                view.setUint8(0, 255);
                var _sent255Before80 = false;
                if (!this.connectionIntegrity) {
                    view.setUint32(1, window.customClient, true);
                    window.gameBots.clientVersion = window.customClient

                    if (/** @type {string} */ ((LM.ws) as string).includes("cellz.io")) { /* set by connect() */
                        _sent255Before80 = this.sendMessage(view) === true;
                        view.setUint8(0, 80);
                    }
                } //protocol 6 and 5
                else {
                    /* delt.io: version 0 disables Delta's cipher (no 241 key), and
                     * sendMessage waits for that key, so always send a real version. */
                    this._deltioClientVersion = this.clientVersion || 31200;
                    view.setUint32(1, this.serverType === 'deltio' ? this._deltioClientVersion : this.clientVersion, true);
                    window.gameBots.clientVersion = this.clientVersion;
                    //new
                    /* 3s, the same cadence Delta uses on official servers */
                    if (!this.pingInterval) this.pingInterval = setInterval(ReqPing, 3000);
                    //this.sendPong();				
                }

                //
                //if (LM.ws.includes("imsolo.pro") || window.protocol6){ view.setUint32(1, 1, true); } //protocol 6 and 5
                //else if (window.protocol5){ view.setUint32(1, 1332175218, true); } // Protocol 5

                var _okTail = this.sendMessage(view) === true;
                this.connectionOpened = true;
                if (this._lmND && (!this._lmND.seq || this._lmND.seq === (this._connectSeq || 0))) {
                    this._lmND.sent255 = _sent255Before80 || (!(!this.connectionIntegrity && /** @type {string} */ ((LM.ws) as string).includes("cellz.io")) && _okTail);
                }
            } // end of non-garix handshake

            /* Private server login: trigger Google/Facebook OAuth.
             * On real agar.io this is called from opcode 241 handler.
             * On Expanding Land, login is deferred until the LW beacon
             * (opcode 240+'LW') arrives — see the LW beacon handler in
             * the default: case of the message switch.
             * For OTHER private servers (imsolo etc.), use a delayed fallback. */
            if (this._lmLoginTimer) { clearTimeout(this._lmLoginTimer); this._lmLoginTimer = null; }
            if (window.master && window.master.login) {
                /* Only use timeout fallback for NON-EL private servers.
                 * Official agar.io uses opcode 241 and EL triggers login from the LW beacon handler. */
                if (this.serverType !== 'expandingland' && this.serverType !== 'agario' && !this.isLegendWorld) {
                    var _loginSelf = this;
                    var _loginSock = this.socket;
                    var _loginSeq = this._connectSeq;
                    var loginTimer = setTimeout(function () {
                        if (_loginSelf._lmLoginTimer !== loginTimer) return;
                        _loginSelf._lmLoginTimer = null;
                        if (_loginSelf.socket !== _loginSock || _loginSelf._connectSeq !== _loginSeq || !_loginSelf.isSocketOpen()) return;
                        if (_loginSelf.serverType === 'expandingland' || _loginSelf.serverType === 'agario' || _loginSelf.isLegendWorld || _loginSelf._lmConnState === 'practice') return;
                        if (window.master && window.master.login) window.master.login();
                    }, 200);
                    this._lmLoginTimer = loginTimer;
                }
            }
            /*
             * Complete a World Spectate request that was made before the
             * primary game socket finished its normal LM handshake.
             *
             * The URL and server-type checks prevent stale intent from being
             * sent to a replacement connection.
             */
            if (
                this._worldSpectatePending &&
                this._worldSpectatePendingUrl ===
                this.ws &&
                this.serverType ===
                'expandingland' &&
                this.isSocketOpen() &&
                this._lmConnIs('live')
            ) {
                this._lmClearWorldSpectatePending();

                this.sendAction(
                    55
                );
                this._isWorldSpectating = true;
                this.isFreeSpectate = false; /* as the World Spectate button does */
                this._worldSpecPanX = 0;
                this._worldSpecPanY = 0;
            }

            /* Show/hide World Spectate button reactively on server connect.
             * Handles auto-connect from expanding.land where the URL field
             * may be empty at the time setMainButtons() first checks it. */
            if (window._lwUpdateWorldSpecBtn) window._lwUpdateWorldSpecBtn();
            if (window.application && typeof window.application._lmQuickWake === 'function') window.application._lmQuickWake(this);
        },
    });
    window._lmCore_ws_client = true;
})();
