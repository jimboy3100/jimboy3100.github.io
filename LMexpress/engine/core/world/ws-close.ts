// @ts-check
/* ws-close.js — Closing the connection, keepalives and socket checks.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-replay.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /* #253 A6-08: the one exit of the main connection for a session that is no server: core.disconnect
         * and Practice's start (before, each wrote its own copy of these duties). A new connection
         * generation first (an async connect still starting, Garix fingerprint or Senpa WASM, sees it is
         * stale and does not open), a replay join still pending dropped (its 500 ms timer, D-20), then the
         * socket closed with its timers (closeConnection: the reconnect, account-domain and watchdog
         * timers). newSession (Practice): also master's pending findServer / reconnect superseded, the
         * reconnect backoff reset (as connect() does for a new server) and Replay Studio's offered ticket
         * refused. Returns the new generation. */
        _lmLeave(newSession?: boolean): ConnectionGeneration {
            if (newSession) {
                if (window.master && typeof window.master._lmSupersede === 'function') window.master._lmSupersede();
                this._reconnAttempts = 0; this._reconnStartTime = 0;
            }
            this._connectSeq = /** @type {ConnectionGeneration} */ (((this._connectSeq || 0) + 1) as ConnectionGeneration);
            var rs = newSession ? window.LMReplayStudio : null;
            if (rs && typeof rs.rejectPendingJoin === 'function') { try { rs.rejectPendingJoin(); } catch (e) { } }
            if (typeof application !== 'undefined' && application && typeof application.cancelReplayJoin === 'function') application.cancelReplayJoin();
            this.closeConnection();
            return this._connectSeq;
        },
        closeConnection() {
            /* P1 fix: clear _lmRecLive on disconnect so the Replay Studio's Live
             * indicator goes away. Without this, _lmRecLive stays true after a
             * disconnect and liveKey() returns a stale key. */
            lmSetRecLive(false, 'close');
            /* A deliberate close must not be undone by the retry timer, an online
             * event or Play's lost-connection recovery. Do not reset the attempt
             * counters here: connect() owns those when reusing the backoff. */
            if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
            /* nor by the server-restart notice's reconnect (#146 LM-B37) */
            if (this._restartReconnTimer) { clearTimeout(this._restartReconnTimer); this._restartReconnTimer = null; }
            this._lmReconnWs = null;
            this._lmReconnGaveUpWs = null;
            this._lmReconnIntent = null;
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
            if (this._accountDomainSwitchTimer) {
                clearTimeout(this._accountDomainSwitchTimer);
                this._accountDomainSwitchTimer = null;
            }
            this._resumeAccountDomainSwitchTarget = '';
            this._lmProtoTail = null;
            this._lmProtoTailLen = 0;
            this._lmProtoTailKey = '';
            if (this === window.legendmod && typeof application !== 'undefined' && application) {
                if (typeof application._lmCancelPendingJoin === 'function') application._lmCancelPendingJoin();
                if (application._lmChatRepeats && typeof application._lmChatRepeats.clear === 'function') application._lmChatRepeats.clear();
            }
            if (this._lmCloseWaitTimer) {
                clearTimeout(this._lmCloseWaitTimer);
                this._lmCloseWaitTimer = null;
            }
            if (this._lmClosingSocket && this._lmClosingSocket !== this.socket) {
                try { this._lmClosingSocket.onclose = null; } catch (error) { }
            }
            if (!this._lmClosingSocket || this._lmClosingSocket.readyState === WebSocket.CLOSED) {
                this._lmClosingSocket = null;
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
            this._lmFsTok = null; /* pending or incomplete transition belongs to the old handshake */
            this.sigOpcodeMap = null;        // qe - 256-byte outgoing opcode mapping
            this.sigOpcodeMapInverse = null; // Re - 256-byte incoming opcode decode
            this.sigHandshakeDone = false;   // true after hello echo + mapping received
        },
        /** Discard only deferred World Spectate request state. */
        _lmClearWorldSpectatePending() {
            this._worldSpectatePending = false;
            this._worldSpectatePendingUrl = null;
            this._lmWorldSpectateOnSend = null;
        },
        /** Clear current-server count/HUD metadata before notifying listeners. */
        _lmClearServerCounts() {
            this.elPlayerCount = null;
            this.elBotCount = null;
            ogario.elPlayerCount = null;
            ogario.elBotCount = null;
            ogario.serverHz = 0;
            /* opcode 203 writes both copies and the stats HUD falls back to this one: left set, the
             * Expanding Land tick rate stayed on the HUD on every server joined after it */
            this.serverHz = 0;
        },
        /* Clear socket-scoped keepalive timers (never reconnect retry timers): every protocol family's
         * (its adapter's onClose, ../protocols/), whatever the server type is now (connect() may already
         * have set the next server's). */
        _clearKeepalives() {
            var adapters = window.lmProtocolAdapters;
            adapters.agario.onClose(this);
            adapters.legacy.onClose(this);
            adapters.garix.onClose(this);
            adapters.sigmally.onClose(this);
            adapters.senpa.onClose(this);
        },
        isSocketOpen(): this is LmOpenConnection {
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
        _senpaCanSend(): this is LmOpenConnection {
            /* Senpa send paths call socket.send directly; the WASM socket may not expose readyState. */
            var s = this.socket;
            return !!(s && typeof s.send === 'function' && (s.readyState === undefined || s.readyState === 1));
        },
    });
    window._lmCore_ws_close = true;
})();
