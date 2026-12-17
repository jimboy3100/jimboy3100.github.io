// @ts-check
/* ws-lifecycle.js — Socket error and close, freeze detector, network diagnostics and the connection state table.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-receive.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(LM, {
        onError(_t) {
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Game server socket error');
            if (this === window.legendmod && this._lmND && (!this._lmND.seq || this._lmND.seq === (this._connectSeq || 0))) {
                this._lmND.hadErr = true;
            }
            /* #137 gap 1: the multibox units keep their sockets (world-session.js _lmMbCarryFor) */
            var carry = this === window.legendmod && typeof this._lmMbCarryFor === 'function' ? this._lmMbCarryFor() : '';
            if (carry) this._lmFlushConnection(carry);
            else this.flushCellsData();
        },
        /* Freeze detector (drawRender.render): a new connection or a closed one starts it again,
         * so the last world update and the latches of the previous server do not carry over */
        _lmResetFreezeDetector() {
            this._lmLastWorldUpdate = 0;
            this.lastPacketReceived = this.lastValidPacket = 0;
            this._lmLastRxOp = undefined;
            this._lmLastRxSubOp = undefined;
            this._lmLastTxOp = undefined;
            if (window.drawRender) {
                drawRender._lmStallLogged = 0;
                drawRender._lmFreezeLogged = 0;
                drawRender._lmWorldWatchSince = 0;
                drawRender._lmWorldWatchSock = null;
                drawRender._lmStallBaseWorldAt = 0;
                drawRender._lmStallBaseWatch = 0;
                drawRender._lmStallBaseBad = 0;
                drawRender._lmStallBaseIgn = 0;
                drawRender._lmStallBaseAbr = 0;
                drawRender._lmStallBaseWu = 0;
            }
        },
        /* Connection timing (Date.now(), 0 before the first one of this connection):
         * lastPacketReceived - any packet reached handleMessage (not raw arrival; direct adapters bypass it);
         * lastValidPacket - an accepted packet through that guard, not an actual committed world update;
         * _lmND.msgAt / wMsgAt - monotonic callback / accepted-or-intentionally-held world traffic;
         * lastSuccessfulWorldUpdate - actual committed-world timestamp (_lmLastWorldUpdate).
         * Do not compare the wall and monotonic clocks directly. */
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
                /* hidden: the tab's visibility as its page owner last told it (_lmNetDiagVis) */
                d = this._lmND = {
                    live: false, t0: 0, hidden: !!this._lmNDHidden, visAt: 0, msgAt: 0, wMsgAt: 0,
                    seq: 0, openAt: 0, sent254: false, sent255: false, rx241: false, keyFailed: false, keyReady: false, hadErr: false, errorAt: 0, worldApplied: false,
                    worldShown: false, playMarked: false
                };
            }
            d.msgAt = 0;
            d.wMsgAt = 0;
            d.seq = this._connectSeq || 0;
            d.sent254 = false;
            d.sent255 = false;
            d.rx241 = false;
            d.keyFailed = false;
            d.keyReady = false;
            d.hadErr = false;
            d.errorAt = 0;
            (this as unknown as { _lmLastConnDiagEp?: number })._lmLastConnDiagEp = window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
            d.worldApplied = false;
            d.worldShown = false;
            d.playMarked = false;
            d.live = true;
            d.openAt = d.t0 = performance.now();
            /* #121: the connection's first-playable marks (user timing): lm:connection-open here,
             * lm:first-world-update (_lmWuRx), lm:first-world-frame (drawRender.render: worldShown) and
             * lm:play-allowed (lmPlayGate: playMarked), each once per connection */
            try { performance.mark('lm:connection-open'); } catch (eMark) { }
        },
        /* the tab's visibility for the play gate, from the page (app-play-controls.js: at each connect and
         * on visibilitychange): hidden, and when it was shown again or hidden (visAt; 0: not a change).
         * Kept for the record _lmNetDiagStart makes at the first open. */
        _lmNetDiagVis(hidden, visAt) {
            this._lmNDHidden = hidden;
            var d = this._lmND;
            if (!d) return;
            d.hidden = hidden;
            if (visAt) d.visAt = visAt;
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
        /* a world update packet (opcode 16, Senpa 20) was received and accepted, or held back on purpose
         * (the multibox hold, the spawn transit); never for one the parser rejected (#146 LM-B38) */
        _lmWuRx() {
            var d = this._lmND;
            /* Accepted/held traffic is useful to the live gate only for its own connection.
             * It is not proof of a committed cell-world update (_lmLastWorldUpdate). */
            if (!d || !d.live || (d.seq && d.seq !== (this._connectSeq || 0))) return;
            d.wMsgAt = d.msgAt;
            if (!d.worldApplied) { try { performance.mark('lm:first-world-update'); } catch (eMark) { } }
            d.worldApplied = true;
            /* Complete deferred stability retry reset if world traffic arrives after delay elapsed. */
            if ((this._reconnAttempts || 0) > 0 && !this._reconnStabilityTimer && this._connOpenTime) {
                var _wuDelay = this.serverType === 'deltio' ? 30000 : 5000;
                if (Date.now() - this._connOpenTime >= _wuDelay && (typeof this.isSocketOpen !== 'function' || this.isSocketOpen())) this._lmConnStable();
            }
        },
        /* Non-secret phase classification for diagnostics (never inspect tokens, keys, or URLs). */
        _lmConnPhase() {
            var d = this._lmND;
            var seq = this._connectSeq || 0;
            if (!this._connOpenTime && (!d || d.seq !== seq || !d.openAt)) return 'connecting';
            if (d && d.seq === seq) {
                if (d.worldApplied) return 'active';
                if (this.connectionIntegrity) {
                    if (!d.sent254 && !d.sent255) return 'handshake-sends-failed';
                    if (d.keyFailed) return 'key-generation-failed';
                    if (!d.rx241) return 'pre-241';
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
            /* #232 ARCH-R09 (#253 RC-01): the intent that owns the closed connection: the one its connect
             * committed (_lmConnCommit) when it is this connection's, else the one as the close begins. A newer
             * choice that opens no socket yet (master's newer discovery: a region or mode pick; an account-domain
             * logout wait) made since, also in the hooks below or in the retry wait, owns the connection: the
             * private retry of the closed one does not reopen the arena the player chose to leave */
            var _lmCommitNow = this._lmConnCommit;
            var _lmCloseIntent: LmConnIntent | null = _lmCommitNow && _lmCommitNow.seq === closeSeq ? _lmCommitNow
                : (typeof this._lmConnIntent === 'function' ? this._lmConnIntent() : null);
            /* the closed life and pre-reset diagnostic snapshot, read before hooks/resets clear them */
            var _lmClosedAlive = !!this.play;
            /* Freeze reset and synchronous cleanup hooks must not erase or age the closing socket's evidence. */
            var _lmCloseAt = Date.now(), _lmCloseRx = this._lmLastRxOp, _lmCloseSubOp = this._lmLastRxSubOp, _lmCloseTx = this._lmLastTxOp;
            var _lmCloseDcRec = this._lmLastDisconnect || window._lmLastDisconnect;
            var _lmCloseDcReason = (_lmCloseDcRec && typeof _lmCloseDcRec.reason === 'number' && Number.isFinite(_lmCloseDcRec.reason) &&
                (!_lmCloseDcRec.connectSeq || _lmCloseDcRec.connectSeq === closeSeq) &&
                (!_lmCloseDcRec.ws || _lmCloseDcRec.ws === lastWs) &&
                (_lmCloseAt - (_lmCloseDcRec.time || 0)) < 15000)
                ? Math.max(0, Math.min(999, Math.floor(_lmCloseDcRec.reason))) : -1;
            var _lmCloseVisAt = window._tabShownAt;
            var _lmCloseLastWorld = this._lmLastWorldUpdate || 0;
            var _lmCloseOpenAt = this._connOpenTime || 0;
            var _lmCloseND = _closeD && (!_closeD.seq || _closeD.seq === _closeSeqNow) ? _closeD : null;
            var _lmCloseHadErr = !!(_lmCloseND && _lmCloseND.hadErr);
            var _lmCloseErrAt = (_lmCloseND && _lmCloseND.errorAt) || 0;
            var _lmCloseHist = Array.isArray((this as unknown as { _lmAttemptHist?: string[] })._lmAttemptHist)
                ? (this as unknown as { _lmAttemptHist: string[] })._lmAttemptHist.slice(-16) : null;
            var _lmCloseSock = (t && (t.currentTarget || t.target)) || this.socket || null;
            var _lmWatchDropped = !!(this._lmConnWatchClosed && _lmCloseSock && this._lmConnWatchClosed === _lmCloseSock);
            /* #264 DCE-18: capture pre-cleanup owner state BEFORE flushCellsData / play=false resets live fields */
            var _lmPreCloseOwner: LmDiagOwnerState | undefined;
            try {
                if (this === window.legendmod) {
                    var _preBCount = typeof window.lmDiagBucketCount === 'function' ? window.lmDiagBucketCount : null;
                    var _preBMs = typeof window.lmDiagBucketMs === 'function' ? window.lmDiagBucketMs : null;
                    var _preRs = _lmCloseSock && typeof (_lmCloseSock as unknown as { readyState?: unknown }).readyState === 'number' ? Number((_lmCloseSock as unknown as { readyState: number }).readyState) : -1;
                    var _preLw = Number(this._lmLastWorldUpdate) || 0;
                    _lmPreCloseOwner = {
                        subject: 'world',
                        scope: 'affected-owner',
                        life: this.play ? 'playing' : this.isSpectateEnabled === true ? 'spectating' : _preRs === 1 ? 'menu' : 'offline',
                        sockState: _preRs === 0 ? 'connecting' : _preRs === 1 ? 'open' : _preRs === 2 ? 'closing' : _preRs === 3 ? 'closed' : 'none',
                        worldAgeB: _preLw > 0 && _preBMs ? _preBMs(Math.max(0, _lmCloseAt - _preLw)) : 'none',
                        cellsB: Array.isArray(this.cells) && _preBCount ? _preBCount(this.cells.length) : 'unknown',
                        ownCellsB: Array.isArray(this.playerCells) && _preBCount ? _preBCount(this.playerCells.length) : 'unknown'
                    };
                }
            } catch (_ePre) { }
            /* #253 ROOT-A03-01: the team relay join still pending for this game connection (and a Create
             * poll waiting for its party token) end with it, as in closeConnection (ws-close.js), before
             * the hooks below: a connect() inside them makes its own join, and a relay that opens during
             * the retry wait sends no death and join for the closed game. */
            if (this === window.legendmod && typeof application !== 'undefined' && application && typeof application._lmCancelPendingJoin === 'function') application._lmCancelPendingJoin();
            this._lmConnCloseStart();
            /* the closed connection is no longer recorded, as after closeConnection (its recording stays
             * in memory as the latest game): no live marker or "still recording" save in Replay Studio.
             * Before the hooks below: a connect() inside them records its own connection (replayfunctions) */
            if (this === window.legendmod) lmSetRecLive(false, 'close');
            if (this === window.legendmod) this._lmResetFreezeDetector();
            if (this === window.legendmod && this._lmND) this._lmNetDiagEnd();
            /* #146 LM-B01: the hooks below (worldFlush of the flush, connectionClosed, LMEvents
             * 'disconnect') may run a synchronous connect(), which owns the connection from then on.
             * The closing socket's keepalives and its delayed UI, login and stability work stop
             * first (#78 C08), before any of them; a queued callback also checks its own timer identity.
             * Its metadata is cleared after the flush (which still reads it) only while no connect()
             * has replaced it. */
            this._clearKeepalives();
            if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
            if (this._lmConnFxTimer) { clearTimeout(this._lmConnFxTimer); this._lmConnFxTimer = null; }
            if (this._lmLoginTimer) { clearTimeout(this._lmLoginTimer); this._lmLoginTimer = null; }
            /* Cancel the stability timer — connection wasn't stable */
            if (this._reconnStabilityTimer) { clearTimeout(this._reconnStabilityTimer); this._reconnStabilityTimer = null; }
            /* #137 gap 1: the multibox units keep their own sockets, slots and lives, and their anchor
             * (world-session.js _lmMbCarryFor 'keep'); without units the session ends as before */
            var _lmCarry = this === window.legendmod && typeof this._lmMbCarryFor === 'function' ? this._lmMbCarryFor() : '';
            if (_lmCarry) this._lmFlushConnection(_lmCarry);
            else this.flushCellsData();
            if ((this._connectSeq || 0) === (closeSeq || 0)) {
                /* the closed socket's border must not outlive it (beacon / tab-return restore) */
                this._lmServerBorder = null;
                lmSetLegendWorld(false, 'close', this);
                lmSetLegendWorld(false, 'close');
                this._lmClearServerCounts();
            }
            /* the merge timer and the cell timer stop with it (mergetimer.js, anti.js) */
            if (window._lmHooks) window._lmHooks.emit('connectionClosed', { conn: this });
            /* A dropped connection ends the life (the server forgets the player): the menu comes
             * back with Play, as after a death. It stayed hidden over the reconnected world, with
             * the player no longer in the game, until Esc. Multibox units kept above (#137 gap 1) play
             * on: the focus on P1 goes to a living one and no menu opens while one lives
             * (_lmMbMainLost); P1 comes back with the reconnect below. A connect() made inside the
             * hooks above (a replacement live or Practice session) owns play and the menu from then on:
             * the closed one ends neither (#146 LM-B01 follow-up). */
            if (this === window.legendmod && (this._connectSeq || 0) === (closeSeq || 0) && this.play && !window._lmReplayQuiet) {
                this.play = false;
                var _lmUnitsPlay = _lmCarry === 'keep' && this._lmMbMainLost();
                if (!_lmUnitsPlay && window.application && typeof application.showMenu === 'function') application.showMenu(300);
            }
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
            /* A server picked during the account-domain logout wait (_lmConnAccountSwitch: its 500 ms
             * resume timer still pending) owns the connection too: the old socket closing in that wait
             * reconnects neither way (master.onDisconnect's reconnect to the old agar.io arena called
             * connect(), which cancelled the resume, and the player stayed on the server he left) */
            var _lmSuperseded = (this._connectSeq || 0) !== (closeSeq || 0) || !!this._accountDomainSwitchTimer;
            var _lastAddr = _lmAddrParts(lastWs), _lastHost = _lastAddr.host;
            var _lmRoomWs = _lastAddr.path.indexOf('/el-room/') !== -1;
            var _lmCloseProxyTail = !_lmAddrHostIs(lastWs, ['agar.io', 'miniclippt.com'])
                ? String(lastWs || '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '') : '';
            /* serverType: an Expanding Land server reached through another host name (the beacon) */
            var _isPrivateServer = Boolean(lastWs && (this.serverType === 'expandingland' ||
                _lmAddrHostIs(lastWs, ['legendmod.ml', 'expanding.land', 'agar2.com', 'imsolo.pro', 'sigmally.com', 'delt.io', 'raga.pw', 'senpa.io', 'mi.com', 'garix.io']) ||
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
            /* #264 DCE-03 / DCE-14: main game socket refused or closed abnormally — capture full pre-reset close evidence */
            var _lmCloseOwned = !_lmCloseIntent || typeof this._lmConnOwns !== 'function' || this._lmConnOwns(_lmCloseIntent);
            /* Choose the private retry outcome once, after cleanup/intent checks. The report and
             * the actual retry share this decision; reporting time cannot change its duration cap. */
            var _lmPrivateRecovery = _isPrivateServer && !_lmOutdated && !_lmSuperseded && _lmCloseOwned;
            var _lmRetryAt = _lmPrivateRecovery ? Date.now() : 0;
            var _lmRetryStart = this._reconnStartTime || _lmRetryAt;
            var _lmRetryElapsed = _lmRetryAt - _lmRetryStart;
            var _lmRetryMax = this.serverType === 'deltio' ? 10 : 8;
            var _lmRetryTimedOut = _lmRetryElapsed > (this.serverType === 'deltio' ? 300000 : 120000);
            var _lmRetryAllowed = !_lmRetryTimedOut && (this._reconnAttempts || 0) < _lmRetryMax;
            var _lmMasterPending = this.integrity && window.master && typeof window.master.onDisconnect === 'function' && !_isPrivateServer && !_lmRoomWs && !_lmSuperseded;
            var _lmConnEv: Record<string, string | number | string[]> | null = null;
            var _lmDiagEp = 0;
            var _lmCloseOriginObj: LmDiagOrigin | undefined = undefined;
            var _lmCc = t && typeof t.code === 'number' ? t.code : -1;
            if (this === window.legendmod && !_lmSuperseded && _lastHost !== 'imsolo.pro.replay' && typeof window.lmDiagCode === 'function') {
                var _lmClean = t && typeof t.wasClean === 'boolean' ? (t.wasClean ? 'yes' : 'no') : 'unknown';
                var _lmCloseCls = _lmCc < 0 ? 'unknown' : _lmCc === 1000 ? 'normal' : _lmCc === 1001 ? 'away' : _lmCc === 1006 ? 'abnormal' : _lmCc === 1008 ? 'policy' : _lmCc === 1009 ? 'too-big'
                    : _lmCc === 1011 ? 'server-error' : _lmCc === 1012 ? 'restart' : _lmCc === 1013 ? 'try-later' : _lmCc >= 4000 && _lmCc <= 4999 ? 'app' : 'other';
                var _lmWhyTxt = String((t && t.reason) || '');
                var _lmOrigin = _lmWatchDropped ? (/overflow/i.test(_lmWhyTxt) ? 'local-overflow' : 'local-watchdog')
                    : /cannot open /i.test(_lmWhyTxt) ? 'local-throw'
                    : _lmCc > 0 ? 'remote-or-net' : 'unknown';
                var _lmSrvFam = _lmRoomWs ? 'room' : (this.serverType === 'expandingland' || this.serverType === 'deltio' || this.serverType === 'senpa' || this.serverType === 'garix' || this.serverType === 'sigmally') ? this.serverType
                    : _lmAddrHostIs(lastWs, ['agar.io', 'miniclippt.com']) ? 'agario' : 'other';
                var _lmRen = 'other';
                try {
                    var _dr = window.drawRender as unknown as { _lmPixi?: unknown; _lmPixiOff?: boolean; _lmPixiBackendOf?: (p: unknown) => string } | undefined;
                    if (_dr && _dr._lmPixi && typeof _dr._lmPixiBackendOf === 'function') {
                        var _rk = _dr._lmPixiBackendOf(_dr._lmPixi);
                        _lmRen = _rk === 'webgpu' ? 'webgpu' : _rk === 'canvas' ? 'canvas' : 'webgl2';
                    } else if (_dr && _dr._lmPixiOff) _lmRen = 'canvas';
                } catch (eR) { }
                var _lmNowMs = _lmCloseAt;
                var _lmM = !_isPrivateServer && window.master ? window.master : null;
                var _lmMasterTries = _lmM ? (Number(_lmM._unexpectedFails) || Number(_lmM._lmFindAttempts) || Number(_lmM._lmRealmTries) || 0) : 0;
                var _lmMasterSockFails = _lmM ? (Number(_lmM._unexpectedFails) || 0) : 0;
                var _lmSockMax = this.serverType === 'deltio' ? 10 : 8;
                var _lmClientV = Number(this.clientVersion || (!this.connectionIntegrity && typeof window.customClient === 'number' ? window.customClient : 0)) || 0;
                var _lmGameMode = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.gameMode === 'function' ? window.lmDiag.gameMode(this) : 'custom';
                var _lmEndpoint = _lmRoomWs ? 'el-room' : _isPrivateServer ? 'custom-ws' : 'agar-ws';
                var _lmTokenSt = !this.connectionIntegrity ? 'na' : (this.accessTokenSent || (_lmM && _lmM.accessToken)) ? 'present' : 'none';
                var _lmAuthOk = !this.connectionIntegrity ? 'na' : this.loginConfirmed === true ? 'yes' : 'no';
                var _lmRawWhy = _lmPrivateRecovery ? (this._reconnAttempts ? 'private' : 'initial') : (_lmM && _lmM.reconnectReason ? String(_lmM.reconnectReason) : '');
                var _lmReconnWhy = !_lmRawWhy || _lmRawWhy === 'initial' ? 'initial'
                    : _lmRawWhy === 'private' ? 'private'
                    : _lmRawWhy === 'unexpected-disconnect-same-server' ? 'same-server'
                    : _lmRawWhy === 'unexpected-disconnect' ? 'new-server'
                    : /realm/i.test(_lmRawWhy) ? 'realm'
                    : /party/i.test(_lmRawWhy) ? 'party'
                    : /version|client|protocol/i.test(_lmRawWhy) ? 'version'
                    : /online|network/i.test(_lmRawWhy) ? 'network'
                    : /region|country/i.test(_lmRawWhy) ? 'region'
                    : /play/i.test(_lmRawWhy) ? 'play'
                    : 'other';
                _lmConnEv = {
                    phase: _closePhase,
                    close: _lmCloseCls,
                    clean: _lmClean,
                    origin: _lmOrigin,
                    server: _lmSrvFam,
                    gameMode: _lmGameMode,
                    endpointKind: _lmEndpoint,
                    tokenState: _lmTokenSt,
                    authOk: _lmAuthOk,
                    reconnWhy: _lmReconnWhy,
                    world: _lmCloseLastWorld && (!_lmCloseOpenAt || _lmCloseLastWorld >= _lmCloseOpenAt) ? 'yes' : 'no',
                    tries: Math.max(0, Math.min(99, Number(this._reconnAttempts) || _lmMasterSockFails || _lmMasterTries || 0)),
                    max: _lmSockMax,
                    openS: _lmCloseOpenAt ? Math.max(0, Math.min(86400, Math.round((_lmNowMs - _lmCloseOpenAt) / 1000))) : 0,
                    net: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online',
                    vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                    ren: _lmRen
                };
                if (_lmCc >= 0 && _lmCc <= 9999) _lmConnEv['closeCode'] = Math.floor(_lmCc);
                if (_lmOutdated) { _lmConnEv['next'] = 'outdated'; _lmConnEv['stop'] = 'outdated'; }
                else if (_lmPrivateRecovery) {
                    _lmConnEv['next'] = _lmRetryAllowed ? 'retry' : 'stop';
                    if (!_lmRetryAllowed) _lmConnEv['stop'] = 'private-budget';
                } else if (!_lmMasterPending) {
                    _lmConnEv['next'] = 'none';
                    _lmConnEv['stop'] = 'no-reconnect';
                }
                if (_lmM) {
                    if ((_lmM._lmFindAttempts || 0) > 0) {
                        _lmConnEv['discTries'] = Math.min(99, Number(_lmM._lmFindAttempts) || 0);
                        _lmConnEv['discMax'] = 3;
                    } else if ((_lmM._lmRealmTries || 0) > 0) {
                        _lmConnEv['discTries'] = Math.min(99, Number(_lmM._lmRealmTries) || 0);
                        _lmConnEv['discMax'] = 1;
                    }
                }
                var _hsFlags: string[] = [];
                if (_closeD && _closeD.seq === _closeSeqNow) {
                    if (_closeD.sent254) _hsFlags.push('tx254');
                    if (_closeD.sent255) _hsFlags.push('tx255');
                    if (_closeD.rx241) _hsFlags.push('rx241');
                    if (_closeD.keyReady) _hsFlags.push('key-ok');
                    else if (_closeD.keyFailed) _hsFlags.push('key-fail');
                    if (_closeD.worldApplied) _hsFlags.push('world');
                }
                if (_hsFlags.length) _lmConnEv['hs'] = _hsFlags;
                if (_lmCloseND) _lmConnEv['hadErr'] = _lmCloseHadErr ? 'yes' : 'no';
                var _lmPv = Number(this.protocolVersion || (!this.connectionIntegrity && typeof window.customProtol === 'number' ? window.customProtol : 0));
                if (Number.isFinite(_lmPv) && _lmPv >= 0 && _lmPv <= 999) _lmConnEv['pver'] = Math.floor(_lmPv);
                if (_lmClientV >= 0 && _lmClientV <= 999999999) _lmConnEv['clientVer'] = Math.floor(_lmClientV);
                if (_lmCloseErrAt > 0 && _lmCloseOpenAt > 0 && _lmCloseErrAt >= _lmCloseOpenAt) {
                    _lmConnEv['errorMs'] = Math.max(0, Math.min(300000, Math.round(_lmCloseErrAt - _lmCloseOpenAt)));
                }
                /* The master decides its own recovery below. Omit an unknown outcome rather than
                 * report "none" for a master reconnect. Its actual give-up transition reports stop. */
                if (_lmCloseOpenAt) _lmConnEv['openMs'] = Math.max(0, Math.min(300000, Math.round(_lmNowMs - _lmCloseOpenAt)));
                if (_lmCloseVisAt) _lmConnEv['visAgeMs'] = Math.max(0, Math.min(300000, _lmNowMs - _lmCloseVisAt));
                if (typeof _lmCloseRx === 'number' && _lmCloseRx >= 0 && _lmCloseRx <= 255) _lmConnEv['lastRxOp'] = Math.floor(_lmCloseRx);
                if (typeof _lmCloseSubOp === 'number' && _lmCloseSubOp >= 0 && _lmCloseSubOp <= 255) _lmConnEv['lastSubOp'] = Math.floor(_lmCloseSubOp);
                if (typeof _lmCloseTx === 'number' && _lmCloseTx >= 0 && _lmCloseTx <= 255) _lmConnEv['lastTxOp'] = Math.floor(_lmCloseTx);
                if (_lmCloseDcReason >= 0) _lmConnEv['dcReason'] = _lmCloseDcReason;
                if (_lmCloseLastWorld) _lmConnEv['worldAgeS'] = Math.max(0, Math.min(86400, Math.round((_lmNowMs - _lmCloseLastWorld) / 1000)));
                if (Array.isArray(this._lmConnLog) && this._lmConnLog.length) _lmConnEv['trail'] = this._lmConnLog.slice(-16);
                if (_lmCloseHist && _lmCloseHist.length) _lmConnEv['attemptHist'] = _lmCloseHist;
                _lmDiagEp = (this as unknown as { _lmLastConnDiagEp?: number })._lmLastConnDiagEp || (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0);
                var _lmConnOrig = (this as unknown as { _lmConnAsyncOrigin?: LmDiagAsyncOrigin | null })._lmConnAsyncOrigin || null;
                var _lmDiagBox = this as unknown as {
                    _lmLastConnDiagEv?: Record<string, string | number | string[]>;
                    _lmLastConnDiagEp?: number;
                    _lmLastConnDiagOwner?: LmDiagOwnerState | undefined;
                    _lmLastConnDiagOrigin?: LmDiagAsyncOrigin | null;
                    _lmLastConnDiagMasterGen?: number | undefined;
                };
                _lmDiagBox._lmLastConnDiagEv = _lmConnEv;
                _lmDiagBox._lmLastConnDiagEp = _lmDiagEp;
                _lmDiagBox._lmLastConnDiagOwner = _lmPreCloseOwner;
                _lmDiagBox._lmLastConnDiagOrigin = _lmConnOrig;
                _lmDiagBox._lmLastConnDiagMasterGen = _lmM && typeof _lmM.connectionGeneration === 'number' ? _lmM.connectionGeneration : undefined;
                _lmCloseOriginObj = _lmConnOrig ? { asyncOrigin: _lmConnOrig } : undefined;
                if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.op === 'function') {
                    window.lmDiag.op('ws-lifecycle', _closePhase, _lmOutdated ? 'refused' : _lmCc === 1000 ? 'completed' : 'failed', undefined, _lmDiagEp || undefined);
                }
            }
            if (_lmRoomWs && typeof window._lmRoomOnClose === 'function') {
                try { window._lmRoomOnClose(lastWs); } catch (e) { }
            }

            /* Master reconnect — only for official agar.io, NOT private servers. Its decision (#253
             * ROOT-A03-03) sets the state at the end of onClose (_lmConnCloseEnd) */
            var _lmMasterRecovery: LmMasterRecovery | null = null;
            if (this.integrity && window.master && window.master.onDisconnect && !_isPrivateServer && !_lmRoomWs && !_lmSuperseded) {
                _lmMasterRecovery = window.master.onDisconnect({
                    ws: lastWs,
                    connectSeq: closeSeq,
                    socket: (t && (t.currentTarget || t.target)) || this.socket || null,
                    clientOutdated: _lmOutdated
                });
                /* Keep discovery budgets (findServer max=3, realm max=1) distinct from the game-socket
                 * retry budget (tries/max=8) while reporting stop cleanly (#264). */
                var _lmGaveEv = (this as unknown as { _lmLastConnDiagEv?: Record<string, string | number | string[]> })._lmLastConnDiagEv;
                if (this === window.legendmod && _lmGaveEv) {
                    var _mNow = window.master;
                    if (_lmMasterRecovery === 'gave-up') {
                        _lmGaveEv['next'] = 'stop';
                        if ((_mNow._lmFindAttempts || 0) >= 3) {
                            _lmGaveEv['stop'] = 'find-budget';
                            _lmGaveEv['discTries'] = Math.max(1, Math.min(99, Number(_mNow._lmFindAttempts) || 3));
                            _lmGaveEv['discMax'] = 3;
                        } else if ((_mNow._lmRealmTries || 0) >= 1) {
                            _lmGaveEv['stop'] = 'realm-budget';
                            _lmGaveEv['discTries'] = Math.max(1, Math.min(99, Number(_mNow._lmRealmTries) || 1));
                            _lmGaveEv['discMax'] = 1;
                        } else if ((Number(_lmGaveEv['tries']) || 0) >= 8 || !(_mNow._unexpectedFails || 0)) {
                            _lmGaveEv['stop'] = 'socket-budget';
                            _lmGaveEv['tries'] = Math.max(Number(_lmGaveEv['tries']) || 0, 8);
                            _lmGaveEv['max'] = 8;
                        } else {
                            _lmGaveEv['stop'] = 'master-stopped';
                        }
                    } else if (_lmMasterRecovery === 'reconnect') {
                        _lmGaveEv['next'] = 'retry';
                        var _mTries = Number(_mNow._unexpectedFails) || 0;
                        if (_mTries > 0) _lmGaveEv['tries'] = Math.min(99, _mTries);
                        if ((_mNow._lmFindAttempts || 0) > 0) {
                            _lmGaveEv['discTries'] = Math.min(99, Number(_mNow._lmFindAttempts) || 0);
                            _lmGaveEv['discMax'] = 3;
                        } else if ((_mNow._lmRealmTries || 0) > 0) {
                            _lmGaveEv['discTries'] = Math.min(99, Number(_mNow._lmRealmTries) || 0);
                            _lmGaveEv['discMax'] = 1;
                        }
                    }
                }
            }
            if (this === window.legendmod && _lmConnEv && typeof window.lmDiagCode === 'function') {
                if (_lmOutdated) window.lmDiagCode('world.refused', 'outdated', undefined, _lmConnEv, _lmDiagEp || undefined, _lmPreCloseOwner, _lmCloseOriginObj);
                else if (_closePhase !== 'active') window.lmDiagCode('world.refused', _closePhase === 'connecting' || _closePhase === 'pre-241' ? _closePhase : 'pre-world', undefined, _lmConnEv, _lmDiagEp || undefined, _lmPreCloseOwner, _lmCloseOriginObj);
                else if (_lmCc !== 1000) window.lmDiagCode('world.closed-abnormal', _lmCc === 1006 ? 'dropped' : _lmCc === 4408 ? 'timeout' : _lmCc === 4413 ? 'overflow' : _lmCc >= 4000 ? 'server' : 'other', undefined, _lmConnEv, _lmDiagEp || undefined, _lmPreCloseOwner, _lmCloseOriginObj);
            }

            /* ── Private server auto-reconnect with proper backoff ── */
            /* #232 ARCH-R09: only while the closed connection's intent still owns the connection (above); the
             * master path keeps its own generation checks (onDisconnect's delayed retries) */
            if (_lmPrivateRecovery) {
                this._lmReconnIntent = _lmCloseIntent;
                /* Cancel any pending reconnect timer to prevent parallel chains */
                if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }

                if (!this._reconnAttempts) this._reconnAttempts = 0;
                if (!this._reconnStartTime) this._reconnStartTime = _lmRetryStart;

                /* Total duration cap: give up after N minutes of continuous reconnecting */
                var _reconnElapsed = _lmRetryElapsed;
                /* 8 retries (1+2+4+8+16+30+30+30 s) reach the 2-minute cap; 5 gave up after about 31 s */
                var maxAttempts = _lmRetryMax;

                if (_lmRetryTimedOut) {
                    console.log(consoleMsgLM + ' Auto-reconnect timed out after ' + Math.round(_reconnElapsed / 1000) + 's — server appears offline');
                    this._reconnAttempts = 0;
                    this._reconnStartTime = 0;
                    this._lmReconnWs = null;
                    /* the network coming back ('online') still reopens this server */
                    this._lmReconnGaveUpWs = lastWs;
                    if (window.toastr) toastr.warning(lmT('game1.conn.lost'));
                    this._lmConnTo('gave-up', 'retries over');
                    /* #146 LM-B39: no early return: the close ends below (connectionCloseEnd) as an
                     * exhausted attempt count does */
                } else if (_lmRetryAllowed) {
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
                    var retryIntent = _lmCloseIntent;
                    var retryTimer = setTimeout(function () {
                        /* Only the current timer may release its handle. */
                        if (self._reconnTimer !== retryTimer) return;
                        self._reconnTimer = null;
                        if (self._connectSeq !== retrySeq) return;
                        /* #232 ARCH-R09: a newer choice made in the wait that opens no socket yet (master's newer
                         * discovery, an account-domain logout wait) owns the connection: this retry, the old
                         * owner's, is retired and opens nothing; the newer choice connects itself */
                        if (retryIntent && !self._lmConnOwns(retryIntent)) {
                            self._lmReconnWs = null;
                            return;
                        }
                        console.log(consoleMsgLM + ' Reconnecting to ' + lastWs);
                        if (window.core && window.core.connect && lastWs) {
                            self._lmAutoReconnect = true;
                            try { window.core.connect(lastWs); }
                            finally { self._lmAutoReconnect = false; }
                        }
                    }, delay);
                    this._reconnTimer = retryTimer;
                    var _rh = (this as unknown as { _lmAttemptHist?: string[] })._lmAttemptHist;
                    if (Array.isArray(_rh)) { _rh.push('retry-sched'); if (_rh.length > 16) _rh.shift(); }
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
            this._lmConnCloseEnd(_lmMasterRecovery);
            if (window._lmHooks) window._lmHooks.emit('connectionCloseEnd', { conn: this });
        },
        /* #266 FX-WORLD-17: a socket of this connection dropped as lost (the connection watchdog _lmConnWatch,
         * the protobuf 102 queue overflow _lmProtoOverflow): its handlers go at once (nothing more of it is read),
         * it is marked closed by us (_lmConnWatchClosed: a Senpa WASM socket's own close callback is a closure
         * that would run onClose a second time), closed, and onClose runs with code and why, the one reconnect
         * path. It stays this.socket, as after any close. laterSeq: onClose waits until the message in progress
         * is done (setTimeout 0) and runs only while this socket and that connection generation are still the
         * connection's; without it onClose runs now. */
        _lmDropAsLost(sock: WebSocket, code: number, why: string, laterSeq?: number) {
            try { sock.onopen = null; sock.onmessage = null; sock.onerror = null; sock.onclose = null; } catch (e) { }
            this._lmConnWatchClosed = sock;
            try { sock.close(); } catch (e) { }
            if (laterSeq === undefined) {
                this.onClose({ code: code, reason: why, target: sock });
                return;
            }
            var self = this;
            setTimeout(function () {
                if (self.socket !== sock || (self._connectSeq || 0) !== laterSeq) return;
                self.onClose({ code: code, reason: why, target: sock });
            }, 0);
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
         *                 returned 'reconnect': a retry runs or is scheduled)
         * closing         retries over (onClose, 2-minute cap or          gave-up
         *                 attempts used up)
         * closing /       master gave up (onDisconnect returned 'gave-up' gave-up
         * reconnect-wait  in onClose: 8 drops, realm 11 twice; later from reconnect-wait:
         *                 findServer 3x, 45 s realm watchdog, party rejoin)
         * closing         client outdated (end of onClose: opcode 128     outdated
         *                 on this connection, _lmClientOutdated === _connectSeq)
         * closing         no reconnect (end of onClose: replay, private   idle
         *                 room, unknown private host, reason 3/5/10)
         * *               disconnect (core.disconnect)                    idle
         * *               practice start (modules/practice.js)            practice
         * practice        practice end (practice teardown)                idle
         * Besides the * rows, gave-up, outdated, replay and idle have no way out (reconnect-wait:
         * master gave up); the retry timer, 'online' and Play after a give-up (_lmReopenLost; on agar.io master's
         * retries and _lmNetworkBack) reach connecting through connect.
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
         * escape, set from the console or a userscript) applies it again as before enforcement.
         * The shared body is lmStateTable (lib-guard.js; its writer _lmConnStep, made at the first
         * step): a step to the same state needs its row too ('*' connect, disconnect, practice start) */
        _lmConnTo(next, why, onlyFrom) {
            var step = this._lmConnStep || (this._lmConnStep = window.lmStateTable<LmConnState, LmConnection, LmConnState | '*', LmConnWhy>('connection', this._lmConnTable, {
                get: function (o) { return o._lmConnState || 'idle'; },
                set: function (o: LmConnStateWrite, s, w) {
                    o._lmConnState = s;
                    o._lmConnWhy = w;
                    o._lmConnAt = Date.now();
                    var log = o._lmConnLog || (o._lmConnLog = []);
                    log.push(s);
                    if (log.length > 24) log.shift();
                    /* #225 3E: the main connection's steps for the role timing's interruption and recovery rows (a throwing profiler never fails a step) */
                    if (o === window.legendmod && window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.conn(s, w); } catch (eP) { } }
                    /* #254 / #264 DCE-14: main connection gave up with event-time close/trail evidence (not counted offline) */
                    if (o === window.legendmod && s === 'gave-up' && typeof window.lmDiagCode === 'function') {
                        var _oDiag = o as unknown as {
                            _lmLastConnDiagEv?: Record<string, string | number | string[]>;
                            _lmLastConnDiagEp?: number;
                            _lmLastConnDiagOwner?: LmDiagOwnerState;
                            _lmLastConnDiagOrigin?: LmDiagAsyncOrigin | null;
                            _lmAttemptHist?: string[];
                        };
                        var _gHist = Array.isArray(_oDiag._lmAttemptHist) ? _oDiag._lmAttemptHist.slice(-15) : [];
                        _gHist.push('give-up');
                        var gaveEv = Object.assign({}, _oDiag._lmLastConnDiagEv || {
                            phase: 'connecting', close: 'unknown', clean: 'unknown', origin: 'unknown', world: 'no', tries: 0, max: 8
                        }, { next: 'stop', trail: log.slice(-16), attemptHist: _gHist.slice(-16) });
                        window.lmDiagCode('world.reconnect-gave-up', undefined, undefined, gaveEv, _oDiag._lmLastConnDiagEp || undefined, _oDiag._lmLastConnDiagOwner, _oDiag._lmLastConnDiagOrigin ? { asyncOrigin: _oDiag._lmLastConnDiagOrigin } : undefined);
                    }
                    if (o === window.legendmod && (s === 'practice' || s === 'replay' || (s === 'idle' && w === 'disconnect')) && window._lmHooks) {
                        window._lmHooks.emit('playCancelled', { conn: window.legendmod, why: w });
                    }
                },
                sameRows: true,
                counter: 'illegalConnTransitions',
                lenient: function () { return window._lmConnLenient === true; },
                pair: function (_o, from, to) { return from + ' > ' + to; },
                warned: function (o) { return o._lmConnWarned || (o._lmConnWarned = {}); },
                warn: function (_o, pair, w, applied) {
                    return '[LM] connection state ' + pair + ' (' + w + ') is not in _lmConnTable: ' + (applied ? 'applied (window._lmConnLenient)' : 'refused');
                }
            }));
            var before = this._lmConnState;
            var applied = step.to(this, next, why, onlyFrom);
            // UI work only at real state transitions, not every world packet.
            if (applied && this === window.legendmod && before !== this._lmConnState &&
                typeof window.lmMbPaccSyncUi === 'function') {
                try { window.lmMbPaccSyncUi(); } catch (e) { console.warn('[LM] Account controls:', e); }
            }
            return applied;
        },
        /* onClose begins */
        _lmConnCloseStart() {
            this._lmConnTo('closing', 'socket close');
        },
        /* onClose ends: still closing when no private retry, give-up or new connect() decided. master:
         * master.onDisconnect's own decision when it was told (#253 ROOT-A03-03: master's counters and
         * timers are its own; a wrapped onDisconnect that returns nothing is no reconnect) */
        _lmConnCloseEnd(master?: LmMasterRecovery | null) {
            if (this._lmConnState !== 'closing') return;
            if (master === 'gave-up') this._lmConnTo('gave-up', 'master gave up');
            /* a reconnect at once still finding its server, or a delayed retry (also the offline one) */
            else if (master === 'reconnect') this._lmConnTo('reconnect-wait', 'master recovery');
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
            /* #232 ARCH-R09: nor once a newer choice that opens no socket yet owns the connection (master's newer
             * discovery, an account-domain logout wait): the waiting retry, the old owner's, is retired */
            var mark = this._lmReconnIntent;
            if (mark && !this._lmConnOwns(mark)) {
                if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
                this._lmReconnWs = null;
                return false;
            }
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
    });
    window._lmCore_ws_lifecycle = true;
})();
