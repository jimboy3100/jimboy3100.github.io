// @ts-check
/* ws-client.js — WebSocket lifecycle, nick/position/accessToken senders, LZ4 decompression.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (connect..handleMessage).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        /* Opens the game server socket of URL t. Its owner steps, in this order: the server type and
         * account domain (_lmConnResolve), the account-domain switch (_lmConnAccountSwitch), the page's
         * side (the connectTarget hook: app-play-controls.js), the arena orientation reset
         * (_lmConnResetOrientation), the connection sequence, the per-connection and per-server resets
         * (_lmConnResetLink, _lmConnResetServer), then the socket: the protocol adapter's connect step
         * (Garix, Sigmally, Senpa, delt.io: ../protocols/) or _finishConnect (agar.io family, private servers). */
        connect(t) {
            /* #232 ARCH-R06: every connect() is a new request, also one that only arms an account-domain
             * logout wait (it advances no _connectSeq): an older connect sees it in its intent (_lmConnOwns) */
            var _lmReq = this._lmConnReq = (this._lmConnReq || 0) + 1;
            var r = this._lmConnResolve(t);
            var _earlyType = r.type;
            /* Keep a pending World Spectate request only for the exact Expanding Land URL that the user
             * requested: a region, mode, or server change invalidates the request before any delayed
             * logout or connection work begins. */
            var _preserveWorldSpectatePending = this._worldSpectatePending === true && this._worldSpectatePendingUrl === t && _earlyType === 'expandingland';
            if (!_preserveWorldSpectatePending) this._lmClearWorldSpectatePending();
            /* crossing the account domain (or leaving the servers with accounts) logs out first and
             * connects again after 500 ms */
            var _leavingRealm = this === window.legendmod && !!this.ws && !!this.serverType && this.serverType !== _earlyType &&
                this._resumeAccountDomainSwitchTarget !== t;
            if (_leavingRealm && typeof window.lmMbPaccSyncUi === 'function') window.lmMbPaccSyncUi(true, !!r.domain);
            // The existing logout owner must see the departing session before
            // any native authentication state is reset.
            if (this._lmConnAccountSwitch(t, r)) return;
            if (_leavingRealm) {
                // No live account needed logout, but a pending provider
                // request still belongs to the old realm.
                if (window.master && typeof window.master.authGeneration === 'number') window.master.authGeneration++;
                if (typeof window._lwResetAuthState === 'function') window._lwResetAuthState();
                if (typeof window._lmGisReset === 'function') window._lmGisReset();
                if (typeof window.lmMbPaccRealmLeave === 'function') window.lmMbPaccRealmLeave();
            }
            if (r.domain) this._lmLastAccountDomain = r.domain;
            /* the page's side of the new target (the region select, the social login and Spectate
             * buttons): app-play-controls.js follows the connectTarget hook */
            /* #146 LM-B42: a synchronous connect() inside a hook below (connectTarget, connectStarted, the
             * flush's worldFlush in _lmConnResetLink) owns the connection from then on: this one stops
             * there, before it resets or opens anything of the newer one. #232 ARCH-R06a (#253 RC-01): so
             * does a newer choice that opens no socket yet (an account-domain switch's logout wait, master's
             * newer attempt): the complete intent (_lmConnIntent) is checked after each notifying step, not
             * only the socket sequence; this connect's own sequence step is its own (_lmIntent.seq below) */
            var _lmIntent = this._lmConnIntent();
            _lmIntent = { seq: _lmIntent.seq, switchTimer: _lmIntent.switchTimer, masterGen: _lmIntent.masterGen, req: _lmReq };
            if (window._lmHooks) window._lmHooks.emit('connectTarget', { conn: this, url: t, serverType: _earlyType });
            if (!this._lmConnOwns(_lmIntent)) return;
            if (this === window.legendmod && typeof window.lmMbPaccSyncUi === 'function') {
                try { window.lmMbPaccSyncUi(true, !!r.domain); } catch (e) { console.warn('[LM] Account controls:', e); }
                if (!this._lmConnOwns(_lmIntent)) return;
            }

            var app = this;
            if (this._lmConnFxTimer) {
                clearTimeout(this._lmConnFxTimer);
                this._lmConnFxTimer = null;
            }
            /* #137 gap 1: what the multibox units do on this connect, asked once while the old ws and
             * serverType are still set (world-session.js _lmMbCarryFor: keep on the same URL, move to another
             * server of the same game, else the session ends) and before the orientation reset, which turns
             * the cells of units kept back to the unmirrored frame; no URL is no lost socket ('') */
            var _lmMbCarry: LmMbCarry = typeof this._lmMbCarryFor === 'function' ? this._lmMbCarryFor(t || '', _earlyType) : '';
            this._lmConnResetOrientation(_lmMbCarry);

            /* Cancel any pending automatic reconnect timer belonging to the previous connection before
             * beginning the new one. */
            if (this._reconnTimer) {
                clearTimeout(this._reconnTimer);
                this._reconnTimer = null;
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

            /* Capture the old socket BEFORE closeConnection() nulls it. If we're switching between two
             * agario arena servers, we need to wait for the old socket's TCP close to reach the server
             * before authenticating on the new one. Otherwise the backend sees two concurrent
             * authenticated sessions and fires disconnect reason 3 ("logged in elsewhere"). */
            var _closingState = typeof WebSocket !== 'undefined' && WebSocket.CLOSING !== undefined ? WebSocket.CLOSING : 2;
            var _oldSocket = this.socket || (this._lmClosingSocket && this._lmClosingSocket.readyState <= _closingState ? this._lmClosingSocket : null);
            var _needCloseWait = Boolean(
                _oldSocket &&
                _oldSocket.readyState <= _closingState &&
                this.serverType === 'agario' &&
                _earlyType === 'agario'
            );

            /* Connection sequence: a delayed resume from an older connect() (the close-wait below) must
             * not open a second agar.io socket. */
            this._connectSeq = /** @type {ConnectionGeneration} */ (((this._connectSeq || 0) + 1) as ConnectionGeneration);
            var _connectSeq = this._connectSeq;
            /* this connect's own step of the sequence (the hooks below see it as theirs) */
            _lmIntent = { seq: _connectSeq, switchTimer: _lmIntent.switchTimer, masterGen: _lmIntent.masterGen, req: _lmReq };
            if (window._lmHooks) window._lmHooks.emit('connectStarted', { conn: this, seq: _connectSeq, url: t });
            if (this._connectSeq !== _connectSeq) return;
            this._lmConnTo('connecting', 'connect');
            /* #232 ARCH-R06a: superseded in connectStarted by a choice that opens no socket yet, this connect
             * still retires the old connection it already left (its sequence step drops the old socket's
             * events), unless an account-domain logout wait was armed meanwhile: that wait's resume resets the
             * link itself, and closeConnection would cancel it */
            if (this._lmConnOwns(_lmIntent) || (this._accountDomainSwitchTimer || null) === _lmIntent.switchTimer) {
                this._lmConnResetLink(_connectSeq, _lmMbCarry);
            }
            if (!this._lmConnOwns(_lmIntent)) return;
            /* the Expanding Land beacon / border mode outlived it on a connect that bypassed the
             * menu (server search, a URL): back to the selected mode, and the beacon sets it again.
             * #232 ARCH-R05 (#253 RC-01): lmSetGameMode sends gameModeChange at once; a choice made in
             * it (a connect(), an account-domain switch, a master attempt) owns the connection from
             * then on: this connect resets and opens nothing, nor arms its timer (_lmConnOwns) */
            if (this.gameMode === ':expandingland' || this.gameMode === ':teams') {
                var _lmGmSel = typeof $ === 'function' ? $('#gamemode').val() : '';
                lmSetGameMode(typeof _lmGmSel === 'string' && _lmGmSel.charAt(0) === ':' ? _lmGmSel : ':ffa', 'connect');
                if (!this._lmConnOwns(_lmIntent)) return;
            }
            /* #232 ARCH-R07: the effects run only while this connect's intent owns the connection (a newer
             * master attempt or logout wait in the first 100 ms has its own) */
            var _fxIntent = _lmIntent;
            var fxTimer = setTimeout(function () {
                if (app._lmConnFxTimer !== fxTimer) return;
                app._lmConnFxTimer = null;
                if (!app._lmConnOwns(_fxIntent) || app._lmConnState === 'practice' || app._lmConnState === 'idle' || app._lmConnState === 'closing') return;
                pauseVideos();
                if (typeof Universalchatfix === 'function') {
                    Universalchatfix();
                    preEmbPassword();
                }
            }, 100);
            this._lmConnFxTimer = fxTimer;
            this._lmConnResetServer(t, r, _preserveWorldSpectatePending);
            if (!this._lmConnOwns(_lmIntent)) return;
            /* #232 ARCH-R06b: this request reached its socket (the adapter's, the close wait's or
             * _finishConnect's): a caller that asked for it (_lmRoomGo) reads whether it still owns the
             * connection afterwards (_lmConnCommitted) */
            this._lmConnCommit = _lmIntent;

            /* Garix, Sigmally, Senpa and delt.io open their own socket (the adapter's connect step, ../protocols/);
             * the agar.io family and private servers have none and continue below */
            var _adapter = window.lmProtocolAdapterFor(this);
            if (_adapter.connect) {
                _adapter.connect(this, t, _connectSeq);
                return;
            }

            /* Agario-to-agario server switch: wait for the old socket's close frame to reach the server
             * before creating the new one. This prevents the brief dual-session overlap that triggers
             * disconnect reason 3 ("logged in elsewhere"). Non-agario paths and first connections
             * (_needCloseWait=false) proceed immediately. */
            /* _needCloseWait: _oldSocket is there */
            if (_needCloseWait && _oldSocket && _oldSocket.readyState !== WebSocket.CLOSED) {
                var _self = this;
                var _connectUrl = t;
                var _resumed = false;
                var _waitSocket = _oldSocket;
                var _waitIntent = _lmIntent;
                this._lmClosingSocket = _waitSocket;

                function _resumeConnect() {
                    if (_resumed) return;
                    _resumed = true;
                    clearTimeout(_fallbackTimer);
                    /* Stale/cancelled continuation owns neither the timer nor the closing-socket slot
                     * (A -> B -> C reuses the same CLOSING socket; closeConnection clears _lmCloseWaitTimer). */
                    if (
                        _self._connectSeq !== _connectSeq ||
                        _self._lmCloseWaitTimer !== _fallbackTimer ||
                        _self._lmClosingSocket !== _waitSocket
                    ) return;
                    _self._lmCloseWaitTimer = null;
                    if (_waitSocket.onclose === _resumeConnect) {
                        _waitSocket.onclose = null;
                    }
                    /* #232 ARCH-R07 (#253 RC-01): a newer choice made during the wait that opens no socket yet
                     * (master's newer attempt, an account-domain logout wait) owns the connection: this wait
                     * opens nothing. It retires its timer and listener; the old socket still closing stays
                     * the closing socket, so the newer connect waits for its close as well */
                    if (!_self._lmConnOwns(_waitIntent)) {
                        if (_waitSocket.readyState > _closingState) _self._lmClosingSocket = null;
                        return;
                    }
                    _self._lmClosingSocket = null;
                    _self._finishConnect(_connectUrl, app);
                }

                if (this._lmCloseWaitTimer) {
                    clearTimeout(this._lmCloseWaitTimer);
                    this._lmCloseWaitTimer = null;
                }
                _waitSocket.onclose = _resumeConnect;
                var _fallbackTimer = setTimeout(_resumeConnect, 300);
                this._lmCloseWaitTimer = _fallbackTimer;
                return;
            }

            this._finishConnect(t, app);
        },
        /* connect()'s first step: the server type of URL t from its host name, and its account domain.
         * Official agar.io and Expanding Land are recognised by the URL's host name (the domain itself or
         * a subdomain), never by URL text: wss://agar.io.example.tld or wss://example.tld/?agario.miniclippt
         * counted as agar.io and got the login token. el: the only hosts that may get a login token after
         * an Expanding Land beacon. */
        _lmConnResolve(t) {
            var host = _lmAddrParts(t).host;
            var official = _lmAddrHostIs(t, ['agar.io', 'miniclippt.com']);
            var el = _lmAddrHostIs(t, ['expanding.land', 'legendmod.ml']);
            var proxyTail = !official ? String(t || '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '') : '';
            /** @type {LmServerType} */
            var type: LmServerType = _lmAddrHostIs(t, 'miniclippt.com') ? 'agario'
                : (_lmAddrHostIs(t, 'imsolo.pro') || host === 'imsolo.pro.replay') ? 'imsolo'
                    : _lmAddrHostIs(t, 'agar2.com') ? 'agar2'
                        : _lmAddrHostIs(t, 'sigmally.com') ? 'sigmally'
                            /* delt.io game servers (Delta's server, Delta's own protocol: protocols/deltio.js) */
                            : _lmAddrHostIs(t, 'delt.io') ? 'deltio'
                                /* Raga.pw game servers (the agar.io protocol with its own hello: protocols/agario.js) */
                                : _lmAddrHostIs(t, 'raga.pw') ? 'raga'
                                : el ? 'expandingland'
                                    /* older/proxied official URLs: integrity is already true for these,
                                     * and as 'private' the split hotkeys sent Imsolo opcodes 26-28/32 to agar.io */
                                    : official ? 'agario'
                                        : _lmAddrHostIs(t, 'garix.io') ? 'garix'
                                            : _lmAddrHostIs(t, ['senpa.io', 'mi.com']) ? 'senpa'
                                                : /(?:^|[^a-z0-9.-])garix\.io(?:$|[^a-z0-9.-])/i.test(proxyTail) ? 'garix'
                                                    : /(?:^|[^a-z0-9.-])(?:senpa\.io|mi\.com)(?:$|[^a-z0-9.-])/i.test(proxyTail) ? 'senpa'
                                                        : 'private';
            /** @type {LmAccountDomain | null} */
            var domain: LmAccountDomain | null = type === 'agario' ? 'official' : type === 'expandingland' ? 'expandingland' : null;
            return { host: host, official: official, el: el, type: type, domain: domain };
        },
        /* Account-domain boundary: official Agar.io and Expanding Land use different authoritative
         * accounts and UIDs. Crossing that boundary must complete logout before the new socket is
         * opened. Same-domain region, mode and reconnect changes preserve the current account session.
         * Whether it logged out and scheduled the connect to t 500 ms later (connect() then returns). */
        _lmConnAccountSwitch(t, r) {
            var _earlyType = r.type;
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
            var _nextDomain = r.domain;
            var _crossingAccountDomain = Boolean(
                !_resumeAccountDomainSwitch &&
                _previousDomain &&
                _nextDomain &&
                _previousDomain !== _nextDomain
            );
            /* A replay (wss://imsolo.pro.replay) reaches no server: keep the account logged in.
             * The resume of this switch connects: its logout ran. Checked again, any login sign set again
             * during the 500 ms wait (a UID in a profile the old server, still open, sends) logged out
             * and waited once more, without end: the server never changed, and a login that came back
             * showed "Logged out!" again every 3 s. */
            var _joiningUnsupportedServer =
                !_resumeAccountDomainSwitch &&
                _earlyType !== 'agario' &&
                _earlyType !== 'expandingland' &&
                r.host !== 'imsolo.pro.replay';

            if (!_crossingAccountDomain && !_joiningUnsupportedServer) return false;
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
            if (!_isLoggedIn || typeof window.logout !== 'function') return false;

            var _logoutReason = _crossingAccountDomain
                ? 'account-domain switch'
                : 'unsupported server';

            console.log(
                '[LW] Auto-logout before ' +
                _logoutReason +
                ', reconnecting in 500ms'
            );

            /* both reasons end the account's session, so both clear its data: the logout of a join to a server
             * without accounts kept the old account's user object (name, coins, DNA, trophies, level, quests,
             * potions), which the Profiles tab showed again as if logged in (owner 2026-12-15) */
            if (typeof window._clearAccountDomainRuntime === 'function') {
                window._clearAccountDomainRuntime(_previousDomain || 'logout');
            }
            if (_crossingAccountDomain) {
                if (typeof window._clearAccountDomainRuntime !== 'function') {
                    window.lmIdentitySet({ lastLeaguesResponse: null }, 'domain-change');

                    window.currentLeaguesResponse =
                        null;

                    window.lastWeekLeaguesResponse =
                        null;

                    window._leagueCurrentUserIdentity =
                        null;
                }

                if (_previousDomain === 'expandingland') {
                    window.lmIdentitySet({ expandingLandUID: '' }, 'domain-change');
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

            window.logout({ lmIntended: true, lmRealmSwitch: true });

            /* the player's choice wins over a pending auto-reconnect of the old server
             * (it fired in the 500 ms wait and reopened the old server) */
            if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
            if (this._lmConnFxTimer) { clearTimeout(this._lmConnFxTimer); this._lmConnFxTimer = null; }
            if (this._lmLoginTimer) { clearTimeout(this._lmLoginTimer); this._lmLoginTimer = null; }
            this._lmReconnWs = null;
            this._lmReconnGaveUpWs = null;

            var self = this;
            var resumeSeq = this._connectSeq;
            /* master's connection attempt as of now (after the logout above): any deferred join, not only a
             * direct agar.io target, stops when master starts a newer one in the wait (a region or mode
             * pick, a party, Play after a give-up: master.reconnect). That newer choice owns the connection;
             * the resume connected the server the player had left before it (#232 ARCH-02). #232 ARCH-R06a:
             * taken before the quickConnectScope notification below, so a newer attempt made in it counts */
            var masterGen = (window.master && typeof window.master.connectionGeneration === 'number')
                ? window.master.connectionGeneration : null;
            var _lmSwReq = this._lmConnReq || 0;
            var _lmQs: LmHookMap['quickConnectScope'] = { conn: this, phase: 'capture', quick: false };
            if (window._lmHooks) window._lmHooks.emit('quickConnectScope', _lmQs);
            var _lmQuickResume = _lmQs.quick;
            /* a connect() made in that notification owns the connection: no logout wait for this one */
            if ((this._lmConnReq || 0) !== _lmSwReq || this._connectSeq !== resumeSeq) return true;
            var resumeTimer =
                setTimeout(function () {
                    if (self._accountDomainSwitchTimer !== resumeTimer) return;
                    self._accountDomainSwitchTimer = null;
                    if (self._connectSeq !== resumeSeq) return;
                    if (masterGen !== null && window.master && window.master.connectionGeneration !== masterGen) return;

                    /* both reasons: the connect below passes the switch once */
                    self._resumeAccountDomainSwitchTarget = t;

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
                    if (_lmQuickResume && window._lmHooks) window._lmHooks.emit('quickConnectScope', { conn: self, phase: 'begin', quick: true });
                    try {
                        self.connect(t);
                    } finally {
                        if (_lmQuickResume && window._lmHooks) window._lmHooks.emit('quickConnectScope', { conn: self, phase: 'end', quick: true });
                    }
                }, 500);
            this._accountDomainSwitchTimer = resumeTimer;
            if (this === window.legendmod && typeof window.lmMbPaccSyncUi === 'function') window.lmMbPaccSyncUi(true, !!r.domain);
            /* #232 ARCH-R06b: this request reached its logout wait (_lmConnCommitted) */
            this._lmConnCommit = this._lmConnIntent();
            return true;
        },
        /* RESET MAP ORIENTATION STATE FOR THE NEW ARENA. A VNR transformation belongs to ONE Agar.io arena
         * coordinate system only: never carry vnr, bgpi, manualRotation or manualRotationLocked into another
         * connection. Different Agar.io arena connections can expose different mirrored coordinate
         * orientations, so the new arena must be detected independently. */
        _lmConnResetOrientation(carry) {
            /* Start with canonical unmirrored local coordinates. #137 gap 1: the multibox units kept on a
             * reconnect to the same server (carry 'keep') keep their cells, pellets and held camera boxes,
             * drawn in the old orientation: they turn with the map through its owner
             * (application._applyAbsoluteVnr, _retranslateAllOnFlip), not only by the assignment below */
            var _lmApp = window.application;
            if (carry === 'keep' && window.legendmod.vnr && _lmApp && typeof _lmApp._applyAbsoluteVnr === 'function') {
                try { _lmApp._applyAbsoluteVnr(0); } catch (e) { console.error('[LM] orientation reset of the kept units failed:', e); }
            }
            window.legendmod.vnr = 0;
            /* bgpi = 4: orientation/quadrant not yet safely known; calculatebgpi() replaces it after
             * receiving enough valid raw server-coordinate information. */
            window.legendmod.bgpi = 4;
            window.legendmod.lbgpi = 4;
            /* Canonical immutable VNR lookup table. Do NOT mutate an individual row to represent state:
             * current state lives exclusively in legendmod.vnr. */
            window.legendmod.vector = [[0, 0], [1, 0], [1, 1], [0, 1]];
            /* No automatic/manual orientation has yet been established for this arena. #213: the team
             * orientation (application.updatevnr) is pending again: this raw connection aligns into the
             * team frame once; the next generation drops what was counted for the old one (_lmOriState). */
            window.legendmod.setrot = false;
            window.legendmod._lmOriGen = (Number(window.legendmod._lmOriGen) || 0) + 1;
            window.legendmod.rotcnt = 0;
            window.legendmod.delstate = -1;
            /* CRITICAL: manual rotation applies only to the arena in which the user selected it. Without
             * this reset (arena A: the user rotates, manualRotationLocked = true; arena B: updatevnr() sees
             * manualRotationLocked and returns forever) automatic friend/minimap orientation would silently
             * stop working after switching servers. */
            window.manualRotation = undefined;
            window.manualRotationLocked = false;
            /* Allow a new Multi-Viewport warning in the new arena. */
            window.announceSpectNotifOnce = false;
        },
        /* the per-connection state of the new connection seq: the link, its authentication, the play
         * gate's view (_lmND) and the previous server's border and Expanding Land state; carry: the
         * multibox units' part (#137 gap 1, _lmFlushConnection; 'keep' keeps the old border's centre and
         * scale, the units' anchor, until the new border re-anchors them: LM.addSpect, _lmMbReattach) */
        _lmConnResetLink(seq, carry) {
            /* #146 RA-01-02: the outer connect() check is too late for this reset's writes. */
            var linkSeq = this._connectSeq;
            this._lmLastDisconnect = null;
            window._lmLastDisconnect = null;
            /* #137 gap 1: P1 alive on a reconnect to the same server beside kept units: its life ends here
             * (the new socket's setup clears play too), as on a lost socket (onClose, _lmMbMainLost) */
            var _lmMainEnds = carry === 'keep' && this === window.legendmod && !!this.play && !window._lmReplayQuiet;
            this.closeConnection();
            if (this._connectSeq !== linkSeq) return;
            var linkSock = this.socket;
            if (carry) this._lmFlushConnection(carry);
            else this.flushCellsData();
            if (this._connectSeq !== linkSeq || this.socket !== linkSock) return;
            if (_lmMainEnds) {
                this.play = false;
                if (typeof this._lmMbMainLost === 'function') this._lmMbMainLost();
                if (this._connectSeq !== linkSeq || this.socket !== linkSock) return;
            }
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
            if (window.lmMbPlayers) window.lmMbPlayers.setMainHeld(false, 'connect');
            if (this._connectSeq !== linkSeq || this.socket !== linkSock) return;
            this.accessTokenSent = false;
            this._lmAuthSentSeq = seq;
            this._lmAuthAccountId = '';
            this._lmAuthAccountProvider = '';
            this._lmLastRxOp = undefined;
            this._lmLastRxSubOp = undefined;
            this._lmLastTxOp = undefined;
            /* Account requests wait for this connection's login response (type 11). */
            this.loginConfirmed = false;
            this._questActivationSent = {};
            this.connectionOpened = false;
            this._connOpenTime = 0;
            if (this === window.legendmod && this._lmND) {
                this._lmND.live = false;
                this._lmND.seq = seq;
                this._lmND.openAt = 0;
                this._lmND.sent254 = false;
                this._lmND.sent255 = false;
                this._lmND.rx241 = false;
                this._lmND.keyFailed = false;
                this._lmND.keyReady = false;
                this._lmND.hadErr = false;
                this._lmND.worldApplied = false;
                this._lmND.errorAt = 0;
            }
            if (this === window.legendmod) {
                var _mHist = window.master && typeof window.master.connectionGeneration === 'number' ? window.master.connectionGeneration : null;
                var _hObj = this as unknown as { _lmAttemptHist?: string[]; _lmAttemptHistGen?: number | null };
                if (_hObj._lmAttemptHistGen !== _mHist || !Array.isArray(_hObj._lmAttemptHist)) {
                    _hObj._lmAttemptHist = [];
                    _hObj._lmAttemptHistGen = _mHist;
                }
            }
            this.mapOffsetFixed = false;
            /* a new connection has no border yet: never re-apply the previous server's one */
            this._lmServerBorder = null;
            if (carry !== 'keep') this._lmBorderCX = this._lmBorderCY = this._lmBorderKX = this._lmBorderKY = null;
            this._lmFullBorder = null;
            lmSetLegendWorld(false, 'connect', this); // reset Expanding Land state on new connection (LM is this object: #266 FX-WORLD-18)
        },
        /* the per-server state of target t (r: _lmConnResolve): the Expanding Land entrance and map
         * event, the leaderboard, the Garix / Sigmally / Senpa / Imsolo / Battle Royale state, ws and
         * serverType, the pending World Spectate request (keepWorldSpec) and the running bots */
        _lmConnResetServer(t, r, keepWorldSpec) {
            /* EXPANDING LAND — SERVER-JOIN ENTRANCE: the original working joining effect, deliberately
             * independent from opcode 200, player spawn and map expansion state. Every new websocket
             * connection rearms it. */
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
            /* a new server has no teams pie until its first opcode 50: its shares and colours go, and the
             * main client's drawn pie is emptied (a canvas of width 0 is not drawn; drawPieChart draws
             * it again). From one Teams server to another the old pie stayed until then */
            this.pieChart = undefined;
            this.pieChartRgb = null;
            this._lmPieRgbOf = undefined;
            if (this === window.legendmod && window.drawRender && window.drawRender.pieChart) window.drawRender.pieChart.width = 0;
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
            this.integrity = r.official; // 2026 JIMBOY3100 (agar.io / miniclippt.com host names only)
            this._lmElTokenHost = r.el;
            /* delt.io: nothing automatic there (owner 2026-12-15): autoplay is switched off here, before
             * serverType is 'deltio', while window.autoPlay still reads the switch (on delt.io it reads false, the
             * switch stayed on and came back on the next server, AP249-F10); off stays off after it, no auto-resume */
            if (r.type === 'deltio' && this === window.legendmod && window.autoPlay === true && typeof lmSetAutoPlay === 'function') lmSetAutoPlay(false);
            /* set before the quick buttons follow the server: the Purchase button reads it */
            this.serverType = r.type;
            /* bots button and panel: shown on agar.io only; Purchase on delt.io only (every server switch passes here) */
            if (this === window.legendmod) application.displayPartyBots();
            /* the menu's account domain (#helloContainer[data-account-domain]: official, expandingland or empty):
             * logged out on agar.io or Expanding Land, the servers with accounts and levels, the Profile tab hides
             * the account part of the profile panel (ogario.v3.css, owner 2026-12-13) */
            if (this === window.legendmod) {
                var _lmHcDom = document.getElementById('helloContainer');
                if (_lmHcDom) _lmHcDom.setAttribute('data-account-domain', r.domain || '');
            }

            if (keepWorldSpec) {
                this._worldSpectatePending = true;
                this._worldSpectatePendingUrl = t;
            } else {
                this._lmClearWorldSpectatePending();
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
            /* #305: the previous connection's informational native circle is obsolete too. */
            delete this._lmNativeSafeArea;
            /* the old arena's ring, its target and the last game's ranks go too: they stayed drawn
             * until the next opcode 178 (maxRadius is not per lobby and stays) */
            if (this.battleRoyale) {
                var _lmBr = this.battleRoyale;
                _lmBr.joined = false; _lmBr.started = false; _lmBr.countdown = false; _lmBr.players = 0; _lmBr.shrinkTime = 0; _lmBr.timeLeft = 0;
                _lmBr.state = 0; _lmBr.startTime = 0; _lmBr.x = 0; _lmBr.y = 0; _lmBr.radius = 0;
                _lmBr.targetX = 0; _lmBr.targetY = 0; _lmBr.targetRadius = 0; _lmBr.rank = []; _lmBr.playerRank = 0;
            }
            /* AP-13: the native phase (type 68) was the old server's: its banner goes too */
            /* (the banner: the uiDocEvent hook, core/ui/match-results.js) */
            if (this === window.legendmod) {
                this._lmBrPhaseSeq = 0;
                if (this.battleRoyalePhase) { this.battleRoyalePhase = null; if (typeof this._lmUiDocEvent === 'function') this._lmUiDocEvent('battleRoyalePhaseUpdate', null); }
                this._lmNativePartyState = null;
            }
            this.imsoloPartyFriend = null;
            if (this.arrowFB && this.arrowFB[0]) this.arrowFB[0].visible = false;
            /* a new game server: running bots stop here and follow once it is ready (_lmBotsTryResume) */
            window._lmBotsStop(true)
            window.userBots.isAlive = false
            window.userBots.macroFeedInterval = null
        },
        /* #232 ARCH-R05 (#253 RC-01): the join intent as of now, taken before a step that notifies
         * synchronously (lmSetGameMode's gameModeChange): the connection sequence, the pending account-domain
         * resume (_lmConnAccountSwitch) and master's connection attempt */
        _lmConnIntent() {
            var m = window.master;
            return {
                seq: this._connectSeq,
                switchTimer: this._accountDomainSwitchTimer || null,
                masterGen: m && typeof m.connectionGeneration === 'number' ? m.connectionGeneration : null,
                req: this._lmConnReq || 0
            };
        },
        /* whether the caller that took mark (_lmConnIntent) still owns the connection: no newer connect()
         * advanced the sequence or began (#232 ARCH-R06: one that only waits for its logout too), and no
         * newer choice waits to run (an account-domain switch armed its 500 ms resume, or master began a
         * newer attempt, whose server it connects later) */
        _lmConnOwns(mark) {
            if (this._connectSeq !== mark.seq) return false;
            if ((this._lmConnReq || 0) !== mark.req) return false;
            if ((this._accountDomainSwitchTimer || null) !== mark.switchTimer) return false;
            var m = window.master;
            return mark.masterGen === null || !m || m.connectionGeneration === mark.masterGen;
        },
        /* #232 ARCH-R06b (#253 RC-01): whether connect() request req (this._lmConnReq right after that call
         * began) reached its socket or its account-domain logout wait, and no newer choice owns the
         * connection since: a caller of connect() tells its own sequence step from a newer one by it */
        _lmConnCommitted(req) {
            var c = this._lmConnCommit;
            return !!c && c.req === req && this._lmConnOwns(c);
        },
        /* A new game socket of connection seq becomes the connection's socket: its one place (the
         * Garix, Sigmally and agar.io sockets through _lmConnBind, Senpa's WASM socket directly) */
        _lmConnAdopt(sock, seq) {
            this.socket = sock;
            if (window._lmHooks) window._lmHooks.emit('socketOpened', { conn: this, seq: seq, socket: sock });
            /* #232 ARCH-R08 (#253 RC-01): a newer connect() made in that notification owns the connection
             * (its socket, its watchdog): false, and the caller binds, watches and sets up nothing more */
            return this.socket === sock && this._connectSeq === seq;
        },
        /* Opens the WebSocket of url for connection seq (opts.protocols: its subprotocols, Garix's
         * fingerprint), adopts it and binds the connection's handlers to it: events of a replaced socket
         * or of an older connect() do not reach the connection (socket and _connectSeq), and a socket
         * that never opens is closed after 10 s (_lmConnWatch). opts: _finishConnect's extras too (the
         * replay URL: no watchdog, error or close; after onOpen; before onError / onClose). The socket;
         * null when the constructor threw (an address with no ws:// or wss:// scheme, a bad port): the
         * connect fails as a socket that never opened (connecting > closing > the usual retries, onClose,
         * as Senpa's failed module load; it stayed connecting with no socket, watchdog or retry) */
        _lmConnBind(url, seq, opts) {
            var app = this, o = opts || {};
            var _connAsyncOrigin: LmDiagAsyncOrigin | null = !o.replay && typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.asyncOrigin === 'function'
                ? window.lmDiag.asyncOrigin('ws-lifecycle', 'connTransition', (this as unknown as { _lmLastConnDiagEp?: number })._lmLastConnDiagEp)
                : null;
            (this as unknown as { _lmConnAsyncOrigin?: LmDiagAsyncOrigin | null })._lmConnAsyncOrigin = _connAsyncOrigin;
            var sock: WebSocket;
            try {
                /* (no protocols: undefined, the same as none given) */
                sock = new WebSocket(url, o.protocols);
            } catch (e) {
                var why = 'cannot open ' + url + ': ' + (e instanceof Error ? e.message : String(e));
                console.error('[LM] ' + why);
                /* #264 DCE-03 / DCE-22: pass caught Error + async initiation token (the address and message stay local) */
                if (!o.replay && typeof window.lmDiagCode === 'function') window.lmDiagCode('caught.connect', 'socket-open', undefined, {
                    stage: 'connect', outcome: 'error', obj: 'main', state: this.play ? 'playing' : 'offline',
                    vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                    errName: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.errName === 'function' ? window.lmDiag.errName(e) : 'Error',
                    errReason: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.errReason === 'function' ? window.lmDiag.errReason(e) : 'security',
                    server: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.serverFamily === 'function' ? window.lmDiag.serverFamily(this) : 'other'
                }, (this as unknown as { _lmLastConnDiagEp?: number })._lmLastConnDiagEp || undefined, undefined, { error: e, asyncOrigin: _connAsyncOrigin });
                if (!o.replay && this._connectSeq === seq && this._lmConnState === 'connecting') this.onClose({ code: 1006, reason: why });
                return null;
            }
            if (!this._lmConnAdopt(sock, seq)) {
                /* superseded in socketOpened (ARCH-R08): only this socket is retired (no handlers yet), never
                 * the successor's socket or watchdog; null: no post-connect setup for it */
                if (this.socket !== sock) { try { sock.close(); } catch (e) { } }
                return null;
            }
            sock.binaryType = 'arraybuffer';
            var live = function () { if (app.socket === sock && app._connectSeq === seq) return true; window.lmCounters && window.lmCounters.inc('obsoleteSocketCallbacks'); return false; };
            if (!o.replay) this._lmConnWatch(sock, 'open');
            sock.onopen = function () {
                if (!live()) return;
                if (app === window.legendmod) {
                    var _oh = (app as unknown as { _lmAttemptHist?: string[] })._lmAttemptHist;
                    if (Array.isArray(_oh)) { _oh.push('sock-open'); if (_oh.length > 16) _oh.shift(); }
                }
                app.onOpen();
                if (o.opened) o.opened();
            };
            sock.onmessage = function (t) {
                /* a message still queued from a replaced socket (map border, cells) is not this server's */
                if (live()) app.onMessage(t);
            };
            sock.onerror = function (t) {
                if (o.replay || !live()) return;
                if (app === window.legendmod) {
                    if (app._lmND && (!app._lmND.seq || app._lmND.seq === seq)) {
                        app._lmND.hadErr = true;
                        app._lmND.errorAt = Date.now();
                    }
                    var _eh = (app as unknown as { _lmAttemptHist?: string[] })._lmAttemptHist;
                    if (Array.isArray(_eh)) { _eh.push('sock-err'); if (_eh.length > 16) _eh.shift(); }
                }
                if (o.failed) o.failed('error', t);
                app.onError(t);
            };
            sock.onclose = function (t) {
                if (o.replay || !live()) return;
                if (app === window.legendmod) {
                    var _ch = (app as unknown as { _lmAttemptHist?: string[] })._lmAttemptHist;
                    if (Array.isArray(_ch)) { _ch.push('sock-close'); if (_ch.length > 16) _ch.shift(); }
                }
                if (o.failed) o.failed('close', t);
                app.onClose(t);
            };
            return sock;
        },
        /* The post-connect setup of every socket (Garix, Sigmally, Senpa and _finishConnect): the
         * application's server state, the leaderboard, a new replay slot. masterNow: master.onConnect
         * now (the adapters' sockets; _finishConnect calls it when its socket opens). */
        _lmConnAfterSocket(masterNow) {
            application.getWS(this.ws);
            application.sendServerJoin();
            application.sendServerData();
            application.displayLeaderboard('');
            application.setAnimatedRainbowColor();
            if (masterNow && window.master && window.master.onConnect) window.master.onConnect();
            this.play = false;
            /* a blocked storage throws: as none stored (inline: ogario.v4.js can load this file before utils/_namespace.js) */
            var storedMass: string | null = null;
            try { storedMass = localStorage.getItem("totalPlayerMass"); } catch (e) { }
            this.totalPlayerMass = parseInt(/** @type {string} */ ((storedMass) as string), 10) || 0; /* none stored: parseInt(null) is NaN, so 0 */
            this.replayfunctions();
        },
        /*
         * _finishConnect — create the WebSocket and run post-connect setup.
         *
         * Extracted from connect() so it can be called either immediately
         * (non-agario, first connection) or after the old agario socket's
         * onclose fires (agario-to-agario server switch).
         */
        _finishConnect(url, _app) {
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
            var _lmOpenAddr = _lmAddrParts(url), _lmOpenHost = _lmOpenAddr.host, _lmOpenPath = _lmOpenAddr.path;
            /* the replay URL reaches no server: its late error/close must not wipe a replay
             * that is already playing (connection-level flush of border, own cells, cells);
             * a socket that never opens is closed after 10 s (delt.io 8 s), every other server type */
            var _lmReplaySock = _lmOpenHost === 'imsolo.pro.replay';
            /* no socket (the constructor threw): onClose ran, no post-connect setup for it */
            if (!this._lmConnBind(url, /** @type {ConnectionGeneration} */ ((this._connectSeq || 0) as ConnectionGeneration), {
                replay: _lmReplaySock,
                opened: function () {
                    if (window.master && window.master.onConnect) {
                        window.master.onConnect();
                    }
                    if (_lmOpenPath.indexOf('/el-room/') !== -1 && typeof window._lmRoomOnOpen === 'function') {
                        try { window._lmRoomOnOpen(url); } catch (e) { }
                    }
                    try { window._lmLastServerSet && window._lmLastServerSet(url); } catch (e) { }
                }
            })) return;
            var _lmSock = /** @type {WebSocket} */ ((this.socket) as WebSocket);
            /* _lwIntegrity: play.html's P2P WebSocket proxy marks its hash:// sockets false (no keys);
             * Raga.pw uses the agar.io keys without being an official server (delt.io has its own
             * family and socket: protocols/deltio.js) */
            this.connectionIntegrity = typeof _lmSock._lwIntegrity === "boolean" ? _lmSock._lwIntegrity : (Boolean(this.integrity) || this.serverType === 'raga');
            if (_lmReplaySock) this._lmConnTo('replay', 'replay url');
            // Imsolo/Agar2 heartbeat: send 0xFE every 2 seconds to keep connection alive
            if (this.imsoloHeartbeatInterval) { clearInterval(this.imsoloHeartbeatInterval); this.imsoloHeartbeatInterval = null; }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                var self = this;
                var hbSocket = _lmSock;
                var imsoloTimer = setInterval(function () {
                    if (self.socket === hbSocket && hbSocket.readyState === WebSocket.CONNECTING) {
                        return; // slow handshake: wait instead of stopping the heartbeat for good
                    }
                    if (self.socket === hbSocket && hbSocket.readyState === WebSocket.OPEN) {
                        var hb = self.createView(1);
                        hb.setUint8(0, 254); // 0xFE
                        self.sendMessage(hb);
                    } else {
                        clearInterval(imsoloTimer);
                        if (self.imsoloHeartbeatInterval === imsoloTimer) self.imsoloHeartbeatInterval = null;
                    }
                }, 2000);
                this.imsoloHeartbeatInterval = imsoloTimer;
            }
            this._lmConnAfterSocket(false);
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
                /* dropped as lost (ws-lifecycle.ts _lmDropAsLost): it stays app.socket, as after any close (the
                 * play gate reads its readyState: 'closed' until the retry, lmPlayBlockReason); ws stays for the
                 * retry, target for master */
                app._lmDropAsLost(sock, 4408, why);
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
                if (_stableReady) self._lmConnStable();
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

            /* the family's handshake and keepalive: Sigmally ("SIG 0.0.1"), Senpa (none, its ping), Garix (opcode 171),
             * the agar.io family (254 / 255); their adapters (#80 A6, ../protocols/) */
            window.lmProtocolAdapterFor(this).onOpen(this);
            /* #136 LAT-06: the LZ4 WASM decoder's one-time async init starts here, after the handshake
             * went out, not on the first compressed world update (which then still took the JS fallback).
             * Nothing waits for it: until it is ready every packet decodes with the JS fallback, as before. */
            if (!window._lz4wasm && !window._lz4wasmLoading && typeof this._lmLz4WasmInit === 'function') this._lmLz4WasmInit();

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
            /* Complete a World Spectate request that was made before the primary game socket
             * finished its normal LM handshake (_lmWorldSpectateFlush, ws-actions: the URL and
             * server-type checks keep stale intent off a replacement connection; a refused send
             * keeps the request for the key, _lmOp241). */
            if (this._worldSpectatePending) this._lmWorldSpectateFlush();

            /* Show/hide World Spectate button reactively on server connect.
             * Handles auto-connect from expanding.land where the URL field
             * may be empty at the time setMainButtons() first checks it. */
            if (window._lwUpdateWorldSpecBtn) window._lwUpdateWorldSpecBtn();
            if (window._lmHooks) window._lmHooks.emit('connectionKeyed', { conn: this });
        },
        /* #266 FX-WORLD-16: the connection held long enough with evidence (onOpen's stability timer above: world
         * data or the server login; ws-lifecycle.ts _lmWuRx: world data after that timer passed without it): the
         * one reset of this connection's retry backoff */
        _lmConnStable() {
            this._reconnAttempts = 0;
            this._reconnStartTime = 0;
        },
    });
    window._lmCore_ws_client = true;
})();
