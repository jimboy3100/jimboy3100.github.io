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
        /** @param {LmSocketMessage | DataView} message the socket's message; reused below for the DataView of its bytes */
        onMessage(message: LmSocketMessage | DataView) {
            /* when the page handled the last message (the play gate, lmPlayBlockReason) */
            var _lmNd = this._lmND;
            if (_lmNd) _lmNd.msgAt = performance.now();
            /* the first server data ends the connection watchdog (_lmConnWatch) */
            if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
            if (this._lmConnState === 'handshaking') this._lmConnRx();

            //console.log(message.data)

            // ===== Sigmally Protocol Handling =====
            if (this.serverType === 'sigmally') {
                var raw = new Uint8Array(/** @type {LmSocketMessage} */ ((message) as LmSocketMessage).data);
                if (!this.sigHandshakeDone) {
                    // First message: hello echo + 256-byte opcode mapping table
                    // Read zero-terminated hello string
                    var helloEnd = 0;
                    while (helloEnd < raw.length && raw[helloEnd] !== 0) helloEnd++;
                    var textDec = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder('utf-8'));
                    var helloStr = textDec.decode(raw.subarray(0, helloEnd));
                    if (helloStr !== 'SIG 0.0.1') {
                        console.warn('%c[Sigmally]%c Invalid hello response: "' + helloStr + '", disconnecting', 'color:#3af', 'color:inherit');
                        /** @type {WebSocket} */ ((this.socket) as WebSocket).close(); /* the socket the message came from */
                        return;
                    }
                    // Next 256 bytes are the opcode mapping table (qe)
                    var mapStart = helloEnd + 1; // skip null terminator
                    if (raw.length < mapStart + 256) {
                        console.warn('%c[Sigmally]%c Hello response too short for opcode map', 'color:#3af', 'color:inherit');
                        /** @type {WebSocket} */ ((this.socket) as WebSocket).close(); /* the socket the message came from */
                        return;
                    }
                    this.sigOpcodeMap = new Uint8Array(256); // qe: outgoing encode
                    this.sigOpcodeMapInverse = new Uint8Array(256); // Re: incoming decode
                    for (var mi = 0; mi < 256; mi++) {
                        this.sigOpcodeMap[mi] = raw[mapStart + mi];
                    }
                    for (var ri = 0; ri < 256; ri++) {
                        this.sigOpcodeMapInverse[this.sigOpcodeMap[ri]] = ri;
                    }
                    this.sigHandshakeDone = true;
                    console.log('%c[Sigmally]%c Handshake complete — opcode map received', 'color:#3af', 'color:inherit');
                    if (window.application && typeof window.application._lmQuickWake === 'function') window.application._lmQuickWake(this);
                    return;
                }

                // Subsequent messages: decode opcode byte 0 through inverse map
                // Modify in-place before creating DataView
                if (raw.length === 0) return; // empty frame: getUint8(0) would throw
                raw[0] = /** @type {Uint8Array} */ ((this.sigOpcodeMapInverse) as Uint8Array)[raw[0]]; /* set with sigHandshakeDone */
                var data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
                var opcode = data.getUint8(0);

                /* the parsers ran outside handleMessage's guard: a cut packet threw out of onmessage */
                try {
                switch (opcode) {
                    case 16:
                        // Sigmally cell update (different format from agar.io)
                        if (this._lmND) this._lmWuRx();
                        this._handleSigmallyCellUpdate(data);
                        break;
                    case 17: {
                        // Viewport: same as agar.io — Float32 x, y, scale
                        if (data.byteLength < 13) break;
                        var vx = data.getFloat32(1, true);
                        var vy = data.getFloat32(5, true);
                        var vs = data.getFloat32(9, true);
                        /* as agar.io's opcode 17: only a multibox frame keeps the camera */
                        if (!this._lmMbFramed) {
                            this.viewX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(vx) : vx;
                            this.viewY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(vy) : vy;
                        }
                        this.viewXTrue = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(vx) : vx;
                        this.viewYTrue = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(vy) : vy;
                        this.scale = vs;
                        break;
                    }
                    case 32: {
                        // Own cell ID
                        if (data.byteLength < 5) break;
                        var cellId = data.getUint32(1, true);
                        this.playerCellIDs.push(cellId);
                        if (this._playerCellIDSet) this._playerCellIDSet.add(cellId);
                        if (!this.play) {
                            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
                            this._lmLife = (this._lmLife || 0) + 1; /* a new life (lifeGeneration) */
                            this.play = true;
                            this._lmSpawnEndsSpectate();
                            application.hideMenu();
                            this.playerColor = null;
                            if (application._lmQuickNotifySpawn) application._lmQuickNotifySpawn(this);
                            application.onPlayerSpawn();
                            window.userBots.isAlive = true;
                            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                        }
                        break;
                    }
                    case 49: {
                        // Sigmally leaderboard: [count:u32] then per-entry [id:u32][nick:utf8\0][u32][u32]
                        this._handleSigmallyLeaderboard(data);
                        break;
                    }
                    case 64: {
                        // Map bounds: 4x Float64
                        if (data.byteLength < 33) break;
                        var minX = data.getFloat64(1, true);
                        var minY = data.getFloat64(9, true);
                        var maxX = data.getFloat64(17, true);
                        var maxY = data.getFloat64(25, true);
                        /* the one border path of every server (economy-handlers.js): the connection's
                         * border snapshot (_lmServerBorder), setMapOffset's private-server map (bounds,
                         * mapOffsetX = -(min + max) / 2, mapSize / mapOffset) and LMEvents connectionReady.
                         * An invalid border changes nothing. */
                        if (!this._lmOnServerBorder(minX, minY, maxX, maxY, 'sigmally')) break;
                        this.mapSizeW = maxX - minX;
                        this.mapSizeH = maxY - minY;
                        console.log('%c[Sigmally]%c Map bounds: ' + minX + ',' + minY + ' → ' + maxX + ',' + maxY, 'color:#3af', 'color:inherit');
                        break;
                    }
                    case 18:
                        // ClearAll: the whole world goes
                        this.flushCellsData(false);
                        break;
                    case 20:
                        // ClearOwned: only which cells are ours (as agar.io's 20)
                        this._lmClearOwned();
                        break;
                    case 254: {
                        // Pong response
                        if (this.pingTime) {
                            this.ping = Date.now() - this.pingTime;
                        }
                        break;
                    }
                    default:
                        // For any other opcodes, pass through to normal handler
                        // (opcode already decoded, DataView is ready)
                        break;
                }
                } catch (eSg) {
                    this._lmBadPacket('Sigmally', opcode, raw.length, eSg);
                }
                return;
            }

            // ===== Senpa Protocol Handling =====
            if (this.serverType === 'senpa') {
                var raw = new Uint8Array(/** @type {LmSocketMessage} */ ((message) as LmSocketMessage).data);
                if (raw.length < 1) return;
                // Simple Reader for sequential binary parsing
                var _off = { v: 0 };
                var dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
                function rU8() { var v = dv.getUint8(_off.v); _off.v += 1; return v; }
                function rU16() { var v = dv.getUint16(_off.v, true); _off.v += 2; return v; }
                function rI32() { var v = dv.getInt32(_off.v, true); _off.v += 4; return v; }
                function rU32() { var v = dv.getUint32(_off.v, true); _off.v += 4; return v; }
                function rU24() { var b0 = dv.getUint8(_off.v); var b1 = dv.getUint8(_off.v+1); var b2 = dv.getUint8(_off.v+2); _off.v += 3; return (b0 << 16) | (b1 << 8) | b2; }
                /* Senpa string lengths are u8 (Delta readUTF16StringLength /
                 * readUTF8StringLength); all len units are always consumed. */
                function rUTF16Len() {
                    var len = rU8();
                    var s = '';
                    for (var i = 0; i < len; i++) s += String.fromCharCode(rU16());
                    return s;
                }
                function rZTStringLen() {
                    var len = rU8();
                    var s = '';
                    for (var i = 0; i < len; i++) s += String.fromCharCode(rU8());
                    return s;
                }

                var opcode = rU8();
                var self = this;

                /* A packet cut short makes a reader throw a RangeError: caught below, so it does
                 * not escape into the WASM module that calls this (the main handleMessage does
                 * the same). Each record is read whole before it is applied. */
                try {
                switch (opcode) {
                    case 0: { // Init
                        /* worldSize u32, clientID u16, count u8, count x u16: all there before the
                         * map changes or the auth is sent */
                        if (raw.length < 8 || raw.length < 8 + raw[7] * 2) throw new RangeError('init cut short');
                        var worldSize = rU32();
                        var clientID = rU16();
                        var count = rU8();
                        self._senpaMyClientID = clientID;

                        /* map bounds 0..worldSize through the one border path (_lmOnServerBorder: the
                         * border snapshot, setMapOffset's private-server map, LMEvents connectionReady) */
                        if (self._lmOnServerBorder(0, 0, worldSize, worldSize, 'senpa')) self.mapSizeW = self.mapSizeH = worldSize;

                        // Read player IDs
                        for (var pi = 0; pi < count; pi++) {
                            rU16(); // playerID — unused for now
                        }

                        // Send auth after init
                        if (!self._senpaAuthSent) {
                            // Send opcode 13: auth token
                            var authToken = 'null';
                            var authBuf = new ArrayBuffer(1 + 2 + authToken.length * 2);
                            var authDV = new DataView(authBuf);
                            var ao = 0;
                            authDV.setUint8(ao, 13); ao += 1;
                            authDV.setUint16(ao, authToken.length, true); ao += 2;
                            for (var ai = 0; ai < authToken.length; ai++) {
                                authDV.setUint16(ao, authToken.charCodeAt(ai), true);
                                ao += 2;
                            }
                            /** @type {WebSocket} */ ((self.socket) as WebSocket).send(authBuf); /* the socket the message came from */
                            self._senpaAuthSent = true;
                        }
                        if (window.application && typeof window.application._lmQuickWake === 'function') {
                            window.application._lmQuickWake(self);
                        }

                        console.log('%c[Senpa]%c Init: worldSize=' + worldSize + ' clientID=' + clientID + ' count=' + count, 'color:#fa3', 'color:inherit');
                        break;
                    }
                    case 1: { // Map resize
                        var worldSize = rU32();
                        /* as Init: through the one border path */
                        if (self._lmOnServerBorder(0, 0, worldSize, worldSize, 'senpa')) self.mapSizeW = self.mapSizeH = worldSize;
                        break;
                    }
                    case 7: { // Captcha request
                        var loggedUsersOnly = rU8();
                        var captchaVersion = rU8();
                        console.warn('%c[Senpa]%c Captcha requested (version=' + captchaVersion + ', loggedOnly=' + loggedUsersOnly + ') — not implemented', 'color:#fa3', 'color:inherit');
                        /* Delta solves it (Turnstile / reCAPTCHA v2 / v3) and answers opcode 14
                         * before spawning; LM cannot, so say why spawns may be refused. */
                        if (captchaVersion >= 1 && captchaVersion <= 3 && window.toastr) {
                            toastr.warning(lmT('game1.senpa.captcha'));
                        }
                        break;
                    }
                    case 8: { // Handshake done → send auth
                        if (!self._senpaAuthSent) {
                            var authToken = 'null';
                            var authBuf = new ArrayBuffer(1 + 2 + authToken.length * 2);
                            var authDV = new DataView(authBuf);
                            var ao = 0;
                            authDV.setUint8(ao, 13); ao += 1;
                            authDV.setUint16(ao, authToken.length, true); ao += 2;
                            for (var ai = 0; ai < authToken.length; ai++) {
                                authDV.setUint16(ao, authToken.charCodeAt(ai), true);
                                ao += 2;
                            }
                            /** @type {WebSocket} */ ((self.socket) as WebSocket).send(authBuf); /* the socket the message came from */
                            self._senpaAuthSent = true;
                        }
                        if (window.application && typeof window.application._lmQuickWake === 'function') {
                            window.application._lmQuickWake(self);
                        }
                        console.log('%c[Senpa]%c Handshake done, auth sent', 'color:#fa3', 'color:inherit');
                        break;
                    }
                    case 10: { // Clients update
                        var added = rU8();
                        while (added-- > 0) {
                            var cid = rU16();
                            var isBot = rU8();
                            /** @type {string | null} */
                            var nick: string | null = rUTF16Len();
                            /** @type {string | null} */
                            var team: string | null = rUTF16Len();
                            var color = rU24();
                            var hasReserved = rU8();
                            var clanTag = rUTF16Len(); /* senpa.io client 2026: clan tag after the reserved-name byte */
                            self._senpaClients[cid] = { name: nick, color: color, team: team, isBot: !!isBot };
                        }
                        var updated = rU8();
                        while (updated-- > 0) {
                            var cid = rU16();
                            var flags = rU8();
                            var hasNick = !!(flags & 1);
                            var hasTeam = !!(flags & 2);
                            var hasColor = !!(flags & 4);
                            var nick = hasNick ? rUTF16Len() : null;
                            var team = hasTeam ? rUTF16Len() : null;
                            var color = hasColor ? rU24() : 0;
                            var hasReserved = hasColor ? rU8() : 0;
                            if (flags & 8) rUTF16Len(); /* clan tag */
                            var c = self._senpaClients[cid];
                            if (c) {
                                if (hasNick) c.name = nick;
                                if (hasTeam) c.team = team;
                                if (hasColor) c.color = color;
                            }
                        }
                        var removed = rU8();
                        while (removed-- > 0) {
                            var cid = rU16();
                            delete self._senpaClients[cid];
                        }
                        break;
                    }
                    case 11: { // Players update
                        var added = rU8();
                        while (added-- > 0) {
                            var pid = rU16();
                            var cid = rU16();
                            var color = rU24();
                            /** @type {string | null} */
                            var skin: string | null = rZTStringLen();
                            rU32(); /* senpa.io client 2026: hat id after the skin */
                            self._senpaPlayers[pid] = { clientID: cid, color: color, skin: skin };
                        }
                        var updated = rU8();
                        while (updated-- > 0) {
                            var pid = rU16();
                            var flags = rU8();
                            var hasColor = !!(flags & 1);
                            var hasSkin = !!(flags & 2);
                            var color = hasColor ? rU24() : 0;
                            var skin = hasSkin ? rZTStringLen() : null;
                            if (flags & 4) rU32(); /* hat id */
                            var p = self._senpaPlayers[pid];
                            if (p) {
                                if (hasColor) p.color = color;
                                if (hasSkin) p.skin = skin;
                            }
                        }
                        var removed = rU8();
                        while (removed-- > 0) {
                            var pid = rU16();
                            delete self._senpaPlayers[pid];
                        }
                        break;
                    }
                    case 20: { // World updates (cells)
                        /* Cells are built like garixUpdateCells/updateCells: indexedCells +
                         * ogarbasicassembly, removed through removeCell(). Positions get the
                         * map rotation (Delta receiveX/receiveY). */
                        if (self._lmND) self._lmWuRx();
                        /* All or nothing, as updateCells: the whole packet is walked first
                         * (_lmSenpaWorldWalk, its layout) and only then applied, by the same walk
                         * handing over each part, so a packet cut short or malformed in any section
                         * changes nothing (no eat, cell, move, removal, anti-cheat array or own
                         * death) and is not counted in packets/s; the RangeError is counted once by
                         * _lmBadPacket (invalidPackets). */
                        if (self._lmSenpaWorldWalk(raw, null) < 0) throw new RangeError('world update cut short');
                        self.megaFFAscore();
                        self.time = Date.now();
                        self.removePlayerCell = false;
                        var senpaFlipX = !!window.legendmod.vector[window.legendmod.vnr][0];
                        var senpaFlipY = !!window.legendmod.vector[window.legendmod.vnr][1];
                        var senpaHex = /** @param {number} c */ function (c: number) { return '#' + ('00000' + (c >>> 0).toString(16)).slice(-6); };
                        var senpaPop = false; /* an own cell ate a virus (MergeTimerController: a pop, not a split) */
                        self._lmSenpaWorldWalk(raw, {
                            // Eat events
                            eat: function (eaterID, victimID) {
                                var eater = self.indexedCells[eaterID];
                                var victim = self.indexedCells[victimID];
                                if (victim) {
                                    if (victim.isVirus && eater && eater.isPlayerCell) senpaPop = true;
                                    if (eater) {
                                        victim.targetX = eater.x;
                                        victim.targetY = eater.y;
                                        victim.targetSize = victim.size;
                                    }
                                    // moveCell() interpolates start -> target from updateTime.
                                    victim.startX = victim.x;
                                    victim.startY = victim.y;
                                    victim.startSize = victim.size;
                                    victim.time = victim.updateTime = self.time;
                                    victim.removeCell(true);
                                }
                            },
                            // Added cells
                            add: function (r) {
                                var cellID = r.id;
                                var cx = r.x;
                                var cy = r.y;
                                if (senpaFlipX) cx = self.translateX(cx);
                                if (senpaFlipY) cy = self.translateY(cy);
                                var cSize = r.size;
                                var cellType = r.type;
                                var isFood = (cellType === 3);
                                var isVirus = (cellType === 1);
                                var isEjected = (cellType === 2);
                                var cellColor = null;
                                var cellName = '';
                                var playerID = -1;

                                if (isFood) {
                                    // Delta: HSL(|((id % 360) << 314159) % 360|, 100%, 51%)
                                    var fh = Math.abs(((cellID % 360) << 314159) % 360) / 60;
                                    var fc = (1 - Math.abs(2 * 0.51 - 1));
                                    var fx = fc * (1 - Math.abs(fh % 2 - 1));
                                    var fm = 0.51 - fc / 2;
                                    var frgb = fh < 1 ? [fc, fx, 0] : fh < 2 ? [fx, fc, 0] : fh < 3 ? [0, fc, fx] : fh < 4 ? [0, fx, fc] : fh < 5 ? [fx, 0, fc] : [fc, 0, fx];
                                    cellColor = self.rgb2Hex(Math.round((frgb[0] + fm) * 255), Math.round((frgb[1] + fm) * 255), Math.round((frgb[2] + fm) * 255));
                                } else if (isVirus) {
                                    cellColor = '#33ff33'; // virus green
                                } else if (cellType === 0) {
                                    // Player cell — read extra data
                                    playerID = r.player;
                                    cellColor = senpaHex(r.color);
                                    // Resolve name from player → client
                                    var pInfo = self._senpaPlayers[playerID];
                                    if (pInfo) {
                                        var cInfo = self._senpaClients[pInfo.clientID];
                                        if (cInfo) cellName = cInfo.name || '';
                                    }
                                } else if (cellType === 2) {
                                    // Ejected mass
                                    cellColor = senpaHex(r.color);
                                } else if (cellType === 5) {
                                    // Anti-cheat challenge array: hand it to the WASM module (Delta senpaModuleAllocArray)
                                    var acArr = r.ac;
                                    try {
                                        if (window._SenpaModule && window._SenpaModule._alloc) window._SenpaModule._alloc(8, acArr);
                                    } catch (eAc) {
                                        console.warn('%c[Senpa]%c Anti-cheat challenge failed:', 'color:#fa3', 'color:inherit', eAc);
                                    }
                                }

                                if (cellID === 5024) return; // Senpa sentinel skip

                                // Track own cells (before the cell is built, as opcode 32 does)
                                if (cellType === 0) {
                                    var ownInfo = self._senpaPlayers[playerID];
                                    if (ownInfo && ownInfo.clientID === self._senpaMyClientID) {
                                        if (self.playerCellIDs.indexOf(cellID) === -1) {
                                            self.playerCellIDs.push(cellID);
                                            if (self._playerCellIDSet) self._playerCellIDSet.add(cellID);
                                        }
                                        if (!self.play) {
                                            self._lmSpawnRetrySeq = (self._lmSpawnRetrySeq || 0) + 1;
                                            self._lmLife = (self._lmLife || 0) + 1; /* a new life (lifeGeneration) */
                                            self.play = true;
                                            self._lmSpawnEndsSpectate();
                                            application.hideMenu();
                                            self.playerColor = null;
                                            if (application._lmQuickNotifySpawn) application._lmQuickNotifySpawn(self);
                                            application.onPlayerSpawn();
                                            window.userBots.isAlive = true;
                                            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                                        }
                                    }
                                }

                                // Create/update cell
                                var cell = self.indexedCells[cellID];
                                if (!cell) {
                                    cell = new (ogarbasicassembly as LmCellConstructor)(/** @type {CellId} */ ((cellID) as CellId), cx, cy, cSize, cellColor, isFood ? 1 : 0, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                                    cell.time = self.time;
                                    cell.spectator = false;
                                    if (!isFood) {
                                        if (isVirus && defaultmapsettings.virusesRange) {
                                            indexedPush(self.viruses, cell, '_virusIdx');
                                        }
                                        indexedPush(self.cells, cell, '_cellsIdx');
                                        self._cellsDirty = true;
                                        if (!isEjected && self.playerCellIDs.indexOf(cellID) !== -1 && lmIdxOf(self.playerCells, cell, '_playerIdx') === -1) {
                                            cell.isPlayerCell = true;
                                            self.playerColor = cellColor;
                                            indexedPush(self.playerCells, cell, '_playerIdx');
                                            lmTimeAlive(self, self.playerCells.length); /* the first own cell starts the time alive */
                                        }
                                    } else {
                                        indexedPush(self.food, cell, '_foodIdx');
                                    }
                                    self.indexedCells[cellID] = cell;
                                } else if (cellColor) {
                                    cell.color = cellColor;
                                    if (cell.isFood && typeof _lmFoodBox !== 'undefined') _lmFoodBox.rev++;
                                }
                                if (cell.isPlayerCell) cellName = self.playerNick;
                                if (cellName) cell.targetNick = cellName;
                                cell.startX = cell.x;
                                cell.startY = cell.y;
                                cell.startSize = cell.size;
                                cell.targetX = cx;
                                cell.targetY = cy;
                                cell.targetSize = cSize;
                                cell.updateTime = self.time;
                            },
                            // Updated cells
                            move: function (cellID, cx, cy, cSize) {
                                if (senpaFlipX) cx = self.translateX(cx);
                                if (senpaFlipY) cy = self.translateY(cy);
                                var cell = self.indexedCells[cellID];
                                if (cell) {
                                    cell.startX = cell.x;
                                    cell.startY = cell.y;
                                    cell.startSize = cell.size;
                                    cell.targetX = cx;
                                    cell.targetY = cy;
                                    cell.targetSize = cSize;
                                    cell.updateTime = self.time;
                                }
                            },
                            // Removed cells
                            rem: function (cellID) {
                                var cell = self.indexedCells[cellID];
                                if (cell) cell.removeCell();
                                // Remove from own cells
                                var idx = self.playerCellIDs.indexOf(cellID);
                                if (idx !== -1) {
                                    self.playerCellIDs.splice(idx, 1);
                                    if (self._playerCellIDSet) self._playerCellIDSet.delete(cellID);
                                }
                            }
                        });
                        /* merge timing (LMexpress/engine/mergetimer.js): the whole packet is applied, an accepted update */
                        if (window.MergeTimerController && typeof window.MergeTimerController.onWorldCommit === 'function') window.MergeTimerController.onWorldCommit(self, self.playerCells, senpaPop);
                        // Anti-cheat answer the module stashes on CanvasCaptureMediaStreamTrack (Delta senpaModuleAlloc)
                        try {
                            var ccmst = /** @type {LmSenpaAcStash | undefined} */ ((window.CanvasCaptureMediaStreamTrack) as LmSenpaAcStash | undefined);
                            if (ccmst && ccmst.contextBufferFactory && window._SenpaModule && window._SenpaModule._alloc) {
                                window._SenpaModule._alloc(9, ccmst.contextBufferFactory);
                                ccmst.contextBufferFactory = null;
                            }
                        } catch (eAc9) {
                            console.warn('%c[Senpa]%c Anti-cheat answer failed:', 'color:#fa3', 'color:inherit', eAc9);
                        }
                        // Death check (as the Sigmally parser)
                        if (self.removePlayerCell && !self.playerCells.length) {
                            self.play = false;
                            application.onPlayerDeath();
                            /* the menu only when nothing of ours lives (lmMbDeathMenuDue) */
                            if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) application.showMenu(300);
                            window.userBots.isAlive = false;
                            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                        }
                        self.countPps();
                        break;
                    }
                    case 21: { // Leaderboard
                        /* rows as the 49/53 boards give them (own row id 'isPlayer', others their client id,
                         * which case 22's records carry as cid); a cut packet throws in a read before the
                         * board changes, so only a whole board replaces the old one */
                        var lbCount = rU8();
                        var leaderboard = [], lbPos = 0;
                        for (var li = 0; li < lbCount; li++) {
                            var lbClientID = rU16();
                            rU32(); // total mass (not shown)
                            var ci = self._senpaClients[lbClientID];
                            var lbMe = lbClientID === self._senpaMyClientID;
                            if (lbMe) lbPos = li + 1;
                            leaderboard.push({
                                nick: lbMe && self.playerNick ? self.playerNick : (ci ? (ci.name || '') : ''),
                                id: lbMe ? 'isPlayer' : lbClientID,
                                isFriend: false,
                                isBot: ci ? !!ci.isBot : false
                            });
                        }
                        self.leaderboard = leaderboard;
                        self.playerPosition = lbPos;
                        /* a whole board, as opcodes 49 / 53: its time (server list) and connection (Full Map count) */
                        self._lmLbAt = Date.now();
                        self._lmLbSeq = self._connectSeq || 0;
                        lmGhostRowsBoard(self);
                        self.handleLeaderboard();
                        break;
                    }
                    case 22: { // Minimap
                        var mapCount = rU8();
                        var ghostCells = [];
                        /* Same space as the case 20 cells: raw server coords, mirrored with the map rotation. */
                        var ghostFlipX = !!window.legendmod.vector[window.legendmod.vnr][0];
                        var ghostFlipY = !!window.legendmod.vector[window.legendmod.vnr][1];
                        for (var mi = 0; mi < mapCount; mi++) {
                            var playerID = rU16();
                            var mx = rI32();
                            var my = rI32();
                            if (ghostFlipX) mx = self.translateX(mx);
                            if (ghostFlipY) my = self.translateY(my);
                            var mSize = rU16();
                            var pInfo = self._senpaPlayers[playerID];
                            var pName = '';
                            if (pInfo) {
                                var cInfo = self._senpaClients[pInfo.clientID];
                                if (cInfo) pName = cInfo.name || '';
                            }
                            ghostCells.push({
                                x: mx, y: my,
                                rx: mx, ry: my,
                                name: pName,
                                /* his client: the id of his leaderboard row (case 21), the record's own identity (lmGhostIsRow) */
                                cid: pInfo ? pInfo.clientID : null,
                                size: mSize,
                                mass: 0,
                                inView: false
                            });
                        }
                        if (typeof ogario !== 'undefined') {
                            ogario.ghostCells = ghostCells;
                        }
                        break;
                    }
                    case 23: { // Spectate point
                        if (!self.play) {
                            /* Delta subtracts maxX/2 because it shifts its cells into centred
                             * space; LM keeps Senpa cells at raw coords (+ rotation mirror). */
                            var sx = rI32();
                            var sy = rI32();
                            if (window.legendmod.vector[window.legendmod.vnr][0]) sx = self.translateX(sx);
                            if (window.legendmod.vector[window.legendmod.vnr][1]) sy = self.translateY(sy);
                            self.viewX = sx;
                            self.viewY = sy;
                            self.viewXTrue = sx;
                            self.viewYTrue = sy;
                        }
                        break;
                    }
                    case 30: { // Pong
                        if (self.pingTime) {
                            self.ping = Date.now() - self.pingTime;
                        }
                        break;
                    }
                    case 5: { // Time left
                        rU32(); // timeLeft / 1000
                        break;
                    }
                    case 40:
                    case 41:
                    case 42:
                    case 43:
                        // Chat, server messages, server info/config — skip for now
                        break;
                    default:
                        console.log('%c[Senpa]%c Unknown opcode: ' + opcode, 'color:#fa3', 'color:inherit');
                        break;
                }
                } catch (eSp) {
                    this._lmBadPacket('Senpa', opcode, raw.length, eSp);
                }
                return;
            }

            message = new DataView(/** @type {LmSocketMessage} */ ((message) as LmSocketMessage).data);
            if (this.protocolKey) {
                message = this.shiftMessage(message, this.protocolKey ^ (this.serverType === 'deltio' ? this._deltioClientVersion : this.clientVersion));
            }
            this.handleMessage(message);


        },
        /* The one walk over a Senpa world update (onMessage opcode 20, raw: the whole packet with
         * its opcode; Delta ProtocolSenpa). Its own layout, not _lmWorldWalk's (counted records, a
         * type byte instead of flags): u16 eaten x {u32 eater, u32 victim}; u16 added x {u32 id,
         * i32 x, i32 y, u16 size, u8 type, then type 0: u16 player + u24 colour, 2: u24 colour,
         * 5: u16 n + n bytes (anti-cheat challenge), any other type nothing}; u16 moved x {u32 id,
         * i32 x, i32 y, u16 size}; u16 removed x u32 id (an id 0 ends it early, so a count bigger
         * than the packet is fine when that 0 is inside it); then optional extras, left alone.
         * Little-endian, colours big-endian u24. Without on it changes and decodes nothing: returns
         * the offset after the removals, or -1 when any section or record does not fit. With on
         * (after such a check passed) it hands over each part decoded, in packet order:
         * on.eat(eater, victim), on.add(r) (r.id, r.x, r.y, r.size, r.type, r.player, r.color, r.ac:
         * a copy of the challenge; one object, reused), on.move(id, x, y, size), on.rem(id). */
        _lmSenpaWorldWalk(raw, on) {
            var len = raw.length, o = 1, n, t, e, id,
                dv = on ? new DataView(raw.buffer, raw.byteOffset, raw.byteLength) : null,
                r = on ? /** @type {LmSenpaAddRecord} */ (({ id: 0, x: 0, y: 0, size: 0, type: 0, player: -1, color: 0, ac: null }) as LmSenpaAddRecord) : null;
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            o += 2;
            if (o + 8 * n > len) return -1;
            /* dv and r are made only with on */
            if (dv) for (; n--; o += 8) /** @type {LmSenpaWorldHandlers} */ ((on) as LmSenpaWorldHandlers).eat(dv.getUint32(o, true), dv.getUint32(o + 4, true));
            else o += 8 * n;
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            for (o += 2; n--; o = e) {
                if (o + 15 > len) return -1;
                t = raw[o + 14];
                e = o + 15 + (t === 0 ? 5 : t === 2 ? 3 : t === 5 ? 2 : 0);
                if (e > len) return -1;
                if (t === 5 && (e += raw[o + 15] | raw[o + 16] << 8) > len) return -1;
                if (dv && r) {
                    r.id = dv.getUint32(o, true);
                    r.x = dv.getInt32(o + 4, true);
                    r.y = dv.getInt32(o + 8, true);
                    r.size = dv.getUint16(o + 12, true);
                    r.type = t;
                    r.player = t === 0 ? dv.getUint16(o + 15, true) : -1;
                    id = t === 0 ? o + 17 : o + 15;
                    r.color = t === 0 || t === 2 ? raw[id] << 16 | raw[id + 1] << 8 | raw[id + 2] : 0;
                    r.ac = t === 5 ? raw.slice(o + 17, e) : null;
                    /** @type {LmSenpaWorldHandlers} */ ((on) as LmSenpaWorldHandlers).add(r);
                }
            }
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            o += 2;
            if (o + 14 * n > len) return -1;
            if (dv) for (; n--; o += 14) /** @type {LmSenpaWorldHandlers} */ ((on) as LmSenpaWorldHandlers).move(dv.getUint32(o, true), dv.getInt32(o + 4, true), dv.getInt32(o + 8, true), dv.getUint16(o + 12, true));
            else o += 14 * n;
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            for (o += 2; n--;) {
                if (o + 4 > len) return -1;
                id = (raw[o] | raw[o + 1] << 8 | raw[o + 2] << 16 | raw[o + 3] << 24) >>> 0;
                o += 4;
                if (0 === id) break;
                if (on) on.rem(id);
            }
            return o;
        },
        onError(t) {
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Game server socket error');
            this.flushCellsData();
        },
        /* Freeze detector (drawRender.render): a new connection or a closed one starts it again,
         * so the last world update and the latches of the previous server do not carry over */
        _lmResetFreezeDetector() {
            this._lmLastWorldUpdate = 0;
            this.lastPacketReceived = this.lastValidPacket = 0;
            if (window.drawRender) {
                drawRender._lmStallLogged = 0;
                drawRender._lmFreezeLogged = 0;
            }
        },
        /* Connection timing (Date.now(), 0 before the first one of this connection):
         * lastPacketReceived - any packet reached handleMessage (a ping reply or a broken one too);
         * lastValidPacket - a packet handled without a parse error (not a cut-short world update);
         * lastSuccessfulWorldUpdate - a world update (16, or 255 holding 16) read whole: the same
         * time as _lmLastWorldUpdate (freeze detector, Full Map freshness), only another name. */
        get lastSuccessfulWorldUpdate() {
            return this._lmLastWorldUpdate || 0;
        },
        /* What the play gate (lmPlayBlockReason) knows of the main connection (_lmND): whether one
         * is open (live) and since when (t0), when the page handled its last message (msgAt) and
         * its last world update (wMsgAt), and whether the tab is hidden or was shown again (visAt).
         * One object for the page, nothing is allocated per packet. A callback time is when the
         * page handled a message, not when it arrived. Started in onOpen, ended in onClose /
         * closeConnection (which detaches onclose) or by the next start, once per connection. */
        _lmNetDiagStart() {
            var d = this._lmND;
            if (!d) {
                d = this._lmND = {
                    live: false, t0: 0, hidden: false, visAt: 0, msgAt: 0, wMsgAt: 0,
                    seq: 0, openAt: 0, sent254: false, sent255: false, rx241: false, keyFailed: false, keyReady: false, worldApplied: false
                };
                try {
                    d.hidden = !!document.hidden;
                    /* d: the record made above */
                    document.addEventListener('visibilitychange', function () { /** @type {LmNetDiag} */ ((d) as LmNetDiag).hidden = !!document.hidden; /** @type {LmNetDiag} */ ((d) as LmNetDiag).visAt = performance.now(); });
                } catch (e) { }
            }
            d.msgAt = 0;
            d.wMsgAt = 0;
            d.seq = this._connectSeq || 0;
            d.sent254 = false;
            d.sent255 = false;
            d.rx241 = false;
            d.keyFailed = false;
            d.keyReady = false;
            d.worldApplied = false;
            d.live = true;
            d.openAt = d.t0 = performance.now();
        },
        /* the connection ended (once: a second end before the next start does nothing) */
        _lmNetDiagEnd() {
            var d = this._lmND;
            if (!d || !d.live) return;
            d.live = false;
            d.msgAt = 0;
            d.wMsgAt = 0;
            d.t0 = performance.now(); /* no connection open since then (a replay or Practice may still count) */
        },
        /* a world update packet (opcode 16, Senpa 20) was received */
        _lmWuRx() {
            var d = /** @type {LmNetDiag} */ ((this._lmND) as LmNetDiag); /* the callers check it */
            d.wMsgAt = d.msgAt;
            if (d.live && (!d.seq || d.seq === (this._connectSeq || 0))) {
                d.worldApplied = true;
            }
            /* Complete deferred stability retry reset if world traffic arrives after delay elapsed. */
            if ((this._reconnAttempts || 0) > 0 && !this._reconnStabilityTimer && this._connOpenTime) {
                var _wuDelay = this.serverType === 'deltio' ? 30000 : 5000;
                if (Date.now() - this._connOpenTime >= _wuDelay && (typeof this.isSocketOpen !== 'function' || this.isSocketOpen())) {
                    this._reconnAttempts = 0;
                    this._reconnStartTime = 0;
                }
            }
        },
        /* Non-secret phase classification for diagnostics (never inspect tokens, keys, or URLs). */
        _lmConnPhase() {
            var d = this._lmND;
            var seq = this._connectSeq || 0;
            if (!this._connOpenTime && (!d || d.seq !== seq || !d.openAt)) return 'connecting';
            if (d && d.seq === seq) {
                if (d.worldApplied) return 'active';
                if (this.connectionIntegrity && this.serverType !== 'deltio') {
                    if (!d.sent254 && !d.sent255) return 'handshake-sends-failed';
                    if (d.keyFailed) return 'key-generation-failed';
                    if (!d.rx241) return 'pre-241';
                } else if (this.serverType === 'deltio') {
                    if (d.keyFailed) return 'key-generation-failed';
                    if (!d.rx241 && !this.clientKey) return 'pre-241';
                }
                return 'pre-world';
            }
            if (this._lmLastWorldUpdate && (!this._connOpenTime || this._lmLastWorldUpdate >= this._connOpenTime)) return 'active';
            if (this.connectionIntegrity && !this.clientKey) return 'pre-241';
            return 'pre-world';
        },
        onClose(t) {
            var _closeSeqNow = this._connectSeq || 0;
            var _closePhase = typeof this._lmConnPhase === 'function'
                ? this._lmConnPhase()
                : (!this._connOpenTime ? 'connecting' : (this.connectionIntegrity && !this.clientKey ? 'pre-241' : 'pre-world'));
            var _closeD = this._lmND;
            var _closeDiag = (_closeD && _closeD.seq === _closeSeqNow)
                ? ('phase=' + _closePhase + ' seq=' + _closeSeqNow + ' tx254=' + !!_closeD.sent254 + ' tx255=' + !!_closeD.sent255 + ' rx241=' + !!_closeD.rx241 + ' key=' + !!_closeD.keyReady + ' world=' + !!_closeD.worldApplied)
                : ('phase=' + _closePhase + ' seq=' + _closeSeqNow);
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Game server socket close',
                /* why: close code/reason, how long it was open, handshake/login state */
                t ? ('code ' + t.code + (t.reason ? ' reason "' + t.reason + '"' : '') + (t.wasClean === false ? ' (not clean)' : '')) : '',
                this._connOpenTime ? ('after ' + (Date.now() - this._connOpenTime) + ' ms open') : 'before open',
                _closeDiag,
                this.clientKey ? '(241 key ok)' : '(no 241 key)', LM.loginConfirmed ? '(logged in)' : '(not logged in)');
            /* the closed connection, read before the LMEvents 'disconnect' below: a script's handler
             * may connect elsewhere inside it (a new ws and _connectSeq) */
            var lastWs = this.ws;
            var closeSeq = this._connectSeq;
            this._lmConnCloseStart();
            if (this === window.legendmod) this._lmResetFreezeDetector();
            if (this === window.legendmod && this._lmND) this._lmNetDiagEnd();
            this.flushCellsData();
            if (typeof celltimerstop === 'function') celltimerstop();
            if (window.MergeTimerController && typeof window.MergeTimerController.reset === 'function') window.MergeTimerController.reset();
            /* the closed socket's border must not outlive it (beacon / tab-return restore) */
            this._lmServerBorder = null;
            /* A dropped connection ends the life (the server forgets the player): the menu comes
             * back with Play, as after a death. It stayed hidden over the reconnected world, with
             * the player no longer in the game, until Esc. The multibox units end with it:
             * flushCellsData() above closed them all (flushSpecsData), so none lives on here. */
            var _lmClosedAlive = !!this.play;
            if (this === window.legendmod && this.play && !window._lmReplayQuiet) {
                this.play = false;
                if (window.application && typeof application.showMenu === 'function') application.showMenu(300);
            }
            /* C08: clear the closing socket's metadata, keepalives and stability timer BEFORE
             * LMEvents 'disconnect' so a synchronous connect() inside a subscriber never has its
             * replacement timers or metadata cleared afterwards. */
            this.isLegendWorld = false;
            LM.isLegendWorld = false;
            this._lmClearServerCounts();
            this._clearKeepalives();
            /* Stop the closing socket's delayed UI and login work before subscribers
             * can replace it; a queued callback also checks its own timer identity. */
            if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
            if (this._lmConnFxTimer) { clearTimeout(this._lmConnFxTimer); this._lmConnFxTimer = null; }
            if (this._lmLoginTimer) { clearTimeout(this._lmLoginTimer); this._lmLoginTimer = null; }
            /* Cancel the stability timer — connection wasn't stable */
            if (this._reconnStabilityTimer) { clearTimeout(this._reconnStabilityTimer); this._reconnStabilityTimer = null; }
            /* LMEvents 'disconnect': the game server closed the main connection (or it failed to
             * open). Not sent for a server switch or a closed replay: those drop onclose first */
            if (this === window.legendmod && window.LMEvents._has('disconnect')) {
                window.LMEvents.emit('disconnect', {
                    time: Date.now(),
                    server: typeof _lmHostOnly === 'function' ? _lmHostOnly(lastWs) : '',
                    code: t && +t.code || 0,
                    clean: !!(t && t.wasClean),
                    playing: _lmClosedAlive
                });
            }
            /* ── Reconnect with mutual exclusion ──
             * Two reconnect systems exist:
             *   1. master.onDisconnect() — for agar.io official servers (integrity)
             *   2. Private server auto-reconnect — for expanding.land, legendmod, etc.
             *
             * Only ONE should fire per disconnect. For Expanding Land with integrity,
             * prefer the private server path since master.onDisconnect() would try
             * to find a new agar.io server instead of reconnecting to the same one.
             *
             * A connect made inside this onClose (a 'disconnect' handler) owns the connection:
             * neither reconnect runs for the closed one.
             */
            var _lmSuperseded = (this._connectSeq || 0) !== (closeSeq || 0);
            var _lastAddr = _lmAddrParts(lastWs), _lastHost = _lastAddr.host;
            var _lmRoomWs = _lastAddr.path.indexOf('/el-room/') !== -1;
            var _lmCloseProxyTail = !_lmAddrHostIs(lastWs, ['agar.io', 'miniclippt.com'])
                ? String(lastWs || '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '') : '';
            /* serverType: an Expanding Land server reached through another host name (the beacon) */
            var _isPrivateServer = Boolean(lastWs && (this.serverType === 'expandingland' ||
                _lmAddrHostIs(lastWs, ['legendmod.ml', 'expanding.land', 'agar2.com', 'imsolo.pro', 'sigmally.com', 'delt.io', 'senpa.io', 'mi.com', 'garix.io']) ||
                /* Legacy text-addressed Senpa/Garix proxies: bounded tokens in non-official tail only */
                /(?:^|[^a-z0-9.-])(?:senpa\.io|mi\.com|garix\.io)(?:$|[^a-z0-9.-])/i.test(_lmCloseProxyTail)) &&
                /* the replay URL never connects: reconnecting to it only wiped the replayed cells */
                _lastHost !== 'imsolo.pro.replay' &&
                /* a private room URL holds a used single-use ticket: the room window offers Rejoin (new ticket) */
                !_lmRoomWs);
            /* AP-18: the server rejected this client version on this connection (opcode 128,
             * _lmClientOutdated = its _connectSeq): no automatic reconnect or server hop, and no
             * generic connection-lost message (the "Incompatible client" toast told why). A new
             * connection the user starts has another _connectSeq and works as usual. */
            var _lmOutdated = this._lmClientOutdated !== undefined && this._lmClientOutdated === (closeSeq || 0);
            if (_lmOutdated && !_lmSuperseded) {
                console.log(consoleMsgLM + ' Not reconnecting: the server rejected this client version');
                if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
                this._reconnAttempts = 0;
                this._reconnStartTime = 0;
                this._lmReconnWs = null;
                this._lmReconnGaveUpWs = null;
            }
            if (_lmRoomWs && typeof window._lmRoomOnClose === 'function') {
                try { window._lmRoomOnClose(lastWs); } catch (e) { }
            }

            /* Master reconnect — only for official agar.io, NOT private servers */
            if (this.integrity && window.master && window.master.onDisconnect && !_isPrivateServer && !_lmRoomWs && !_lmSuperseded) {
                window.master.onDisconnect({
                    ws: lastWs,
                    connectSeq: closeSeq,
                    socket: (t && (t.currentTarget || t.target)) || this.socket || null,
                    clientOutdated: _lmOutdated
                });
            }

            /* ── Private server auto-reconnect with proper backoff ── */
            if (_isPrivateServer && !_lmOutdated && !_lmSuperseded) {
                /* Cancel any pending reconnect timer to prevent parallel chains */
                if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }

                if (!this._reconnAttempts) this._reconnAttempts = 0;
                if (!this._reconnStartTime) this._reconnStartTime = Date.now();

                /* Total duration cap: give up after N minutes of continuous reconnecting */
                var _reconnElapsed = Date.now() - this._reconnStartTime;
                var _isDeltioReconn = this.serverType === 'deltio';
                var _RECONN_MAX_DURATION = _isDeltioReconn ? 300000 : 120000; /* delt.io: 5 min, others: 2 min */
                /* 8 retries (1+2+4+8+16+30+30+30 s) reach the 2-minute cap; 5 gave up after about 31 s */
                var maxAttempts = _isDeltioReconn ? 10 : 8;

                if (_reconnElapsed > _RECONN_MAX_DURATION) {
                    console.log(consoleMsgLM + ' Auto-reconnect timed out after ' + Math.round(_reconnElapsed / 1000) + 's — server appears offline');
                    this._reconnAttempts = 0;
                    this._reconnStartTime = 0;
                    this._lmReconnWs = null;
                    /* the network coming back ('online') still reopens this server */
                    this._lmReconnGaveUpWs = lastWs;
                    if (window.toastr) toastr.warning(lmT('game1.conn.lost'));
                    this._lmConnTo('gave-up', 'retries over');
                    return;
                }

                if (this._reconnAttempts < maxAttempts) {
                    this._reconnAttempts++;
                    /* first retry after ~1 s (was 3 s), doubling up to 30 s; +-20% jitter so a
                     * server restart is not hit by every player in the same instant */
                    var delay = Math.round(Math.min(1000 * Math.pow(2, this._reconnAttempts - 1), 30000) * (0.8 + Math.random() * 0.4));
                    var attempt = this._reconnAttempts;
                    console.log(consoleMsgLM + ' Auto-reconnect attempt ' + attempt + '/' + maxAttempts + ' in ' + (delay / 1000) + 's');
                    var self = this;
                    /* kept for the 'online' listener (lastWs is local here) */
                    this._lmReconnWs = lastWs;
                    /* the connection this retry is for: a connect made meanwhile owns the connection
                     * now, and the retry must not take it back to the old server */
                    var retrySeq = closeSeq;
                    var retryTimer = setTimeout(function () {
                        /* Only the current timer may release its handle. */
                        if (self._reconnTimer !== retryTimer) return;
                        self._reconnTimer = null;
                        if (self._connectSeq !== retrySeq) return;
                        console.log(consoleMsgLM + ' Reconnecting to ' + lastWs);
                        if (window.core && window.core.connect) {
                            self._lmAutoReconnect = true;
                            try { window.core.connect(lastWs); }
                            finally { self._lmAutoReconnect = false; }
                        }
                    }, delay);
                    this._reconnTimer = retryTimer;
                    this._lmConnTo('reconnect-wait', 'retry timer');
                } else {
                    console.log(consoleMsgLM + ' Auto-reconnect exhausted (' + maxAttempts + ' attempts)');
                    this._reconnAttempts = 0;
                    this._reconnStartTime = 0;
                    this._lmReconnWs = null;
                    this._lmReconnGaveUpWs = lastWs;
                    if (window.toastr) toastr.warning(lmT('game1.conn.lost'));
                    this._lmConnTo('gave-up', 'retries over');
                }
            }
            this._lmConnCloseEnd();
            if (window.application && typeof window.application._lmQuickWake === 'function') window.application._lmQuickWake(this);
        },
        /* ── Main connection state (window.legendmod; a multibox unit or spectator is a Spect with its
         * own socket and does not use these). One value, LM._lmConnState, next to the flags that
         * together described the connection; only _lmConnTo writes it, one line at each point below.
         *
         * from            event (where)                                   to
         * *               connect (connect, after the _connectSeq bump)   connecting
         * connecting      replay url (_finishConnect, imsolo.pro.replay)  replay
         * connecting      socket open (onOpen, before the hello)          handshaking
         * handshaking     server data (onMessage, 241 key in or no key    open
         *                 needed; Sigmally after its hello echo)
         * connecting /    socket close (onClose, first line; the          closing
         * handshaking /   _lmConnWatch timeouts call onClose too: not
         * open            open after 10 s, delt.io 8 s; no data 15 s)
         * closing         retry timer (onClose, private-server backoff)   reconnect-wait
         * closing         master recovery (end of onClose: onDisconnect   reconnect-wait
         *                 bumped connectionGeneration / _unexpectedFails or armed _lmRealmTimer)
         * closing         retries over (onClose, 2-minute cap or          gave-up
         *                 attempts used up)
         * closing /       master gave up (master._lmFindGaveUp set:       gave-up
         * reconnect-wait  8 drops, realm 11 twice, findServer 3x, 45 s realm watchdog, party rejoin)
         * closing         client outdated (end of onClose: opcode 128     outdated
         *                 on this connection, _lmClientOutdated === _connectSeq)
         * closing         no reconnect (end of onClose: replay, private   idle
         *                 room, unknown private host, reason 3/5/10)
         * *               disconnect (core.disconnect)                    idle
         * *               practice start (modules/practice.js)            practice
         * practice        practice end (practice teardown)                idle
         * Besides the * rows, gave-up, outdated, replay and idle have no way out (reconnect-wait:
         * master gave up); the retry timer, 'online' and Play after a give-up (_lmReopenLost) reach connecting through connect.
         *
         * An illegal step is refused (the state stays where it was), counted (lmCounters
         * illegalConnTransitions) and warned once per pair. Escape: window._lmConnLenient = true
         * counts and applies it, as before enforcement (developers/tests/reconnect.js 4c/4d walk
         * every flow with no illegal step). Read it with lmConnState() (also in lmCounters.report()).
         *
         * Flags it can replace later (one reader at a time, each with its test):
         * - connectionOpened (onOpen sets, connect clears): state is handshaking or open (or practice);
         *   moved: sendPosition, the World Spectate request in onOpen and app-menu.js's World Spectate
         *   button read _lmConnIs('live') next to isSocketOpen(). sendMessage keeps connectionOpened:
         *   the handshake 254/255 goes out in handshaking before it is set, unencrypted.
         * - socket.readyState checks in isSocketOpen callers: state handshaking / open.
         * - clientKey || !connectionIntegrity in sendMessage / sendPosition: state open (the
         *   handshake opcodes 254/255 go out in handshaking and keep their own path).
         * - _reconnTimer / _lmReconnWs truthiness: state reconnect-wait (the timer id stays for
         *   clearTimeout); _lmReconnGaveUpWs truthiness (_lmReopenLost): state gave-up.
         * - _lmAutoReconnect (connect keeps the backoff): from === reconnect-wait or gave-up.
         * - master._lmFindGaveUp / window._lwReconnecting for the main socket: gave-up /
         *   reconnect-wait (master keeps its own counters: _unexpectedFails, _lmRealmTries).
         * - _lmClientOutdated === _connectSeq in onClose / master.onDisconnect: state outdated.
         * - ws.indexOf('imsolo.pro.replay') tests: state replay; practice's socket._lmPractice: practice.
         * _connectSeq and the socket identity stay: they guard callbacks of replaced sockets. */
        _lmConnTable: [
            ['*', 'connect', 'connecting'], ['connecting', 'replay url', 'replay'], ['connecting', 'socket open', 'handshaking'],
            ['handshaking', 'server data', 'open'], ['connecting', 'socket close', 'closing'], ['handshaking', 'socket close', 'closing'],
            ['open', 'socket close', 'closing'], ['closing', 'retry timer', 'reconnect-wait'], ['closing', 'master recovery', 'reconnect-wait'],
            ['closing', 'retries over', 'gave-up'], ['closing', 'master gave up', 'gave-up'], ['reconnect-wait', 'master gave up', 'gave-up'],
            ['closing', 'client outdated', 'outdated'], ['closing', 'no reconnect', 'idle'], ['*', 'disconnect', 'idle'],
            ['*', 'practice start', 'practice'], ['practice', 'practice end', 'idle']
        ],
        /* the one writer of _lmConnState; onlyFrom: apply only when the state is that one (master's
         * late give-ups); returns whether it was applied. A step not in the table is refused
         * (the state stays), counted and warned once per pair; window._lmConnLenient = true (the
         * escape, set from the console or a userscript) applies it again as before enforcement */
        _lmConnTo(next, why, onlyFrom) {
            var from = this._lmConnState || 'idle', rows = this._lmConnTable, ok = false;
            if (onlyFrom && from !== onlyFrom) return false;
            for (var i = 0; i < rows.length && !ok; i++) ok = rows[i][2] === next && (rows[i][0] === '*' || rows[i][0] === from) && rows[i][1] === why;
            if (!ok) {
                window.lmCounters && window.lmCounters.inc('illegalConnTransitions');
                var lenient = window._lmConnLenient === true;
                var seen = this._lmConnWarned || (this._lmConnWarned = {}), pair = from + ' > ' + next;
                if (!seen[pair]) {
                    seen[pair] = true;
                    console.warn('[LM] connection state ' + pair + ' (' + why + ') is not in _lmConnTable: ' + (lenient ? 'applied (window._lmConnLenient)' : 'refused'));
                }
                if (!lenient) return false;
            }
            this._lmConnState = next;
            this._lmConnWhy = why;
            this._lmConnAt = Date.now();
            var log = this._lmConnLog || (this._lmConnLog = []);
            log.push(next);
            if (log.length > 8) log.shift();
            if (this === window.legendmod && (next === 'practice' || next === 'replay' || (next === 'idle' && why === 'disconnect')) &&
                window.application && typeof window.application._lmQuickCancel === 'function') {
                window.application._lmQuickCancel(why);
            }
            return true;
        },
        /* onClose begins: master's recovery counters before master.onDisconnect runs */
        _lmConnCloseStart() {
            var m = window.master;
            this._lmConnMs = m ? { g: m.connectionGeneration, f: m._unexpectedFails, rt: m._lmRealmTimer, gu: !!m._lmFindGaveUp } : null;
            this._lmConnTo('closing', 'socket close');
        },
        /* onClose ends: still closing when no private retry, give-up or new connect() decided */
        _lmConnCloseEnd() {
            if (this._lmConnState !== 'closing') return;
            var m = window.master, s = this._lmConnMs;
            if (m && s && m._lmFindGaveUp && !s.gu) this._lmConnTo('gave-up', 'master gave up');
            else if (m && s && (m.connectionGeneration !== s.g || m._unexpectedFails !== s.f || (m._lmRealmTimer && m._lmRealmTimer !== s.rt))) this._lmConnTo('reconnect-wait', 'master recovery');
            else if (this._lmClientOutdated !== undefined && this._lmClientOutdated === (this._connectSeq || 0)) this._lmConnTo('outdated', 'client outdated');
            else this._lmConnTo('idle', 'no reconnect');
        },
        /* Reopens the private server whose retries are waiting (connect now instead of sitting out the
         * backoff) or gave up (still the current one): the network coming back ('online', profiler.js)
         * and Play / Spectate after the give-up (master._lmPlayReconnect; the toast says "Press Play to
         * reconnect"). Never when a socket is already connecting or open (no second socket: Practice's
         * stand-in, a replay), nor for a server the player has left. Whether it connected. */
        _lmReopenLost() {
            var ws = this._reconnTimer ? this._lmReconnWs : this._lmReconnGaveUpWs;
            if (!ws) return false;
            if (this.socket && this.socket.readyState <= 1) return false;
            if (!this._reconnTimer && this.ws !== ws) return false;
            if (this._reconnTimer) clearTimeout(this._reconnTimer);
            this._reconnTimer = null;
            this._lmReconnGaveUpWs = null;
            if (!window.core || !window.core.connect) return false;
            this._lmAutoReconnect = true;
            try { window.core.connect(ws); }
            finally { this._lmAutoReconnect = false; }
            return true;
        },
        /* the one reader of the state for decisions (no flag re-derived): 'live' = handshaking, open
         * or practice, a socket of this connection went open (onOpen; Practice's stand-in): what
         * connectionOpened said next to isSocketOpen() (it stays true after a close until the next
         * connect, so it is only equal together with isSocketOpen()) */
        _lmConnIs(kind) {
            var s = this._lmConnState || 'idle';
            return kind === 'live' && (s === 'handshaking' || s === 'open' || s === 'practice');
        },
        /* a server packet in handshaking: open once no 241 key is missing (Sigmally: after its hello) */
        _lmConnRx() {
            if ((this.clientKey || !this.connectionIntegrity) && (this.serverType !== 'sigmally' || this.sigHandshakeDone)) this._lmConnTo('open', 'server data');
        },
        replayfunctions() {
            var _rfHost = typeof _lmAddrParts === 'function'
                ? _lmAddrParts(this.ws || '').host
                : String(this.ws || '').replace(/^[a-z]+:\/\//i, '').split(/[/?#:]/)[0].toLowerCase();
            var _rfIsReplay = _rfHost === 'imsolo.pro.replay' || this._lmConnState === 'replay';
            var _rfIsPractice = this._lmConnState === 'practice' || (typeof this.ws === 'string' && this.ws.indexOf('lm-practice:') === 0);
            /* a live server was joined: the replay is left (Replay Studio ends its session at once:
             * the recording's skins go before the live cells come, replayStop 'left') */
            if (this.ws && !_rfIsReplay) {
                if (window.LMReplayStudio && typeof window.LMReplayStudio.dispose === 'function') { try { window.LMReplayStudio.dispose('left'); } catch (e) { } }
                if (window._lmEvReplayOn && typeof _lmEvReplay === 'function') _lmEvReplay(false, 'left');
                window._lmReplayPaused = false;
                /* no replay plays any more: the one watched last is not kept from the memory budget
                 * as the playing one (it was, until the next replay) */
                this.playingReplayServer = null;
            }
            /* Use authoritative connection identity for replay/practice/excluded-port detection and live
             * slot naming (application.serverToken for this.ws, else this.ws), redacting room tickets. */
            var _rfImsolo2109 = typeof this.ws === 'string' && _rfHost === 'imsolo.pro' &&
                /^(?:wss?:\/\/)?imsolo\.pro:2109(?:\/|$)/i.test(this.ws);
            var _rfExcluded = _rfIsReplay || _rfIsPractice || _rfImsolo2109;
            if (!_rfExcluded) {
                var _lmTok = (window.application && window.application.ws === this.ws && window.application.serverToken)
                    ? String(window.application.serverToken)
                    : String(this.ws || '');
                if (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws)) _lmTok = _lmTok.split('?')[0];
                if (!_lmTok) {
                    window.temporaryRecordedProtocol = null;
                    window._lmRecLive = false;
                    return;
                }
                /* every connect attempt opened a new slot: 5 failed reconnects pushed every real
                 * recording out of the list of 5. A slot that got almost nothing (10 packets or
                 * fewer, hidden in the replay list anyway) is dropped first. */
                var _lmPrevArena = window.temporaryRecordedProtocol;
                if (_lmPrevArena && window.RecordedProtocol[_lmPrevArena] && window.RecordedProtocol[_lmPrevArena].length <= 10 &&
                    lmRecCanEvict(_lmPrevArena, true)) {
                    lmRecDrop(_lmPrevArena, true);
                }
                /* Sigmally and Senpa: no recording (not in LM_REPLAY_PROTOCOLS: onMessage reads their
                 * packets, never handleMessage, which records and plays back). No slot either, so
                 * nothing of this game (skins, nick, Studio samples, Death recap links) goes to the
                 * recording before; Replay Studio and the Death recap say there are no replays. */
                if (typeof this.serverType === 'string' && window.LM_REPLAY_PROTOCOLS && window.LM_REPLAY_PROTOCOLS.indexOf(/** @type {LmReplayProtocol} indexOf is the membership test */ ((this.serverType) as LmReplayProtocol)) === -1) {
                    window.temporaryRecordedProtocol = null;
                    window._lmRecLive = false;
                    return;
                }
                if (window.RecordedArenasSpecifications[_lmTok]) {
                    /* Fallback when all 9 numbered slots are taken, so an older recording is never overwritten. */
                    window.temporaryRecordedProtocol = _lmTok + '(' + Date.now() + ')'
                    for (var i = 1; i < 10; i++) {
                        if (!window.RecordedArenasSpecifications[_lmTok + '(' + i + ')']) {
                            window.temporaryRecordedProtocol = _lmTok + '(' + i + ')'
                            break;
                        } else {

                        }
                    }
                } else {
                    window.temporaryRecordedProtocol = _lmTok
                }
                window.catholicCalculator = 0
                window._lmRecSlotBytes = 0
                /* memory budget (window._lmRecBudgetCheck): not full, check on the first packet */
                window._lmRecFull = false
                window._lmRecChkAt = 0
                window.RecordedProtocol[window.temporaryRecordedProtocol] = []
                /* Replay Studio times and samples (see window._lmRecM) */
                window._lmRecLive = true;
                window.RecordedProtocol[window.temporaryRecordedProtocol]._lm = { v: 1, t0: Date.now(), ct: 0, st: 0, t: [], s: [], e: [], c: [] };
                /* the server's protocol, so a replay is read the same way whatever its file is called */
                if (window.LM_REPLAY_PROTOCOLS && window.LM_REPLAY_PROTOCOLS.indexOf(/** @type {LmReplayProtocol} */ ((this.serverType) as LmReplayProtocol)) !== -1) /* undefined: not in it */ window.RecordedProtocol[window.temporaryRecordedProtocol]._lm.p = this.serverType;
                /* Dying Light at the start (window._lmRecDl): nothing when it is off */
                if (typeof window._lmRecDl === 'function') window._lmRecDl();
                window.RecordedProtocolArenas.push(window.temporaryRecordedProtocol)
                window.RecordedArenasSpecifications[window.temporaryRecordedProtocol] = [Date.now(), application.gameMode, application.region, $("#nick").val()]
                /* At most 5 in memory, a safety net: the 11th packet of this recording frees the
                 * older ones anyway (window._lmRecKeepLatest, only the latest game is kept). */
                while (window.RecordedProtocolArenas.length > 5) {
                    var _lmOldIdx = -1;
                    for (var _lmJ = 0; _lmJ < window.RecordedProtocolArenas.length - 1; _lmJ++) {
                        var _lmJa = window.RecordedProtocolArenas[_lmJ];
                        if (lmRecCanEvict(_lmJa) && (!window.RecordedProtocol[_lmJa] || window.RecordedProtocol[_lmJa].length <= 10)) { _lmOldIdx = _lmJ; break; }
                    }
                    for (var _lmJ = 0; _lmOldIdx < 0 && _lmJ < window.RecordedProtocolArenas.length - 1; _lmJ++) {
                        if (lmRecCanEvict(window.RecordedProtocolArenas[_lmJ])) { _lmOldIdx = _lmJ; break; }
                    }
                    if (_lmOldIdx < 0 || !lmRecDrop(window.RecordedProtocolArenas[_lmOldIdx])) break;
                }
            } else {
                /* a replay, practice, or an unrecorded connection: clear slot and Studio samples */
                window.temporaryRecordedProtocol = null;
                window._lmRecLive = false;
            }


            //}				
        },
        closeConnection() {
            /* P1 fix: clear _lmRecLive on disconnect so the Replay Studio's Live
             * indicator goes away. Without this, _lmRecLive stays true after a
             * disconnect and liveKey() returns a stale key. */
            window._lmRecLive = false;
            /* A deliberate close must not be undone by the retry timer, an online
             * event or Play's lost-connection recovery. Do not reset the attempt
             * counters here: connect() owns those when reusing the backoff. */
            if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
            this._lmReconnWs = null;
            this._lmReconnGaveUpWs = null;
            /* no connection watchdog for a connection that is closed on purpose (Practice, disconnect) */
            if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
            // Clear all socket-owned keepalive intervals (imsolo, Garix, agar.io, Senpa, delt.io, Sigmally)
            this._clearKeepalives();
            /* the Sigmally handshake belongs to the socket dropped below (connect() clears it the same
             * way): a Play after core.disconnect stops at sendNick's handshake check, not at a null socket */
            this._lmResetSigHandshake();
            if (this._reconnStabilityTimer) {
                clearTimeout(this._reconnStabilityTimer);
                this._reconnStabilityTimer = null;
            }
            if (this._lmConnFxTimer) {
                clearTimeout(this._lmConnFxTimer);
                this._lmConnFxTimer = null;
            }
            if (this._lmLoginTimer) {
                clearTimeout(this._lmLoginTimer);
                this._lmLoginTimer = null;
            }
            if (this.socket) {
                /* no close event comes (handlers dropped below): the freeze detector starts again here */
                if (this === window.legendmod) this._lmResetFreezeDetector();
                /* and the play gate's view of it ends here (nothing the second time, e.g. after onClose) */
                if (this === window.legendmod && this._lmND) this._lmNetDiagEnd();
                this.socket.onopen = null;
                this.socket.onmessage = null;
                this.socket.onerror = null;
                this.socket.onclose = null;
                try {
                    this.socket.close();
                } catch (error) { }
                this.socket = null;
                this.ws = null;
            }

            this._lmClearWorldSpectatePending();
        },
        /** Reset Sigmally opcode tables and handshake state for the closed socket. */
        _lmResetSigHandshake() {
            this.sigOpcodeMap = null;        // qe - 256-byte outgoing opcode mapping
            this.sigOpcodeMapInverse = null; // Re - 256-byte incoming opcode decode
            this.sigHandshakeDone = false;   // true after hello echo + mapping received
        },
        /** Discard only deferred World Spectate request state. */
        _lmClearWorldSpectatePending() {
            this._worldSpectatePending = false;
            this._worldSpectatePendingUrl = null;
        },
        /** Clear current-server count/HUD metadata before notifying listeners. */
        _lmClearServerCounts() {
            this.elPlayerCount = null;
            this.elBotCount = null;
            ogario.elPlayerCount = null;
            ogario.elBotCount = null;
            ogario.serverHz = 0;
        },
        /* Clear socket-scoped keepalive timers (never reconnect retry timers). */
        _clearKeepalives() {
            if (this.pingInterval) { clearInterval(this.pingInterval); this.pingInterval = null; }
            if (this.garixPingInterval) { clearInterval(this.garixPingInterval); this.garixPingInterval = null; }
            if (this.sigPingInterval) { clearInterval(this.sigPingInterval); this.sigPingInterval = null; }
            if (this._senpaPingInterval) { clearInterval(this._senpaPingInterval); this._senpaPingInterval = null; }
            if (this.imsoloHeartbeatInterval) { clearInterval(this.imsoloHeartbeatInterval); this.imsoloHeartbeatInterval = null; }
            if (this._deltioHeartbeatInterval) { clearInterval(this._deltioHeartbeatInterval); this._deltioHeartbeatInterval = null; }
        },
        isSocketOpen() {
            return this.socket !== null && this.socket.readyState === this.socket.OPEN;
        },
        _startGarixPing() {
            /* Garix keepalive (Delta GarixProtocol.sendPing): [254] stats request
             * plus [200][time u32] every 2 s. */
            var self = this;
            if (this.garixPingInterval) clearInterval(this.garixPingInterval);
            this.garixPingInterval = setInterval(function () {
                if (self.isSocketOpen() && self.serverType === 'garix') {
                    self.garixPingCounter++;
                    var sv = self.createView(1);
                    sv.setUint8(0, 254); // 0xFE stats request
                    self.sendBuffer(sv);
                    var pv = self.createView(5);
                    pv.setUint8(0, 200); // 0xC8
                    pv.setUint32(1, Date.now() >>> 0, true);
                    self.sendBuffer(pv);
                } else {
                    clearInterval(self.garixPingInterval);
                    self.garixPingInterval = null;
                }
            }, 2000);
        },
        _senpaCanSend() {
            /* Senpa send paths call socket.send directly; the WASM socket may not expose readyState. */
            var s = this.socket;
            return !!(s && typeof s.send === 'function' && (s.readyState === undefined || s.readyState === 1));
        },
        createView(t) {
            return new DataView(new ArrayBuffer(t));
        },
        /* true when the bytes were queued on the open socket. Only the view's own bytes go out:
         * a whole-buffer view (every sender today) hands over its ArrayBuffer as it is, a part
         * of a bigger buffer is sliced (same as Spect.sendBuffer). */
        sendBuffer(data) {
            if (!this.socket || this.socket.readyState !== 1) return false;
            return lmSendViewBytes(this.socket, data);
        },
        sendMessage(message) {
            /* delt.io (Delta's legacy protocol): send only the opcodes it reads
             * (spawn, spectate, mouse, split, Q, eject, ping/pong, handshake);
             * never chat 99, agar.io 102 tokens or LM/Expanding Land opcodes. */
            if (this.serverType === 'deltio' && message && message.buffer) {
                var _dlOp = new Uint8Array(message.buffer, message.byteOffset || 0, 1)[0];
                if ([0, 1, 16, 17, 18, 19, 21, 22, 226, 227, 254, 255].indexOf(_dlOp) === -1) return false;
            }
            /* The client key steps once per message that went out (as the server's does): only
             * after sendBuffer took it (lmSendCipherSequence, runtime-globals.js). */
            return lmSendCipherSequence(this, message, !!(this.connectionOpened && this.connectionIntegrity), true);
        },
        sendAction(action) {
            /* true when the action went out, false when nothing was sent. A split that went out
             * (17, and 28 / 26 / 27, the double / triple / quad split of private servers) is told
             * to the merge timing state (MergeTimerController.onSplitRequest: the cause of the split
             * the next world updates confirm; no send proves the server split). */

            if (!this.isSocketOpen()) {
                return false;
            }
            /* Replay Studio: split moments (17 split; 28/26/27 double/triple/quad on private servers)
             * and feeding (21, at most 4/s: mass lost by feeding is not a "big mass loss" bookmark) */
            if (window._lmRecLive && this === window.legendmod) {
                if (action === 17 || (action >= 26 && action <= 28)) window._lmRecEv('p', action === 17 ? 1 : action === 28 ? 2 : action === 26 ? 3 : 4);
                else if (action === 21 && !(Date.now() - (this._lmRecFeedAt || 0) < 250)) { this._lmRecFeedAt = Date.now(); window._lmRecEv('f', 0); }
            }
            // Sigmally: encode opcode through shuffle table
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                var sv = new ArrayBuffer(1);
                new Uint8Array(sv)[0] = this.sigOpcodeMap[action];
                this.socket.send(sv);
                if (action === 17 || (action >= 26 && action <= 28)) this._lmSplitSent();
                return true;
            }
            // Garix: split (17) and eject (21) require tabID
            if (this.serverType === 'garix' && (action === 17 || action === 21)) {
                var gv = this.createView(3);
                gv.setUint8(0, action);
                gv.setUint16(1, this.garixTabID1 || 0, true);
                var gok = this.sendBuffer(gv);
                if (gok && action === 17) this._lmSplitSent();
                return !!gok;
            }
            const view = this.createView(1);
            view.setUint8(0, action);
            var sent = this.sendMessage(view);
            if (sent && (action === 17 || (action >= 26 && action <= 28))) this._lmSplitSent();
            return sent;
        },
        /* a split request went out (sendAction; Senpa's split opcode 22 in sendSplit and the macros) */
        _lmSplitSent() {
            if (window.MergeTimerController && typeof window.MergeTimerController.onSplitRequest === 'function') window.MergeTimerController.onSplitRequest(this);
        },
        sendSpectate() {
            this._lmSpecLb = null;
            this._lmSpecCell = null;
            this.isSpectateEnabled = true;
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry */
            if (this === window.legendmod && window.application && typeof window.application._lmQuickCancel === 'function') {
                window.application._lmQuickCancel('spectate');
            }
            /* Expanding Land leaves World Spectate on opcode 1 and 18 (client.c on_spectate /
             * on_spectate_toggle): stop the World Spectate mouse pan here too, or the camera
             * kept panning away from the followed player. */
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            if (this.serverType === 'senpa') {
                this._senpaSpectate = true;
                // Mode byte of the cursor packet: 2 = follow top (Delta default), 1 = free roam.
                this._senpaSpecMode = 2;
                this.isFreeSpectate = false;
                return; // Senpa spectate is toggled by mouse position opcode
            }
            // Sigmally has no plain spectate opcode: use free spectate (qe[18] + qe[19]), as Delta does.
            if (this.serverType === 'sigmally') {
                if (this.sigOpcodeMap && !this.isFreeSpectate) this.sendFreeSpectate();
                return;
            }
            /* opcode 1 is the follow camera: the server ends free roam with it (Expanding Land
             * on_spectate, Ogar servers), so the next Q starts free spectate again */
            this.isFreeSpectate = false;
            this.sendAction(1);
        },
        /* Spawning ends every spectate mode (follow, free spectate, World Spectate) on every
         * protocol. A free spectate flag left on after the spawn was the wrong way round after the
         * next death: Q there started free spectate on the server while the flag went off, and
         * Watch killer and the leaderboard / click follows judged by the stale flag.
         * The in-game spectator ends with them (its follow / free camera cannot drive the playing
         * camera): closed with its socket through the mode, as a toggle does (Play once cleared
         * only its flag, it ran on unseen and the next toggle did nothing). Full Map stays on. */
        _lmSpawnEndsSpectate() {
            this.isSpectateEnabled = false;
            this.isFreeSpectate = false;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            if (this === window.legendmod && window.lmSpecMode === 'ingame') this._lmSpecSetMode('off');
        },
        sendFreeSpectate() {
            this._lmSpecLb = null;
            this._lmSpecCell = null;
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry, like sendSpectate */
            /* Expanding Land: Q in World Spectate goes to the follow camera (client.c
             * on_spectate_toggle: full map -> grouped); elsewhere it toggles free roam */
            var _lmFromWorld = !!(this._isWorldSpectating && this.isLegendWorld);
            this.isFreeSpectate = _lmFromWorld ? false : !this.isFreeSpectate;
            if (_lmFromWorld) this.isSpectateEnabled = true;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            // Senpa has no free-spectate opcode: switch the cursor packet's mode byte instead.
            if (this.serverType === 'senpa') {
                this._senpaSpectate = true;
                this.isSpectateEnabled = true;
                this._senpaSpecMode = this.isFreeSpectate ? 1 : 2;
                return;
            }
            // Sigmally: free spectate requires two opcodes: qe[18] + qe[19] with delay
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                this.sendAction(18);
                /* the 19 belongs to this socket: a server change or reconnect in the 100 ms sends nothing
                 * (the new socket has its own opcode map and handshake) */
                var self = this, _lmFsSock = this.socket, _lmFsSeq = this._connectSeq;
                setTimeout(function () {
                    if (self.socket !== _lmFsSock || self._connectSeq !== _lmFsSeq) return;
                    self.sendAction(19);
                }, 100);
                return;
            }
            this.sendAction(18);
        },
        sendBotEject() {
            //this.sendPosition();
            this.sendAction(23);
        },
        sendBotSplit() {
            //this.sendPosition();
            this.sendAction(22);
        },
        sendEject() {
            this.sendPosition();
            if (this.serverType === 'senpa') {
                // Senpa eject: opcode 23 + unitId(u8) + isMacro(u8)=0
                var ejBuf = new ArrayBuffer(3);
                var ejDV = new DataView(ejBuf);
                ejDV.setUint8(0, 23);
                ejDV.setUint8(1, 0); // unitId
                ejDV.setUint8(2, 0); // isMacro = false
                if (this._senpaCanSend()) this.socket.send(ejBuf);
                return;
            }
            this.sendAction(21);
        },
        sendSplit() {
            this.sendPosition();
            /* "split" for scripts and the Analytics coach: one event per split sent; before = own
             * cell count when it was sent */
            if (this.play && window.LMEvents._has('split')) window.LMEvents.emit('split', { time: Date.now(), count: 1, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                // Senpa split: opcode 22 + unitId(u8) + count(u8)=1
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22);
                spDV.setUint8(1, 0); // unitId
                spDV.setUint8(2, 1); // split count = 1
                if (this._senpaCanSend()) { this.socket.send(spBuf); this._lmSplitSent(); }
                return;
            }
            this.sendAction(17);
        },
        // Multi-protocol split macros for Imsolo/Agar2/Garix (opcodes 0x1A, 0x1B, 0x1C)
        sendDoubleSplit() {
            /* the fallback below sends single splits, which emit their own "split" events */
            if (this.play && window.LMEvents._has('split') && /^(senpa|imsolo|agar2|garix|private)$/.test(/** @type {string} */ ((this.serverType) as string))) window.LMEvents.emit('split', { time: Date.now(), count: 2, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                this.sendPosition();
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, 2);
                if (this._senpaCanSend()) { this.socket.send(spBuf); this._lmSplitSent(); }
                return;
            }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendPosition();
                this.sendAction(28); // 0x1C
            } else {
                this.sendSplit(); this.sendSplit(); // fallback: 2x regular split
            }
        },
        sendTripleSplit() {
            /* the fallback below sends single splits, which emit their own "split" events */
            if (this.play && window.LMEvents._has('split') && /^(senpa|imsolo|agar2|garix|private)$/.test(/** @type {string} */ ((this.serverType) as string))) window.LMEvents.emit('split', { time: Date.now(), count: 3, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                this.sendPosition();
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, 3);
                if (this._senpaCanSend()) { this.socket.send(spBuf); this._lmSplitSent(); }
                return;
            }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendPosition();
                this.sendAction(26); // 0x1A
            } else {
                this.sendSplit(); this.sendSplit(); this.sendSplit(); // fallback: 3x regular split
            }
        },
        sendQuadSplit() {
            /* the fallback below sends single splits, which emit their own "split" events */
            if (this.play && window.LMEvents._has('split') && /^(senpa|imsolo|agar2|garix|private)$/.test(/** @type {string} */ ((this.serverType) as string))) window.LMEvents.emit('split', { time: Date.now(), count: 4, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                this.sendPosition();
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, 4);
                if (this._senpaCanSend()) { this.socket.send(spBuf); this._lmSplitSent(); }
                return;
            }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendPosition();
                this.sendAction(27); // 0x1B
            } else {
                this.sendSplit(); this.sendSplit(); this.sendSplit(); this.sendSplit(); // fallback
            }
        },
        sendPlayerFreeze() {
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendAction(32); // 0x20 — player freeze toggle
            }
        },
        sendFBIDS(data) { //Yahnych
            if (data) {
                var friendsIDs = "";

                /* FacebookIDs is null until setFBIDs: only the friends the master gave go out then */
                var pIDs = application.FacebookIDs ? application.FacebookIDs.split(',') : [];
                for (let length = 0; length < pIDs.length; length++) {
                    if (friendsIDs.length === 0) {
                        friendsIDs += pIDs[length].split(':')[0];
                    } else {
                        friendsIDs += "|" + pIDs[length].split(':')[0];
                    }
                }
                for (let length = 0; length < data.length; length++) {
                    if (friendsIDs.length === 0) {
                        friendsIDs += data[length].id
                    } else {
                        friendsIDs += "|" + data[length].id
                    }
                }
                friendsIDs = unescape(encodeURIComponent(friendsIDs));
                const view = this.createView(2 + friendsIDs.length);
                view.setUint8(0, 5);
                for (let length = 0; length < friendsIDs.length; length++) {
                    view.setUint8(1 + length, friendsIDs.charCodeAt(length));
                }
                view.setUint8(friendsIDs.length + 1, 0);
                this.sendMessage(view);
            }
        },
        _lmSpawnReady() {
            var session = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            if (session === 'replay' || window._lmEvReplayOn || window._lmReplayQuiet) return false;
            if (!this.isSocketOpen()) return false;
            if (!this._lmConnIs('live') && this.connectionOpened !== true) return false;
            if (this.connectionIntegrity && !this.clientKey) return false;
            if (this.serverType === 'sigmally' && (!this.sigOpcodeMap || !this.sigHandshakeDone)) return false;
            if (this.serverType === 'senpa' && !this._senpaCanSend()) return false;
            if (this.serverType === 'garix' && this.garixHandshakeDone === false) return false;
            return true;
        },
        sendNick(nick) {
            var _lmBg = !!(this._lmPlayBackground || (typeof window !== 'undefined' && window.application && window.application._lmBackgroundPlayDispatch)) &&
                !!(typeof window !== 'undefined' && window.multiboxPlayerEnabled && typeof lmMbAlive === 'function' &&
                    lmMbAlive(typeof lmMbFocused === 'function' ? lmMbFocused() : null));
            /* LW: Don't send spawn if already alive — flushCellsData clears
             * client view and causes cells to disappear even though server
             * ignores the join (cell_count > 0). */
            if (ogario.play) {
                /* Play also resumes the game from the menu: no client-made "[SERVER]" chat line each time */
                this._lmLastSpawnDispatch = { kind: 'refused', reason: 'alive' };
                return false;
            }
            if (!_lmBg && (!this._lmConnState || (typeof this._lmSpawnReady === 'function' && this._lmSpawnReady()))) {
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'play'); else lmSetMbUnit(0);
                /* the main player spawns: a unit chosen before takes no focus from it (lmMbChoicesEnd) */
                if (typeof lmMbChoicesEnd === 'function') lmMbChoicesEnd();
            }
            /* Full Map keeps running through the spawn (owner: play with or without it): its tiles
             * stay open, the same sockets, and only add the rest of the map; the camera, the input
             * and the own cells stay the main connection's. The in-game spectator ends when the
             * player is in the world (_lmSpawnEndsSpectate), not here: a spawn the server ignores
             * or that is never sent (no handshake, no socket, captcha) tears nothing down. */

            // ===== Garix join: [0x00][tabID LE16][nick UTF-8 null-terminated] =====
            if (this.serverType === 'garix') {
                if ((typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) || this.garixHandshakeDone === false) {
                    this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                    return false;
                }
                var encoded = window.unescape(window.encodeURIComponent(nick));
                var gv = this.createView(3 + encoded.length + 1); // opcode + tabID + nick + null
                gv.setUint8(0, 0); // opcode 0
                gv.setUint16(1, this.garixTabID1 || 0, true);
                for (var gi = 0; gi < encoded.length; gi++) {
                    gv.setUint8(3 + gi, encoded.charCodeAt(gi));
                }
                gv.setUint8(3 + encoded.length, 0); // null terminator
                var gSent = this.sendBuffer(gv);
                if (!gSent) {
                    this._lmLastSpawnDispatch = { kind: 'refused', reason: 'send-failed' };
                    return false;
                }
                this.playerNick = nick;
                this._lmLastSpawnDispatch = { kind: 'sent' };
                console.log('%c[Garix]%c Join sent (tabID=' + (this.garixTabID1 || 0) + ' nick=' + nick + ')', 'color:#f8a', 'color:inherit');
                return true;
            }

            // ===== Sigmally join: JSON spawn via opcode qe[0] =====
            /* Before the opcode map arrives a raw frame would be decoded by the
             * server's shuffle table as a random opcode: do not send it. */
            if (this.serverType === 'sigmally' && (!this.sigOpcodeMap || !this.sigHandshakeDone)) {
                console.warn('%c[Sigmally]%c Spawn ignored: handshake not complete yet', 'color:#3af', 'color:inherit');
                this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                return false;
            }
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                var spawnJSON = JSON.stringify({
                    name: nick,
                    skin: '',
                    showClanmates: true,
                    password: ''
                });
                // Build: [qe[0]] + UTF-8 JSON string + null terminator
                // (charCodeAt truncated to a byte corrupted non-ASCII nicks)
                var sjBytes = new TextEncoder().encode(spawnJSON);
                var sjBuf = new ArrayBuffer(1 + sjBytes.length + 1);
                var sjArr = new Uint8Array(sjBuf);
                sjArr[0] = this.sigOpcodeMap[0]; // opcode 0 = spawn, encoded
                sjArr.set(sjBytes, 1);
                sjArr[1 + sjBytes.length] = 0; // null terminator
                /* Commit playerNick only when the raw spawn buffer was handed to an open socket (#49). */
                if (!this.sendBuffer(new DataView(sjBuf))) {
                    this._lmLastSpawnDispatch = { kind: 'refused', reason: 'send-failed' };
                    return false;
                }
                this.playerNick = nick;
                this._lmLastSpawnDispatch = { kind: 'sent' };
                console.log('%c[Sigmally]%c Spawn sent: ' + nick, 'color:#3af', 'color:inherit');
                return true;
            }

            // ===== Senpa join: opcode 10 (nick) + 11 (tag) + 0 (spawn) =====
            if (this.serverType === 'senpa') {
                /* WASM still loading or failed: closeConnection() left this.socket null. */
                if (!this._senpaCanSend()) {
                    if (window.toastr) toastr.warning(lmT('game1.senpa.notConnected'));
                    this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                    return false;
                }
                // Send nick (opcode 10): u8 length + UTF-16 (Delta writeUTF16StringLength)
                var senpaNick = nick.length > 255 ? nick.substring(0, 255) : nick;
                var nickBuf = new ArrayBuffer(1 + 1 + senpaNick.length * 2);
                var nickDV = new DataView(nickBuf);
                var nOff = 0;
                nickDV.setUint8(nOff, 10); nOff += 1;
                nickDV.setUint8(nOff, senpaNick.length); nOff += 1;
                for (var ni = 0; ni < senpaNick.length; ni++) {
                    nickDV.setUint16(nOff, senpaNick.charCodeAt(ni), true); nOff += 2;
                }
                // Send spawn (opcode 0 + unitID 0)
                var spawnBuf = new ArrayBuffer(2);
                var spawnDV = new DataView(spawnBuf);
                spawnDV.setUint8(0, 0);
                spawnDV.setUint8(1, 0); // unitId = 0
                try {
                    this.socket.send(nickBuf);
                    this.socket.send(new Uint8Array([11, 0]).buffer);
                    this.socket.send(spawnBuf);
                } catch (eSenpaSend) {
                    this._lmLastSpawnDispatch = { kind: 'refused', reason: 'send-failed' };
                    return false;
                }
                /* Spawning leaves spectate mode: cursor packets must use the player format again. */
                this._senpaSpectate = false;
                this.playerNick = nick;
                this._lmLastSpawnDispatch = { kind: 'sent' };
                console.log('%c[Senpa]%c Spawn sent: ' + nick, 'color:#fa3', 'color:inherit');
                return true;
            }

            var self = this
            this.playerNick = nick;

            /* Imsolo/Agar2 need the extended spawn [0][nick\0][skin\0][uuid\0][partyCode\0]
             * built in sendNick2; the 1.8 s fallback below never runs there (no LM.integrity). */
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                return this.sendNick2(nick);
            }

            /* ── Build <skin>nick prefix for ExpandingLand servers ──
             * The server's ProtocolLegacy parses <skin>nick format on spawn.
             * Only applied to ExpandingLand — other servers are unaffected. */
            var _isElTokenHost = function () {
                return Boolean(self.isLegendWorld || self.serverType === 'expandingland');
            };
            var _getSkinPrefix = function () {
                if (!_isElTokenHost()) return '';
                var skinForJoin = ogarcopythelb.skinURL || '';
                if (!skinForJoin && window.UserVanillaSkin) {
                    var vs = window.UserVanillaSkin;
                    if (vs.startsWith('skin_')) vs = vs.substring(5);
                    if (vs && vs !== 'empty') skinForJoin = '%' + vs;
                }
                return skinForJoin ? ('<' + skinForJoin + '>') : '';
            };

            /*
             * ================================================================
             * SPAWN REQUEST
             * ================================================================
             *
             * IMPORTANT:
             *
             * Sending a spawn request does NOT mean that the player has
             * entered the world yet.
             *
             * Never start the Expanding Land visual-entry effect from here.
             *
             * The server must first acknowledge/create our player cell.
             * application.onPlayerSpawn() is the authoritative client-side
             * moment when that has happened.
             * ================================================================
             */
            var sendSpawn = /** @param {string} token */ function (token: string) {
                var skinPrefix =
                    _getSkinPrefix();


                nick =
                    skinPrefix +
                    window.unescape(
                        window.encodeURIComponent(
                            self.playerNick
                        )
                    );


                var view =
                    self.createView(
                        1 +
                        nick.length +
                        1 +
                        token.length +
                        1
                    );


                var pos =
                    1;


                for (
                    let length = 0;
                    length < nick.length;
                    length++,
                    pos++
                ) {
                    view.setUint8(
                        pos,
                        /** @type {number} */ ((nick.codePointAt(
                            length
                        )) as number)
                    );
                }


                /*
                 * Null separator between nickname and token.
                 */
                pos++;


                for (
                    let length = 0;
                    length < token.length;
                    length++,
                    pos++
                ) {
                    view.setUint8(
                        pos,
                        /** @type {number} */ ((token.codePointAt(
                            length
                        )) as number)
                    );
                }


                /*
                 * Expanding Land still needs its old-cell flush BEFORE
                 * requesting a new life.
                 *
                 * But DO NOT start the join visual effect here.
                 */
                if ((typeof self.isSocketOpen === 'function' && !self.isSocketOpen()) ||
                    (self.connectionOpened && self.connectionIntegrity && !self.clientKey) ||
                    (self._lmConnState && self._lmConnState !== 'practice' && typeof self._lmConnIs === 'function' && !self._lmConnIs('live') && self.connectionOpened !== true)) {
                    return false;
                }
                if (
                    _isElTokenHost()
                ) {
                    self.flushCellsData(
                        true
                    );
                }


                /*
                 * Only transmit the request.
                 *
                 * The visible join effect will start later from
                 * application.onPlayerSpawn().
                 */
                return self.sendMessage(
                    view
                ) === true;
            };


            var sendSpawnPrivateServer =
                function () {
                    var token =
                        '0';


                    var skinPrefix =
                        _getSkinPrefix();


                    nick =
                        skinPrefix +
                        window.unescape(
                            window.encodeURIComponent(
                                self.playerNick
                            )
                        );


                    var view =
                        self.createView(
                            1 +
                            nick.length +
                            1 +
                            token.length +
                            1
                        );


                    var pos =
                        1;


                    for (
                        let length = 0;
                        length < nick.length;
                        length++,
                        pos++
                    ) {
                        view.setUint8(
                            pos,
                            /** @type {number} */ ((nick.codePointAt(
                                length
                            )) as number)
                        );
                    }


                    /*
                     * Null separator between nickname and token.
                     */
                    pos++;


                    for (
                        let length = 0;
                        length < token.length;
                        length++,
                        pos++
                    ) {
                        view.setUint8(
                            pos,
                            /** @type {number} */ ((token.codePointAt(
                                length
                            )) as number)
                        );
                    }


                    if ((typeof self.isSocketOpen === 'function' && !self.isSocketOpen()) ||
                        (self.connectionOpened && self.connectionIntegrity && !self.clientKey) ||
                        (self._lmConnState && self._lmConnState !== 'practice' && typeof self._lmConnIs === 'function' && !self._lmConnIs('live') && self.connectionOpened !== true)) {
                        return false;
                    }
                    if (
                        _isElTokenHost()
                    ) {
                        self.flushCellsData(
                            true
                        );
                    }


                    /*
                     * Again: request only.
                     *
                     * Do NOT trigger the visual entrance until the server
                     * confirms the player cell.
                     */
                    return self.sendMessage(
                        view
                    ) === true;
                };

            var dispatched = !LM.integrity ? sendSpawnPrivateServer() : sendSpawn('0');
            if (dispatched !== true) {
                var waiting = (typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) ||
                    (this.connectionIntegrity && !this.clientKey) ||
                    (typeof this._lmSpawnReady === 'function' && !this._lmSpawnReady());
                this._lmLastSpawnDispatch = waiting ? { kind: 'waiting-ready' } : { kind: 'refused', reason: 'send-failed' };
                return false;
            }
            this._lmLastSpawnDispatch = { kind: 'sent' };
            /*
            if (!grecaptcha.onceLoad || grecaptcha.v2mode) {
                //first time need recaptcha v2
                requestCaptchaV3();
                grecaptcha.onceLoad = true;
                //grecaptcha.reset();
                grecaptcha.execute(0, {
                    'action': 'play'
                }).then(function() {
                    sendSpawn();
                    grecaptcha.reset();
                });
            } else {
                //next times need recaptcha v3
                //grecaptcha.reset();
                grecaptcha.execute(0, {
                    'action': 'play'
                }).then(function() {
                    sendSpawn();
                    grecaptcha.reset();
                });
            }
*/
            /* Retry only on the same socket, while still not playing and with no
             * newer spawn or spectate request. Outside Expanding Land resend the normal
             * spawn (nick\0 token\0): sendNick2 builds '<skin>nick' with no terminator or token. */
            var _lmRetrySocket = this.socket;
            var _lmRetrySeq = this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
            setTimeout(function () {
                if (!window.cookieCaptchaOK && LM.integrity) {
                    if (self.socket !== _lmRetrySocket || !self.isSocketOpen() || ogario.play || self._lmSpawnRetrySeq !== _lmRetrySeq) return;
                    if (typeof self._lmSpawnReady === 'function' && !self._lmSpawnReady()) return;
                    if (window.MultiPending) return;
                    /* a captcha the server asked for holds the request: no second spawn under it */
                    if (self._lmQuickAuthDone) return;
                    var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
                    if (sess === 'practice' || sess === 'replay') return;
                    if (_isExpandingLandClient(self)) {
                        legendmod.sendNick2(self.playerNick)
                    } else {
                        sendSpawn('0');
                    }
                }
            }, 1800);
            return true;

        },
        sendNick2(nick) {
            if (ogario.play) {
                /* as sendNick: Play also resumes the game from the menu, no client-made "[SERVER]" chat line */
                this._lmLastSpawnDispatch = { kind: 'refused', reason: 'alive' };
                return false;
            }
            if ((typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) ||
                (this.connectionOpened && this.connectionIntegrity && !this.clientKey) ||
                (this._lmConnState && this._lmConnState !== 'practice' && typeof this._lmConnIs === 'function' && !this._lmConnIs('live') && this.connectionOpened !== true)) {
                this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                return false;
            }
            this.playerNick = nick,
                nick = window.unescape(window.encodeURIComponent(nick));
            window.Bufferdata = nick;
            // Imsolo/Agar2: extended spawn = [0x00][nick\0][skin\0][uuid\0][partyCode\0]
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                var skinName = ogarcopythelb.skinURL || '';
                skinName = window.unescape(window.encodeURIComponent(skinName));
                var uuid = ''; // Guest mode — no Agar2 auth UUID
                var partyCode = '';
                if ($('#party-token').length && $('#party-token').val()) {
                    partyCode = $('#party-token').val().substring(0, 7); // max 7 chars
                }
                // Calculate total buffer size: opcode + nick + \0 + skin + \0 + uuid + \0 + partyCode + \0
                var totalLen = 1 + nick.length + 1 + skinName.length + 1 + uuid.length + 1 + partyCode.length + 1;
                var view = this.createView(totalLen);
                var pos = 0;
                view.setUint8(pos++, 0); // opcode 0x00
                for (var i = 0; i < nick.length; i++) view.setUint8(pos++, nick.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < skinName.length; i++) view.setUint8(pos++, skinName.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < uuid.length; i++) view.setUint8(pos++, uuid.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < partyCode.length; i++) view.setUint8(pos++, partyCode.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                var okIm = this.sendMessage(view) === true;
                this._lmLastSpawnDispatch = okIm ? { kind: 'sent' } : { kind: 'refused', reason: 'send-failed' };
                console.log('%c[MultiProto]%c Spawn sent: nick=%s skin=%s party=%s', 'color:#3f3', 'color:inherit', nick, skinName, partyCode);
                return okIm;
            }
            // Default (agar.io / Expanding Land / other): <skin>nick format
            if (this.isLegendWorld || this.serverType === 'expandingland') {
                this.flushCellsData(true);
            }
            /* Include skin in the join packet as <skin>nick format.
             * The server parses this at client.c:302 to store player->skin.
             * Without this, the server has no skin to broadcast in cell ADD packets. */
            var skinForJoin = ogarcopythelb.skinURL || '';
            if (!skinForJoin && window.UserVanillaSkin) {
                /* Use equipped vanilla skin if no custom URL set */
                var vs = window.UserVanillaSkin;
                if (vs.startsWith('skin_')) vs = vs.substring(5);
                if (vs && vs !== 'empty') skinForJoin = '%' + vs;
            }
            var joinStr = skinForJoin ? ('<' + skinForJoin + '>' + nick) : nick;
            var view = this.createView(1 + joinStr.length);
            view.setUint8(0, 0);
            for (var length = 0; length < joinStr.length; length++) view.setUint8(length + 1, joinStr.charCodeAt(length));
            var okDefault = this.sendMessage(view) === true;
            this._lmLastSpawnDispatch = okDefault ? { kind: 'sent' } : { kind: 'refused', reason: 'send-failed' };
            return okDefault;
        },
        /** @returns {false | void} false: nothing went out (no aim, held); nothing otherwise */
        sendPosition(cell, target2, specialcommand, periodic): false | void {
            /* _lmKeep: this send is a movement of the controlled main player, its offset is what
             * "Keep moving" runs on by once it is inactive (distX/Y) */
            var cursorX, cursorY, _lmKeep = false;
            /* inactive while the focus is on a unit (lmMbFocused: a focus left on a unit gone is
             * moved on first, so it is never a number this player and the roster disagree on) */
            var _lmIdle = !!window.multiboxPlayerEnabled && (typeof lmMbFocused !== 'function' || lmMbFocused() !== this) && !window.multiboxFollowMouse && !window.autoPlay;
            /* Replay Studio cursor overlay: the mouse target in world space (at most 10/s), only while
             * the mouse steers this player (inactive, it holds or runs on: the mouse aims at a unit) */
            if (window._lmRecLive && this.play && this === window.legendmod && !_lmIdle) window._lmRecCur(this.cursorX, this.cursorY);
            if (this.isSocketOpen() && this._lmConnIs('live') && (this.clientKey || !legendmod.integrity)) {
                if (_lmIdle) {
                    /* switched away during its own crazy double split (window._lmLockBy.to): its aim
                     * stays held, as a unit's (spect.js _lmAimHeld), until that split ends */
                    if (window.lockPosition && window._lmLockBy && window._lmLockBy.to === this) return false;
                    /* Server-space view centre (viewXTrue is client space; mirrored maps differ). */
                    var _viewServerX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.viewXTrue) : this.viewXTrue;
                    var _viewServerY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.viewYTrue) : this.viewYTrue;
                    /* no view centre yet (no view or own cell since the connection): nothing to
                     * hold or run from; NaN went out as (0, 0) and the cells ran to the corner */
                    if (!Number.isFinite(_viewServerX) || !Number.isFinite(_viewServerY)) return false;
                    /* "Inactive players" (lmMbInactiveMode, as the inactive units in spect.js
                     * sendCursor): Keep moving runs on by the offset of the last aim, Move to last
                     * target goes to that aim's point (_lmAimPt, server space: Rotate Map and the
                     * camera do not move it) only while it is of this life and connection, else it
                     * holds; Stay still holds; Pause holds too (the unit holds on Pause as well):
                     * it kept running. */
                    var _lmMode = lmMbInactiveMode(), _lmPt = this._lmAimPt;
                    if (!this.pause && _lmMode === 'target' && _lmPt && this.play && _lmPt.life === (this._lmLife || 0) && _lmPt.gen === (this._connectSeq || 0)) {
                        /* the same point every tick (no new send beyond what a hold sends) */
                        cursorX = _lmPt.x;
                        cursorY = _lmPt.y;
                    } else if (!this.pause && _lmMode === 'move' && Number.isFinite(this.distX) && Number.isFinite(this.distY)) {
                        //cursorX = this.playerX + this.distX;
                        //cursorY = this.playerY + this.distY;
                        cursorX = _viewServerX + this.distX;
                        cursorY = _viewServerY + this.distY;
                    } else {
                        /* Inactive main player holds position. cursorX/Y used to stay
                         * undefined here and were sent as (0,0): cells ran to the corner. */
                        cursorX = _viewServerX;
                        cursorY = _viewServerY;
                    }
                } else if ((LM.dance || window.followStraight) && !this.lineSplitActive) {
                    /* (a running line split keeps its locked cursor over these) */
                    let d = ~~((Date.now() / 40) % 8),
                        distance = 50000;
                    /* from P1's own centre (lmPlayerPoint), not playerX/Y: that is the camera, which with
                     * "View on middle of the players" sits between the players (the line went the wrong way) */
                    var _lmOp = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
                    var _lmOx = _lmOp ? _lmOp.x : this.playerX, _lmOy = _lmOp ? _lmOp.y : this.playerY;
                    if (window.followStraight) {
                        /* Snap to the nearest of the 8 directions (0 up, 1 up-right, 2 right,
                         * 3 down-right, 4 down, 5 down-left, 6 left, 7 up-left). The sign-only
                         * test could only reach the diagonals: straight needed dx or dy == 0.
                         * Cursor on the cell: keep the last direction (it used the dance clock). */
                        var _lmLdx = this.cursorX - _lmOx, _lmLdy = this.cursorY - _lmOy;
                        if (_lmLdx || _lmLdy) {
                            d = (Math.round(Math.atan2(_lmLdy, _lmLdx) / (Math.PI / 4)) + 10) % 8;
                            this._lmLineDir = d;
                        } else if (this._lmLineDir !== undefined) {
                            d = this._lmLineDir;
                        }
                    }
                    switch (d) {
                        case 7:
                            cursorX = _lmOx - distance;
                            cursorY = _lmOy - distance;
                            break;
                        case 6:
                            cursorX = _lmOx - distance;
                            cursorY = _lmOy;
                            break;
                        case 5:
                            cursorX = _lmOx - distance;
                            cursorY = _lmOy + distance;
                            break;
                        case 4:
                            cursorX = _lmOx;
                            cursorY = _lmOy + distance;
                            break;
                        case 3:
                            cursorX = _lmOx + distance;
                            cursorY = _lmOy + distance;
                            break;
                        case 2:
                            cursorX = _lmOx + distance;
                            cursorY = _lmOy;
                            break;
                        case 1:
                            cursorX = _lmOx + distance;
                            cursorY = _lmOy - distance;
                            break;
                        case 0:
                            cursorX = _lmOx;
                            cursorY = _lmOy - distance;
                            break;
                        default:
                            cursorX = this.cursorX;
                            cursorY = this.cursorY;
                            break;
                    }
                    cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(cursorX) : cursorX; //Sonia3
                    cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(cursorY) : cursorY; //Sonia3	
                    /* Keep moving (distX/Y, server space) runs on where the player was going: the
                     * Limit position / dance aim that went out, not the cursor (it kept the offset
                     * from before Limit position, so the inactive main cell turned off its line) */
                    _lmKeep = true;
                } else {
                    //if (specialcommand) {
                    //console.log('hi')
                    //cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.cursorX) : this.cursorX; //Sonia3
                    //cursorY=9999;					
                    //} 
                    if (!window.autoPlay) {
                        /* the hold of a crazy double split pressed for this player (window._lmLockBy.to;
                         * one pressed for a unit you switched away from holds that unit, not this one) */
                        if (window.lockPosition && (!window._lmLockBy || !window._lmLockBy.to || window._lmLockBy.to === this)) {
                            /* no log here: it ran every frame for 40 ms per crazy double split */
                            return false;
                        }
                        cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.cursorX) : this.cursorX; //Sonia3
                        cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.cursorY) : this.cursorY; //Sonia3
                        /* a free spectate follow (leaderboard / clicked player) wins over teammate targeting */
                        var _lmSpFol = !this.play && this.isFreeSpectate && (this._lmSpecLb != null || !!this._lmSpecCell);
                        /* Spectator director (LMexpress/modules/director.js): the point its camera looks at, local
                         * coordinates like the follows below; null while it leaves the camera alone (always while
                         * playing, and while one of the follows below runs) */
                        var _lmDirP = !this.play && this.isFreeSpectate && this === window.legendmod && window.LMDirector && window.LMDirector.enabled ? window.LMDirector.camPoint(this) : null;
                        if (_lmDirP) {
                            cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmDirP.x) : _lmDirP.x;
                            cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmDirP.y) : _lmDirP.y;
                        }
                        else if (!this.play && this.targeting && !_lmSpFol || this.pause) {
                            /* targetX/Y are local (rotated) coordinates: translate like the cursor. */
                            cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.targetX) : this.targetX;
                            cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.targetY) : this.targetY;
                        }
                        /* free spectate following a leaderboard player: ghost cells are local
                         * (rotated) coordinates like targetX/Y, so translate the same way */
                        else if (this._lmSpecLb != null) {
                            /* the ghost of the followed row's player, or his last place (_lmSpecLbGhost) */
                            var _lmSpG = this._lmSpecLbGhost();
                            if (_lmSpG) {
                                cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmSpG.x) : _lmSpG.x;
                                cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmSpG.y) : _lmSpG.y;
                            } else this._lmSpecLbCheck(); /* left free spectate, spawned or index gone: stop */
                        }
                        /* free spectate following a clicked player: the mass-weighted
                         * centre of its visible cells, local coordinates like the ghost cells above */
                        else if (this._lmSpecCell) {
                            var _lmSpC = this._lmSpecCellPos();
                            if (_lmSpC) {
                                cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_lmSpC.x) : _lmSpC.x;
                                cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_lmSpC.y) : _lmSpC.y;
                            }
                        }
                    }
                    //autoplay handling
                    else if (!specialcommand) {
                        //if (typeof cell != "undefined") { //when used, autoplay not working as expected
                        //if (target2 && Object.keys(target2).length == 0) {
                        /* calcTarget's escape / chase / feed point (target2, world coords) wins
                         * per axis over the nearest food: split and eject went toward the food */
                        var _apT2X = target2 && Number.isFinite(target2.x);
                        var _apT2Y = target2 && Number.isFinite(target2.y);
                        if (cell || _apT2X || _apT2Y) {
                            /* _apT2X / _apT2Y: target2 is there */
                            var _apX = _apT2X ? /** @type {LmApTarget} */ ((target2) as LmApTarget).x : (cell ? cell.x : this.playerX);
                            var _apY = _apT2Y ? /** @type {LmApTarget} */ ((target2) as LmApTarget).y : (cell ? cell.y : this.playerY);
                            cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(_apX) : _apX; //Sonia3
                            cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(_apY) : _apY; //Sonia3
                            // var cursorX = cell.x;
                            //var cursorY = cell.y;
                            //} else if (target2){
                        } else {
                            return false;
                            //cursorX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(target2.x) : target2.x; //Sonia3
                            //cursorY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(target2.y) : target2.y; //Sonia3
                            //var cursorX = target2.x;
                            //var cursorY = target2.y;
                        }
                        //}
                    }
                    //for multi
                    //this.distX  = cursorX - this.playerX	
                    //this.distY  = cursorY - this.playerY
                    /* Keep distX/distY in server space, matching cursorX/cursorY. Pause is a hold
                     * of every player, not a direction: Keep moving goes on with the one from
                     * before it (as the units, spect.js sendCursor). */
                    _lmKeep = !this.pause;
                }
                /* The periodic timer now runs every 40 ms (the official client's rate). An unchanged
                 * cursor is skipped only if it went out less than 35 ms ago: with "< 40", timer
                 * jitter (a tick after 39 ms) skipped every other resend while the mouse rested.
                 * A moving cursor, splits, feeds and other direct calls still go out at once. */
                var _lmCursorNow = Date.now();
                if (periodic && cursorX === this._lmLastCursorX && cursorY === this._lmLastCursorY &&
                    _lmCursorNow - (this._lmLastCursorAt || 0) < 35) {
                    return;
                }
                var _lmCommitAim = false;
                // Sigmally: cursor position via qe[16] + Int32 x,y + UInt32 0
                if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                    var sigBuf = new ArrayBuffer(13);
                    var sigDv = new DataView(sigBuf);
                    sigDv.setUint8(0, this.sigOpcodeMap[16]);
                    sigDv.setInt32(1, cursorX, true);
                    sigDv.setInt32(5, cursorY, true);
                    sigDv.setUint32(9, 0, true);
                    this.isSocketOpen() && this.socket.send(sigBuf);
                    _lmCommitAim = true;
                } else if (this.serverType === 'senpa') {
                    // Senpa: opcode 20 + spectate(u8) + [unitId(u8) if !spectate] + x(i32) + y(i32)
                    var isSpec = this._senpaSpectate ? (this._senpaSpecMode || 1) : 0;
                    var senpaBufLen = isSpec ? 10 : 11; // 1+1+4+4 or 1+1+1+4+4
                    var senpaBuf = new ArrayBuffer(senpaBufLen);
                    var senpaDv = new DataView(senpaBuf);
                    var so = 0;
                    senpaDv.setUint8(so, 20); so += 1;
                    senpaDv.setUint8(so, isSpec); so += 1;
                    if (!isSpec) { senpaDv.setUint8(so, 0); so += 1; } // unitId = 0
                    senpaDv.setInt32(so, cursorX, true); so += 4;
                    senpaDv.setInt32(so, cursorY, true);
                    this.isSocketOpen() && this.socket.send(senpaBuf);
                    _lmCommitAim = true;
                } else if (this.serverType === 'garix') {
                    // Garix: mouse packet includes tabID at bytes 1-2
                    // Server uses message.length to pick precision: 11=Int16, 15=Int32, 23=Float64
                    var gv = this.createView(15); // 15 bytes → server reads Int32
                    gv.setUint8(0, 16);
                    gv.setUint16(1, this.garixTabID1 || 0, true);
                    gv.setInt32(3, cursorX, true);
                    gv.setInt32(7, cursorY, true);
                    // bytes 11-14 unused padding (server only checks length)
                    this.sendBuffer(gv);
                    _lmCommitAim = true;
                } else {
                    var view = this.createView(13);
                    view.setUint8(0, 16);
                    view.setInt32(1, cursorX, true);
                    view.setInt32(5, cursorY, true);
                    view.setUint32(9, /** @type {number} */ ((this.protocolKey) as number), true); /* none (null): 0 */
                    _lmCommitAim = this.sendMessage(view) === true;
                }
                if (_lmCommitAim) {
                    this._lmLastCursorX = cursorX;
                    this._lmLastCursorY = cursorY;
                    this._lmLastCursorAt = _lmCursorNow;
                    if (_lmKeep) {
                        /* the aim that goes out now, minus the view centre; only finite values (no
                         * view centre yet: the last offset stays) */
                        var _lmKdx = cursorX - (window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(this.viewXTrue) : this.viewXTrue);
                        var _lmKdy = cursorY - (window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(this.viewYTrue) : this.viewYTrue);
                        if (Number.isFinite(_lmKdx) && Number.isFinite(_lmKdy)) {
                            this.distX = _lmKdx;
                            this.distY = _lmKdy;
                        }
                        /* Move to last target: the aim itself, in this socket's raw server space as it
                         * goes out (Rotate Map and the camera do not change it), with the life and
                         * connection it belongs to; only while the main player lives. Its own field:
                         * _lmLastCursorX/Y and targetX/Y are written by other sends too. */
                        if (this.play && typeof cursorX === 'number' && typeof cursorY === 'number' && Number.isFinite(cursorX) && Number.isFinite(cursorY)) {
                            var _lmAp = this._lmAimPt || (this._lmAimPt = { x: 0, y: 0, life: 0, gen: 0 });
                            _lmAp.x = cursorX;
                            _lmAp.y = cursorY;
                            _lmAp.life = this._lmLife || 0;
                            _lmAp.gen = this._connectSeq || 0;
                        }
                    }
                }
            }
            if (window.userBots.startedBots && window.userBots.isAlive) {
                /* The bots get the mouse in the player's server frame, centred on the map and in canonical
                   units (scale = 14142.135623730952 / map width, _lmOnServerBorder): undo a Rotate map /
                   teammate mirror first, or every bot followed the mirrored point. Each bot maps it into
                   its own frame (centre, scale + its own mirror, opcode 10 below). */
                var _lmBv = window.legendmod.vector[window.legendmod.vnr];
                window.userBots.mouseX = ((_lmBv[0] ? this.translateX(this.cursorX) : this.cursorX) - window.userBots.offsetX) * (window.userBots.scaleX || 1);
                window.userBots.mouseY = ((_lmBv[1] ? this.translateY(this.cursorY) : this.cursorY) - window.userBots.offsetY) * (window.userBots.scaleY || 1);
                window.connectionBots.send(window.buffers.mousePosition(window.userBots.mouseX, window.userBots.mouseY))
            }
        },
        /*            sendAccessToken(t, e, i) {
                        if (!this['accessTokenSent']) {
                            i || (i = 102);
                            for (var s = t.length, o = this.clientVersionString.length, a = [i, 8, 1, 18, s + o + 23, 1, 8, 10, 0x52, s + o + 18, 1, 8, e, 18, o + 8, 8, 5, 18, o], n = 0; n < o; n++) a.push(this.clientVersionString.charCodeAt(n));
                            for (a.push(24, 0, 32, 0, 26, s + 3, 1, 10, s, 1), n = 0; n < s; n++) a.push(t.charCodeAt(n));
                            a = new Uint8Array(a);
                            var r = new DataView(a['buffer']);
                            this.sendMessage(r);
                        }
                    }, */
        //8, 1, 18, 23, 8, 112, 130, 7, 18, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104
        //[102, 8, 1, 18, 215, 9, 8, 10, 82, 210, 9, 8, 4, 18, 15, 8, 5, 18, 7, 51, 46, 49, 49, 46, 49, 54, 24, 0, 32, 0, 26, 188, 9, 10, 185, 9, 101, 121, 74, 104, 98, 71, 99, 105, 79, 105, 74, 83, 85, 122, 73, 49, 78, 105, 73, 115, 73, 109, 116, 112, 90, 67, 73, 54, 73, 109, 70, 106, 90, 71, 69, 122, 78, 106, 66, 109, 89, 106, 77, 50, 89, 50, 81, 120, 78, 87, 90, 109, 79, 68, 78, 104, 90, 106, 103, 122, 90, 84, 69, 51, …]
        sendAccessToken(shapes, options, oW) {
            // Removed legendmod.integrity guard — auth tokens should always
            // be sent, even on private servers. Integrity only gates
            // recaptcha/client key, not social login.
            /*
             * Send the login token at most once per connection (same rule as
             * Delta). setNick() calls master.login() on every Play/respawn;
             * re-sending the token on an already-authenticated agar.io socket
             * gets the session disconnected. The flag is reset by connect()
             * and by master.logout().
             */
            if (!shapes || typeof shapes !== 'string') {
                return false;
            }
            var _authSeq = this._connectSeq || 0;
            if (this.accessTokenSent && (this._lmAuthSentSeq === undefined || this._lmAuthSentSeq === _authSeq)) {
                return false;
            }
            if (!this.isSocketOpen()) {
                return false;
            }
            /* The agar.io login token is only for agar.io and Expanding Land; never send it
             * (unencrypted) to Imsolo, Agar2, Garix, Sigmally, Senpa or private servers. */
            /* Expanding Land (also when only its beacon said so) only on an Expanding Land host:
             * any server can send the beacon. */
            if (!(this.serverType === 'agario' || ((this.serverType === 'expandingland' || this.isLegendWorld) && this._lmElTokenHost === true))) {
                return false;
            }
            /* sendMessage() silently drops packets until the 241 key exists. */
            if (this.connectionIntegrity && !this.clientKey) {
                return false;
            }
            if (!oW) {
                oW = 102;
            }
            /* Expanding Land keys the account on a "SID:" prefix and otherwise hashes the
             * token itself. A Google id_token is reissued every session/hour, so Google
             * progress was stored under a new account each time. Send the token's stable
             * subject as SID, raw like the Discord login (_lw_sendLogin102):
             * "SID:<sub>\n<token>". No NAME: line (it would be the user's real name). */
            if (options === 4 && oW === 102 && (this.serverType === 'expandingland' || this.isLegendWorld)) {
                var _lmGSub = '';
                try {
                    var _lmJwtPart = (String(shapes).split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
                    while (_lmJwtPart.length % 4) _lmJwtPart += '=';
                    var _lmJwtBin = atob(_lmJwtPart);
                    var _lmJwtBytes = new Uint8Array(_lmJwtBin.length);
                    for (var _lmJ = 0; _lmJ < _lmJwtBin.length; _lmJ++) _lmJwtBytes[_lmJ] = _lmJwtBin.charCodeAt(_lmJ);
                    var _lmClaims = JSON.parse(new TextDecoder().decode(_lmJwtBytes));
                    _lmGSub = _lmClaims && _lmClaims.sub != null ? String(_lmClaims.sub) : '';
                } catch (e) {
                    _lmGSub = '';
                }
                /* The server keeps at most 30 SID bytes; a Google subject is 21 digits. */
                if (/^[0-9]{1,30}$/.test(_lmGSub)) {
                    var _lmHead = 'SID:' + _lmGSub + '\n';
                    var _lmView = this.createView(1 + _lmHead.length + shapes.length);
                    _lmView.setUint8(0, 102);
                    var _lmPos = 1;
                    for (var _lmH = 0; _lmH < _lmHead.length; _lmH++) _lmView.setUint8(_lmPos++, _lmHead.charCodeAt(_lmH));
                    for (var _lmT = 0; _lmT < shapes.length; _lmT++) _lmView.setUint8(_lmPos++, shapes.charCodeAt(_lmT) & 0xFF);
                    if (this.sendMessage(_lmView) === false) return false;
                    this.accessTokenSent = true;
                    this._lmAuthSentSeq = _authSeq;
                    return true;
                }
            }
            var curr = shapes.length;
            var count = this.clientVersionString.length;
            /** @type {number[] | Uint8Array} the bytes, then the Uint8Array made of them */
            var data: number[] | Uint8Array = [oW, 8, 1, 18];
            //this.writeUint32(data, curr + count + 23);
            application.writeUint32(data, curr + count + 23);
            data.push(8, 10, 82);
            application.writeUint32(data, curr + count + 18);
            //this.writeUint32(data, curr + count + 18);
            data.push(8, options, 18, count + 8, 8, 5, 18, count);
            var prev = 0;
            for (; prev < count; prev++) {
                data.push(this.clientVersionString.charCodeAt(prev));
            }
            data.push(24, 0, 32, 0, 26);
            application.writeUint32(data, curr + 3);
            //this.writeUint32(data, curr + 3);
            data.push(10);
            application.writeUint32(data, curr);
            //this.writeUint32(data, curr);
            prev = 0;
            for (; prev < curr; prev++) {
                data.push(shapes.charCodeAt(prev));
            }
            //console.log(data); 
            data = new Uint8Array(data);
            var raw_basefont = new DataView(data.buffer);
            if (this.sendMessage(raw_basefont) === false) return false;
            this.accessTokenSent = true;
            this._lmAuthSentSeq = _authSeq;
            return true;
        },
        sendFbToken(token) {
            //                console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Facebook token: " + token);
            this.sendAccessToken(token, 2);
        },
        sendGplusToken(token) {
            //                console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Google Plus token: " + token);
            //this.sendAccessToken(token, 3);
            this.sendAccessToken(token, 4);
        },
        sendRecaptcha(token) {
            var view = this.createView(2 + token.length);
            view.setUint8(0, 86);
            for (var length = 0; length < token.length; length++) view.setUint8(1 + length, token.charCodeAt(length));
            view.setUint8(token.length + 1, 0);
            var sent = this.sendMessage(view);
            /* the captcha (opcode 85) of a pending Quick Respawn is answered: its spawn is waited for again */
            var authDone = this._lmQuickAuthDone;
            if (authDone) {
                this._lmQuickAuthDone = null;
                authDone(sent !== false);
            }
        },
        setClientVersion(version, string) {

            if (window.disableIntegrity != true) { //
                this.clientVersion = version;
                this.clientVersionString = string;
                var tempooo
                if (window.getLatestconfigVersion) tempooo = "v" + window.getLatestconfigVersion

                console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Versions: client:', version, string, "x-proto:", this.xsupportprotoversion, "protocol:", this.protocolVersion, "config:", tempooo, "configId:", window.getLatestID);
            } //
            else { //
                this.clientVersion = 0;
                this.clientVersionString = string;
                console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Client version:', version, string); //
            } //
        },
        generateClientKey(ip, options) {
            /* no server URL (ws null: closed meanwhile) is a failed key, not a missing one: the opcode
             * 241 caller closes the socket on a throw (its reconnect runs), a null key would leave it
             * silent (sendMessage sends nothing without a key) until the server times it out */
            if (ip == null) throw new Error('generateClientKey: no server URL');
            if (!ip.length || !options.byteLength) {
                return null;
            }
            var x = lmGenerateClientKey(ip, options);
            window.generatedClientKey = x;
            return x;
        },
        /* the packet cipher (runtime-globals.js lmShiftKey / lmShiftMessage, the same as a Spect's);
         * window.disableIntegrity == true turns it off on this connection only: the bytes go as
         * they are and the next key is 0 (setClientVersion then sends client version 0) */
        "shiftKey": function (key) {
            return lmShiftKey(key, window.disableIntegrity == true);
        },
        "shiftMessage": function (view, key, write) {
            return lmShiftMessage(view, key, write, window.disableIntegrity == true);
        },
        //https://github.com/pierrec/node-lz4/blob/master/lib/binding.js
        pingTimer() {
            if (!this.pingUsed) {
                this.pingUsed = 0;
            }
            if (!this.pingArray) {
                this.pingArray = [];
            }
            if (this.pingTime) {
                this.ping = Date.now() - this.pingTime
            }
            this.pingTime = Date.now();
            this.pingUsed++;
            this.pingArray.push(this.ping);
            if (this.pingUsed === 99) {
                //console.log('standardDeviation - usePopulation', standardDeviation(this.pingArray, true));
                console.log('standardDeviation', this.pingArray.stDev());
                this.pingArray = [];
                this.pingUsed = 0;
            }
        },
        decompressMessage(message) {
            const buffer = window.buffer.Buffer;

            if (!message ||
                !message.buffer ||
                typeof message.byteLength !== "number") {
                throw new TypeError(
                    "Invalid compressed packet object"
                );
            }

            const messageBuffer =
                new buffer(
                    message.buffer,
                    message.byteOffset || 0,
                    message.byteLength
                );

            const MAX_COMPRESSED_PACKET_SIZE =
                8 * 1024 * 1024;

            const MAX_DECOMPRESSED_PACKET_SIZE =
                32 * 1024 * 1024;

            const MAX_COMPRESSION_RATIO =
                256;

            if (messageBuffer.length < 6) {
                throw new RangeError(
                    "Compressed packet is too short"
                );
            }

            if (messageBuffer.length >
                MAX_COMPRESSED_PACKET_SIZE) {
                throw new RangeError(
                    "Compressed packet exceeds size limit"
                );
            }

            const outputSize =
                messageBuffer.readUInt32LE(1);

            const compressedSize =
                messageBuffer.length - 5;

            if (!Number.isSafeInteger(outputSize) ||
                outputSize <= 0 ||
                outputSize >
                MAX_DECOMPRESSED_PACKET_SIZE) {
                throw new RangeError(
                    "Invalid decompressed packet size"
                );
            }

            if (compressedSize <= 0 ||
                outputSize >
                compressedSize *
                MAX_COMPRESSION_RATIO) {
                throw new RangeError(
                    "Invalid compressed packet ratio"
                );
            }

            /* ── LZ4 WASM decoder (1.3 KB inline) ── */
            if (!window._lz4wasm) {
                /* One-time async init — first packet
                 * uses JS fallback, then WASM takes over */
                if (!window._lz4wasmLoading) {
                    window._lz4wasmLoading = true;
                    var WASM_B64 = "AGFzbQEAAAABDgNgAABgAAF/YAJ/fwF/AwUEAAEBAgUDAQAgBk4LfwFBgIjUAAt/AEGACAt/AEGAiNAAC38AQYCI0AALfwBBgIjUAAt/AEGACAt/AEGAiNQAC38AQYCAgAELfwBBAAt/AEEBC38AQYCABAsH6AEPBm1lbW9yeQIAEV9fd2FzbV9jYWxsX2N0b3JzAAALZ2V0X3NyY19wdHIAAQtnZXRfZHN0X3B0cgACEGx6NF9kZWNvZGVfYmxvY2sAAwxfX2Rzb19oYW5kbGUDAQpfX2RhdGFfZW5kAwILX19zdGFja19sb3cDAwxfX3N0YWNrX2hpZ2gDBA1fX2dsb2JhbF9iYXNlAwULX19oZWFwX2Jhc2UDBgpfX2hlYXBfZW5kAwcNX19tZW1vcnlfYmFzZQMIDF9fdGFibGVfYmFzZQMJFV9fd2FzbV9maXJzdF9wYWdlX2VuZAMKCvoEBAIACwgAQYCIgIAACwgAQYCIkIAAC+IEAQh/AkACQCAAQQFODQBBACECDAELQQAhA0EAIQIDQCACIQQgA0EBaiEFAkACQAJAAkAgA0GAiICAAGotAAAiBkEEdiIHQQ9HDQBBDyEHIAUhCANAIAcgCEGAiICAAGotAAAiAmohByAIQQFqIgUhCCACQf8BRg0ADAILCyAGQRBJDQELQX8hAiAHIARqIgkgAUoNAyAHIAVqIgggAEoNAyAHQQFIDQAgB0UNASAEQYCIkIAAaiAFQYCIgIAAaiAH/AoAAAwBCyAEIQkgBSEICwJAIAggAEgNACAJDwtBfyECIAhBAmoiAyAASg0BIAhBgIiAgABqLwAAIgRFDQECQAJAIAZBD3EiCEEPRg0AIAhBBGohBwwBC0ETIQcgAyEIA0AgByAIQYCIgIAAai0AACIFaiEHIAhBAWoiAyEIIAVB/wFGDQALCyAJIARrIgRBAEgNASAHIAlqIAFKDQEgB0EBIAdBAUobIghBA3EhBQJAAkAgB0EETg0AIAkhAgwBCyAIQfz///8HcSEGQQAhCANAIAkgCGoiAkGAiJCAAGogBCAIaiIHQYCIkIAAai0AADoAACACQYGIkIAAaiAHQYGIkIAAai0AADoAACACQYKIkIAAaiAHQYKIkIAAai0AADoAACACQYOIkIAAaiAHQYOIkIAAai0AADoAACAGIAhBBGoiCEcNAAsgCSAIaiECIAQgCGohBAsCQCAFRQ0AIARBgIiQgABqIQgDQCACQYCIkIAAaiAILQAAOgAAIAhBAWohCCACQQFqIQIgBUF/aiIFDQALCyADIABIDQALCyACCwBtBG5hbWUAEA9sejRfZGVjb2RlLndhc20BQAQAEV9fd2FzbV9jYWxsX2N0b3JzAQtnZXRfc3JjX3B0cgILZ2V0X2RzdF9wdHIDEGx6NF9kZWNvZGVfYmxvY2sHEgEAD19fc3RhY2tfcG9pbnRlcgA4CXByb2R1Y2VycwEMcHJvY2Vzc2VkLWJ5AQxVYnVudHUgY2xhbmcRMjEuMS44ICg2dWJ1bnR1MSkAlAEPdGFyZ2V0X2ZlYXR1cmVzCCsLYnVsay1tZW1vcnkrD2J1bGstbWVtb3J5LW9wdCsWY2FsbC1pbmRpcmVjdC1vdmVybG9uZysKbXVsdGl2YWx1ZSsPbXV0YWJsZS1nbG9iYWxzKxNub250cmFwcGluZy1mcHRvaW50Kw9yZWZlcmVuY2UtdHlwZXMrCHNpZ24tZXh0";
                    try {
                        var bin = Uint8Array.from(
                            atob(WASM_B64),
                            function(c) {
                                return c.charCodeAt(0);
                            }
                        );
                        WebAssembly.instantiate(
                            bin.buffer, {}
                        ).then(function(result) {
                            var exp = /** @type {LmLz4Exports} */ ((/** @type {unknown} */ (((result.instance.exports)) as unknown)) as LmLz4Exports); /* WASM_B64's exports */
                            window._lz4wasm = {
                                decode: exp.lz4_decode_block,
                                srcPtr: exp.get_src_ptr(),
                                dstPtr: exp.get_dst_ptr(),
                                mem: new Uint8Array(
                                    exp.memory.buffer
                                )
                            };
                            /* LZ4 WASM init success (silent) */
                        }).catch(function(e) {
                            console.warn(
                                '[LZ4] WASM init failed, using JS fallback:', e
                            );
                        });
                    } catch (e) {
                        console.warn(
                            '[LZ4] WASM load failed:', e
                        );
                    }
                }
            }

            var src = new Uint8Array(
                message.buffer,
                (message.byteOffset || 0) + 5,
                compressedSize
            );

            /* ── Try WASM path ── */
            var wasm = window._lz4wasm;
            if (wasm &&
                compressedSize <= 262144 &&
                outputSize <= 1048576) {
                wasm.mem.set(src, wasm.srcPtr);
                var decoded = wasm.decode(
                    compressedSize, outputSize
                );
                /* A short decode means truncated/corrupt input: the zero tail
                 * would be parsed as phantom cell records. */
                if (decoded === outputSize) {
                    var out = new Uint8Array(outputSize);
                    out.set(
                        wasm.mem.subarray(
                            wasm.dstPtr,
                            wasm.dstPtr + decoded
                        )
                    );
                    return new buffer(out.buffer);
                }
                throw new RangeError(
                    "LZ4 WASM decompression failed"
                );
            }

            /* ── JS fallback (typed arrays) ── */
            var dst = new Uint8Array(outputSize);
            var sPos = 0, dPos = 0;
            var sEnd = compressedSize;

            while (sPos < sEnd) {
                var token = src[sPos++];

                var litLen = token >>> 4;
                if (litLen === 15) {
                    var addByte;
                    do {
                        if (sPos >= sEnd) {
                            throw new RangeError(
                                "LZ4: truncated literal length"
                            );
                        }
                        addByte = src[sPos++];
                        litLen += addByte;
                    } while (addByte === 255);
                }
                if (sPos + litLen > sEnd || dPos + litLen > outputSize) {
                    throw new RangeError(
                        "LZ4: literal run out of bounds"
                    );
                }
                if (litLen > 0) {
                    dst.set(
                        src.subarray(sPos, sPos + litLen),
                        dPos
                    );
                    sPos += litLen;
                    dPos += litLen;
                }
                if (sPos >= sEnd) break;
                if (sPos + 2 > sEnd) {
                    throw new RangeError(
                        "LZ4: truncated match offset"
                    );
                }

                var offset =
                    src[sPos] | (src[sPos + 1] << 8);
                sPos += 2;
                if (offset === 0) {
                    throw new RangeError(
                        "LZ4: zero match offset"
                    );
                }
                /* A corrupt packet must be rejected, not decoded into garbage
                 * (a negative matchPos wraps around in subarray()). */
                if (offset > dPos) {
                    throw new RangeError(
                        "LZ4: match offset beyond decoded data"
                    );
                }

                var matchLen = (token & 0xF) + 4;
                if ((token & 0xF) === 15) {
                    var addByte2;
                    do {
                        if (sPos >= sEnd) {
                            throw new RangeError(
                                "LZ4: truncated match length"
                            );
                        }
                        addByte2 = src[sPos++];
                        matchLen += addByte2;
                    } while (addByte2 === 255);
                }
                if (dPos + matchLen > outputSize) {
                    throw new RangeError(
                        "LZ4: match run out of bounds"
                    );
                }

                var matchPos = dPos - offset;
                if (offset >= matchLen) {
                    dst.set(
                        dst.subarray(
                            matchPos,
                            matchPos + matchLen
                        ),
                        dPos
                    );
                    dPos += matchLen;
                } else {
                    var mEnd = dPos + matchLen;
                    while (dPos < mEnd) {
                        dst[dPos++] = dst[matchPos++];
                    }
                }
            }

            if (dPos !== outputSize) {
                throw new RangeError(
                    "LZ4 decompression failed"
                );
            }
            return new buffer(dst.buffer);
        },
        /* No Expanding Land map event: the zone (mapEvent), the decay notice and the map deformation
         * end. A new connection (connect) and a replay's world reset (lmReplayResetWorld, also each
         * seek back of Replay Studio, which handles the recording's opcode 200 packets again) do it. */
        _lmResetMapEvent() {
            if (window.drawRender && window.drawRender.resetLegendWorldMapDeformation) {
                window.drawRender.resetLegendWorldMapDeformation();
            }
            var me = this.mapEvent;
            if (me) {
                me.active = false;
                me.phase = 0;
                me.replayStart = null;
            }
            if (this.decayInfo) this.decayInfo.active = false;
        },
        /* ms since the current map event began (the zone's progress). In a replay it is the recording's
         * time (lmReplayClockMs) since the opcode 200 packet, so a pause stops it, the speed scales it and
         * a seek puts it where the recording was; live (or a recording without packet times) Date.now(). */
        _lmMapEventElapsed() {
            var me = this.mapEvent;
            if (!me) return 0;
            if (typeof me.replayStart === 'number') {
                var rp = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(this) : null;
                if (rp !== null) return rp - me.replayStart;
            }
            return Date.now() - me.startTime;
        },
        /* ── Expanding Land: Handle map resize events (opcode 200) ── */
        handleMapEvent(eventType, currentSize, targetSize, centerX, centerY, transitionDur, warningDur, currentTier) {
            var me = this.mapEvent;
            if (currentTier >= 0) LM.mapTier = currentTier;
            me.currentSize = currentSize;
            me.targetSize = targetSize;

            me.centerX =
                Number.isFinite(
                    Number(centerX)
                )
                    ? Number(centerX)
                    : 0;

            me.centerY =
                Number.isFinite(
                    Number(centerY)
                )
                    ? Number(centerY)
                    : 0;

            me.startTime = Date.now();
            /* in a replay also the recording's time of this packet (_lmMapEventElapsed) */
            me.replayStart = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(this) : null;
            /* The server sends both durations in 25 Hz ticks (40 ms each); store ms,
             * because the zone overlay divides the elapsed time (_lmMapEventElapsed) by them. */
            me.transitionDuration = transitionDur * 40;
            me.warningDuration = warningDur * 40;
            me.prevMinX = this.mapMinX;
            me.prevMinY = this.mapMinY;
            me.prevMaxX = this.mapMaxX;
            me.prevMaxY = this.mapMaxY;

            switch (eventType) {
                case 1: // MAP_EXPANSION_START
                    me.phase = 1;
                    me.active = true;
                    console.log('%c[LW]%c Expanding: ' + ~~currentSize + ' → ' + ~~targetSize, 'color:#3f3', 'color:inherit');
                    if (typeof toastr !== 'undefined' && !window._lmReplayQuiet) toastr.info('🌍 ' + _lmTH('mapExpanding', 'Map expanding — new territory ahead!'));
                    break;
                case 2: // MAP_CONTRACTION_WARNING
                    me.phase = 2;
                    me.active = true;
                    console.log('%c[LW]%c Warning: shrink in ' + Math.round(warningDur / 25) + 's', 'color:#ff0', 'color:inherit');
                    if (typeof toastr !== 'undefined' && !window._lmReplayQuiet) toastr.warning(_lmTH('mapShrinking', 'Map shrinking in {0}s — move inward').replace('{0}', /** @type {string} */ ((/** @type {unknown} */ (((Math.round(warningDur / 25))) as unknown)) as string))); /* replace turns the number into text */
                    break;
                case 3: // MAP_CONTRACTION_DANGER
                    me.phase = 3;
                    me.active = true;
                    console.log('%c[LW]%c Danger zone active', 'color:#f33', 'color:inherit');
                    if (typeof toastr !== 'undefined' && !window._lmReplayQuiet) toastr.error(_lmTH('dangerZone', 'Danger zone — leave the red area'));
                    break;
                case 4: // MAP_SHRINK_START
                    me.phase = 4;
                    me.active = true;
                    console.log('%c[LW]%c Shrinking', 'color:#f33', 'color:inherit');
                    break;
                case 5: // MAP_RESIZE_COMPLETE
                    me.phase = 0;
                    me.active = false;
                    //console.log('%c[LW]%c Resize complete: ' + ~~currentSize, 'color:#3f3', 'color:inherit');
                    break;
            }
        },
        /* Every game packet (live and replay) comes here. An empty packet is ignored, and a
         * handler that reads past the end of a truncated or unexpected packet (RangeError
         * from the DataView) drops that packet with a warning instead of an uncaught error
         * in the socket handler. The handlers below check their lengths where a short packet
         * would leave half-updated state (leaderboard, friends, ghost cells, view). */
        handleMessage(data) {
            var _lmRx = this.lastPacketReceived = Date.now();
            if (!data || typeof data.getUint8 !== 'function' || !(data.byteLength >= 1)) return;
            var _lmWuBad = this._lmWuBadN;
            try {
                this._lmHandlePacket(data);
                /* a world update read only in part (_lmWuIncomplete counts it) is not a valid packet */
                if (this._lmWuBadN === _lmWuBad) this.lastValidPacket = _lmRx;
            } catch (e) {
                this._lmBadPacket('Protocol', data.getUint8(0), data.byteLength, e);
            }
        },
        /* The one guard of every protocol's parsers: a packet cut short throws a RangeError, which is
         * counted and logged (once per 5 s); any other error is rethrown. */
        _lmBadPacket(tag, opcode, bytes, e) {
            if (!(e instanceof RangeError)) throw e;
            window.lmCounters && window.lmCounters.inc('invalidPackets');
            var _lmNow = Date.now();
            if (!(/** @type {number} */ ((this._lmBadPacketAt) as number) > _lmNow - 5000)) { /* undefined: false, the first one logs */
                this._lmBadPacketAt = _lmNow;
                console.warn('[' + tag + '] Ignoring a truncated packet (opcode ' + opcode + ', ' + bytes + ' bytes):', e.message);
            }
        }
    });
    window._lmCore_ws_client = true;
})();
