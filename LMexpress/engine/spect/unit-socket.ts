// @ts-check
/* unit-socket.js: the socket lifecycle of Spect (clearAsyncState .. onmessage, _lmDecodeError ..
 * _lmDropOtherGenerations), its buffers (createView .. sendAction) and the client key
 * (generateClientKey .. decompressMessage). The tile queue and isSocketOpen stay in the class.
 * Moved unchanged out of the Spect class of LMexpress/engine/spect.js (ARCH-A12, as ARCH-A11);
 * loaded with the other unit-*.js right after spect.js, before any unit or tile exists. Declared in
 * developers/types/spect.d.ts (interface Spect). At load it only merges them into Spect.prototype.
 * Strict, as the class body they come from.
 */
(function () {
    'use strict';
    window._lmMergeDescriptors(Spect.prototype, {
        clearAsyncState() {
            /* the multibox login wait's 60 s timer is the wait's own, not this socket's: it runs on
             * (_armMultiPendingTimeout, #266 FX-MB-11) */
            lmNetTick.remove(this.positionController);
            lmNetTick.remove(this.staticPositionController);
            if (this.socketErrorTimer) clearTimeout(this.socketErrorTimer);
            if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
            if (this.pingInterval) clearInterval(this.pingInterval);
            if (this._lmRefuseTimer) clearTimeout(this._lmRefuseTimer);
            this._lmRefuseTimer = null;
            this._lmClearElStartupTimer();
            /* a death's auto-respawn fallback belongs to its socket */
            this._lmCancelAutoResp();
            this.positionController = null;
            this.staticPositionController = null;
            this.socketErrorTimer = null;
            this.reconnectTimer = null;
            this.pingInterval = null;
        },

        /*
         * Type-30 ping keepalive every 3 s, like the main socket (ReqPing) and Delta
         * (one ping loop per unit). Sent as opcode 102 through this unit's own cipher.
         */
        sendPing() {
            if (!this.integrity || !this.clientKey || !this.isSocketOpen()) return;
            const pingPayload = [8];
            application.writeUint32(pingPayload, Math.floor(Math.random() * 1000)); // pingId
            pingPayload.push(16, 1); // previousRoundtrip = 1
            let uncompressed = [8, 30, 242, 1];
            application.writeUint32(uncompressed, pingPayload.length);
            uncompressed = uncompressed.concat(pingPayload);
            let packet = [102, 8, 1, 18];
            application.writeUint32(packet, uncompressed.length);
            packet = packet.concat(uncompressed);
            this.sendMessage(new DataView(new Uint8Array(packet).buffer));
        },

        resetConnectionState() {
            this.clearAsyncState();
            /* the merge timing of the old socket's cells ends now, not at the next accepted update */
            if (window.MergeTimerController && typeof window.MergeTimerController.resetOwner === 'function') window.MergeTimerController.resetOwner(this);
            /* the packet path's raw id index is checked again against LM.indexedCells (_lmIdsFor:
             * the observation index owner, lmObsIndex); the old socket's spare pellets go */
            if (typeof lmObsIndex !== 'undefined') lmObsIndex.recheck(this.number)
            this._lmFoodPool = /** @type {LmCell[]} */ (([]) as LmCell[])
            this.ws = null
            this.nick = null
            this.accessTokenSent = false
            this._lmSentToken = ''
            /* the server answered this socket's login (102 type 11): a later disconnect (20) is no
             * refused token (_lm102) */
            this._lmLoginAnswered = false
            /* #240: a player's new socket has no confirmed login yet: its profile's account badge says so */
            if (this.player === true && typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh()
            /* the server's hello (242) on this socket (_lmSpawnReady) */
            this._lmHello = false
            this._lmServerType = null
            this._lmElBeacon = false
            this._lmElSpawnNotice = null
            this._lmElDecay = { active: false }; this._lmElDecayAt = 0 // this unit's own EL decay (opcode 203)
            this.protocolKey = null
            this.clientKey = null
            this.clientVersion = null
            this.connectionOpened = false
            this._openedAt = 0
            this.mapOffsetX = 0
            this.mapOffsetY = 0
            this.mapOffsetFixed = false
            this._lmPendingBorder = null
            delete this.viewMinX;
            delete this.viewMinY;
            delete this.viewMaxX;
            delete this.viewMaxY;
            this.active = null
            this.targetX = null
            this.targetY = null
            /* the target this socket's server has (sendPosition): none yet, the first hold goes out */
            this._lmPosAt = 0
            this._lmCamAt = 0
            this._lmCamPrevX = NaN
            this._lmCamPrevY = NaN
            this._lmCamMoveAt = 0
            this._lmStallAt = 0
            this._lmUnfreshAt = 0
            /* a new socket starts with no run of bad world updates (the totals stay) */
            this._lmBadRun = 0
            /* the last world packet (_lmWorldStamp) was the old socket's */
            this.time = 0
            this._lmWorldAt = 0
            this._lmResetGen = 0
            this._lmResetAt = 0
            /* GQ-R02 (see _lmTQPut): when its last world update was applied, and the receive time of
             * the queued message being handled (0: none); the socket the tile queue renewed */
            this._lmWorldApplyAt = 0
            this._lmMsgRx = 0
            /** @type {unknown} */
            this._lmTQShut = null
            /* ownership is the socket's: none of the old one's ids is pending on the new one */
            this.playerCellIDs = []
            if (!this._lmOwn) this._lmOwn = []
            this.playerScore = 0
            this.fix3x = 0
            this.fix3y = 0
            /* orientation belongs to one connection: a reconnect finds it again */
            this.fixX = 1
            this.fixY = 1
            this._lmOffsetFixedAt = 0
            /* the transform contract (see lmRawToWorld): orientation WAITING_BORDER ->
             * PROVISIONAL -> VERIFIED (<-> CONFLICTED), decided by top players and shared food */
            this._lmSameFrame = false
            this._lmKX = 1
            this._lmKY = 1
            this._lmOri = 'WAITING_BORDER'
            this._lmOriStreakC = -1
            this._lmOriStreakN = 0
            this._lmOriVerifiedC = -1
            this._lmOriConflictAt = 0
            this._lmGhostTime = 0
            this._lmGhostPair = null
            this._lmGhostVoteT = 0
            this._lmGhostSkew = null
            this._lmOwnVoteW = 0
            this._lmSpawnSeenAt = 0
            this._lmFocusWait = 0
            this._lmReadyFocusToken = null
            /* the old socket's anchors are no evidence any more (also in the reference grid) */
            if (this._lmAnchors) for (var _a = 0; _a < this._lmAnchors.length; _a++) {
                if (this._lmAnchors[_a]) { this._lmAnchors[_a].alive = false; this._lmAnchors[_a].cell = null; }
            }
            if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
            this._lmAnchors = /** @type {LmFoodAnchor[]} */ (([]) as LmFoodAnchor[])
            this._lmAnchorNext = 0
            this._lmCalibAt = 0
            this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[])
            /* d (fix3x/fix3y) verified on shared food */
            this.foodCalibrated = false
            this.openFirst = false
            this.openSecond = false
            this.annoucementTold = false
            this.friends = 0
            this.leaderboard = /** @type {LmLbRow[]} */ (([]) as LmLbRow[])
            this.ghostCells = /** @type {LmSpectGhost[]} */ (([]) as LmSpectGhost[])
            this.playerSize = 0
            this.playerMass = 0
            this.playerMinMass = 0
            this.playerMaxMass = 0
            this.playerSplitCells = 0
            this._lmRespAuth = null
            this._lmPendingSelAuth = null
        },

        connect() {
            /* a unit's reconnect (or respawn) after the main connection went to a private room, a replay,
             * Practice, Sigmally or Senpa: no socket on that URL; the unit stays offline, its login wait
             * is released */
            if (this.player && Spect._lmNoUnitServer()) {
                console.warn('[SPECT] Unit ' + this.number + ': not connected (private room, replay, Practice, Sigmally or Senpa)');
                if (window.MultiPending === this) this._lmLoginEnd(false);
                if (typeof this._lmFocusDrop === 'function') this._lmFocusDrop();
                this._lmUnitSync('connect');
                return;
            }
            /* delt.io: at most 2 players (P1 and one unit, owner 2026-12-15): another unit stays offline */
            if (this.player && legendmod.serverType === 'deltio' && window.lmDeltio && !window.lmDeltio.unitAllowed(this)) {
                console.warn('%c[delt.io]%c Unit ' + this.number + ': not connected, at most ' + window.lmDeltio.MAX_PLAYERS + ' players on delt.io servers', 'color:#e44', 'color:inherit');
                if (window.MultiPending === this) this._lmLoginEnd(false);
                if (typeof this._lmFocusDrop === 'function') this._lmFocusDrop();
                this._lmUnitSync('connect');
                return;
            }
            this.resetConnectionState()
            this.closedByUser = false
            if (!this.player) this._lmTileTo('connecting', 'connect', '');
            this.timeStarted = Date.now()
            this.ws = legendmod.ws
            /* A second connect() (Tab on a unit that is still connecting) left the old socket
             * open on the game server; extra connections count toward the per-IP limit. */
            if (this.socket) {
                const oldSocket = this.socket;
                this.socket = null;
                oldSocket.onopen = oldSocket.onmessage = oldSocket.onerror = oldSocket.onclose = null;
                try { oldSocket.close(); } catch (e) { }
            }
            /* 0: the constructor's first connect (no socket generation yet) */
            const priorGeneration = this.connectionGeneration;
            const generation = this.connectionGeneration = lmSpectNextGen(this);
            (this as unknown as { _lmConnAsyncOrigin?: LmDiagAsyncOrigin | null })._lmConnAsyncOrigin =
                typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.asyncOrigin === 'function'
                    ? window.lmDiag.asyncOrigin(this.player ? 'mb-unit' : (this.tile != null ? 'fullmap-tile' : 'unit-socket'), 'connect', this._lmRcEp && this._lmRcEp.diagEp ? this._lmRcEp.diagEp : undefined)
                    : null;
            /* a login popup still open for the old socket: its wait runs on to its 60 s, but that
             * socket's nick is not sent on this one (_lmPendBound; its own login reply sends it, or the
             * hello takes the request over: getTheOppositeSocialToken) */
            /* cells of an earlier socket of this unit (a second connect() while connecting) are
             * not this socket's: its ids may name other cells */
            try { this._lmDropOtherGenerations(generation); } catch (dropErr) {
                console.error('[SPECT] Unit ' + this.number + ': error dropping prior generation observations:', dropErr);
            }
            /* delt.io (protocols/deltio.js): Delta's own protocol with its fingerprint subprotocol, at most 2
             * players there (P1 and this unit: a second unit stays offline, owner 2026-12-15) */
            const dl = this.player && legendmod.serverType === 'deltio' && window.lmDeltio ? window.lmDeltio : null;
            this._lmDl = null;
            const createSocket = window.createLegendWebSocket || /** @param {string | null} url */ function (url: string | null) { return new WebSocket(String(url)); };
            /* #265 CRIT-MB-SOCKET-RETRY: the browser refuses to construct a socket for a URL or port it blocks
             * (a server change to such an address: _lmServerMove's reconnect opens it). The main connection
             * counts that throw as a failed open (_lmConnBind); a player's attempt here fails the same way, as
             * a socket closed before it opened (onclose: its budget, backoff, give-up and state). It escaped
             * the retry timer before: no retry, the unit left RECONNECTING for good. A spectator's throw and a
             * new unit's first one stay their caller's (_lmRetryPassiveConnect: failed, the slow retry; the
             * constructor: addBox frees the slot) */
            let socket: WebSocket;
            try {
                socket = dl ? new WebSocket(String(legendmod.ws), [dl.fingerprint()]) : createSocket(legendmod.ws);
            } catch (e) {
                if (!this.player || !priorGeneration) throw e;
                console.error('[SPECT] Unit ' + this.number + ': its socket could not be opened:', e);
                this.onclose(null, generation);
                return;
            }
            if (dl) this._lmDl = dl.link(String(legendmod.ws), dl.fingerprint());
            this.socket = socket;
            this.integrity =
                typeof socket._lwIntegrity === "boolean"
                    ? socket._lwIntegrity
                    : Boolean(legendmod.integrity);
            this._lmServerType = legendmod.isLegendWorld || legendmod.serverType === 'expandingland' ? 'expandingland' : null;
            socket.binaryType = 'arraybuffer'
            socket.onopen = () => {
                if (this.socket === socket && this.connectionGeneration === generation) this.onopen();
            };
            /* a passive Full Map tile's message waits in the tile queue (_lmTQPut), so that a round of
             * 15 tiles does not hold the input, the controlled player's packets and the frame; its
             * receipt goes to the role timing first (profiler-net.js; off: this one check), a
             * quarantined tile's (#116) counted apart */
            socket.onmessage = /** @param {MessageEvent} message */ (message: MessageEvent) => {
                if (this.socket !== socket || this.connectionGeneration !== generation) return;
                if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.receive(this, this._lmTileQuarantined()); } catch (eN) { } }
                if (!(this._lmPassiveView() && this._lmTQPut(message))) this.onmessage(message);
            };
            socket.onerror = () => {
                if (this.socket === socket && this.connectionGeneration === generation) this.onerror(socket, generation);
            };
            /* #264 DCE-13: the close's code and cleanliness, kept for this close's evidence only (onclose reads and clears it) */
            socket.onclose = (ev?: CloseEvent) => {
                if (this.socket !== socket || this.connectionGeneration !== generation) return;
                this._lmCloseEv = ev && typeof ev.code === 'number' ? { code: ev.code, clean: ev.wasClean === true } : null;
                this.onclose(socket, generation);
            };
            this._lmUnitSync('connect');
            this._lmArmElStartupNotice();
        },

        onopen() {
            console.log('[SPECT] Game server socket ' + this.number + ' open')
            /* Do not reset the backoff here: a server that accepts and then kicks (login
             * elsewhere, expired token) would loop every second. onclose resets it only
             * after the socket stayed open for a while. #125 NET-10: on the performance.now()
             * clock of the Full Map stamps (_lmTileTick, _lmTileStateNow, _lmTileGroupNow) */
            this._openedAt = performance.now();

            this.clientVersion = window.master.clientVersion
            this.protocolVersion = window.master.protocolVersion

            const socket = this.socket;
            const gen = this.connectionGeneration;
            if (!socket || !this.isSocketOpen()) return;
            /* delt.io: Delta's hello (protocols/deltio.js) instead of 254 / 255 */
            if (this._lmDl) {
                if (!window.lmDeltio.open(socket, this._lmDl)) {
                    console.warn('%c[delt.io]%c Unit ' + this.number + ': handshake could not be sent', 'color:#e44', 'color:inherit');
                    this.onerror(socket, gen);
                    return;
                }
                this.connectionOpened = true;
                this._lmUnitSync('socket open');
                return;
            }
            const el = this._lmServerType === 'expandingland';
            const failedHandshake = () => {
                if (this.socket !== socket || this.connectionGeneration !== gen) return;
                this.connectionOpened = false;
                this._lmUnitSync('socket open');
                this.onerror(socket, gen);
            };
            const sendHandshake = (op: number, val: number) => {
                const view = this.createView(5);
                view.setUint8(0, op);
                view.setUint32(1, val, true);
                this._lmLastTxOp = op;
                return this.sendMessage(view);
            };
            if (!sendHandshake(254, this.integrity ? this.protocolVersion : 6) && el) {
                failedHandshake();
                return;
            }
            if (this.socket !== socket || this.connectionGeneration !== gen) return;
            if (!sendHandshake(255, this.integrity ? this.clientVersion /* window.master's, set above */ : 1) && el) {
                failedHandshake();
                return;
            }
            if (this.socket !== socket || this.connectionGeneration !== gen) return;
            this.connectionOpened = true;
            this._lmUnitSync('socket open');
            this._lmTileSync();
            /* a spectator's tick (its stall renewal, _lmTileTick) started only at the hello (242):
             * connect() stops it, so a socket the server opened but never greeted was shown stalled
             * and kept for good. It runs from the open; the hello starts it again (nothing is sent
             * before the border is known: _lmTileRaw) */
            if (!this.player && this.staticX != null && this.staticY != null) this.startStaticPositionController();
        },

        /** @param {MessageEvent | DataView} message the socket event (then its bytes as a DataView) */
        onmessage(message: MessageEvent | DataView) {
            /* the whole decode in the one error boundary: a payload that is no binary buffer or a
             * failed protocol shift is counted and reported as any unreadable packet (_lmDecodeError) */
            /* the role timing of this connection (core/world/profiler.js clientProfiler.net; off: this
             * one check) */
            /* #116 A2: nothing of a quarantined tile socket (a lost world delta) reaches a state writer */
            if (this._lmTileQuarantined()) return;
            const t0 = window.clientProfiler && window.clientProfiler.netOn ? performance.now() : -1;
            /* #116 A3: bytes that cannot be read before dispatch may have been a world delta (a passive
             * tile is renewed); a fault in a handler after dispatch is that handler's (updateCells
             * quarantines its own) */
            let dispatched = false;
            const sock = this.socket, gen = this.connectionGeneration;
            const fz = window.clientProfiler && window.clientProfiler.freeze;
            let scope = 0;
            try { if (fz && fz.diagnosticOnly && fz.enterScope) scope = fz.enterScope(9, this.player === true ? 2 : this._lmPassiveView() ? 4 : 3); } catch (e) { }
            try {
                /* delt.io: Delta's message as the agar.io packets this unit reads (protocols/deltio.js); its
                 * replies (241, pong) go out on the socket */
                const dlLink = this._lmDl;
                if (dlLink) {
                    const packets = window.lmDeltio.receive(this.socket, dlLink, /** @type {MessageEvent} the socket event */ ((message) as MessageEvent).data);
                    dispatched = true;
                    for (let pi = 0; pi < packets.length; pi++) {
                        if (this._lmDl !== dlLink || this.socket !== sock || this.connectionGeneration !== gen) break;
                        const pk = packets[pi] as Uint8Array;
                        if (pk && pk.byteLength >= 1) this._lmLastRxOp = pk[0];
                        this.handleMessage(new DataView(pk.buffer, pk.byteOffset, pk.byteLength));
                    }
                    if (t0 >= 0) { try { /** @type {LmClientProfiler} on: t0 was taken */ ((window.clientProfiler) as LmClientProfiler).net.packet(this, t0, null); } catch (eN) { } }
                    return;
                }
                message = new DataView(/** @type {MessageEvent} the socket event */ ((message) as MessageEvent).data);
                //if (this.buffersKey) message.data = algorithm.rotateBufferBytes(message.data, this.buffersKey)

                if (this.protocolKey) {
                    message = this.shiftMessage(message, this.protocolKey ^ /** @type {number} set at the open (onopen), before any message */ ((this.clientVersion) as number));
                    /* its stage split: the view + shift (clientProfiler.net.stage) */
                    if (t0 >= 0) { try { /** @type {LmClientProfiler} on: t0 was taken */ ((window.clientProfiler) as LmClientProfiler).net.stage(this, 0, t0); } catch (eN) { } }
                }
                if (message && message.byteLength >= 1) this._lmLastRxOp = message.getUint8(0);
                dispatched = true;
                this.handleMessage(message);
            } catch (e) {
                if (!dispatched && this.socket === sock && this.connectionGeneration === gen) this._lmQuarantineTileDelta('unreadable transport payload');
                this._lmDecodeError(e);
            } finally {
                try { if (fz && fz.leaveScope) fz.leaveScope(scope); } catch (e) { }
            }
            /* its bytes; a payload that was no binary buffer (message still the event): timed with none */
            if (t0 >= 0) { try { /** @type {LmClientProfiler} on: t0 was taken */ ((window.clientProfiler) as LmClientProfiler).net.packet(this, t0, message instanceof DataView ? message : null); } catch (eN) { } }
        },

        /** @param {unknown} e what was thrown, or a text */
        /* A packet this connection could not read: counted (_lmDecodeErrors), and at most one
         * warning per connection per minute (a bad stream logged every packet before, or nothing).
         * Any other error is a fault in the handler: logged with its stack, once per message. */
        _lmDecodeError(e: unknown) {
            this._lmDecodeErrors = (this._lmDecodeErrors || 0) + 1;
            if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.error(this); } catch (eN) { } }
            if (e && typeof e === 'object' && !(e instanceof RangeError)) {
                const seen = this._lmFaultsSeen || (this._lmFaultsSeen = new Set()), key = String(/** @type {{ message?: unknown }} an object thrown */ ((e) as { message?: unknown }).message);
                if (seen.has(key) || seen.size >= 32) return;
                seen.add(key);
                console.error('[SPECT] Unit ' + this.number + ' packet handler error:', e && /** @type {{ stack?: unknown }} an object thrown */ ((e) as { stack?: unknown }).stack ? /** @type {{ stack?: unknown }} */ ((e) as { stack?: unknown }).stack : e);
                return;
            }
            const now = Date.now();
            if (now - (this._lmDecodeWarnAt || 0) < 60000) return;
            this._lmDecodeWarnAt = now;
            console.warn('[SPECT] Unit ' + this.number + ': unreadable packet (' + this._lmDecodeErrors + ' so far):', e && /** @type {{ message?: unknown }} an error (a text has none) */ ((e) as { message?: unknown }).message ? /** @type {{ message?: unknown }} */ ((e) as { message?: unknown }).message : e);
        },

        /** @param {WebSocket} socket @param {ConnectionGeneration} generation */
        onerror(socket: WebSocket, generation: ConnectionGeneration) {
            if (this.socketErrorTimer) clearTimeout(this.socketErrorTimer);
            if (this._lmRcEp) { this._lmRcEp.hadErr = true; this._lmRcEp.errorAt = Date.now(); }
            /* #253 ROOT-A03: each timer callback of a unit first checks that it still owns its slot (a
             * newer timer replaced it: the slot and the unit are left alone), as the main retry timer
             * (ws-lifecycle.js); the generation and socket checks stay */
            const errTimer = setTimeout(() => {
                if (this.socketErrorTimer !== errTimer) return;
                this.socketErrorTimer = null;
                if (this.socket !== socket || this.connectionGeneration !== generation) return;
                if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
                    socket.close()
                    /* lifecycle: closing, its onclose follows */
                    this._lmUnitSync('socket close')
                }
            }, 1000)
            this.socketErrorTimer = errTimer;
            console.log('error')
        },

        /** @param {WebSocket | null} socket null: its construction failed (connect) @param {ConnectionGeneration} generation */
        onclose(socket: WebSocket | null, generation: ConnectionGeneration) {
            if (this.socket !== socket || this.connectionGeneration !== generation) return;
            const shouldReconnect = !this.closedByUser;
            /* when this socket opened (0: never, or a renewal that counts in the budget: _lmQuarantineTileDelta,
             * _lmBadWorldUpdate, _lmServerMove), read before resetConnectionState below clears it: the backoff
             * reset of a socket that stayed open over 60 s needs it */
            const openedAt = this._openedAt;
            /* #264 DCE-13: what this attempt reached and how it closed, read before the reset below clears it */
            const rcPhase = !socket ? 'not-created' : !openedAt ? 'never-opened' : this._lmWorldAt ? 'world' : this._lmHello ? 'hello' : 'opened';
            const rcWorldAt = this._lmWorldAt || 0, rcClose = this._lmCloseEv || null;
            if (this._lmRcEp) {
                this._lmRcEp.openedAt = openedAt || 0;
                this._lmRcEp.lastRxOp = this._lmLastRxOp;
                this._lmRcEp.lastTxOp = this._lmLastTxOp;
                this._lmRcEp.pver = typeof this.protocolVersion === 'number' ? this.protocolVersion : undefined;
                this._lmRcEp.clientVer = typeof this.clientVersion === 'number' ? this.clientVersion : undefined;
                this._lmRcEp.tx254 = !!openedAt;
                this._lmRcEp.tx255 = !!openedAt;
                this._lmRcEp.rx241 = !!(this.protocolKey || this.clientKey);
                this._lmRcEp.keyReady = !!(this.protocolKey || this.clientKey);
                const uSrv = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.serverFamily === 'function' ? window.lmDiag.serverFamily(typeof legendmod !== 'undefined' ? legendmod : this) : 'other';
                this._lmRcEp.server = uSrv;
                this._lmRcEp.gameMode = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.gameMode === 'function' ? window.lmDiag.gameMode(typeof legendmod !== 'undefined' ? legendmod : this) : 'custom';
                this._lmRcEp.endpointKind = String(this.ws || '').indexOf('/el-room/') !== -1 ? 'el-room' : uSrv === 'agario' ? 'agar-ws' : 'custom-ws';
            }
            this._lmLastRxOp = undefined;
            this._lmLastTxOp = undefined;
            this._lmCloseEv = null;
            this.connectionOpened = false
            this.socket = null;
            /* AUTH-3: the state without a socket written before the focus moves below (lmSetMbUnit's
             * takes reads it: no reconnect timer yet, so FAILED as the flags say; the step at the end
             * writes RECONNECTING once the timer is armed) */
            this._lmUnitSync('socket close');
            /* a kicked/dropped unit kept the focus: the main cell and camera stayed frozen for
             * the whole reconnect backoff. A dropped socket is no death: no game-over menu, the
             * unit reconnects in its slot. A focus this socket's spawn was to take (a choice made
             * while it was dead or unverified) ends with it: the reconnect's spawn takes none.
             * Dead or alive, a unit without a connection cannot keep the focus either (it stayed on
             * the dead unit, also after its last retry, while another player lived): it goes on as
             * for a lost socket (lmMbFallbackUnit 'disconnect': the main player while it plays, else
             * the next player that can be steered, else the main player), whatever "Auto-switch focus
             * after death" says. The slot, profile and retries stay. */
            this._lmFocusOnSpawn = false;
            this._lmFocusWait = 0;
            this._lmReadyFocusToken = null;
            if (window.multiboxPlayerEnabled !== this.number) this._lmWantFocusAt = 0;
            /* MB-R40: a throw in terminate (a focus switch, a listener) or in a cleanup step skipped
             * the flush, the state reset and the reconnect timer: the unit stayed dead and offline.
             * Each step runs; the first error is reported once they all did. */
            var err = null;
            try {
                if (this.active) {
                    /* the life lost with its socket waits as after a death (_lmDeadIdle): its reconnect's
                     * hello or login answer (also at another server, _lmServerMove, or after the network
                     * came back) spawns it only with Background auto-respawn on or when the player asks
                     * (Tab, its roster chip: respawn). It came back alive by itself on every reconnect. */
                    if (this.player === true) this._lmDeadIdle = true;
                    this.terminate('disconnect');
                }
                else if (window.multiboxPlayerEnabled === this.number) {
                    if (typeof lmMbFallbackUnit === 'function') this._lmFocusTo(lmMbFallbackUnit(this, 'disconnect'), 'disconnect');
                    else if (legendmod.play) this._lmFocusTo(0, 'disconnect');
                }
            } catch (e) { err = e; }
            try { if (this.player && typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerDisconnected', this, shouldReconnect ? 'reconnect' : ''); } catch (e) { err = err || e; }
            /* #232 ARCH-R05 (#253 RC-01): the focus move, terminate and playerDisconnected above notify
             * synchronously. A listener that reconnected this unit (connect(): a newer socket and generation,
             * the state reset and this socket's cells dropped) or removed it (closeConnection: flushed, reset,
             * closed for good) owns it from then on: this close retires only its own socket's colours and
             * leaves the successor's cells, state, timers and lifecycle alone, with no retry */
            if (this.connectionGeneration !== generation || this.socket !== null) {
                try { this._lmDropLooks(generation) } catch (e) { err = err || e; }
                if (err) console.error('[SPECT] Unit ' + this.number + ': error while closing (cleanup done):', err);
                return;
            }
            try { this.flushCellsData() } catch (e) { err = err || e; }
            try { this._lmDropLooks() } catch (e) { err = err || e; }
            try { this.resetConnectionState() } catch (e) { err = err || e; }
            if (this.player === true && typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmClearPendingUnit === 'function') drawRender._lmClearPendingUnit(this);
            if (err) console.error('[SPECT] Unit ' + this.number + ': error while closing (cleanup done):', err);
            /* a spectator's written state: connecting (the give-up below writes failed) */
            this._lmTileSync();
            console.log('closed')
            /* the retries are over (8 counted reconnects): no timer of a player's, its state FAILED */
            let gaveUp = false;
            if (shouldReconnect) {
                /*
                 * Exponential backoff with a cap. Reconnecting every second forever
                 * resent a dead/expired token and, after "login elsewhere", kicked
                 * the other session every second.
                 */
                if (openedAt && performance.now() - openedAt > 60000) this._reconnectAttempts = 0;
                this._openedAt = 0;
                if (typeof this._lmRcNote === 'function') this._lmRcNote(rcPhase, rcWorldAt, rcClose, !socket);
                /* the device is offline (Spect._lmOffline): a reconnect fails at once and says nothing of
                 * the server, so it is not counted toward the give-up; one quiet retry per
                 * Spect.LM_NET_OFFLINE_RETRY_MS, and 'online' (Spect._lmNetworkBack) reconnects at once */
                const offline = Spect._lmOffline();
                if (!offline) this._reconnectAttempts = (this._reconnectAttempts || 0) + 1;
                gaveUp = !offline && Number(this._reconnectAttempts) > 8;
                if (gaveUp) {
                    console.warn('[SPECT] Unit ' + this.number + ' gave up reconnecting after 8 attempts');
                    /* #254 / #264 DCE-R23 / DCE-R24: episode-scoped diagnostic code with bounded affected-unit state */
                    if (typeof window.lmDiagCode === 'function') {
                        var _uSockState = rcClose ? 'closed' : 'none';
                        var _uLastW = this._lmRcEp ? this._lmRcEp.lastWorld : 0;
                        var _uOwner: LmDiagOwnerState = {
                            subject: this.player ? 'unit' : (this.tile != null ? 'fullmap' : 'spectator'),
                            life: this.active ? 'playing' : 'offline',
                            sockState: _uSockState,
                            worldAgeB: _uLastW > 0 && window.lmDiag && typeof window.lmDiag.bucketMs === 'function' ? window.lmDiag.bucketMs(performance.now() - _uLastW) : 'none'
                        };
                        var _uOrigin = (this as unknown as { _lmConnAsyncOrigin?: LmDiagAsyncOrigin | null })._lmConnAsyncOrigin || null;
                        window.lmDiagCode(this.player ? 'multibox.reconnect-gave-up' : 'fullmap.reconnect-gave-up', undefined, undefined,
                            typeof this._lmRcEvidence === 'function' ? this._lmRcEvidence() : undefined,
                            this._lmRcEp && this._lmRcEp.diagEp ? this._lmRcEp.diagEp : undefined, _uOwner,
                            _uOrigin ? { asyncOrigin: _uOrigin } : undefined);
                    }
                } else {
                    var reconnectDelay = offline ? Spect.LM_NET_OFFLINE_RETRY_MS : Math.min(30000, 1000 * Math.pow(2, Number(this._reconnectAttempts) - 1));
                    const retryTimer = setTimeout(() => {
                        if (this.reconnectTimer !== retryTimer) return;
                        this.reconnectTimer = null;
                        if (this.player) {
                            if (!this.closedByUser && this.connectionGeneration === generation) this.connect();
                            return;
                        }
                        if (!this._lmPassiveRetryAllowed(generation)) return;
                        this._lmRetryPassiveConnect('retry', true);
                    }, reconnectDelay);
                    this.reconnectTimer = retryTimer;
                }
            }
            /* #266 FX-MB-07: the one lifecycle write after the reset: closed, its reconnect on the way, none,
             * or given up (FAILED: no retry; a spectator's slow retry below is no player's). The write before
             * the focus move above stays: lmSetMbUnit's takes read the state without a socket. */
            this._lmUnitSync('socket close');
            if (!gaveUp) return;
            /* its login popup still open: no socket of it will take the answer, and the wait kept
             * window.MultiPending, so the main player's own next login went to multibox
             * (ogario.v4.master.js) */
            if (window.MultiPending === this) this._lmLoginEnd(false);
            /* a spectator stays in spects and holds its slot (a Full Map tile is not opened
             * again by LM.addSpect); window.lmFullMapRetry reconnects it at once. A1: after
             * ~2 min of a short outage it stayed failed for good (nothing else reopens it), so
             * it is tried again every 3 min with a new budget, on this timer (connect() and
             * closeConnection() clear it: lmFullMapRetry, Full Map off, a server change) */
            if (!this.player) {
                this._lmTileTo('failed', 'retries over', 'gave up after 8 reconnects');
                const failTimer = setTimeout(() => {
                    if (this.reconnectTimer !== failTimer) return;
                    this.reconnectTimer = null;
                    if (!this._lmPassiveRetryAllowed(generation)) return;
                    this._reconnectAttempts = 0;
                    this._lmRetryPassiveConnect('3m retry', true);
                }, 180000);
                this.reconnectTimer = failTimer;
            }
        },

        /* #264 DCE-13: one close of a reconnect episode (an episode starts with the budget: the first close counted
         * after a socket that stayed open, a server move or a revive): what the attempt reached, its close and the last
         * world update seen. Plain fields of this unit, read only by the give-up's evidence (_lmRcEvidence); no timer,
         * no extra work on the connection, nothing kept across episodes. */
        _lmRcNote(phase: string, worldAt: number, close: { code: number; clean: boolean } | null, refused: boolean) {
            const now = performance.now();
            let ep = this._lmRcEp;
            if (!ep || !this._reconnectAttempts) {
                var _newDiagEp = typeof window !== 'undefined' && window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                ep = this._lmRcEp = { t0: now, nRefused: 0, nNoOpen: 0, nOpen: 0, nWorld: 0, lastWorld: 0, close: 'unknown', clean: 'unknown', phase: 'never-opened', trail: [], diagEp: _newDiagEp };
            }
            if (phase === 'not-created') ep.nRefused++;
            else if (phase === 'never-opened') ep.nNoOpen++;
            else if (phase === 'world') ep.nWorld++;
            else ep.nOpen++;
            if (worldAt > ep.lastWorld) ep.lastWorld = worldAt;
            ep.phase = phase;
            if (!Array.isArray(ep.trail)) ep.trail = [];
            ep.trail.push(phase);
            if (ep.trail.length > 24) ep.trail.shift();
            if (typeof window !== 'undefined' && window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.op === 'function') {
                window.lmDiag.op(this.player ? 'mb-unit' : 'fullmap-tile', phase, refused ? 'refused' : 'failed', undefined, ep.diagEp || undefined);
            }
            const c = close ? close.code : -1;
            if (c >= 0 && c <= 9999) ep.closeCode = Math.floor(c);
            ep.close = refused ? 'none' : c < 0 ? 'unknown' : c === 1000 ? 'normal' : c === 1001 ? 'away' : c === 1006 ? 'abnormal' : c === 1008 ? 'policy' : c === 1009 ? 'too-big'
                : c === 1011 ? 'server-error' : c === 1012 ? 'restart' : c === 1013 ? 'try-later' : c >= 4000 && c <= 4999 ? 'app' : 'other';
            ep.clean = close ? (close.clean ? 'yes' : 'no') : 'unknown';
        },

        /** @returns {Record<string, string | number | string[]>} the evidence of this episode at its give-up (the server's EVIDENCE schema) */
        _lmRcEvidence(): Record<string, string | number | string[]> {
            const ep = this._lmRcEp, now = performance.now();
            const cap = (v: number, max: number): number => Math.max(0, Math.min(max, Math.round(v)));
            const ev: Record<string, string | number | string[]> = {
                obj: this.player ? 'player' : this.tile != null ? 'tile' : this._lmFollow !== undefined ? 'follow' : 'spectator',
                tries: cap(Number(this._reconnectAttempts) || 0, 99), max: 8,
                stop: 'socket-budget',
                net: Spect._lmOffline() ? 'offline' : 'online',
                vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                next: this.player ? 'stop' : 'slow-retry'
            };
            if (ep) {
                ev['close'] = ep.close; ev['clean'] = ep.clean; ev['phase'] = ep.phase;
                if (typeof ep.closeCode === 'number' && ep.closeCode >= 0 && ep.closeCode <= 9999) ev['closeCode'] = ep.closeCode;
                if (ep.server) ev['server'] = ep.server;
                if (ep.gameMode) ev['gameMode'] = ep.gameMode;
                if (ep.endpointKind) ev['endpointKind'] = ep.endpointKind;
                if (ep.hadErr !== undefined) ev['hadErr'] = ep.hadErr ? 'yes' : 'no';
                const hsList: string[] = [];
                if (ep.tx254) hsList.push('tx254');
                if (ep.tx255) hsList.push('tx255');
                if (ep.rx241) hsList.push('rx241');
                if (ep.keyReady) hsList.push('key-ok');
                if (ep.phase === 'world') hsList.push('world');
                if (hsList.length) ev['hs'] = hsList;
                if (typeof ep.pver === 'number' && ep.pver >= 0 && ep.pver <= 999) ev['pver'] = Math.floor(ep.pver);
                if (typeof ep.clientVer === 'number' && ep.clientVer >= 0 && ep.clientVer <= 999999999) ev['clientVer'] = Math.floor(ep.clientVer);
                if (typeof ep.lastRxOp === 'number' && ep.lastRxOp >= 0 && ep.lastRxOp <= 255) ev['lastRxOp'] = Math.floor(ep.lastRxOp);
                if (typeof ep.lastTxOp === 'number' && ep.lastTxOp >= 0 && ep.lastTxOp <= 255) ev['lastTxOp'] = Math.floor(ep.lastTxOp);
                ev['nRefused'] = cap(ep.nRefused, 99); ev['nNoOpen'] = cap(ep.nNoOpen, 99); ev['nOpen'] = cap(ep.nOpen, 99); ev['nWorld'] = cap(ep.nWorld, 99);
                ev['episodeS'] = cap((now - ep.t0) / 1000, 86400);
                if (ep.lastWorld) ev['worldAgeS'] = cap((now - ep.lastWorld) / 1000, 86400);
                if (Array.isArray(ep.trail) && ep.trail.length) ev['trail'] = ep.trail.slice(-16);
            }
            /* the main connection then (open with a world update in the last 5 s) and the Full Map tiles open */
            const lm = typeof legendmod !== 'undefined' ? legendmod : null;
            const lastWorld = lm ? Number(lm._lmLastWorldUpdate) || 0 : 0;
            ev['main'] = lm && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen() && lastWorld && Date.now() - lastWorld < 5000 ? 'ok' : 'down';
            let tiles = 0, open = 0;
            const list = Array.isArray(window.spects) ? window.spects : [];
            for (let i = 0; i < list.length; i++) {
                const s = list[i];
                if (!s || s.tile == null) continue;
                tiles++;
                if (s.socket && s.socket.readyState === 1) open++;
            }
            ev['tiles'] = cap(tiles, 99); ev['tilesOpen'] = cap(open, 99);
            return ev;
        },

        /* #137 gap 1 (multibox README "Main connection lost, server change"): the main connection moves to
         * another server of the same game (world-session.js flushSpecsData 'move'). This unit keeps its
         * object, slot, profile and saved account; its socket is dropped as a lost one (onclose without the
         * close event: its life ends without a death, its cells go, its reconnect timer is armed with a new
         * budget, 1 s) and that reconnect opens legendmod.ws, the new server. A unit without a socket
         * (reconnecting, or given up) reconnects there on the same delay. false: no player of ours (a
         * spectator, removed or closed for good). */
        _lmServerMove(): boolean {
            if (!this.player || this.closedByUser || this._lmRemoved) return false;
            this._reconnectAttempts = 0;
            this._openedAt = 0;
            const socket = this.socket;
            if (socket) {
                socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                try { socket.close(); } catch (e) { }
                this.onclose(socket, this.connectionGeneration);
                return true;
            }
            this._lmReconnectSoon();
            return true;
        },

        /* #137 gap 1: P1 reconnected to the same server while this unit was kept (its new border:
         * world-session.js LM._lmMbReattach, once per such reconnect). A unit that had given up reconnecting
         * (no socket and no reconnect timer: FAILED after its 8 retries, the server was down with P1's)
         * tries again through its own reconnect, with a new budget. false: nothing to revive (open,
         * connecting, a retry on the way, a spectator, removed or closed for good). */
        _lmReviveGaveUp(): boolean {
            if (!this.player || this.closedByUser || this._lmRemoved || this.socket || this.reconnectTimer) return false;
            this._reconnectAttempts = 0;
            this._openedAt = 0;
            this._lmReconnectSoon();
            return true;
        },

        /* a unit without a socket reconnects in 1 s, or delayMs (its earlier retry timer replaced, so a
         * second call arms no second connect): _lmServerMove, _lmReviveGaveUp, Spect._lmNetworkBack. A
         * spectator (Full Map tile, in-game spectator, follow view) reconnects as its own retry does,
         * only while its owner keeps it (_lmPassiveRetryAllowed) */
        _lmReconnectSoon(delayMs?: number) {
            if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
            const generation = this.connectionGeneration;
            const soonTimer = setTimeout(() => {
                if (this.reconnectTimer !== soonTimer) return;
                this.reconnectTimer = null;
                if (!this.player) {
                    if (this._lmPassiveRetryAllowed(generation)) this._lmRetryPassiveConnect('network back', true);
                    return;
                }
                if (!this.closedByUser && this.connectionGeneration === generation) this.connect();
            }, delayMs === undefined ? 1000 : delayMs);
            this.reconnectTimer = soonTimer;
            /* lifecycle: its reconnect on the way (a unit that had given up: FAILED -> RECONNECTING) */
            this._lmUnitSync('socket close');
        },

        /** @param {number} generation @returns {boolean} */
        _lmPassiveRetryAllowed(generation: number): boolean {
            if (this.player || this.closedByUser || this.connectionGeneration !== generation || this.socket) return false;
            if (!Array.isArray(window.spects) || window.spects.indexOf(this) < 0) return false;
            /* a follow view retries while its owner keeps it in spects (LM._lmFollowSync closes and
             * removes the ones it no longer wants), whatever the spectator mode */
            if (this._lmFollow === undefined && (this.tile != null ? window.lmSpecMode !== 'full' : window.lmSpecMode !== 'ingame')) return false;
            var lm = window.legendmod;
            if (!lm) return false;
            if (this._lmFollow === undefined && this.tile != null && typeof lm._lmFullMapWaitRound === 'function' && lm._lmFullMapWaitRound()) return false;
            return true;
        },

        /** @param {string} label @param {boolean} [scheduleSlowOnThrow] @returns {boolean} */
        _lmRetryPassiveConnect(label: string, scheduleSlowOnThrow?: boolean): boolean {
            try {
                this.connect();
                return true;
            } catch (e) {
                /* connect can throw after assigning a socket: its socket and state are dropped
                 * (_lmDropSocket), the connection is not closed for good (#266 FX-MB-23: it was closed,
                 * closedByUser set, then set back so it stayed retryable) and keeps its slot */
                try { this._lmDropSocket(); } catch (cleanup) {
                    console.error('[SPECT] failed ' + label + ' cleanup:', cleanup);
                }
                this._lmTileTo('failed', 'retries over', 'retry could not create socket');
                console.error('[SPECT] ' + label + ' of connection ' + this.number + ' failed:', e);
                if (scheduleSlowOnThrow && !this.reconnectTimer) {
                    var gen = this.connectionGeneration;
                    const slowTimer = setTimeout(() => {
                        if (this.reconnectTimer !== slowTimer) return;
                        this.reconnectTimer = null;
                        if (!this._lmPassiveRetryAllowed(gen)) return;
                        this._reconnectAttempts = 0;
                        this._lmRetryPassiveConnect('3m retry', true);
                    }, 180000);
                    this.reconnectTimer = slowTimer;
                }
                return false;
            }
        },

        /* Closed for good (Remove Player, multibox off, the end of the main session, a captcha): no
         * reconnect, the login wait let go, the socket and state dropped (_lmDropSocket), then the
         * lifecycle step 'remove'. The first error of the drop is thrown again after. */
        closeConnection() {
            this.closedByUser = true
            this._lmCovLostAt = 0;
            this._lmCovWas = false;
            /* A closed unit must not keep the multibox login slot. */
            this._lmLoginRelease()
            var err = this._lmDropSocket();
            /* lifecycle: closed for good */
            this._lmUnitSync('remove');
            this._lmTileSync();
            if (err) throw err;
        },

        /** @returns {unknown} the first error of a step, or null */
        /* The socket and the state of this connection dropped (a new generation, the socket closed with
         * its handlers off, its cells, looks and connection state reset), nothing more: whether it is
         * closed for good (closeConnection) or stays retryable (_lmRetryPassiveConnect, whose connect
         * threw) is the caller's. MB-R40: every step runs also when an earlier one throws (a throw in
         * clearAsyncState or flushCellsData left the socket open or the state of the old connection). */
        _lmDropSocket(): unknown {
            this._lmCamLast = undefined
            this.connectionGeneration = lmSpectNextGen(this)
            var err = null;
            try { this.clearAsyncState() } catch (e) { err = e; }
            if (this.socket) {
                this.socket.onopen = null;
                this.socket.onmessage = null;
                this.socket.onerror = null;
                this.socket.onclose = null;
                try {
                    this.socket.close();
                } catch (error) {
                }
                this.socket = null;
                this.ws = null;
            }
            try { this.flushCellsData() } catch (e) { err = err || e; }
            try { this._lmDropLooks() } catch (e) { err = err || e; }
            try { this.resetConnectionState() } catch (e) { err = err || e; }
            if (this.player === true && typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmClearPendingUnit === 'function') drawRender._lmClearPendingUnit(this);
            return err;
        },

        _lmClearSourceObservations(predicate?: (cell: LmCell) => boolean): unknown {
            const ownedCells = typeof lmObsOfSource === 'function' ? lmObsOfSource(this.number) : null;
            if (!ownedCells || !ownedCells.size) return null;
            let firstErr: unknown = null;
            for (let cell of Array.from(ownedCells)) {
                if (predicate && !predicate(cell)) continue;
                if (cell.spectator === this.number) {
                    try {
                        cell.removeCell();
                    } catch (err) {
                        if (!firstErr) firstErr = err;
                        /* every membership, the source index and the lookup, each step on its own: the
                         * cell's one fault retirement (cell-motion.js _lmLeaveAll, #253 WE-11) */
                        try { cell._lmLeaveAll(false); } catch (_e) { }
                    }
                } else {
                    try { lmObsUntrack(cell); } catch (err) { if (!firstErr) firstErr = err; }
                }
            }
            return firstErr;
        },

        flushCellsData() {
            const startGen = this.connectionGeneration;
            let firstErr: unknown = null;
            this.isSpectateEnabled = false
            lmSetFreeSpectate(this, false);
            this.ghostCells = /** @type {LmSpectGhost[]} */ (([]) as LmSpectGhost[]);
            try { this._lmOwnClear(); } catch (err) { if (!firstErr) firstErr = err; }
            try {
                const obsErr = this._lmClearSourceObservations(function (this: Spect, cell: LmCell) {
                    return cell.spectator !== this.number || this.connectionGeneration === startGen || cell._lmGen !== this.connectionGeneration;
                }.bind(this));
                if (!firstErr && obsErr) firstErr = obsErr;
            } finally {
                if (typeof _lmFood !== 'undefined' && _lmFood) {
                    _lmFood.feed.delete(this.number);
                    _lmFood.sig.delete(this.number);
                    if (_lmFood.stale) _lmFood.stale.delete(this.number);
                }
            }
            if (firstErr) throw firstErr;
        },

        /* The shared colours seen on this connection (ogario.v4.js _lmMbLooks, keyed by number and
         * socket generation) end with its socket: they were only dropped with the whole world or at
         * the size cap (which also dropped the live connections' ones), and a new spectator with the
         * same number and generation (Full Map off / on) read the old one's colours. generation: only
         * that socket generation's (mb-looks.js keys: number.generation| and number.generation#; an
         * old close whose unit has a newer socket, ARCH-R05) */
        _lmDropLooks(generation?: ConnectionGeneration) {
            if (typeof lmMbLooksRetireSource === 'function') {
                lmMbLooksRetireSource(this.number, generation, false);
                return;
            }
            /* Cached older core: preserve the original map-only retirement. */
            if (typeof _lmMbLooks === 'undefined' || !_lmMbLooks || !_lmMbLooks.size) return;
            var p = this.number + '.';
            if (generation === undefined) {
                _lmMbLooks.forEach(function (_v, k) { if (k.lastIndexOf(p, 0) === 0) _lmMbLooks.delete(k); });
                return;
            }
            var pl = p + generation + '|', pn = p + generation + '#';
            _lmMbLooks.forEach(function (_v, k) { if (k.lastIndexOf(pl, 0) === 0 || k.lastIndexOf(pn, 0) === 0) _lmMbLooks.delete(k); });
        },

        /** @param {ConnectionGeneration} generation */
        /* Removes this connection's cells that came from another socket generation. */
        _lmDropOtherGenerations(generation: ConnectionGeneration) {
            const err = this._lmClearSourceObservations(function (cell: LmCell) {
                return cell._lmGen !== generation;
            });
            if (err) throw err;
        },

        /** @param {number} value its length in bytes @returns {DataView} */
        createView(value: number): DataView {
            return new DataView(new ArrayBuffer(value));


        },

        /** @param {DataView} data @returns {boolean} */
        /* Every caller in this file passes a whole-buffer view (createView, new DataView(u8.buffer),
         * the 226 answer is a new createView): data.buffer is exactly its bytes and goes as it is, no
         * copy. A view on a part of a bigger buffer (byteOffset / byteLength) sends only its own bytes
         * (the whole backing buffer put the bytes before and after it on the wire). sendMessage has
         * already enciphered the view in place (it steps the key once this returns true): the slice is
         * of those bytes. true when the bytes were handed to the open socket (queued there: no proof
         * the server took them), false when nothing went out: a socket not open, no view, or a send
         * that threw (WebSocket.send throws when it takes nothing). */
        sendBuffer(data: DataView): boolean {
            if (!this.isSocketOpen()) return false;
            return lmSendViewBytes(this.socket, data);
        },

        /** @param {DataView} message @returns {boolean} */
        /* true when the message was queued on the open socket (sendBuffer). Nothing goes out on a
         * socket that is not open, or before the client key on a socket with the cipher: then the key
         * is not stepped either (it steps once per message that goes out, as the server's does): it
         * steps only after sendBuffer took the message (a send that threw stepped it for nothing). */
        sendMessage(message: DataView): boolean {
            if (!this.isSocketOpen()) return false;
            /* delt.io: the packet as Delta's, xored with its key (no bots, no autoplay: protocols/deltio.js) */
            if (this._lmDl) return window.lmDeltio.send(this.socket, this._lmDl, message);
            return lmSendCipherSequence(this, message, !!(this.connectionOpened && this.integrity), false);
        },

        /** @param {number} action the opcode @returns {boolean} */
        /* MB-R31: true when the action went out (sendMessage), false when nothing was sent, so a
         * caller commits its state (spectate flags, the cursor loop) only after a real send. A split
         * that went out (17; 28 / 26 / 27 on private servers) is told to the merge timing state
         * (MergeTimerController.onSplitRequest), as the main client's */
        sendAction(action: number): boolean {
            if (!this.isSocketOpen()) {
                return false;
            }
            const view = this.createView(1);
            view.setUint8(0, action);
            const sent = this.sendMessage(view);
            /* what went out: a split or a feed, as the main player's sendAction reads it (lmActionPolicy.actionKind, #253 MB-A07) */
            const kind = sent ? lmActionPolicy.actionKind(action) : 0;
            if (kind !== 0) {
                if (kind > 0) {
                    if (window.MergeTimerController && typeof window.MergeTimerController.onSplitRequest === 'function') window.MergeTimerController.onSplitRequest(this);
                    if (this.player === true && window._lmHooks && window._lmHooks.has('unitSplitSent')) window._lmHooks.emit('unitSplitSent', { unit: this });
                } else if (this.player === true && window._lmHooks && window._lmHooks.has('unitEjectSent')) {
                    window._lmHooks.emit('unitEjectSent', { unit: this });
                }
            }
            return sent;
        },

        /** @param {string} ip the server URL @param {Uint8Array} options @returns {number | null} */
        generateClientKey(ip: string, options: Uint8Array): number | null {
            if (!ip.length || !options.byteLength) {
                return null;
            }
            return lmGenerateClientKey(ip, options);
        },

        /** @param {number} key @returns {number} */
        /* the packet cipher: the main connection's (runtime-globals.js lmShiftKey / lmShiftMessage),
         * always on here (plain false). window.disableIntegrity is the main connection's switch only:
         * a unit or tile takes its cipher from its own socket (this.integrity, connect) and its
         * handshake sends the real client version (onopen: window.master.clientVersion, not the main
         * connection's setClientVersion, which the switch sets to 0), so the server enciphers for it
         * whatever the switch says; plain here would garble every packet it receives. */
        shiftKey(key: number): number {
            return lmShiftKey(key, false);
        },

        /** @param {DataView} view @param {number} key @param {boolean} [write] @returns {DataView} */
        shiftMessage(view: DataView, key: number, write?: boolean): DataView {
            return lmShiftMessage(view, key, write, false);
        },

        /** @param {DataView} message @returns {LmWuBuffer} */
        /* opcode 255: the main client's LZ4 decoder (ws-client.js LM.decompressMessage, which refuses
         * a block that decodes short). spect.js runs only after it: play.html (the
         * page the userscript, the extension, the apps and Expanding Land open) loads ws-client.js
         * before spect.js, and a Spect connects only through window.legendmod. Without it the call
         * throws and handleSubmessage counts it as a block that does not decode. */
        decompressMessage(message: DataView): LmWuBuffer {
            return window.legendmod.decompressMessage(message);
        },
    });
})();
