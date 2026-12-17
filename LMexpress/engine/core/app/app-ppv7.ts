// @ts-check
/* app-ppv7.js — Team relay reader, wave pings, VNR rotation & retranslation. */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* the team relay socket (application.socket); the game connection's connect, sendBuffer, handleMessage... are LM's (ws-client.js) */
        connect() {
            /* A socket to the same relay is still connecting: keep it (closing it lost the
             * join state); its onopen sends the current party data. A relay reconnect (the 60 s
             * slow poll finding its previous attempt still connecting) keeps the game state, as
             * below: flushData() ended play, emptied the skins map and its onopen sent no spawn.
             * Any other relay connect (Play or Spectate while the relay is down, the first one)
             * resets the relay's own data only (_lmRelayFlush): the relay is never the game's life,
             * and its onopen tells it a living player's spawn (#136 DEP-03, LM-R01). */
            var _lmTarget = this.publicIP;
            if (this.socket && this.socket.readyState === WebSocket.CONNECTING && this._lmRelayTarget === _lmTarget) {
                if (this._lmRelayReconnecting) {
                    this._lmRelayReconnecting = false;
                    this.flushPartyData();
                } else {
                    if (this._lmRelayRetryTimer) clearTimeout(this._lmRelayRetryTimer);
                    if (this._lmRelaySlowPoll) clearInterval(this._lmRelaySlowPoll);
                    this._lmRelayRetryTimer = this._lmRelaySlowPoll = null;
                    this._lmRelayRetries = 0;
                    this._lmRelayFlush();
                }
                this.setParty();
                return;
            }
            var keepRecovery = !!this._lmRelayReconnecting && this._lmRelayTarget === _lmTarget;
            this.closeConnection(keepRecovery);
            this._lmRelayTarget = _lmTarget;
            if (this._lmRelayReconnecting) {
                /* Reconnect after a drop: keep game/chat state, only force party data resend. */
                this._lmRelayReconnecting = false;
                this.flushPartyData();
            } else {
                this._lmRelayFlush();
            }
            this.setParty();
            //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Connecting to ogario socket'),
            /* standby-server owns explicit _lmRelayWrapperCtor (even after restoring global WebSocket);
             * fall back directly to canonical publicIP when running without the wrapper (SOCK-10). */
            var relayAdapter = this._lmRelayAdapter;
            var winWrapper = typeof window !== 'undefined' && typeof window._lmRelayWrapperCtor === 'function'
                ? window._lmRelayWrapperCtor : null;
            var Relay = relayAdapter && relayAdapter.url === _lmTarget ? relayAdapter.ctor : (winWrapper || WebSocket);
            this.socket = new Relay(this.publicIP);
            this._lmRelaySockGen = (this._lmRelaySockGen || 0) + 1;
            this._lmMetaSentKey = null;
            if (typeof window !== 'undefined' && this.socket === window.ogarioWS) {
                /* the relay wrapper's own constructor: window.WebSocket can be runtime-globals.js's bot
                 * guard over it, which forwards to the native constructor once the wrapper gave it back */
                var relayOwn = (this.socket as unknown as { constructor?: unknown }).constructor;
                this._lmRelayAdapter = { url: _lmTarget, ctor: winWrapper || (typeof relayOwn === 'function' && relayOwn !== Object ? relayOwn as typeof WebSocket : Relay) };
            }
            this.socket.ogarioWS = true;
            /* the relay wrapper: our onopen sends all of the open-time state, it replays no cache */
            this.socket._lmOpenOwner = true;
            this.socket.binaryType = 'arraybuffer';
            var app = this;
            var _lmSock = this.socket;
            /* send the ogario handshake and wire handleMessage */
            this.socket.onopen = () => {
                if (app.socket !== _lmSock) return;
                if (app._lmRelayRetryTimer) clearTimeout(app._lmRelayRetryTimer);
                if (app._lmRelaySlowPoll) clearInterval(app._lmRelaySlowPoll);
                app._lmRelayRetryTimer = app._lmRelaySlowPoll = null;
                var buf = app.createView(3);
                buf.setUint8(0, 0);
                buf.setUint16(1, 401, true);
                app.sendBuffer(buf);

                buf.setUint8(0, 5);
                buf.setUint16(1, 20, true);
                app.sendBuffer(buf);

                /* The relay wrapper (standby-server) reopens its inner socket by itself and runs
                 * this onopen again. This onopen sends the whole state of the new socket (_lmOpenOwner: the
                 * wrapper replays no cache after it, which sent most of it twice, older values too) with
                 * a new sent-state record (_lmRelaySent: nothing sent on this open yet):
                 * the server we are on as _lmConnAfterSocket tells it (token 16, join 3, region 17,
                 * mode 18; a new wrapper, an application reconnect, has none of them cached), then
                 * all party data and the room 9, then a living player's spawn (the last life state). */
                app._lmRelaySent(true);
                app._lmMetaSentKey = null;
                app._lmSentBgpi = -1;
                app._lmSentExtras = undefined;
                if (app.serverToken) {
                    app.sendServerToken();
                    app.sendPlayerJoin();
                    app.sendServerRegion();
                    app.sendServerGameMode();
                }
                app.sendPartyData();
                app._lmRelayRetries = 0;
                /* after a reconnect the relay must learn we are alive again */
                if (ogario.play || (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit')) app.sendPlayerSpawn(true);
                /* a join made while the relay was down or connecting (app-play-entry.js onJoin): once */
                if (typeof app._lmRelayJoinReady === 'function') app._lmRelayJoinReady();
            }
            this.socket.onmessage = function (buf) {
                if (app.socket !== _lmSock) return;
                app.handleMessage(buf);
            }
            this.socket.onclose = function (_buf) {
                //app.flushData();
                /* closeConnection() detaches this handler first, so this is an unexpected
                 * drop: reconnect the public relay with backoff instead of staying dead. */
                if (app.socket !== _lmSock) return;
                var tries = app._lmRelayRetries = (app._lmRelayRetries || 0) + 1;
                if (tries > 20) {
                    /* After 20 failed reconnects, switch to slow polling (every 60s) */
                    if (!app._lmRelaySlowPoll) {
                        var pollTimer = setInterval(function () {
                            if (app._lmRelaySlowPoll !== pollTimer) return;
                            /* a working relay (retries reset by its onopen) ends the slow poll */
                            /* retries are past 20 while the slow poll runs (onopen resets them), and this is that poll */
                            if (app._lmRelayTarget !== _lmTarget || app.publicIP !== _lmTarget ||
                                /** @type {number} */ ((app._lmRelayRetries) as number) <= 20) {
                                clearInterval(pollTimer);
                                app._lmRelaySlowPoll = null;
                                return;
                            }
                            app._lmRelayReconnecting = true;
                            app.connect();
                        }, 60000);
                        app._lmRelaySlowPoll = pollTimer;
                        console.log(consoleMsgLM + ' Relay reconnect exhausted (20 tries), switching to 60s slow polling');
                    }
                    return;
                }
                var delay = Math.min(30000, 2000 * Math.pow(2, tries - 1));
                if (app._lmRelayRetryTimer) clearTimeout(app._lmRelayRetryTimer);
                var retryTimer = setTimeout(function () {
                    if (app._lmRelayRetryTimer !== retryTimer) return;
                    app._lmRelayRetryTimer = null;
                    if (app.socket !== _lmSock || app.publicIP !== _lmTarget) return;
                    app._lmRelayReconnecting = true;
                    app.connect();
                }, delay);
                app._lmRelayRetryTimer = retryTimer;
            }
            this.socket.onerror = function (buf) {
                if (app.socket !== _lmSock) return;
                console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Socket error', buf);
            };
        },
        /** @param {boolean} [keepRecovery] internal retry on the same relay */
        closeConnection(keepRecovery?: boolean) {
            if (this._lmRelayRetryTimer) clearTimeout(this._lmRelayRetryTimer);
            this._lmRelayRetryTimer = null;
            this._lmMetaSentKey = null;
            this._lmRelaySockGen = (this._lmRelaySockGen || 0) + 1;
            if (!keepRecovery) {
                if (this._lmRelaySlowPoll) clearInterval(this._lmRelaySlowPoll);
                this._lmRelaySlowPoll = null;
                this._lmRelayRetries = 0;
                this._lmRelayReconnecting = false;
                this._lmRemoteEffects = Object.create(null);
                this._lmSpfxLastSent = null;
                if (typeof this._lmApplySpfxBindings === 'function') this._lmApplySpfxBindings();
            }
            if (this.socket) {
                this.socket.onmessage = null;
                this.socket.onerror = null;
                this.socket.onclose = null;
                this.socket.onopen = null;
                try {
                    this.socket.close();
                } catch (ogarcloseconlabel) { }
                this.socket = null;
            }
        },
        reconnect() {
            this.setParty();
            var app = this, sock = this.socket, target = this.publicIP;
            if (this._lmRelayRetryTimer) clearTimeout(this._lmRelayRetryTimer);
            var timer = setTimeout(function () {
                if (app._lmRelayRetryTimer !== timer) return;
                app._lmRelayRetryTimer = null;
                if (app.socket !== sock || app.publicIP !== target) return;
                app.connect();
            }, 1000);
            this._lmRelayRetryTimer = timer;
        },
        isSocketOpen() {
            return null !== this.socket && this.socket.readyState === this.socket.OPEN;
        },
        /* Can this way to the relay send now? The relay wrapper (standby-server) always says it is open
         * (readyState 1) and drops chat and positions while its sockets reconnect: it can only when one
         * of its sockets is open; any other socket when it is open (lmWaveRoute, sendChatMessage) */
        _lmRelayOpen(r) {
            if (!r || r.readyState !== 1) return false;
            if (!r.isFake) return true;
            if (typeof r.canSendChat === 'function') return !!r.canSendChat();
            if (!Array.isArray(r.sockets)) return true;
            for (var i = 0; i < r.sockets.length; i++) {
                /* Array.isArray narrows the readonly sockets list to any[]: the element type is named here */
                var s = r.sockets[i] as {
                    readyState?: number;
                    queue?: unknown[];
                    bufferedAmount?: number;
                    isOpened?: () => boolean;
                } | null | undefined;
                if (!s || typeof s !== 'object' || s.readyState !== 1) continue;
                if (typeof s.isOpened === 'function' && !s.isOpened()) continue;
                if (Array.isArray(s.queue) && s.queue.length >= 512) continue;
                if (typeof s.bufferedAmount === 'number' && s.bufferedAmount > 262144) continue;
                return true;
            }
            return false;
        },
        /* ─── §4.13 Protocol I/O ─── */
        writeUint32(data, value) {
            for (;;) {
                if ((value & -128) === 0) {
                    data.push(value);
                    return;
                } else {
                    data.push(value & 127 | 128);
                    value = value >>> 7;
                }
            }
        },
        createView(value) {
            return new DataView(new ArrayBuffer(value));
        },
        strToBuff(offset, str) {
            var view = this.createView(1 + 2 * str.length);
            view.setUint8(0, offset);
            for (var length = 0; length < str.length; length++) view.setUint16(1 + 2 * length, str.charCodeAt(length), true);
            return view;
        },
        /* agileOnly: to the Agile relay only (the relay wrapper's sendAgileOnly), never to Delta's socket (#230); without
         * the wrapper not sent */
        sendBuffer(value, agileOnly?: boolean) {
            if (!value || !this.socket || this.socket.readyState !== 1) return false;
            var s = this.socket as { isFake?: boolean; url?: unknown };
            var r = window.ogarioWS;
            if (agileOnly) {
                if (!r || this.socket !== r || typeof r.sendAgileOnly !== 'function') return false;
                r.sendAgileOnly(value.buffer);
                return true;
            }
            var isRelayWrapper = (r && this.socket === r) || s.isFake === true;
            var isDirectExternal = !isRelayWrapper && (!!r || typeof s.url === 'string');
            if (isDirectExternal && typeof value.getUint8 === 'function' && value.byteLength > 0) {
                var op = value.getUint8(0);
                /* AG-R05: strict legacy allowlist even on direct external WebSockets */
                var allowedLegacy = (op >= 0 && op <= 3) || op === 5 || (op >= 9 && op <= 18) ||
                    op === 20 || op === 41 || op === 42 || op === 100 || (op === 30 && value.byteLength === 17);
                if (!allowedLegacy) return false;
            }
            if (isRelayWrapper && typeof value.getUint8 === 'function' && value.byteLength >= 10 && value.getUint8(0) === 100 &&
                r && this.socket === r && typeof r.sendChatNow === 'function') {
                return !!r.sendChatNow(value.buffer);
            }
            try {
                this.socket.send(value.buffer);
                /* #225 3E: the bytes handed to the relay (the role timing's transport rows; off: this one check) */
                if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.relayOut(value.byteLength); } catch (eP) { } }
                return true;
            } catch (e) {
                return false;
            }
        },
        /* ─── §4.14 Message Handling ─── */
        handleMessage(message) {
            var payload =
                message &&
                message.data;

            var view = null;

            try {
                if (
                    payload instanceof ArrayBuffer ||
                    Object.prototype.toString.call(payload) === "[object ArrayBuffer]"
                ) {
                    view =
                        new DataView(payload);
                } else if (
                    ArrayBuffer.isView(payload)
                ) {
                    view =
                        new DataView(
                            payload.buffer,
                            payload.byteOffset,
                            payload.byteLength
                        );
                }
            } catch (viewError) {
                console.warn(
                    "[Relay] Invalid message buffer:",
                    viewError
                );
                return;
            }

            if (
                !view ||
                view.byteLength < 1
            ) {
                return;
            }

            try {
                var waveEv = message as unknown as { lmRoute?: LmWaveRouteName; lmAltColorPid?: number; lmExtPosOnly?: boolean; lmAltExtrasOnly?: boolean; lmSpfxReset?: boolean; lmSpfxDemote?: boolean; lmWaveRoomSeq?: number; lmWaveRelayGen?: number } | null;
                this.readMessage(view, waveEv && (waveEv.lmRoute || waveEv.lmAltColorPid || waveEv.lmExtPosOnly || waveEv.lmAltExtrasOnly || waveEv.lmSpfxReset || waveEv.lmSpfxDemote || waveEv.lmWaveRoomSeq || waveEv.lmWaveRelayGen)
                    ? { route: waveEv.lmRoute, altColorPid: waveEv.lmAltColorPid, extPosOnly: waveEv.lmExtPosOnly, altExtrasOnly: waveEv.lmAltExtrasOnly, spfxReset: waveEv.lmSpfxReset, spfxDemote: waveEv.lmSpfxDemote, waveRoomSeq: waveEv.lmWaveRoomSeq, waveRelayGen: waveEv.lmWaveRelayGen } : undefined);
            } catch (messageError) {
                if (
                    messageError instanceof RangeError
                ) {
                    console.warn(
                        "[Relay] Rejected truncated packet:",
                        messageError
                    );
                    return;
                }

                console.error(
                    "[Relay] Message handler failed:",
                    messageError
                );
            }
        },
        readMessage(message, waveMeta) {
            if (
                !message ||
                message.byteLength < 1
            ) {
                return;
            }

            var opcode =
                message.getUint8(0);

            switch (opcode) {
                case 0:
                    if (
                        message.byteLength < 5
                    ) {
                        console.warn(
                            "[Relay] Truncated player-ID packet"
                        );
                        return;
                    }

                    this.playerID =
                        message.getUint32(
                            1,
                            true
                        );
                    this._lmRelaySockGen = (this._lmRelaySockGen || 0) + 1;
                    this._lmMetaSentKey = null;
                    break;

                case 1:
                    this._lmMetaSentKey = null;
                    this.sendPlayerUpdate(true);
                    break;

                case 12:
                    this.readPlayerRemove(
                        message
                    );
                    break;

                case 16:
                    this.readPpv7(
                        message
                    );
                    break;

                case 20:
                    this.updateTeamPlayer(
                        message
                    );
                    break;

                case 30:
                    if (
                        message.byteLength < 17
                    ) {
                        console.warn(
                            "[Relay] Truncated player-position packet"
                        );
                        return;
                    }
                    if (waveMeta && waveMeta.extPosOnly) {
                        if (waveMeta.altColorPid && waveMeta.altColorPid > 0) {
                            this._lmReadExtTeamUnits(
                                message,
                                waveMeta.altColorPid
                            );
                        }
                        return;
                    }

                    this.updateTeamPlayerPosition(
                        message
                    );
                    break;

                case 41:
                    this.readQuadrantRequest(
                        message
                    );
                    break;

                case 42:
                    this.readQuadrantResponse(
                        message
                    );
                    break;

                case 45:
                    this.readWavePing(
                        message,
                        waveMeta && waveMeta.route,
                        waveMeta && waveMeta.altColorPid,
                        waveMeta && waveMeta.altExtrasOnly,
                        waveMeta && waveMeta.waveRoomSeq,
                        waveMeta && waveMeta.waveRelayGen
                    );
                    break;

                case 46:
                    if (waveMeta && waveMeta.route !== 'agile') return;
                    this.readSpecialEffect(message, waveMeta);
                    break;

                case 47:
                    if (waveMeta && waveMeta.route !== 'agile') return;
                    if (typeof this.readAgileCommand === 'function') this.readAgileCommand(message, waveMeta);
                    break;

                case 96:
                    break;

                case 100:
                    this.readChatMessage(
                        message
                    );
                    break;

                default:
                    console.debug(
                        "[Relay] Unknown opcode:",
                        opcode
                    );
                    break;
            }
        },
        readPlayerRemove(view) {
            var offset = 1;
            while (offset + 1 < view.byteLength) {
                var pid = view.getUint16(offset, true);
                offset += 2;
                if (pid === 0) break;
                var units = this._lmTeamUnits;
                if (units) for (var ui = units.length - 1; ui >= 0; ui--) {
                    if (units[ui]._lmTeamOwner === pid) units.splice(ui, 1);
                }
                var idx = this.checkPlayerID(pid);
                if (idx !== null) {
                    var removedId = this.teamPlayers[idx] && this.teamPlayers[idx].id;
                    this.teamPlayers.splice(idx, 1);
                    /* #255 R19: his team list row (and its total) goes with him, not at the next team tick: a list drawn
                     * before it showed a teammate who left */
                    var rows = this.top5, rowGone = false;
                    if (rows) for (var ri = rows.length - 1; ri >= 0; ri--) {
                        if (rows[ri] && rows[ri].id === removedId) { rows.splice(ri, 1); rowGone = true; }
                    }
                    if (rowGone && this.top5pos && typeof this.displayTop5 === 'function') this.displayTop5();
                    /* the stale check in updateTeamPlayers never sees a removed entry */
                    if (this.targetID && removedId === this.targetID) this._lmTargetLeft();
                }
            }
        },
        /* Room for one more teammate under the 250 cap. Entries are only removed by opcode 12 or a
         * flush, so departed teammates filled a long session's list and new ones were refused: at
         * the cap the oldest entry that is dead and not seen for 60 s makes room. */
        _lmTeamRoom() {
            if (this.teamPlayers.length < 250) return true;
            var now = Date.now(), old = -1, oldAt = Infinity;
            for (var i = 0; i < this.teamPlayers.length; i++) {
                var p = this.teamPlayers[i], at = p.updateTime || 0;
                if (!p.alive && at < oldAt && now - at >= 60000 && !(this.targetID && p.id === this.targetID)) {
                    old = i; oldAt = at;
                }
            }
            if (old < 0) return false;
            this.teamPlayers.splice(old, 1);
            return true;
        },
        readPpv7(view) {
            /* the bytes: protocols/ppv7.js; here what each record means */
            var dec = lmPpv7Codec.read16(view);
            if (!dec) return;
            for (var ri = 0; ri < dec.records.length; ri++) {
                var rec = dec.records[ri];
                var playerID = rec.playerID, nick = rec.nick, customSkin = rec.customSkin, customColor = rec.customColor,
                    pSkin = rec.pSkin, pColor = rec.pColor, posX = rec.posX, posY = rec.posY, mass = rec.mass,
                    isAlive = rec.alive, quadrant = rec.quadrant;

                var existingIdx =
                    this.checkPlayerID(
                        playerID
                    );

                /* Cap teammates: a crafted relay stream with endless new IDs and skin
                 * URLs grew teamPlayers (O(n^2) parsing) and the skin cache without limit. */
                if (existingIdx === null && !this._lmTeamRoom()) {
                    continue;
                }
                /* our own relay id is never a teammate (owner report 2026-12-14) */
                if (existingIdx === null && playerID && playerID === ((this.playerID || 0) >>> 0)) continue;

                var activeNick =
                    nick ||
                    (
                        existingIdx !== null
                            ? this.teamPlayers[
                                existingIdx
                            ].nick
                            : ""
                    );

                /* the custom skin (flag 4) is the skin URL; the skin of flag 16 is the sender's agar.io
                 * skin id from the game protocol (Delta reads it as skinID, not as a URL: RootSocket
                 * opcode 16), so it counts only when it is itself a URL (Delta's test: http(s) or //).
                 * As a URL "%doge" became https://%doge in the nick's skin entry, which loads nothing
                 * and took the place of the teammate's real agar.io skin (its cells drew no skin). A
                 * value that is no loadable URL (_lmTeamSkinUrl: malformed, cut, data:) is dropped;
                 * the teammate keeps the last good one. */
                var activeSkin =
                    this._lmTeamSkinUrl(customSkin) ||
                    (pSkin && /^(https?:)?\/\//i.test(pSkin) ? this._lmTeamSkinUrl(pSkin) : '') ||
                    (
                        existingIdx !== null
                            ? this.teamPlayers[
                                existingIdx
                            ].skinURL
                            : ""
                    );

                /* that flag-16 agar.io skin id itself (not a URL; the relay text is at most 255 units)
                 * is kept as the teammate's game skin: the teamboard shows it through the cells' own
                 * skin resolver (customSkinKey) when the teammate has no Legend Mod skin */
                var gameSkinId =
                    pSkin && !/^(https?:)?\/\//i.test(pSkin) && pSkin.length <= 255
                        ? pSkin
                        : "";

                var activeColor =
                    customColor ||
                    pColor ||
                    "#000000";

                if (activeSkin) {
                    if (activeNick) {
                        this.cacheCustomSkin(
                            activeNick,
                            activeColor,
                            activeSkin
                        );
                    }

                    if (existingIdx !== null) {
                        this.teamPlayers[
                            existingIdx
                        ].skinURL =
                            activeSkin;

                        if (
                            !activeNick &&
                            this.teamPlayers[
                                existingIdx
                            ].nick
                        ) {
                            this.cacheCustomSkin(
                                this.teamPlayers[
                                    existingIdx
                                ].nick,
                                activeColor,
                                activeSkin
                            );
                        }
                    }
                }

                if (existingIdx !== null) {
                    if (nick !== undefined) {
                        this.teamPlayers[
                            existingIdx
                        ].nick = nick;
                    }

                    if (activeSkin) {
                        this.teamPlayers[
                            existingIdx
                        ].skinURL =
                            activeSkin;
                    }

                    /* a record with flag 16 sets the game skin (a URL there clears it) */
                    if (pSkin !== undefined) {
                        this.teamPlayers[
                            existingIdx
                        ]._lmGameSkin = gameSkinId;
                    }

                    if (
                        posX !== undefined &&
                        posY !== undefined
                    ) {
                        this.teamPlayers[
                            existingIdx
                        ].setPosition(posX, posY);
                    }

                    if (mass !== undefined) {
                        this.teamPlayers[
                            existingIdx
                        ].mass = mass;
                    }

                    if (isAlive !== undefined) {
                        var lifePeer = this.teamPlayers[existingIdx];
                        lifePeer.alive = isAlive;
                        if (!isAlive) {
                            // A world-state clear is not a departure from team chat.
                            lifePeer.mass = 0;
                            lifePeer.positionInitialized = false;
                            lifePeer.lbgpi = -1;
                            lifePeer.quadrant = -1;
                            lifePeer._lmQAsk = 0;
                            /* #235 ORI-R235-06: a break in its orientation records (updatevnr: a later quadrant
                             * starts a new run of samples, even when it comes before the next team tick) */
                            lifePeer._lmQBrk = (lifePeer._lmQBrk || 0) + 1;
                            /* his Multibox players' minimap entries and (#255) his team list total from blocks before
                             * the death go; a block sent before it that comes later revives nothing (_lmTeamSnapDrop) */
                            this._lmTeamSnapDrop(lifePeer, Date.now());
                        }
                    }

                    /* Colours were parsed but never stored, so minimap dots used a leftover fillStyle. */
                    if (pColor || customColor) {
                        this.teamPlayers[
                            existingIdx
                        ].setColor(pColor || customColor, customColor);
                        /* #255 R23: his players' minimap entries take his new colour at once */
                        var colUnits16 = this._lmTeamUnits;
                        if (colUnits16) for (var cu16 = 0; cu16 < colUnits16.length; cu16++) {
                            if (colUnits16[cu16]._lmTeamOwner === playerID) colUnits16[cu16].setColor(this.teamPlayers[existingIdx].color, this.teamPlayers[existingIdx].customColor);
                        }
                    }

                    /* updateTeamPlayers() kills entries older than 2 s; mark this one fresh. #235 ORI-R235-03: not
                     * for a record with a quadrant and no life or position (a teammate's 43: its answer or its
                     * request, the relay's rich 16 of it): orientation, not life. Its requests came every second
                     * for 8 s and kept a teammate whose positions had stopped (no death record) alive with its old
                     * place and mass on the teamboard, minimap and Team Target; its entry (chat) stays */
                    /* #255 R21: nor for a record of his nick, skin or colour alone: membership and metadata, not his place
                     * or mass (a teammate whose positions stopped kept his old row while such records came) */
                    if (isAlive !== undefined || posX !== undefined || mass !== undefined) {
                        this.teamPlayers[
                            existingIdx
                        ].updateTime = Date.now();
                    }

                    /* Same target tracking as opcode 30: without it a target that only
                     * arrives through PPv7 kept its first position and status. #228 TT-R06: with targeting
                     * off too, and an alive-only record (a respawn with no position yet) as well as a death */
                    if (this.targetID && playerID === this.targetID && (isAlive !== undefined || posX !== undefined)) {
                        /* #228: the one owner of the target's state (app-targeting.js) */
                        this._lmTargetFeed(this.teamPlayers[existingIdx]);
                    } else if (this.targetID && playerID === this.targetID && (nick !== undefined || activeSkin || pSkin !== undefined || pColor || customColor) &&
                        typeof this._lmTargetMeta === 'function') {
                        /* #257 TT-R14: his nick, skin or colour alone: the box follows (no life or place changed) */
                        this._lmTargetMeta(this.teamPlayers[existingIdx]);
                    }

                    /*
                     * PPv7 flag 8 carries the sender's map-orientation
                     * fingerprint (bgpi) for Legend Mod.
                     *
                     * Keep .quadrant for compatibility with anything
                     * external that may inspect it, but lbgpi is the value
                     * consumed by updatevnr().
                     */
                    if (quadrant !== undefined) {
                        this.teamPlayers[
                            existingIdx
                        ].quadrant =
                            quadrant;

                        var orientationPeer = this.teamPlayers[existingIdx];
                        var priorQ = orientationPeer.lbgpi;
                        orientationPeer.lbgpi = quadrant >= 0 && quadrant <= 3 ? quadrant : -1;
                        /* #213 ORI-R06: one more record that carries a quadrant (updatevnr counts these, not
                         * position packets). A changed quadrant starts the budget of our refresh to this teammate
                         * again (sendPlayerPosition); its own refresh of an unchanged one does not */
                        orientationPeer._lmQSeq = (orientationPeer._lmQSeq || 0) + 1;
                        /* #235 ORI-R235-09 (review 7715998943): when this record arrived. updatevnr dates a sample by it,
                         * not by the team tick that reads it (a delayed tick made an old record a fresh sample) */
                        orientationPeer._lmQAt = Date.now();
                        if (orientationPeer.lbgpi !== priorQ) {
                            orientationPeer._lmQAsk = 0;
                            /* #235 ORI-R235-06 (review 7701313413): a changed or invalid quadrant breaks its run of
                             * samples at once (_lmQBrk, updatevnr), not only when a team tick sees it: Q2, then -1
                             * (or Q1, or a death), then Q2 again before the next tick was one uninterrupted run and
                             * the sample from before the break corroborated the one after. A repeated identical
                             * quadrant and a position-only record break nothing */
                            orientationPeer._lmQBrk = (orientationPeer._lmQBrk || 0) + 1;
                        }
                        /* #235 ORI-N01: no quadrant in a record that is no death (a pending teammate's 43 255,
                         * _lmOriAsk; the relay's world clear carries the death flag): it asks for ours, which
                         * sendPlayerPosition sends again with or without its life (_lmQNeeds) */
                        if (orientationPeer.lbgpi < 0 && isAlive !== false) orientationPeer._lmQReqAt = Date.now();
                        var orientationUnits = this._lmTeamUnits;
                        if (orientationUnits) for (var oi = 0; oi < orientationUnits.length; oi++) {
                            if (orientationUnits[oi]._lmTeamOwner === playerID) orientationUnits[oi].lbgpi = orientationPeer.lbgpi;
                        }
                    }
                } else if (activeNick) {
                    var skinName =
                        ":party" ===
                            this.gameMode
                            ? activeNick +
                            activeColor
                            : activeNick;

                    /** @type {LmTeamMate} */
                    var map: LmTeamMate =
                        new (minimapCell as unknown as new (envId: string | number, cb: string, i: string, s: string) => minimapCell)(
                            playerID,
                            activeNick,
                            skinName,
                            activeSkin || ""
                        );

                    if (
                        posX !== undefined &&
                        posY !== undefined
                    ) {
                        map.setPosition(posX, posY);
                    }

                    if (mass !== undefined) {
                        map.mass = mass;
                    }

                    if (isAlive !== undefined) {
                        map.alive = isAlive;
                        /* #257 TT-R30: a first record that reports a death keeps no place or mass of that life, as for a
                         * known teammate above (a later alive-only record waits for a position of its own) */
                        if (!isAlive) {
                            map.mass = 0;
                            map.positionInitialized = false;
                        }
                    }

                    map.setColor(pColor || customColor, customColor);

                    if (gameSkinId) map._lmGameSkin = gameSkinId;

                    map.updateTime = Date.now();

                    /*
                     * New teammate: initialise orientation immediately.
                     *
                     * Do NOT transform map.x/map.y here.  These coordinates
                     * are the reference coordinates sent by the teammate.
                     * updatevnr() rotates OUR local Agar.io world into that
                     * reference frame.
                     */
                    if (quadrant !== undefined) {
                        map.quadrant =
                            quadrant;

                        map.lbgpi = quadrant >= 0 && quadrant <= 3 ? quadrant : -1;
                        map._lmQSeq = 1;
                        map._lmQAt = map.updateTime;
                        /* #235 ORI-N01: a request for our quadrant, as above */
                        if (map.lbgpi < 0 && isAlive !== false) map._lmQReqAt = map.updateTime;
                    }

                    this.teamPlayers.push(
                        map
                    );
                }
            }

            if (dec.malformed) {
                console.warn(
                    "[Relay] Rejected malformed PPv7 packet"
                );
            }
        },
        /* ─── §4.15 Delta Protocol ─── */
        requestQuadrant(targetPlayerID) {
            var ws = window.ogarioWS || (this.isSocketOpen() ? this.socket : null);
            if (ws && ws.readyState === 1 && this.playerID) {
                var buffer = new ArrayBuffer(3);
                var view = new DataView(buffer);
                view.setUint8(0, 41);
                view.setUint16(1, targetPlayerID & 0xFFFF, true);
                ws.send(buffer);
            }
        },
        readQuadrantRequest(view) {
            if (view.byteLength < 3) return;
            var requesterID = view.getUint16(1, true);
            /* the minimap (which refreshes currentSector) is skipped while the tab is hidden */
            if (document.hidden && typeof this.calculateMapSector === 'function') {
                /* the player you control (as the team position, lmMyPosition), not playerX/Y: the
                 * camera, between the players with "View on middle of the players" */
                var _lmQp = (typeof lmPlayerPoint === 'function' && lmPlayerPoint(false, false, { x: 0, y: 0, mass: 0 })) || { x: ogario.playerX, y: ogario.playerY };
                this.currentSector = this.calculateMapSector(_lmQp.x, _lmQp.y, true);
            }
            var myQuadrantStr = this.currentSector || '';
            var quadChar = myQuadrantStr.charCodeAt(0) || 65;
            var quadNum = parseInt(myQuadrantStr.slice(1)) || 1;
            var quadrantCode = ((quadChar - 65) * 5 + (quadNum - 1)) & 0xFF;

            var ws = window.ogarioWS || (this.isSocketOpen() ? this.socket : null);
            if (ws && ws.readyState === 1 && this.playerID) {
                var buffer = new ArrayBuffer(6);
                var respView = new DataView(buffer);
                respView.setUint8(0, 42);
                respView.setUint16(1, this.playerID & 0xFFFF, true);
                respView.setUint16(3, requesterID, true);
                respView.setUint8(5, quadrantCode);
                ws.send(buffer);
            }
        },
        readQuadrantResponse(view) {
            if (view.byteLength < 6) return;
            var senderID = view.getUint16(1, true);
            var quadrantCode = view.getUint8(5);
            var qRow = String.fromCharCode(65 + Math.floor(quadrantCode / 5));
            var qCol = (quadrantCode % 5) + 1;
            var sectorStr = qRow + qCol;
            var idx = this.checkPlayerID(senderID);
            if (idx !== null && this.teamPlayers[idx]) {
                this.teamPlayers[idx].quadrant = sectorStr;
            }
        },
        /* Team wave counters for Copy debug info (no IDs or positions in them) */
        lmWaveStats() {
            return this._lmWaveStats || (this._lmWaveStats = {
                received: 0, shown: 0, rendered: 0, expired: 0, ownEcho: 0, duplicate: 0,
                noMap: 0, malformed: 0, sent: 0, notSent: 0, route: ''
            });
        },
        /* Offset from our world coordinates to the ones a wave carries: the map centre is 0, as
         * Delta sends them (it centres every map on its border: the stage coordinates of
         * Stage.mouseWorldX) and as opcode 30 does on agar.io and private servers (map offset).
         * The Expanding Land border is centred on 0, but there the map offset is half the map
         * size (a corner origin for the minimap): waves landed half a map away from Delta's, and
         * moved when the map grew between sending and drawing. */
        lmWaveOffsetX() {
            if (LM.isLegendWorld) {
                var mx = (LM.mapMinX + LM.mapMaxX) / 2;
                return Number.isFinite(mx) ? -mx : 0;
            }
            return ogario.mapOffsetX || 0;
        },
        lmWaveOffsetY() {
            if (LM.isLegendWorld) {
                var my = (LM.mapMinY + LM.mapMaxY) / 2;
                return Number.isFinite(my) ? -my : 0;
            }
            return ogario.mapOffsetY || 0;
        },
        /* World units per unit of our centred coordinates (axis 0 = x, 1 = y). Every agar.io
         * connection has its own map scale (full borders 14073..14211 wide), so the same spot is
         * up to 35 units apart in two teammates' centred coordinates. Team positions (opcode 30)
         * and waves (opcode 45) go out in world units, the full map 14142.1 wide as Delta sends
         * them, and come back divided by our own scale. 1 on private servers, on Expanding Land
         * and before the full border (LM._lmBorderKX/KY, see _lmApplyFullBorder). */
        lmTeamScale(axis) {
            var k = axis ? LM._lmBorderKY : LM._lmBorderKX;
            return !LM.isLegendWorld && typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1;
        },
        /* An opcode 30 position in world units, as integers whose sum is even: x is rounded to
         * the nearer of its two neighbours that gives that (less than 1 unit off, the old code
         * truncated up to 1). Older builds send this connection's own units with no such rule,
         * so the receiver can tell them apart (lmTeamWorldIn) without a change of the packet.
         * The position is where you are (lmMyPosition, the player you control), as getPlayerX()
         * plus mapOffsetX: teammates put you there on their minimap, not at your camera.
         * Returns that position (its mass goes into the same packet) and #255 R01 its player's slot (slot: 1 the
         * main player, a unit's slot, 0 none), which _lmTeamUnitsOut leaves out of the block by that identity. */
        /* the player our team positions report (lmMyPosition: the player you control; a new object): when that one has no
         * mass (a dead focused unit stays selected with auto-switch off) a living player of ours, without changing the
         * focus; else as lmMyPosition gave it. The one choice of every team position sender: the relay (lmTeamWorldOut),
         * AgarTool and Agarbot.ovh (#255 R33: those two called us dead while P1 and the focused P2 were dead and P3 lived) */
        _lmTeamLivePoint() {
            /* sent only while connected: window.legendmod exists (lmMyPosition is null only without it) */
            var me = /** @type {LmPlayerPoint} */ ((lmMyPosition()) as LmPlayerPoint);
            if (!me) return me;
            if (typeof me.slot !== 'number') me.slot = 0;
            // A dead focused unit can remain selected when auto-switch is disabled.
            // Relay position still represents a surviving unit, without changing focus.
            if (!(me.mass > 0) && typeof lmMbUnits === 'function') {
                var living = lmMbUnits(this._lmTeamUnitList || (this._lmTeamUnitList = []));
                for (var li = 0; li < living.length; li++) {
                    var unit = living[li];
                    if (unit && lmMbAlive(unit) && unit.playerCellIDs && unit.playerCellIDs.length &&
                        unit.playerMass > 0 && Number.isFinite(unit.playerX) && Number.isFinite(unit.playerY) &&
                        (typeof unit.transformReady !== 'function' || unit.transformReady())) {
                        me = { x: unit.playerX, y: unit.playerY, mass: unit.playerMass, slot: typeof lmMbSlotOf === 'function' ? lmMbSlotOf(unit) : 0 };
                        break;
                    }
                }
            }
            return me;
        },
        lmTeamWorldOut(view) {
            var me = this._lmTeamLivePoint();
            var w = this.lmTeamWorldXY(me.x, me.y, this._lmTeamXY || (this._lmTeamXY = [0, 0]));
            view.setInt32(5, w[0], true);
            view.setInt32(9, w[1], true);
            return me;
        },
        /* A point of lmMyPosition's frame in world units, as lmTeamWorldOut sends it (integers whose
         * sum is even), into out: [x, y]. Also for our other players (_lmTeamUnitsOut). */
        lmTeamWorldXY(px, py, out) {
            var wx = (px + ogario.mapOffsetX) * this.lmTeamScale(0);
            var x = Math.round(wx), y = Math.round((py + ogario.mapOffsetY) * this.lmTeamScale(1));
            if ((x + y) & 1) x += wx >= x ? 1 : -1;
            out[0] = x;
            out[1] = y;
            return out;
        },
        /* Does this teammate send world units? One odd sum marks an older build for good (its
         * positions stay as they always were); 6 even sums in a row from different positions
         * mark a world-unit sender (an older build gets there by chance once in 64, and only
         * until its next odd sum). Stored on the teammate: -1 older build, 1..6 even so far. */
        lmTeamWorldIn(tm, x, y) {
            if ((x + y) & 1) tm._lmTeamWorld = -1;
            else if (tm._lmTeamWorld !== -1 && (x !== tm._lmTeamWX || y !== tm._lmTeamWY)) {
                tm._lmTeamWX = x;
                tm._lmTeamWY = y;
                /* undefined (nothing counted yet) compares false, as meant */
                if (!(/** @type {number} */ ((tm._lmTeamWorld) as number) >= 6)) tm._lmTeamWorld = (tm._lmTeamWorld || 0) + 1;
            }
            return /** @type {number} */ ((tm._lmTeamWorld) as number) >= 6;
        },
        /* Own echo or a second delivery of the same wave (8 recent ones of each, no allocation).
         * Our echo is a wave we sent in the last 5 s, same type and point, with our ID in it
         * (both fields, or the 32-bit ID of the old ogario layout). The ID alone is not enough:
         * Delta's playerID is the ID of a tab and its userID the ID of its connection, and a
         * remote playerID equal to ours dropped that player's waves. */
        lmWaveSeen(userID, playerID, type, x, y, now, route, waveRoomSeq, waveRelayGen) {
            var rRoute: LmWaveRouteName = route || 'primary';
            var rGen = waveRelayGen || 0, rRoom = waveRoomSeq || 0;
            var st = this.lmWaveStats(), i, r;
            var sent = this._lmWaveSent || [];
            for (i = 0; i < sent.length; i++) {
                r = sent[i];
                if ((r.route || 'primary') === rRoute && (r.gen || 0) === rGen && (r.room || 0) === rRoom &&
                    now - r.t < 5000 && r.type === type && r.x === x && r.y === y && userID === r.lo && (playerID === r.lo || playerID === r.hi)) {
                    st.ownEcho++;
                    return true;
                }
            }
            /* the same packet again within 1 s (on the same transport route, relay generation and room) */
            var seen = this._lmWaveRecv || (this._lmWaveRecv = []);
            for (i = 0; i < seen.length; i++) {
                r = seen[i];
                if ((r.route || 'primary') === rRoute && (r.gen || 0) === rGen && (r.room || 0) === rRoom &&
                    now - r.t < 1000 && r.u === userID && r.p === playerID && r.type === type && r.x === x && r.y === y) {
                    st.duplicate++;
                    return true;
                }
            }
            if (seen.length < 8) seen.push({ u: 0, p: 0, type: 0, x: 0, y: 0, t: 0, route: 'primary', gen: 0, room: 0 });
            r = seen[(this._lmWaveRecvN = ((this._lmWaveRecvN || 0) + 1) % seen.length)];
            r.u = userID; r.p = playerID; r.type = type; r.x = x; r.y = y; r.t = now; r.route = rRoute; r.gen = rGen; r.room = rRoom;
            return false;
        },
        /* Colour of the sender: its teammate entry by playerID (Delta tab, or our 16-bit ID), the
         * 32-bit ID of the old layout, or the one teammate with these low 16 bits. */
        lmWaveSenderIndex(playerID, id32) {
            var idx = this.checkPlayerID(playerID);
            if (idx === null) idx = this.checkPlayerID(id32);
            if (idx !== null || !playerID) return idx;
            for (var i = 0, found = null; i < this.teamPlayers.length; i++) {
                var id = this.teamPlayers[i] && this.teamPlayers[i].id;
                if (typeof id === 'number' && (id & 0xFFFF) === playerID) {
                    if (found !== null) return null;
                    found = i;
                }
            }
            return found;
        },
        readWavePing(view, route, altColorPid, altExtrasOnly, waveRoomSeq, waveRelayGen) {
            /* Delta's wave (opcode 45). window.LM is only a UI stub and had no addWave, so
             * received waves were never drawn. Our own echo is skipped: sendTeamWave already
             * drew it. */
            var st = this.lmWaveStats();
            st.received++;
            window._lmWavesReceived = (window._lmWavesReceived || 0) + 1;
            if (!view || view.byteLength < 14) {
                st.malformed++;
                return;
            }
            var userID = view.getUint16(1, true);
            var playerID = view.getUint16(3, true);
            var type = view.getUint8(5);
            if (type < 4 || type > 11 || (type >= 9 && (route !== 'agile' || !this.lmPingLabel(type) || view.byteLength !== 14))) {
                st.malformed++;
                return;
            }
            var wx = view.getInt32(6, true);
            var wy = view.getInt32(10, true);
            var lm = window.legendmod;
            if (!lm || !lm.sendWaves || !Array.isArray(lm.Waves)) return;
            /* a point of the teammates' live arena: never drawn into the Practice arena or a replay (as
             * sendWavePing sends none from Practice); it showed there, with its label on the minimap */
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay') return;
            if (this.lmWaveSeen(userID, playerID, type, wx, wy, Date.now(), route, waveRoomSeq, waveRelayGen)) return;
            /* no border yet on this server (connecting, or just switched): the offset is not
             * known and the wave can still be one from the room we left */
            if (!LM.mapOffsetFixed) {
                st.noMap++;
                return;
            }
            /** @type {string | null} */
            var color: string | null = '#00e6ff';
            var idx: number | null = null;
            if (route === 'agile' && altExtrasOnly) {
                /* AG-R02: in extras-only mode while Delta is open, match ONLY by verified Delta alias,
                 * never by raw colliding Rust playerID against Delta teamPlayers. */
                if (altColorPid && altColorPid > 0) idx = this.lmWaveSenderIndex(altColorPid, altColorPid);
            } else {
                var lookupPid = route === 'agile' && altColorPid && altColorPid > 0 ? altColorPid : playerID;
                var lookup32 = route === 'agile' && altColorPid && altColorPid > 0 ? altColorPid : view.getUint32(1, true);
                idx = this.lmWaveSenderIndex(lookupPid, lookup32);
            }
            if (idx !== null && this.teamPlayers[idx] && this.teamPlayers[idx].color) color = this.teamPlayers[idx].color;
            color = this.lmPingColor(type, color);
            /* world units (Delta and this build, lmTeamScale), except from a teammate whose
             * positions show an older build (lmTeamWorldIn): its waves are in its own units */
            var old = idx !== null && this.teamPlayers[idx] && this.teamPlayers[idx]._lmTeamWorld === -1;
            var x = (old ? wx : wx / this.lmTeamScale(0)) - this.lmWaveOffsetX();
            var y = (old ? wy : wy / this.lmTeamScale(1)) - this.lmWaveOffsetY();
            if (lm.Waves.length > 30) lm.Waves.splice(0, lm.Waves.length - 30);
            lm.sendWaves(x, y, color, 1000, 'wave:' + (route === 'agile' ? 'a:' : '') + playerID, false);
            /* counted once when drawn and once when it expires (drawWaves) */
            lm.Waves[lm.Waves.length - 1]._lmTeam = 1;
            st.shown++;
            /* typed pings (5..11): also a short-lived label and minimap marker */
            if (this.lmPingLabel(type)) {
                this.addLmPing(x, y, type, color);
                if (window._lmMobileBrowserFeedback) window._lmMobileBrowserFeedback('tactical', type);
                /* the teammate command ping (teammatePingSound, off by default), from the ping's side of
                 * the screen (directionalTeamAlerts); one per sender within 400 ms, in the existing voice limits */
                if (defaultmapsettings.teammatePingSound && typeof this._lmPlayAudioCue === 'function') {
                    this._lmPlayAudioCue('ping', x, y, { channel: 'commands', family: 'ping', priority: 65, cooldownMs: 400, dedupKey: 'ping:w' + (route === 'agile' ? 'a' : '') + playerID, teamAlert: true });
                }
            }
        },
        /* Typed team pings: fixed labels and tactical colors chosen by type (network text is never shown) */
        lmPingLabel(type) {
            switch (type) {
                case 5: return lmT('game1.ping.help');
                case 6: return lmT('game1.ping.danger');
                case 7: return lmT('game1.ping.goHere');
                case 8: return lmT('game1.ping.virusHere');
                case 9: return lmT('game2.ctxAttack');
                case 10: return lmT('game2.ctxFight');
                case 11: return lmT('game2.ctxRun');
            }
            return null;
        },
        lmPingColor(type, fallback) {
            switch (type) {
                case 9: return '#ff4d4f';
                case 10: return '#ff9800';
                case 11: return '#ffd54f';
            }
            return typeof fallback === 'string' && /^#[0-9a-fA-F]{6}$/.test(fallback) ? fallback : '#00e6ff';
        },
        /* own: a ping we placed (our frame: it turns with the map, _retranslateAllOnFlip); a teammate's
         * stays in the team's frame, as its position (application.teamPlayers) */
        addLmPing(x, y, type, color, own) {
            var lm = window.legendmod;
            var label = this.lmPingLabel(type);
            if (!lm || !label || !Number.isFinite(x) || !Number.isFinite(y)) return;
            if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) color = '#00e6ff';
            var list = lm._lmPings || (lm._lmPings = []);
            list.push({ x: x, y: y, type: type, label: label, color: color, time: Date.now(), own: own === true });
            if (list.length > 20) list.splice(0, list.length - 20);
        },
        /* The world point a ping or wave marks: the cursor, moved in along its direction from the
         * screen centre when it lies off the screen. The phone joystick aims with a far synthetic
         * mouse (thumb offset times its sensitivity), thousands of units off screen and often
         * outside the map; a mouse on the screen is never moved. */
        lmMarkerPoint() {
            var lm = window.legendmod, x = lm.cursorX, y = lm.cursorY, dr = window.drawRender;
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            var s = lm.viewScale, hw = lm.canvasWidth * 0.5, hh = lm.canvasHeight * 0.5;
            if (!(Math.abs(s) > 0.000001) || !(hw > 0) || !(hh > 0) || !dr || !Number.isFinite(dr.camX) || !Number.isFinite(dr.camY)) return [x, y];
            var dx = (x - dr.camX) * s, dy = (y - dr.camY) * s, k = Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
            if (!(k > 1)) return [x, y];
            k /= 0.9;
            return [dr.camX + dx / k / s, dr.camY + dy / k / s];
        },
        /* hk-ping* & context tactical menu (9..11): wave + label at cursor or captured world point, sent as opcode 45 */
        sendTeamPing(type, worldX, worldY) {
            var lm = window.legendmod;
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay') return;
            if (!lm || !lm.sendWaves || !Array.isArray(lm.Waves) || !this.lmPingLabel(type)) return;
            var explicit = worldX !== undefined || worldY !== undefined;
            var at = explicit
                ? (typeof worldX === 'number' && typeof worldY === 'number' && Number.isFinite(worldX) && Number.isFinite(worldY)
                    ? [worldX, worldY] : null)
                : this.lmMarkerPoint();
            if (!at) return;
            var now = Date.now();
            if (this._lmLastPing && now - this._lmLastPing < 500) return;
            var x = at[0], y = at[1];
            this._lmLastPing = now;
            var baseColor = (typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.color) || defaultSettings.splitRangeColor;
            var color = this.lmPingColor(type, baseColor);
            if (lm.Waves.length > 30) lm.Waves.splice(0, lm.Waves.length - 30);
            lm.sendWaves(x, y, color, 1000, 'wave:self', false);
            this.addLmPing(x, y, type, color, true);
            try {
                this.sendWavePing(x + this.lmWaveOffsetX(), y + this.lmWaveOffsetY(), type);
            } catch (e) { }
        },
        drawLmPingsMiniMap(ctx, offX, offY, scale) {
            var list = LM._lmPings || [], now = Date.now(); /* (drawn only while there are pings) */
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 10px sans-serif';
            for (var i = 0; i < list.length; i++) {
                var p = list[i], age = now - p.time;
                if (age > 4000 || age < 0) continue;
                var px = (p.x + offX) * scale, py = (p.y + offY) * scale;
                ctx.globalAlpha = age < 3000 ? 1 : (4000 - age) / 1000;
                ctx.strokeStyle = p.color;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(px, py, 4 + (age % 1000) / 200, 0, this.pi2, false);
                ctx.stroke();
                ctx.fillStyle = p.color;
                ctx.fillText(p.label.charAt(0), px, py - 11);
            }
            ctx.restore();
        },
        /* hk-wave: show a wave at the cursor or captured world point and send it to teammates via Agile */
        sendTeamWave(worldX, worldY) {
            var lm = window.legendmod;
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay') return;
            if (!lm || !lm.sendWaves || !Array.isArray(lm.Waves)) return;
            var explicit = worldX !== undefined || worldY !== undefined;
            var at = explicit
                ? (typeof worldX === 'number' && typeof worldY === 'number' && Number.isFinite(worldX) && Number.isFinite(worldY)
                    ? [worldX, worldY] : null)
                : this.lmMarkerPoint();
            if (!at) return;
            var now = Date.now();
            if (this._lmLastWave && now - this._lmLastWave < 300) return;
            this._lmLastWave = now;
            var x = at[0], y = at[1];
            lm.sendWaves(x, y, defaultSettings.splitRangeColor || '#00e6ff', 1000, 'wave:self', false);
            try {
                this.sendWavePing(x + this.lmWaveOffsetX(), y + this.lmWaveOffsetY(), 4);
            } catch (e) { }
        },
        /* An open way to the team relay. The relay wrapper (standby-server) always says it is open
         * and queues what it cannot send yet, so a wave sent while its socket reconnects arrived
         * seconds later: it is open only when one of its sockets is. Otherwise our own socket, but
         * not in private mode, where that socket is not the relay that gave us our ID. */
        lmWaveRoute() {
            var r = window.ogarioWS, st = this.lmWaveStats();
            if (r && this._lmRelayOpen(r)) {
                st.route = 'relay';
                return r;
            }
            if (this.socket && this.socket !== r && this.isSocketOpen()) {
                st.route = 'socket';
                return this.socket;
            }
            st.route = 'none';
            return null;
        },
        sendWavePing(wx, wy, type) {
            var st = this.lmWaveStats();
            var t = type || 0;
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            /* a practice arena position is not on any server: teammates must not see it */
            if (_lmSess === 'practice' || _lmSess === 'replay' || (window.LMPractice && window.LMPractice.on)) {
                st.notSent++;
                return false;
            }
            if (t < 4 || t > 11 || (t >= 9 && !this.lmPingLabel(t))) {
                st.notSent++;
                return false;
            }
            if (!Number.isFinite(wx) || !Number.isFinite(wy)) {
                st.notSent++;
                return false;
            }
            var sx = Math.round(wx * this.lmTeamScale(0));
            var sy = Math.round(wy * this.lmTeamScale(1));
            if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx < -2147483648 || sx > 2147483647 || sy < -2147483648 || sy > 2147483647) {
                st.notSent++;
                return false;
            }
            var r = window.ogarioWS;
            var ws = this.lmWaveRoute();
            /* AG-01: ALL outgoing opcode 45 waves (4..11) travel exclusively on Agile */
            if (!ws || !r || ws !== r || typeof r.sendWaveNow !== 'function') {
                st.notSent++;
                return false;
            }
            var lo = (this.playerID || 0) & 0xFFFF;
            var buffer = new ArrayBuffer(14);
            var view = new DataView(buffer);
            view.setUint8(0, 45);
            view.setUint16(1, lo, true);
            view.setUint16(3, lo, true);
            view.setUint8(5, t);
            /* wx, wy: our centred coordinates, sent in world units (lmTeamScale) */
            view.setInt32(6, sx, true);
            view.setInt32(10, sy, true);
            var receipt: LmWaveSubmission | null = r.sendWaveNow(buffer);
            if (!receipt) {
                st.notSent++;
                return false;
            }
            st.sent++;
            st.route = receipt.route;
            /* remembered to know its echo (lmWaveSeen), with the actual route & wire ID */
            var sent = this._lmWaveSent || (this._lmWaveSent = []);
            if (sent.length < 8) sent.push({ lo: 0, hi: 0, type: 0, x: 0, y: 0, t: 0, route: 'primary', gen: 0, room: 0 });
            var rec = sent[(this._lmWaveSentN = ((this._lmWaveSentN || 0) + 1) % sent.length)];
            rec.lo = receipt.senderID & 0xFFFF;
            rec.hi = (receipt.senderID >>> 16) & 0xFFFF;
            rec.type = view.getUint8(5);
            rec.x = view.getInt32(6, true);
            rec.y = view.getInt32(10, true);
            rec.t = Date.now();
            rec.route = receipt.route;
            rec.gen = receipt.relayGen || 0;
            rec.room = receipt.roomSeq || 0;
            return true;
        },
        /* ─── §4.16 Player State Sync ─── */
        sendPlayerState(state) {
            /* Practice arena (LMexpress/modules/practice.js) and a replay (its recorded life): their spawns and
             * deaths are not the team's business (a replay's spawn marked us alive for teammates) */
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if ((window.LMPractice && window.LMPractice.on) || _lmSess === 'practice' || _lmSess === 'replay') return;
            this._lmSentBgpi = -1;
            this._lmMetaSentKey = null;
            if (state !== 1) this._lmTeamUnitsSent = this._lmTeamUnitsSent2 = false;
            if (this.isSocketOpen()) {
                var view = this.createView(1);
                view.setUint8(0, state);
                this.sendBuffer(view);
            }
        },
        sendPlayerSpawn(newTeamLife?: boolean) {
            this._lmMetaSentKey = null;
            // A new relay socket or the first living secondary unit needs its own
            // team spawn. P1 respawning while another unit lives does not.
            if (!newTeamLife && typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') return;
            this.sendPlayerState(1);
        },
        sendPlayerDeath() {
            if (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') return;
            this.sendPlayerState(2);
        },
        sendPlayerJoin() {
            // Joining/spectating with P1 must not mark living Multibox units dead.
            if (typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') return;
            this.sendPlayerState(3);
        },
        sendPlayerData(offset, name, str) {
            /* the relay socket's sent-state record (_lmRelaySent): the same value is not sent again, unless
             * the relay may still hold an older one (forget): then even an empty one goes out, once */
            var sent = this._lmRelaySent();
            if (!sent.needs(name, str)) return;
            if (this.isSocketOpen()) {
                this.sendBuffer(this.strToBuff(offset, str));
                sent.mark(name, str);
            }
        },
        sendPlayerNick() {
            var prevNick = this.lastSentNick;
            this.sendPlayerData(10, 'lastSentNick', ogarcopythelb.nick);
            var nickChanged = this.lastSentNick !== prevNick;
            if (typeof this._lmApplySpfxBindings === 'function') this._lmApplySpfxBindings();
            if (nickChanged && this._lmLocalSpfx) {
                this.syncSpecialEffect(true);
            }
        },
        sendPlayerClanTag() {
            this.sendPlayerData(11, 'lastSentClanTag', ogarcopythelb.clanTag);
        },
        sendPlayerSkinURL() {
            this.sendPlayerData(12, 'lastSentSkinURL', ogarcopythelb.skinURL);
            if (typeof this._lmSendTeamExtras === 'function') this._lmSendTeamExtras();
        },
        sendPlayerCustomColorn() {
            this.sendPlayerData(13, 'lastSentCustomColor', ogarcopythelb.color);
        },
        sendPlayerColor() {
            if (this.isSocketOpen() && ogario.playerColor) {
                this.sendBuffer(this.strToBuff(14, ogario.playerColor));
            }
        },
        sendPartyToken() {
            this.setParty();
            this.sendPlayerData(15, 'lastSentPartyToken', this.partyToken);
        },
        sendServerToken() {
            var serverToken = this.serverToken;
            if (this.tokenNeedToBtoa) {
                /* btoa takes Latin-1 only and threw for other characters (sendPartyData stopped here):
                 * those go as UTF-8; a token btoa takes is sent exactly as before */
                try { serverToken = btoa(serverToken); } catch (eB) {
                    try { serverToken = btoa(unescape(encodeURIComponent(serverToken))); } catch (eU) { serverToken = ''; }
                }
            }
            this.sendPlayerData(16, 'lastSentServerToken', serverToken);
        },
        sendServerJoin() {
            this.sendServerToken();
            this.sendPlayerJoin();
        },
        sendServerRegion() {
            if (this.region) {
                var region = this.region.split('-');
                if (this.isSocketOpen()) {
                    this.sendBuffer(this.strToBuff(17, region[0]));
                }
            }
        },
        sendServerGameMode() {
            var gamemode = lmPpv7Codec.modeLabel(this.gameMode);
            if (this.isSocketOpen()) {
                this.sendBuffer(this.strToBuff(18, gamemode));
            }
        },
        sendServerData() {
            if (this.skipServerData) {
                this.skipServerData = false;
            } else {
                master.setRegionCopies($('#region').val(), ['app'], this);   /* master-client.js owns the region (STATE-8) */
                lmSetGameMode.copy($('#gamemode').val(), 'app', this);   /* world-state.js owns the mode (STATE-5) */
                this.sendServerRegion();
                this.sendServerGameMode();
            }
            /* the room (9) of the new server (_lmConnAfterSocket): only sendPartyData sent it, so the
             * relay kept the previous server's room until the next Play, Spectate or Join. Agile only:
             * Delta's socket gets the room at Play, Spectate or Join, as on 2026-11-23 (#230) */
            this._lmSentBgpi = -1;
            this._lmSentExtras = undefined;
            this._lmMetaSentKey = null;
            this.sendDeltaRoom(true);
            var nextSrv = String(this.serverToken || '');
            if (this._lmSpfxServerKey !== nextSrv) {
                this._lmSpfxServerKey = nextSrv;
                this._lmRemoteEffects = Object.create(null);
                this._lmSpfxLastSent = null;
                if (typeof this._lmApplySpfxBindings === 'function') this._lmApplySpfxBindings();
                if (this._lmLocalSpfx) this.syncSpecialEffect(true);
            }
        },
        /** @param {boolean} [agileOnly] to the Agile relay only, never to Delta's socket (the relay wrapper's sendAgileOnly) */
        sendDeltaRoom(agileOnly?: boolean) {
            var ws = window.ogarioWS || (this.isSocketOpen() ? this.socket : null);
            if (!ws || ws.readyState !== 1) return;
            var wrapper = window.ogarioWS;
            if (agileOnly && !(wrapper && ws === wrapper && typeof wrapper.sendAgileOnly === 'function')) return;
            var serverToken = (this.serverToken || ($("#server-token").val() as string) || '').substring(0, 255);
            var clanTag = (ogarcopythelb.clanTag || '').substring(0, 255);
            var region = (this.region || ($('#region').val() as string) || '').substring(0, 255);
            var gamemode = (this.gameMode || ($('#gamemode').val() as string) || '').substring(0, 255);
            var partyToken = (this.partyToken || '').substring(0, 255);

            var room = lmPpv7Codec.write9(serverToken, clanTag, region, gamemode, partyToken).buffer;
            if (agileOnly && wrapper && wrapper.sendAgileOnly) wrapper.sendAgileOnly(room);
            else ws.send(room);
        },
        sendPartyData() {
            this.sendPlayerClanTag();
            this.sendPlayerSkinURL();
            this.sendPlayerCustomColorn();
            this.sendPartyToken();
            this.sendServerToken();
            this.sendPlayerNick();
            this._lmSentBgpi = -1;
            this._lmSentExtras = undefined;
            this.sendDeltaRoom();
            if (this._lmLocalSpfx) this.syncSpecialEffect(false);
            //
            if (window._lmRecLive && window.RecordedArenasSpecifications[String(window.temporaryRecordedProtocol)]) {
                window.RecordedArenasSpecifications[String(window.temporaryRecordedProtocol)][3] = application.lastSentNick
            }
            //
        },
        _lmMetaSyncKey(nick?: string, skinURL?: string, customColor?: string, playerColor?: string): string {
            var n = nick !== undefined ? nick : String(ogarcopythelb.nick || "");
            var s = skinURL !== undefined ? skinURL : String(ogarcopythelb.skinURL || "");
            var c = customColor !== undefined ? customColor : String(ogarcopythelb.color || "");
            var p = playerColor !== undefined ? playerColor : String(ogario.play ? ogario.playerColor || "" : "");
            return String(this.playerID || 0) + '\0' + String(this._lmRelaySockGen || 0) + '\0' +
                String(this._lmSpawnGen || 0) + '\0' + n + '\0' + s + '\0' + c + '\0' + p;
        },
        /** @param {boolean} [onRequest] Delta's update request (opcode 1): to Delta's socket too. Otherwise (a spawn,
         * a metadata change) to the Agile relay only: Delta got its player info 20 only on its request on 2026-11-23 (#230) */
        /* record (#253 A1-03): an explicit identity to announce, the fake report of ui/leaderboard-skins.js
         * and its restore: its nick, skin and player colour go out as given, whatever P1's life, colour
         * and profile are (the report rewrote them for the call before); the relay gates stay */
        sendPlayerUpdate(onRequest?: boolean, record?: LmPlayerUpdateRecord) {
            if (window.LMPractice && window.LMPractice.on) return false; /* practice arena: nothing for the team relay */
            /* #270: a replay's recorded life (its spawn, a teammate's update request) is not ours to announce, as
             * sendPlayerState's spawn and death are not; an explicit record (the fake report and its restore) still goes */
            if (!record && typeof lmSessionType === 'function' && lmSessionType() === 'replay') return false;
            var sock = this.socket;
            var relayReady = !(typeof this._lmRelayOpen === 'function' && sock && (sock as { isFake?: boolean }).isFake === true && !this._lmRelayOpen(sock));
            // Keep the existing owner profile, even when only secondary units live.
            // Their actual cell colours belong to their own profiles, not to P1.
            var secondaryOnly = !ogario.play && typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit';
            if (
                !(
                    this.isSocketOpen() ||
                    window.ogarioWS
                ) ||
                !relayReady ||
                (!record && !secondaryOnly && (!ogario.play || !ogario.playerColor)) ||
                !this.playerID
            ) {
                return false;
            }

            var nick = record ? record.nick :
                String(
                    ogarcopythelb.nick || ""
                );

            var skinURL = record ? record.skinURL :
                String(
                    ogarcopythelb.skinURL || ""
                );

            var customColor =
                String(
                    ogarcopythelb.color || ""
                );

            var playerColor = record ? record.playerColor :
                String(
                    ogario.play ? ogario.playerColor || "" : ""
                );

            var sent = this.sendBuffer(lmPpv7Codec.write20(this.playerID, nick, skinURL, customColor, playerColor), !onRequest);
            if (sent && typeof this._lmMetaSyncKey === 'function') {
                this._lmMetaSentKey = this._lmMetaSyncKey(nick, skinURL, customColor, playerColor);
            }
            if (typeof this._lmSendTeamExtras === 'function') this._lmSendTeamExtras();
            return sent;
        },
        _lmSendTeamExtras() {
            if (window.LMPractice && window.LMPractice.on) return;
            /* #270: nor a replay's (its recorded life's skin and potion extras) */
            if (typeof lmSessionType === 'function' && lmSessionType() === 'replay') return;
            if (LM.isLegendWorld || !this.isSocketOpen() || !this.playerID) return;
            var rawSkin = typeof window.UserVanillaSkin === 'string' && window.UserVanillaSkin && window.UserVanillaSkin !== 'empty' ? window.UserVanillaSkin : '';
            var customIdMatch = rawSkin ? /\/live\/custom_skins\/(skin_custom_[A-Za-z0-9_-]+)\.png(?:[?#]|$)/i.exec(rawSkin) : null;
            var pSkin = customIdMatch ? customIdMatch[1]! : (rawSkin && rawSkin.indexOf('custom') < 0 ? rawSkin.slice(0, 255) : '');
            var lastSkinUnit = pSkin.charCodeAt(pSkin.length - 1);
            if (lastSkinUnit >= 0xD800 && lastSkinUnit <= 0xDBFF) pSkin = pSkin.slice(0, -1);
            /* REL-09 / REL-10: do not skip empty pSkin when previously sent (explicit clear on removal/custom-skin switch),
             * and never transmit unauthenticated client userId / accountId fields. */
            if (this._lmSentExtras === undefined && !pSkin) return;
            if (this._lmSentExtras === pSkin) return;
            this._lmSentExtras = pSkin;
            var view = this.createView(6 + pSkin.length * 2);
            view.setUint8(0, 44);
            view.setUint32(1, 0, true);
            view.setUint8(5, pSkin.length & 0xFF);
            for (var i = 0; i < pSkin.length; i++) {
                view.setUint16(6 + i * 2, pSkin.charCodeAt(i), true);
            }
            this.sendBuffer(view);
        },
        sendPlayerPosition() {
            /* a practice arena or replay position is not on any server: teammates must not see it (a replay's
             * recorded life went out as our live position, opcode 30, its colour and quadrant too; teammates
             * drop us after 3 s without one, as for Practice) */
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if ((window.LMPractice && window.LMPractice.on) || _lmSess === 'practice' || _lmSess === 'replay') return;
            var otherAlive = typeof lmDeathScope === 'function' ? lmDeathScope(0) === 'unit' : !!LM.playerCellsMulti.length;
            /* #235 ORI-N01: a pending client asks for the team frame, spectating too (no life needed); ORI-R235-01/04: a
             * spectating founder nobody joined asks on (it sends no position or quadrant below) */
            if (typeof this._lmOriAsk === 'function') this._lmOriAsk(!(ogario.play || otherAlive));
            if (this.isSocketOpen() && (ogario.play || otherAlive) && this.playerID) {
                var _isAltActive = !!(this.socket && (this.socket as { _lmAltFullMode?: boolean })._lmAltFullMode === true);
                if ((_isAltActive || !ogario.play) && (ogario.play ? !!ogario.playerColor : otherAlive) &&
                    typeof this.sendPlayerUpdate === 'function' &&
                    (!this._lmMetaSentKey || (typeof this._lmMetaSyncKey === 'function' && this._lmMetaSentKey !== this._lmMetaSyncKey()))) {
                    this.sendPlayerUpdate();
                }
                const view = this.createView(17);
                view.setUint8(0, 30);
                view.setUint32(1, this.playerID, true);

                /* x, y at 5 and 9: world units (lmTeamWorldOut); the mass at 13 is the mass of
                 * the player whose position that is (a multibox unit you control: its own) */
                var me = this.lmTeamWorldOut(view);
                if (me && !(me.mass > 0)) return; // no fresh living position yet
                if (me && typeof me.mass === 'number') {
                    view.setUint32(13, me.mass, true);
                } else if (typeof ogario.playerMass !== 'undefined') {
                    view.setUint32(13, ogario.playerMass, true);
                } else {
                    view.setUint32(13, this.playerMass, true);
                }
                this.sendBuffer(view);
                this._lmTeamUnitsOut(view, me && typeof me.slot === 'number' ? me.slot : 0);
                if (typeof this._lmSendTeamExtras === 'function') this._lmSendTeamExtras();
                /* the quadrant in the frame we draw and send positions in (vnr applied), not the raw one;
                 * #213 only once our frame is set (setrot: founder or aligned, updatevnr): a pending
                 * player sends none (255), so a newcomer reads only teammates in the team frame */
                var ownBgpi = LM.setrot ? this._lmShownBgpi(LM.bgpi, LM.vnr) : -1;
                if (!LM.isLegendWorld) {
                    // 255 encodes an explicit invalid orientation (read16 decodes it as -1).
                    var qOut = Number.isInteger(ownBgpi) && ownBgpi >= 0 && ownBgpi <= 3 ? ownBgpi : 255;
                    if (this._lmSentBgpi !== qOut && (qOut !== 255 || (typeof this._lmSentBgpi === "number" && this._lmSentBgpi >= 0 && this._lmSentBgpi <= 3))) {
                        var qv = this.createView(2);
                        qv.setUint8(0, 43);
                        qv.setUint8(1, qOut);
                        if (this.sendBuffer(qv)) this._lmSentBgpi = qOut;
                    } else if (qOut !== 255 && this._lmSentBgpi === qOut) {
                        /* #213 ORI-R06: updatevnr counts a quadrant once per record that carries one, and 43 goes
                         * out on a change only. A teammate that may still turn into our frame (_lmQNeeds: no quadrant,
                         * or one in another frame) gets ours again: at most once a second for 8 times, then once in
                         * 10 s; #235 a request of its own (_lmQReqAt, its _lmOriAsk) not older than our last answer is
                         * answered once, at most once a second (the asker's budget paces it; a teammate not heard
                         * alive gets nothing else). The same 2 bytes, to the Agile relay only (never the Delta socket) */
                        var nowQ = Date.now(), dueQ = false;
                        for (var qi = 0; qi < this.teamPlayers.length; qi++) {
                            var tq = this.teamPlayers[qi];
                            if (!this._lmQNeeds(tq, nowQ)) continue;
                            var askN = tq._lmQAsk || 0, askAt = tq._lmQAskAt || 0;
                            var heardQ = !!tq.alive && tq.mass > 0 && typeof tq.updateTime === 'number' && nowQ >= tq.updateTime && nowQ - tq.updateTime < 3000;
                            if ((heardQ && (nowQ < askAt || nowQ - askAt >= (askN < 8 ? 900 : 10000))) ||
                                ((tq._lmQReqAt || 0) >= askAt && nowQ - askAt >= 900)) dueQ = true;
                        }
                        if (dueQ) {
                            var qr = this.createView(2);
                            qr.setUint8(0, 43);
                            qr.setUint8(1, qOut);
                            if (this._lmOriSend(qr)) {
                                for (var qj = 0; qj < this.teamPlayers.length; qj++) {
                                    var tr = this.teamPlayers[qj];
                                    if (!this._lmQNeeds(tr, nowQ)) continue;
                                    tr._lmQAsk = (tr._lmQAsk || 0) + 1;
                                    tr._lmQAskAt = nowQ;
                                }
                            }
                        }
                    }
                }
            }
        },
        /* #141 item 12: teammates saw only the player you control (the opcode 30 just sent). Our other
         * living players (P1 while a unit is controlled, P2-P6) go to them in a second opcode 30 sent
         * right behind it: first the same 17 bytes again (an older Legend Mod reads only those and sees
         * the same position once more; the relay wrapper sets its ID there as in every 30), then Legend
         * Mod's own block, which only this build reads: 'L' (0x4C), version 1, a count (at most 5) and
         * for each player its slot (1-6), x and y in world units (lmTeamWorldXY), a u32 mass and its
         * nick (u8 length, at most 15, then UTF-16 units). At most 240 bytes, at the position cadence
         * only (updateTeamPlayers, once a second): no input, aim or frame waits for it. A player with
         * no place, no mass or no life is left out; after the last one an empty block tells teammates
         * at once (else theirs expire after 3 s). Practice and replays send none. true: sent.
         * #240 (as many players as profiles): the version 1 block keeps what every deployed build reads
         * (at most 5 players, slots 1-6; a longer block or a higher slot makes them drop it whole), the
         * rest (the sixth on, P7 and on) go in a third opcode 30 right behind, the same 17 bytes and a
         * version 2 block of the same layout (a count of at most LM_MB_MAX_PLAYERS - 1, slots 1-54).
         * Older builds drop that packet whole (standby-server.js isValidExtendedPos30 and
         * _lmTeamUnitsIn take version 1 only), so they still see the first five as before. Sent only
         * while there are players for it, plus one empty version 2 after the last of them. Agile only,
         * as the version 1 block: Delta's socket gets nothing new. */
        _lmTeamUnitsOut(main, headSlot) {
            var LM = window.legendmod, app = this;
            var st = typeof lmSessionType === 'function' ? lmSessionType() : '';
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 54;
            /** @type {{ slot: number, x: number, y: number, mass: number, nick: string }[]} */
            var recs: { slot: number, x: number, y: number, mass: number, nick: string }[] = [];
            if (LM && st !== 'practice' && st !== 'replay' && main.byteLength >= 17) {
                var xy = this._lmTeamUnitXY || (this._lmTeamUnitXY = [0, 0]);
                var add = function (slot: number, x: number, y: number, mass: number, nick: unknown) {
                    var m = Math.round(+mass || 0);
                    /* the player the record in front already carries (lmTeamWorldOut: the controlled one, or the
                     * living one that stands in for a dead controlled one). #255 R01 (review 7707671366): by its
                     * slot, never by its place: with P2 controlled and P1 at the same rounded place, the first one
                     * at that place (P1) was left out and P2 sent twice (400 + 400 for 600 + 400) */
                    if (slot === headSlot) return;
                    if (recs.length >= max - 1 || !(slot >= 1 && slot <= max) || !Number.isFinite(x) || !Number.isFinite(y) || !(m >= 1)) return;
                    app.lmTeamWorldXY(x, y, xy);
                    recs.push({ slot: slot, x: xy[0], y: xy[1], mass: Math.min(m, 249999), nick: String(nick || '').slice(0, 15) });
                };
                if (LM.play && LM.playerCells && LM.playerCells.length) add(1, LM.viewXTrue, LM.viewYTrue, LM.playerMass, ogarcopythelb.nick);
                var units = typeof lmMbUnits === 'function' ? lmMbUnits(this._lmTeamUnitList || (this._lmTeamUnitList = [])) : [];
                for (var i = 0; i < units.length; i++) {
                    var u = units[i];
                    if (!u || !lmMbAlive(u) || !u.playerCellIDs || !u.playerCellIDs.length || (typeof u.transformReady === 'function' && !u.transformReady())) continue;
                    add(lmMbSlotOf(u), u.playerX, u.playerY, u.playerMass, u.nick);
                }
            }
            /* #240: version 1 (what every build reads): the first five of slots 1-6; version 2: the rest */
            var v1: typeof recs = [], v2: typeof recs = [], k;
            for (k = 0; k < recs.length; k++) (recs[k].slot <= 6 && v1.length < 5 ? v1 : v2).push(recs[k]);
            if (!v1.length && !v2.length && !this._lmTeamUnitsSent && !this._lmTeamUnitsSent2) return false;
            var rw = window.ogarioWS;
            var sock = this.socket as { isFake?: boolean; url?: unknown; readyState?: number } | null;
            if (!sock || sock.readyState !== 1) return false;
            var self = this;
            var send = function (ver: number, list: typeof recs): boolean {
                var size = 20, j, c;
                for (j = 0; j < list.length; j++) size += 14 + list[j].nick.length * 2;
                var view = self.createView(size);
                new Uint8Array(view.buffer).set(new Uint8Array(main.buffer, main.byteOffset, 17));
                view.setUint8(17, 0x4C);
                view.setUint8(18, ver);
                view.setUint8(19, list.length);
                var off = 20;
                for (j = 0; j < list.length; j++) {
                    var r = list[j];
                    view.setUint8(off, r.slot);
                    view.setInt32(off + 1, r.x, true);
                    view.setInt32(off + 5, r.y, true);
                    view.setUint32(off + 9, r.mass, true);
                    view.setUint8(off + 13, r.nick.length);
                    off += 14;
                    for (c = 0; c < r.nick.length; c++, off += 2) view.setUint16(off, r.nick.charCodeAt(c), true);
                }
                if (rw && sock === rw && typeof rw.sendExtPos30Now === 'function') return rw.sendExtPos30Now(view.buffer);
                if (!((rw && sock !== rw) || (!sock!.isFake && typeof sock!.url === 'string'))) {
                    self.sendBuffer(view);
                    return true;
                }
                return false;
            };
            var ok = false;
            if (v1.length || this._lmTeamUnitsSent) {
                ok = send(1, v1);
                if (ok) this._lmTeamUnitsSent = v1.length > 0;
            }
            if (v2.length || this._lmTeamUnitsSent2) {
                var ok2 = send(2, v2);
                if (ok2) this._lmTeamUnitsSent2 = v2.length > 0;
                ok = ok || ok2;
            }
            return ok;
        },
        _lmIsSpfxFormatValid(id) {
            if (typeof id !== 'string' || !id || id.length > 64) return false;
            var parts = id.split(';');
            if (parts.length > 2) return false;
            for (var i = 0; i < parts.length; i++) {
                if (!/^[A-Za-z0-9_]{1,32}$/.test(parts[i])) return false;
            }
            return true;
        },
        _lmSpfxCatalogReady() {
            if (!this._lmSpfxCatalog) {
                var map: Record<string, true> = Object.create(null);
                var names = 'AbsolutVodka BabyBoss Bird BobMarley Butterfly Byzantium Chemistry ChristmasHat ChristmasTree Close Coffee Ddev DeadTable Eagle Earth Einstein Flag4July FootStep Forever Forever2 Forever3 Forward Gladiator HappyNewYear Hat Heart Hero Hero1 Hero2 Japan Japan2 JellyFish Kebab Key King LegendClan LegendHeroes Mask Meditation MetalOfHonor Moderator Mouse PanicAtDisco PeaceMaker Police Police2 RedArrow SantaHat Shiro Smoke Splash SunGlasses Survivor Sword ThanksGivings Tiger Turtle Unrest USA Vip WhiteArrow Youtube'.split(' ');
                for (var i = 0; i < names.length; i++) map[names[i]] = true;
                this._lmSpfxCatalog = map;
            }
            return true;
        },
        _lmIsSpfxIdValid(id) {
            if (!this._lmIsSpfxFormatValid(id)) return false;
            this._lmSpfxCatalogReady();
            var cat = this._lmSpfxCatalog!;
            var anim = typeof animatedskins !== 'undefined' && animatedskins ? animatedskins : null;
            var parts = id.split(';');
            for (var i = 0; i < parts.length; i++) {
                var p = parts[i];
                var okStatic = !!cat[p];
                var sk = anim && p !== '__proto__' && p !== 'constructor' && Object.prototype.hasOwnProperty.call(anim, p) ? anim[p] : null;
                var okAnim = !!(sk && sk.id === p && sk.frames && sk.frames.length);
                if (!okStatic && !okAnim) return false;
            }
            return true;
        },
        _lmCanUseSpecialEffect(effectId) {
            /* Music FX (#243, modules/musicfx.js): a free effect, no Shop item and never in the opcode 46 effect
             * string (an older client's readSpecialEffect drops a whole record with an id it does not know, hats
             * included); free because its one station (Enzonic Radio) allows game use but says nothing of selling */
            if (effectId === 'MusicFX') return true;
            if (!this._lmIsSpfxIdValid(effectId)) return false;
            var parts = effectId.split(';');
            var freeList = 'Byzantium LegendHeroes LegendClan HappyNewYear ThanksGivings ChristmasTree SantaHat Flag4July'.split(' ');
            var animFree = typeof window !== 'undefined' && Array.isArray(window.tempAnimatedCoolArray) ? window.tempAnimatedCoolArray : [];
            /* #209 review R4: a free animated effect is one of the definitions (animatedskins: id equal to its key, a
             * first frame), not only one the Shop listed when it was opened: a saved one is restored at the start
             * without the Shop. The restricted ones stay as the Shop has them (licence holders pass above) */
            var anim = typeof animatedskins !== 'undefined' ? animatedskins : null;
            var animDef = function (p: string): boolean {
                if (!anim || p === '__proto__' || p === 'constructor' || !Object.prototype.hasOwnProperty.call(anim, p)) return false;
                if (p === 'Only_For_Shiro' || p === 'Only_For_Shiro_1' || p === 'Only_For_Shiro_2' || p === 'Just_Watch_Pro') return false;
                var sk = anim[p];
                return !!(sk && sk.id === p && Array.isArray(sk.frames) && sk.frames[0] && sk.frames[0].id);
            };
            /* a Delta supporter (LM.delta, protocols/deltio.ts) has a licence's effects too: cosmetic only */
            var dlt = typeof window !== 'undefined' && window.LM ? window.LM.delta : undefined;
            var hasLic = typeof window !== 'undefined' && (!!window.proLicenceUID || !!(dlt && dlt.supporter));
            var nick = typeof $ === 'function' ? String($('#nick').val() || '') : String((typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.nick) || '');
            var tag = typeof $ === 'function' ? String($('#clantag').val() || '') : String((typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.clanTag) || '');
            var lcTag = typeof window !== 'undefined' && typeof window.clanTagLc === 'string' ? window.clanTagLc : '';
            var hasClan = Boolean(nick.indexOf('\u2104') >= 0 && lcTag && (tag === lcTag || (typeof atob === 'function' && (function () { try { return tag === atob(lcTag); } catch (e) { return false; } })())));
            for (var i = 0; i < parts.length; i++) {
                var p = parts[i];
                if (hasClan || hasLic || freeList.indexOf(p) >= 0 || animFree.indexOf(p) >= 0 || animDef(p)) continue;
                return false;
            }
            return true;
        },
        /* #276 SKIN-R11: the PanicAtDisco effect's paint (Cell.drawSpecialSkinDancer) puts its video under the
         * player's skin entry (and the own skin URL for the own nick): what each held before is kept here, once
         * per effect binding, and given back when the binding goes (_lmSetSpfxSlot) */
        _lmDancerNote(nick, mapKey) {
            var owned = this._lmDancerOwned || (this._lmDancerOwned = Object.create(null) as NonNullable<LmApplication['_lmDancerOwned']>);
            var rec = owned[nick] || (owned[nick] = { keys: Object.create(null) as Record<string, string | undefined>, own: undefined, ownSet: false });
            if (!Object.prototype.hasOwnProperty.call(rec.keys, mapKey)) rec.keys[mapKey] = this.customSkinsMap[mapKey];
            if (!rec.ownSet && typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.nick === nick) {
                rec.own = ogarcopythelb.skinURL;
                rec.ownSet = true;
            }
        },
        _lmDancerRetire(nick) {
            var owned = this._lmDancerOwned, rec = owned ? owned[nick] : undefined;
            if (!owned || !rec) return;
            delete owned[nick];
            /* the video drawSpecialSkinDancer (cell-model.js) writes */
            var url = 'https://dkyriak.github.io/VideoFloRidaLow.mp4', map = this.customSkinsMap;
            for (var mk in rec.keys) {
                /* a value another owner wrote since stays */
                if (map[mk] !== url) continue;
                var pv = rec.keys[mk];
                if (pv === undefined) delete map[mk]; else map[mk] = pv;
            }
            if (rec.ownSet && typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.skinURL === url) {
                ogarcopythelb.skinURL = rec.own || '';
            }
        },
        _lmSetSpfxSlot(nick, eff) {
            if (!nick || nick === '__proto__') return;
            if ((!eff || eff.split(';').indexOf('PanicAtDisco') < 0) && typeof this._lmDancerRetire === 'function') this._lmDancerRetire(nick);
            var sp = typeof SpecialEffectPlayers !== 'undefined' ? SpecialEffectPlayers : null;
            var anim = typeof animatedskins !== 'undefined' ? animatedskins : null;
            var animPart = '';
            if (eff && anim) {
                var parts = eff.split(';');
                for (var i = 0; i < parts.length; i++) {
                    var part = parts[i];
                    var entry = part && part !== '__proto__' && part !== 'constructor' && Object.prototype.hasOwnProperty.call(anim, part) ? anim[part] : null;
                    if (entry && entry.id === part && entry.frames && entry.frames.length) { animPart = part; break; }
                }
            }
            if (eff) {
                if (sp) sp[nick] = eff;
                if (animPart && typeof animateCustomSkin === 'function') {
                    animateCustomSkin(nick, animPart);
                } else if (anim && Object.prototype.hasOwnProperty.call(anim, nick)) {
                    var curA = anim[nick];
                    if (!curA || curA.id !== nick) anim[nick] = null;
                }
            } else {
                if (sp) delete sp[nick];
                if (anim && Object.prototype.hasOwnProperty.call(anim, nick)) {
                    var prevA = anim[nick];
                    if (!prevA || prevA.id !== nick) anim[nick] = null;
                }
            }
        },
        _lmApplySpfxBindings() {
            var desired: Record<string, string> = Object.create(null);
            var rem = this._lmRemoteEffects;
            if (rem) {
                for (var key in rem) {
                    if (!Object.prototype.hasOwnProperty.call(rem, key)) continue;
                    var rec = rem[key];
                    if (!rec || !rec.effect) continue;
                    var resolvedNick = rec.nick;
                    var sock = this.socket;
                    var sockFake = !!(sock && (sock as unknown as { isFake?: boolean }).isFake);
                    var primarySock0 = sock && sock.sockets ? sock.sockets[0] : null;
                    var primaryOpen = !!(sock && sock._lmAltFullMode === false &&
                        primarySock0 && typeof primarySock0 === 'object' &&
                        typeof primarySock0.isOpened === 'function' && primarySock0.isOpened());
                    var fullModeActive = !!(sockFake && sock && sock._lmAltFullMode === true);
                    if (typeof this.checkPlayerID === 'function') {
                        var ti: number | null = null;
                        if (primaryOpen || (rec.extrasOnly && !fullModeActive)) {
                            /* SPFX-R02 / SPFX-R02b: extras-only mode never matches raw rec.pid or unverified rec.deltaPid against Delta teamPlayers */
                            if (rec.verifiedDeltaPid) ti = this.checkPlayerID(rec.verifiedDeltaPid);
                        } else if (fullModeActive || rec.agileFull) {
                            /* SPFX-R02b: full Agile failover holds Agile IDs in teamPlayers — never match Delta rec.deltaPid here */
                            if (rec.pid) ti = this.checkPlayerID(rec.pid);
                        } else {
                            ti = rec.deltaPid ? this.checkPlayerID(rec.deltaPid) : null;
                            if (ti === null && rec.pid) ti = this.checkPlayerID(rec.pid);
                        }
                        if (ti !== null && this.teamPlayers && this.teamPlayers[ti] && this.teamPlayers[ti].nick) {
                            resolvedNick = this.teamPlayers[ti].nick;
                        }
                    }
                    if (!resolvedNick || resolvedNick === '__proto__') continue;
                    /* First active sender owns the display slot so duplicate nicks never overwrite one another */
                    if (!desired[resolvedNick]) desired[resolvedNick] = rec.effect;
                }
            }
            var rawLiveNick = (typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.nick)
                || (typeof $ === 'function' ? $('#nick').val() : '');
            var localNick = String(rawLiveNick || this.lastSentNick || '');
            var localEff = this._lmLocalSpfx || '';
            if (localNick && localNick !== '__proto__' && localEff) {
                desired[localNick] = localEff;
            }
            if (this._lmLocalSpfxNick && this._lmLocalSpfxNick !== localNick && this._lmLocalSpfxNick !== '__proto__') {
                if (!desired[this._lmLocalSpfxNick]) this._lmSetSpfxSlot(this._lmLocalSpfxNick, '');
            }
            this._lmLocalSpfxNick = localNick;
            var prev = this._lmAppliedSpfxNicks;
            if (prev) {
                for (var oldNick in prev) {
                    if (!Object.prototype.hasOwnProperty.call(prev, oldNick)) continue;
                    if (!desired[oldNick]) this._lmSetSpfxSlot(oldNick, '');
                }
            }
            for (var nk in desired) {
                if (!Object.prototype.hasOwnProperty.call(desired, nk)) continue;
                this._lmSetSpfxSlot(nk, desired[nk]);
            }
            this._lmAppliedSpfxNicks = desired;
        },
        setLocalSpecialEffect(effectId) {
            var next = typeof effectId === 'string' && effectId && effectId !== 'null' ? effectId.trim() : '';
            if (next && !this._lmIsSpfxIdValid(next)) return false;
            this._lmSpfxInitialized = true;
            var prev = this._lmLocalSpfx || '';
            var liveNick = String((typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.nick) || (typeof $ === 'function' ? $('#nick').val() : '') || this.lastSentNick || '');
            var nickChanged = !!(this._lmLocalSpfxNick && this._lmLocalSpfxNick !== liveNick);
            if (next !== prev || nickChanged || this._lmSpfxPendingSync) {
                this._lmLocalSpfx = next;
                /* the effect in use changed: an open special-effects Shop follows (shopscript.js, #209) */
                if (next !== prev && window._lmHooks && window._lmHooks.has('localSpfxChange')) window._lmHooks.emit('localSpfxChange', undefined);
                if (next !== prev && (next || this._lmSpfxPendingSync || this._lmSpfxLastSent)) {
                    this._lmSpfxPendingSync = true;
                }
                this._lmApplySpfxBindings();
                this.syncSpecialEffect(false);
            } else {
                this._lmApplySpfxBindings();
            }
            return true;
        },
        syncSpecialEffect(force) {
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay' || (window.LMPractice && window.LMPractice.on)) return false;
            var curEff = this._lmLocalSpfx || '';
            if (!force && this._lmSpfxLastSent === curEff && !this._lmSpfxPendingSync) return true;
            var rw = window.ogarioWS;
            if (!rw || this.socket !== rw || typeof rw.sendSpfxNow !== 'function') return false;
            if (!force && !curEff && this._lmSpfxLastSent == null && !this._lmSpfxPendingSync) return false;
            var buf = new ArrayBuffer(2 + curEff.length);
            var view = new DataView(buf);
            view.setUint8(0, 46);
            view.setUint8(1, curEff.length & 0xFF);
            for (var i = 0; i < curEff.length; i++) view.setUint8(2 + i, curEff.charCodeAt(i) & 0x7F);
            var ok = rw.sendSpfxNow(buf);
            if (ok) {
                this._lmSpfxLastSent = curEff;
                this._lmSpfxPendingSync = false;
            }
            return ok;
        },
        readSpecialEffect(view, waveMeta) {
            if (waveMeta && waveMeta.route && waveMeta.route !== 'agile') return;
            if (!view || view.byteLength < 11 || view.getUint8(0) !== 46) return;
            var senderPid = view.getUint32(1, true);
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (waveMeta && waveMeta.spfxReset && senderPid === 0) {
                /* SPFX-R01b: wipe remote effects and refresh visual bindings even during Practice/Replay */
                this._lmRemoteEffects = Object.create(null);
                this._lmApplySpfxBindings();
                return;
            }
            if (waveMeta && waveMeta.spfxDemote && senderPid === 0) {
                if (this._lmRemoteEffects) {
                    for (var dk in this._lmRemoteEffects) {
                        if (!Object.prototype.hasOwnProperty.call(this._lmRemoteEffects, dk)) continue;
                        var drec = this._lmRemoteEffects[dk];
                        if (!drec) continue;
                        drec.verifiedDeltaPid = 0;
                        drec.extrasOnly = true;
                        drec.agileFull = false;
                    }
                }
                this._lmApplySpfxBindings();
                return;
            }
            if (_lmSess === 'practice' || _lmSess === 'replay') return;
            if (!senderPid) return;
            var deltaPid = view.getUint32(5, true);
            var nickLen = view.getUint8(9);
            if (nickLen > 64 || 10 + nickLen + 1 > view.byteLength) return;
            var effLen = view.getUint8(10 + nickLen);
            if (effLen > 64 || 10 + nickLen + 1 + effLen !== view.byteLength) return;
            var nickBytes = new Uint8Array(view.buffer, view.byteOffset + 10, nickLen);
            var nick = '';
            if (nickLen > 0) {
                if (typeof TextDecoder === 'function') {
                    nick = new TextDecoder('utf-8').decode(nickBytes);
                } else {
                    for (var ni = 0; ni < nickBytes.length; ni++) nick += String.fromCharCode(nickBytes[ni]);
                }
            }
            var eff = '';
            if (effLen > 0) {
                for (var ei = 0; ei < effLen; ei++) {
                    var b = view.getUint8(10 + nickLen + 1 + ei);
                    if (b > 127) return;
                    eff += String.fromCharCode(b);
                }
                if (!this._lmIsSpfxIdValid(eff)) return;
            }
            var map: Record<number, LmRemoteSpfx> = this._lmRemoteEffects || (this._lmRemoteEffects = Object.create(null));
            if (effLen === 0) delete map[senderPid];
            else {
                var extrasOnly = !!(waveMeta && waveMeta.altExtrasOnly);
                var agileFull = !!(waveMeta && waveMeta.route === 'agile' && !waveMeta.altExtrasOnly);
                var verifiedDeltaPid = extrasOnly && waveMeta && waveMeta.altColorPid ? (waveMeta.altColorPid >>> 0) : 0;
                map[senderPid] = { pid: senderPid, deltaPid: deltaPid, verifiedDeltaPid: verifiedDeltaPid, extrasOnly: extrasOnly, agileFull: agileFull, nick: nick, effect: eff };
            }
            this._lmApplySpfxBindings();
        },
        sendAgileCommand(cmdType, payload) {
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay' || (window.LMPractice && window.LMPractice.on)) return false;
            if (typeof cmdType !== 'number' || (cmdType | 0) !== cmdType || cmdType < 1 || cmdType > 17) return false;
            var rawPayload = typeof payload === 'string' ? payload.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (m) {
                return m.length === 2 ? m : '\uFFFD';
            }) : '';
            var pBytes: Uint8Array;
            if (typeof TextEncoder === 'function') {
                pBytes = new TextEncoder().encode(rawPayload);
            } else {
                var arr: number[] = [];
                for (var si = 0; si < rawPayload.length; si++) {
                    var cc = rawPayload.charCodeAt(si);
                    if (cc < 128) arr.push(cc);
                    else if (cc < 2048) arr.push(192 | (cc >> 6), 128 | (cc & 63));
                    else arr.push(224 | (cc >> 12), 128 | ((cc >> 6) & 63), 128 | (cc & 63));
                }
                pBytes = new Uint8Array(arr);
            }
            /* 15: a team minimap drawing (lmMdSend); 16: a Clan Warfare trophy report (challenges/core/clan-ffa.js, 64 bytes);
             * 17: Music FX samples (modules/musicfx.js, #243: ASCII, 64 bytes) */
            var maxBytes = (cmdType >= 6 && cmdType <= 7) || (cmdType >= 9 && cmdType <= 13) || cmdType === 15 ? 255 : 64;
            var plen = pBytes.length;
            if (plen > maxBytes) {
                plen = maxBytes;
                while (plen > 0 && (pBytes[plen]! & 0xC0) === 0x80) plen--;
            }
            var rw = window.ogarioWS;
            if (!rw || this.socket !== rw || typeof rw.sendAltCmdNow !== 'function') return false;
            var buf = new ArrayBuffer(3 + plen);
            var view = new DataView(buf);
            view.setUint8(0, 47);
            view.setUint8(1, cmdType);
            view.setUint8(2, plen);
            for (var bi = 0; bi < plen; bi++) view.setUint8(3 + bi, pBytes[bi]!);
            return rw.sendAltCmdNow(buf);
        },
        readAgileCommand(view, waveMeta) {
            if (waveMeta && waveMeta.route && waveMeta.route !== 'agile') return;
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay') return;
            if (!view || view.byteLength < 12 || view.getUint8(0) !== 47) return;
            var senderPid = view.getUint32(1, true);
            var cmdType = view.getUint8(9);
            var nickLen = view.getUint8(10);
            if (!senderPid || cmdType < 1 || cmdType > 17 || nickLen > 64 || 11 + nickLen + 1 > view.byteLength) return;
            var payloadLen = view.getUint8(11 + nickLen);
            var maxPayload = (cmdType >= 6 && cmdType <= 7) || (cmdType >= 9 && cmdType <= 13) || cmdType === 15 ? 255 : 64;
            if (payloadLen > maxPayload || 11 + nickLen + 1 + payloadLen !== view.byteLength) return;
            var nickBytes = new Uint8Array(view.buffer, view.byteOffset + 11, nickLen);
            var payloadBytes = new Uint8Array(view.buffer, view.byteOffset + 12 + nickLen, payloadLen);
            var decodeUtf8 = function (bytes: Uint8Array) {
                if (!bytes.length) return '';
                if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
                var s = '';
                for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
                return s;
            };
            var nick = decodeUtf8(nickBytes);
            var payload = decodeUtf8(payloadBytes);
            for (var pi = 0; pi < payload.length; pi++) {
                var code = payload.charCodeAt(pi);
                if (code < 0x20 || code === 0x7F) return;
            }
            /* 16: a clan member's Clan Warfare report (#221): only to the participants source of a tracked
             * day that requires it (its sender is the relay's id; the nick is never identity), never the chat */
            if (cmdType === 16) {
                var clanSrc = window._lmClanFfa;
                if (clanSrc) clanSrc.receive(senderPid, payload, (waveMeta && waveMeta.waveRelayGen) || 0, (waveMeta && waveMeta.waveRoomSeq) || 0);
                return;
            }
            /* the sender's id in the chat's id space (chat users, mutes, the mute button of a line): while
             * Delta carries the chat (extras), only the verified Delta id of the Agile sender, else none;
             * its Agile id is no Delta id and named, muted or labelled another Delta player */
            var extrasSender = !!(waveMeta && waveMeta.altExtrasOnly);
            var chatPid = extrasSender ? ((waveMeta && waveMeta.altColorPid) || 0) >>> 0 : senderPid;
            /* the sender's teammate record when its identity is verified (below), else null */
            var verified: LmTeamMate | null = null;
            if (typeof this.checkPlayerID === 'function') {
                var sock = this.socket;
                var sockFake = !!(sock && (sock as unknown as { isFake?: boolean }).isFake);
                var extrasOnly = extrasSender;
                var agileFull = !!(waveMeta && waveMeta.route === 'agile' && !waveMeta.altExtrasOnly && sockFake && sock && sock._lmAltFullMode === true);
                var ti: number | null = null;
                if (extrasOnly && waveMeta && waveMeta.altColorPid) {
                    ti = this.checkPlayerID(waveMeta.altColorPid);
                } else if (agileFull) {
                    ti = this.checkPlayerID(senderPid);
                }
                if (ti !== null && this.teamPlayers && this.teamPlayers[ti] && this.teamPlayers[ti].nick) {
                    nick = String(this.teamPlayers[ti].nick);
                    verified = this.teamPlayers[ti];
                }
            }
            /* 17: a teammate's Music FX samples (#243, modules/musicfx.js): only from a sender this identity path
             * verified (the minimap drawings' one: its verified Delta alias while Delta carries the team, its
             * Agile id in full Agile), never the chat; an unverified one is dropped. No audio is opened for it */
            if (cmdType === 17) {
                var mfx = window.LMMusicFx;
                if (verified && mfx && typeof mfx.receive === 'function') {
                    mfx.receive(verified, payload, senderPid, (waveMeta && waveMeta.waveRelayGen) || 0, (waveMeta && waveMeta.waveRoomSeq) || 0);
                }
                return;
            }
            /* 15: a teammate's minimap drawing (app-minimap.js), not a chat command */
            if (cmdType === 15) {
                if (typeof this.lmMdReceive === 'function') this.lmMdReceive(nick, payload, senderPid, chatPid);
                return;
            }
            if (window.LM && window.LM.chat && typeof window.LM.chat.receiveAgileCommand === 'function') {
                window.LM.chat.receiveAgileCommand(cmdType, nick, payload, chatPid || undefined);
            }
        },
        /* ─── §4.17 Team Player Tracking ─── */
        checkPlayerID(id) {
            if (id) {
                for (let length = 0; length < this.teamPlayers.length; length++) {
                    if (this.teamPlayers[length] && this.teamPlayers[length].id === id) {
                        return length;
                    }
                }
            }
            return null;
        },
        checkPlayerNick(nick) {
            if (nick)
                for (var length = 0; length < this.teamPlayers.length; length++)
                    if (this.teamPlayers[length] && this.teamPlayers[length].nick === nick) return length;
            return null;
        },
        checkPlayerChat(message) {
            if (message)
                for (var length = 0; length < this.teamPlayers.length; length++)
                    if (this.teamPlayers[length].id === message) return length;
            return null;
        },
        updateTeamPlayer(message) {
            if (
                !message ||
                message.byteLength < 5
            ) {
                console.warn(
                    "[Relay] Truncated team-player packet"
                );
                return;
            }

            var d = lmPpv7Codec.read20(message);
            if (!d) {
                console.warn(
                    "[Relay] Rejected unterminated team-player packet"
                );
                return;
            }
            var id = d.id, nick = d.nick, rawSkinUrl = d.skinURL, customColor = d.customColor, defaultColor = d.defaultColor;

            /* '' for a value that is no loadable skin URL (malformed, cut, data:): no skin */
            var skinUrl =
                this._lmTeamSkinUrl(
                    rawSkinUrl
                );

            var skinName =
                ":party" === this.gameMode
                    ? nick + defaultColor
                    : nick;

            var userId =
                this.checkPlayerID(id);

            /* same teammate cap as readPpv7. Player id 0 is no player (a sender before its relay id:
             * packetForSocket writes 0 then): checkPlayerID(0) never finds it, so each such packet added
             * one more teammate that no position, update or opcode 12 (0 ends its list) ever reaches,
             * until they filled the cap and real teammates were refused. Its skin is still kept below. */
            if (userId === null && id && !this._lmTeamRoom()) {
                return;
            }
            /* our own relay id is never a teammate (owner report 2026-12-14: our player three times on the
             * team list); its skin is still kept below */
            if (userId === null && id && id === ((this.playerID || 0) >>> 0)) id = 0;

            if (userId !== null) {
                /* #255 R10 (reviews 7711121540, 7715915028): his metadata again, with another nick or not, is the same
                 * relay player (the id is the identity: the relay gives an id to another player only after its opcode
                 * 12 removed the first one, readPlayerRemove), so a rename keeps his blocks, total and minimap entries */
                this.teamPlayers[
                    userId
                ].nick = nick;

                this.teamPlayers[
                    userId
                ].skinID = skinName;

                this.teamPlayers[
                    userId
                ].skinURL = skinUrl;

                this.teamPlayers[
                    userId
                ].setColor(
                    defaultColor,
                    customColor
                );
                /* #255 R23: his players' minimap entries take his new colour at once (not only with their next block) */
                var colUnits = this._lmTeamUnits;
                if (colUnits) for (var cu = 0; cu < colUnits.length; cu++) {
                    if (colUnits[cu]._lmTeamOwner === id) colUnits[cu].setColor(this.teamPlayers[userId].color, this.teamPlayers[userId].customColor);
                }
                /* #257 TT-R14: the selected teammate's box follows his new nick, skin and colour */
                if (typeof this._lmTargetMeta === 'function') this._lmTargetMeta(this.teamPlayers[userId]);
            } else if (id) {
                var map =
                    new (minimapCell as unknown as new (envId: string | number, cb: string, i: string, s: string) => minimapCell)(
                        id,
                        nick,
                        skinName,
                        skinUrl
                    );

                map.setColor(
                    defaultColor,
                    customColor
                );
                /* last seen, for _lmTeamRoom (alive stays false until a position arrives) */
                map.updateTime = Date.now();

                this.teamPlayers.push(
                    map
                );
            }

            if (skinUrl && nick) {
                this.cacheCustomSkin(
                    nick,
                    defaultColor ||
                    "#000000",
                    skinUrl
                );
            }
        },
        updateTeamPlayerPosition(message) {
            var e = message.getUint32(1, true),
                i = this.checkPlayerID(e);
            if (null !== i) {
                var s = message.getInt32(5, true),
                    o = message.getInt32(9, true),
                    a = message.getUint32(13, true);
                if (a > 249999) return; //to stop the spammer
                //if (a > 360000) return;
                var n = this.teamPlayers[i], now = Date.now();
                /* #255 R08 (reviews 7711121540, 7715915028): a packet with a Legend Mod block is taken whole or not at
                 * all, decided before its record changes his place, mass, life or the Team Target (_lmTeamSendOf) */
                var bind = this._lmTeamSendOf(message, n, now);
                if (!bind.ok) return;
                /* world units back to our centred coordinates; an older build's as they come */
                if (this.lmTeamWorldIn(n, s, o)) {
                    s /= this.lmTeamScale(0);
                    o /= this.lmTeamScale(1);
                }
                n.setPosition(s, o);
                    n.mass = a,
                    n.alive = true,
                    n.updateTime = now,
                    this.targetID && e === this.targetID && this._lmTargetFeed(n);
                /* his position record: alive again, his blocks are taken again (_lmTeamSnapDrop) */
                n._lmTeamDeadAt = 0;
                /* #141 item 12: the teammate's other players, behind the 17 bytes (_lmTeamUnitsOut) */
                if (message.byteLength > 17) this._lmTeamUnitsIn(message, n, bind);
            }
        },
        _lmReadExtTeamUnits(view, ownerDeltaPid) {
            if (!ownerDeltaPid || view.byteLength < 20) return;
            var i = this.checkPlayerID(ownerDeltaPid);
            if (i === null) return;
            var owner = this.teamPlayers[i];
            if (!owner) return;
            /* the extras-only route (his record comes over Delta): the block alone, his record untouched */
            var bind = this._lmTeamSendOf(view, owner, Date.now(), true);
            if (bind.ok) this._lmTeamUnitsIn(view, owner, bind);
        },
        /* #255 R06-R08 (reviews 7711121540, 7715915028): which send of the owner a position packet's block belongs to,
         * decided before any of it is applied. The 17 bytes are no sequence number and a block's content is no order
         * (a player may come back to where and what he was), so neither is used as one. What is used:
         * - one route is one ordered socket: the relay forwards a sender's packets in the order it sent them, Legend
         *   Mod's blocks travel on Agile only (sendAltExtPos30; the relay wrapper drops a longer opcode 30 on Delta's
         *   socket) and its replays (deliverAltBufferedPeers, promoteAgileOnly, replayAgileOnlyPeers) give the newest
         *   block of each version to a new owner entry. Per route the later block is the newer one;
         * - the full route (his record and blocks on one socket): each send is his plain 17-byte record, then the
         *   version 1 and 2 blocks behind the same 17 bytes, at once (sendPlayerPosition, _lmTeamUnitsOut). That plain
         *   record is the send: a block binds to the last one of its route id when its 17 bytes are those, within
         *   250 ms, once per version. Anything else there (an older copy, a block whose record is missing) is refused
         *   whole, record included: a bound block's record is the plain one again, so refusing loses nothing. A route
         *   that gave no plain record for 2.5 s (an older or extras-mode sender heard over Agile only) has its blocks
         *   taken in its own order;
         * - the extras-only route (his record over Delta, the blocks over Agile, another socket): no common record,
         *   so a version 2 block counts as the send of the version 1 block right before it (same 17 bytes and route
         *   id, within 250 ms) only as an inference (sure false: _lmTeamUnitsTick never calls that total exact);
         * - his life: after his death record (_lmTeamSnapDrop) no block is taken until his next position record, at
         *   most 3 s: a block from before the death that comes later over the other route revives nothing.
         * A late copy on one route cannot happen there; it is refused on the full route and, on the extras-only route,
         * taken as the newest of that route (documented limit: no ordering field without a compatibility review).
         * A plain record (17 bytes) starts a send here; Practice and replays take no block. extOnly: the extras-only
         * route, never bound to a plain record (that one came over Delta, whose ids are counted apart from Agile's) */
        _lmTeamSendOf(view, owner, now, extOnly) {
            var none: LmTeamBind = { ok: true, gen: 0, sure: false };
            if (!owner || view.byteLength < 17) return none;
            var pid = view.getUint32(1, true);
            var head = view.getUint32(13, true);
            if (head > 249999) head = 0;
            var key = view.getInt32(5, true) + ',' + view.getInt32(9, true) + ',' + head;
            var S = owner._lmTeamSnap;
            if (!S) S = owner._lmTeamSnap = { seq: 0, v1: null, v2: null, pPid: 0, pKey: '', pAt: 0, pGen: 0, pUsed: 0, lost: 0, lastVer: 0, lastAt: 0, lastGen: 0, lastKey: '', lastPid: 0, agg: -1, aggAt: 0, aggSlots: null };
            if (view.byteLength === 17) {
                S.pPid = pid; S.pKey = key; S.pAt = now; S.pGen = ++S.seq; S.pUsed = 0;
                return none;
            }
            /* no Legend Mod block (an older build reads the 17 bytes, so do we); Practice or a replay: no block */
            var ver = view.byteLength >= 20 && view.getUint8(17) === 0x4C ? view.getUint8(18) : 0;
            if (ver !== 1 && ver !== 2) return none;
            var st = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (st === 'practice' || st === 'replay') return none;
            /* his death record came after his last position record (that one lifts it) */
            var dead = owner._lmTeamDeadAt || 0;
            if (dead && now >= dead && now - dead < 3000) return { ok: false, gen: 0, sure: false };
            var bit = ver === 1 ? 1 : 2;
            if (!extOnly && S.pPid === pid && now >= S.pAt && now - S.pAt < 2500) {
                if (S.pKey !== key || now - S.pAt > 250 || (S.pUsed & bit)) return { ok: false, gen: 0, sure: false };
                S.pUsed |= bit;
                S.lastVer = ver; S.lastAt = now; S.lastGen = S.pGen; S.lastKey = key; S.lastPid = pid;
                return { ok: true, gen: S.pGen, sure: true };
            }
            var paired = ver === 2 && S.lastVer === 1 && S.lastKey === key && S.lastPid === pid && now >= S.lastAt && now - S.lastAt <= 250;
            var gen = paired ? S.lastGen : ++S.seq;
            S.lastVer = ver; S.lastAt = now; S.lastGen = gen; S.lastKey = key; S.lastPid = pid;
            return { ok: true, gen: gen, sure: false };
        },
        /* #141 item 12: a teammate's other living players from the block behind its second opcode 30
         * (_lmTeamUnitsOut). Kept apart from teamPlayers (they are no relay players: no chat user, no
         * target or roster room of their own) as minimapCells keyed "<owner id>:<slot>" in the owner's
         * colour (at most 3 x 53, see below). A slot missing from the owner's newest block is dropped at once, one
         * with no block for 3 s by _lmTeamUnitsTick. Another version, a cut block or our own Practice
         * or replay changes nothing. */
        _lmTeamUnitsIn(view, owner, bind) {
            /* #240: version 1 (at most 5, slots 1-6) and version 2 (the owner's further players, slots
             * 1-54; _lmTeamUnitsOut): each block drops only the owner's players it carried before */
            var ver = view.byteLength >= 20 ? view.getUint8(18) : 0;
            if (!owner || view.byteLength < 20 || view.getUint8(17) !== 0x4C || (ver !== 1 && ver !== 2)) return;
            var st = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (st === 'practice' || st === 'replay') return;
            var maxSlot = ver === 1 ? 6 : (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 54);
            var n = view.getUint8(19), off = 20, k, i;
            if (n > (ver === 1 ? 5 : maxSlot - 1)) return;
            /** @type {{ slot: number, x: number, y: number, mass: number, nick: string }[]} */
            var got: { slot: number, x: number, y: number, mass: number, nick: string }[] = [];
            for (k = 0; k < n; k++) {
                if (off + 14 > view.byteLength) return;
                var len = view.getUint8(off + 13);
                if (len > 15 || off + 14 + len * 2 > view.byteLength) return;
                var nick = '';
                for (i = 0; i < len; i++) nick += String.fromCharCode(view.getUint16(off + 14 + i * 2, true));
                got.push({ slot: view.getUint8(off), x: view.getInt32(off + 1, true), y: view.getInt32(off + 5, true), mass: view.getUint32(off + 9, true), nick: nick });
                off += 14 + len * 2;
            }
            var list = this._lmTeamUnits || (this._lmTeamUnits = []), now = Date.now();
            var head = view.getUint32(13, true);
            if (head > 249999) head = 0;
            var headKey = view.getInt32(5, true) + ',' + view.getInt32(9, true) + ',' + head;
            /* the slots this block carries (#240: a list, not a bit per slot: up to 54) */
            var seen: number[] = [], recs: typeof got = [];
            for (k = 0; k < got.length; k++) {
                var g = got[k];
                if (!(g.slot >= 1 && g.slot <= maxSlot) || seen.indexOf(g.slot) !== -1 || g.mass < 1 || g.mass > 249999) continue;
                seen.push(g.slot);
                recs.push(g);
            }
            /* #255 R02, R06-R08: which send (_lmTeamSendOf, decided by the caller before the record was applied; a
             * block's content is no order, so no content is refused for being seen before: a player back where and
             * what he was counts again) */
            var b = bind || this._lmTeamSendOf(view, owner, now);
            var S = owner._lmTeamSnap;
            if (!b.ok || !b.gen || !S) return;
            var snapSlots: Array<{ slot: number; nick: string; mass: number }> = [];
            /* #255 R36: a player sent without a nick keeps none (the sender sends an empty one on purpose): not his owner's */
            for (k = 0; k < recs.length; k++) snapSlots.push({ slot: recs[k].slot, nick: recs[k].nick, mass: recs[k].mass });
            var blk: LmTeamSnapBlock = { gen: b.gen, sure: b.sure, head: head, key: headKey, at: now, slots: snapSlots };
            /* #255 R11: a block of a newer send settles the one before (the sender writes a send's blocks at once): its
             * versions (bits 1 and 2) are kept for the open-send rule of _lmTeamUnitsTick */
            var o1 = S.v1 || S.e1 || null, o2 = S.v2 || S.e2 || null, og = Math.max(o1 ? o1.gen : 0, o2 ? o2.gen : 0);
            if (og && b.gen > og) S.prevVer = (o1 && o1.gen === og ? 1 : 0) | (o2 && o2.gen === og ? 2 : 0);
            var snap = snapSlots.length ? blk : null;
            /* #255 R11 (review 7720683191): an empty block keeps its send (e1 / e2): "this version has none in that send",
             * not "nothing known" */
            if (ver === 1) { S.v1 = snap; S.e1 = snap ? null : blk; } else { S.v2 = snap; S.e2 = snap ? null : blk; }
            S.lost &= ver === 1 ? 2 : 1;
            /* the minimap entries: at most 3 owners of the most players (3 x 53, LM_MB_MAX_PLAYERS 54). #255 R05: beyond,
             * the owner with the most entries gives up his oldest (never all of one owner first); the team list
             * total comes from the blocks above, never from these entries */
            var cap = 3 * ((typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 54) - 1);
            for (k = 0; k < recs.length; k++) {
                var r = recs[k];
                var key = owner.id + ':' + r.slot, at = -1;
                for (i = 0; i < list.length; i++) if (list[i].id === key) { at = i; break; }
                if (at < 0) {
                    if (list.length >= cap) {
                        /* #255 R39: at the cap another owner gives up his oldest entry only while he has at least two more
                         * than this owner; else this player gets no entry. The shares settle within one of each other and
                         * the entries kept stay (before, owners took entries from each other on every block: every entry
                         * was made again each second, with its interpolation and nick picture) */
                        var counts: Record<string, number> = Object.create(null), most = '', mostN = 0, ok, mine = 0;
                        for (i = 0; i < list.length; i++) { ok = String(list[i]._lmTeamOwner); counts[ok] = (counts[ok] || 0) + 1; }
                        ok = String(owner.id);
                        mine = counts[ok] || 0;
                        for (var oc in counts) if (oc !== ok && counts[oc] > mostN) { mostN = counts[oc]; most = oc; }
                        if (mostN < mine + 2) continue;
                        var drop = -1;
                        for (i = 0; i < list.length; i++) {
                            if (String(list[i]._lmTeamOwner) !== most) continue;
                            if (drop < 0 || (list[i].updateTime || 0) < (list[drop].updateTime || 0)) drop = i;
                        }
                        if (drop >= 0) list.splice(drop, 1);
                    }
                    var made = /** @type {LmTeamUnit} */ ((new (minimapCell as unknown as new (envId: string | number, cb: string, i: string, s: string) => minimapCell)(key, '', '', '')) as LmTeamUnit);
                    made._lmTeamOwner = owner.id;
                    made._lmTeamSlot = r.slot;
                    at = list.push(made) - 1;
                }
                var u = list[at];
                u.nick = r.nick;
                u.setColor(owner.color, owner.customColor);
                u.setPosition(r.x / this.lmTeamScale(0), r.y / this.lmTeamScale(1));
                u.mass = r.mass;
                u.alive = true;
                u.updateTime = now;
                u.lbgpi = owner.lbgpi;
                u._lmTeamVer = ver;
            }
            /* the owner's players this kind of block carried before and not now died or closed (a player
             * that moved to the other block is that block's now) */
            for (i = list.length - 1; i >= 0; i--) {
                var li = list[i];
                if (li._lmTeamOwner === owner.id && (li._lmTeamVer || 1) === ver && seen.indexOf(li._lmTeamSlot) === -1) list.splice(i, 1);
            }
        },
        /* #255 R03, R08, R10 (reviews 7707671366, 7711121540, 7715915028): his life ended (his death record, readPpv7):
         * his blocks, his total and his players' minimap entries go together, and no block of his is taken until his
         * next position record lifts it, at most 3 s (_lmTeamSendOf), so one sent before the death that comes later
         * over the other route revives nothing. A rename is no end of his life (updateTeamPlayer) */
        _lmTeamSnapDrop(owner, now) {
            if (!owner) return;
            owner._lmTeamDeadAt = now > 0 ? now : 1;
            var units = this._lmTeamUnits;
            if (units) for (var ui = units.length - 1; ui >= 0; ui--) {
                if (units[ui]._lmTeamOwner === owner.id) units.splice(ui, 1);
            }
            var S = owner._lmTeamSnap;
            if (!S) return;
            S.v1 = S.v2 = S.e1 = S.e2 = null;
            S.pUsed = 3;
            S.lastVer = 0;
            S.agg = -1; S.aggAt = 0; S.aggSlots = null; S.prevVer = 0;
            /* #255 R18: a version lost in the life that ended is no evidence about the next life */
            S.lost = 0;
        },
        /* #141 item 12, once a second (updateTeamPlayers, after the owners' rows): teammates' players with
         * no block for 3 s, or whose owner left the relay list (opcode 12, a flush), are dropped; while we
         * are in Practice or a replay all are. #255: the others are no rows of their own (the same teammate
         * twice, and while he switched players his new position record came before his new block, so the
         * player now in that record was still in the old block: the same nick, mass and place twice and a
         * wrong total). The owner's one row (by his relay id only, never by nick, place or mass) shows the
         * mass of all his players: the record in front of the block plus the block, both from one send, so
         * a switch, a late or lost block or a block by another route counts no player twice; the position
         * record that arrives alone (owner.mass) does not change it. #255 R02 (review 7707671366): from the
         * owner's blocks (_lmTeamSnap), not from the minimap entries (R05: those are capped); a version 1 and a
         * version 2 block of different sends hold the last total of one send (3 s), and with none (just joined,
         * or held too long) the newest block alone counts (its own send: no players of two sends added up). An
         * owner whose own record went stale while his blocks still come (another route) keeps a row from them.
         * The minimap entries, the Team Target and the row's place stay per player (the owner's record: the
         * player he controls). _lmSlots: each player's nick and mass of that same send (the first: the record's,
         * unnamed, R16) */
        _lmTeamUnitsTick(now) {
            var list = this._lmTeamUnits;
            var st = typeof lmSessionType === 'function' ? lmSessionType() : '';
            var off = st === 'practice' || st === 'replay';
            var i, k;
            if (list) for (i = list.length - 1; i >= 0; i--) {
                var u = list[i];
                /* #255 R28: a clock set back expires them as it expires the blocks (now < its time) */
                if (off || now - (u.updateTime || 0) >= 3000 || now < (u.updateTime || 0) || this.checkPlayerID(u._lmTeamOwner) === null) list.splice(i, 1);
            }
            for (var p = 0; p < this.teamPlayers.length; p++) {
                var owner = this.teamPlayers[p], S = owner ? owner._lmTeamSnap : null;
                if (!S) continue;
                if (off) { owner._lmTeamSnap = null; continue; }
                /* lost: a version whose block expired (not one an empty block ended): its players are not known */
                if (S.v1 && (now - S.v1.at >= 3000 || now < S.v1.at)) { S.v1 = null; S.lost |= 1; }
                if (S.v2 && (now - S.v2.at >= 3000 || now < S.v2.at)) { S.v2 = null; S.lost |= 2; }
                var s1 = S.v1, s2 = S.v2;
                if (!s1 && !s2) {
                    S.agg = -1; S.aggSlots = null;
                    /* #255 R44 (review 7753628430): every block expired with none ending it (S.lost: not an empty block,
                     * not his death, never a peer without blocks): his row keeps the mass of his record, marked approximate
                     * (_lmAggExact false: ~) until a block or his death settles it */
                    if (S.lost) for (i = 0; i < this.top5.length; i++) if (this.top5[i] && this.top5[i].id === owner.id) { this.top5[i]._lmAggExact = false; break; }
                    continue;
                }
                var total = 0, slots: Array<{ nick: string; mass: number }> = [], from: LmTeamSnapBlock[] = [], exact = false;
                /* #255 R11 (review 7720683191): the send is the newest gen of either version's newest block, an empty one
                 * included (e1 / e2: an empty block is "none in that send", not "nothing known"). A version whose newest
                 * block is a non-empty one of an older send is not part of this send yet (late or lost): its old players
                 * are never added to this send's record (it gave the old head 600 + the old version 2 900 = 1,500 exact
                 * after a newer empty version 1). A version with no block in this send whose newest block was empty (or
                 * none came) has none, once the send is settled: 250 ms after its first block (the sender writes all its
                 * blocks at once); before that, a block of it may still come */
                var b1 = s1 || S.e1 || null, b2 = s2 || S.e2 || null;
                var G = Math.max(b1 ? b1.gen : 0, b2 ? b2.gen : 0);
                var in1 = !!b1 && b1.gen === G, in2 = !!b2 && b2.gen === G;
                var behind = (!in1 && !!s1) || (!in2 && !!s2);
                /* on the full route (blocks bound to his plain record) a newer plain record whose blocks did not follow
                 * within 250 ms: a version that had players has a block of that send late or lost */
                if (!behind && ((in1 && b1!.sure) || (in2 && b2!.sure)) && S.pGen > G && now >= S.pAt && now - S.pAt >= 250) behind = true;
                var sendAt = Math.min(in1 ? b1!.at : Infinity, in2 ? b2!.at : Infinity);
                var open = !behind && (!in1 || !in2) && now >= sendAt && now - sendAt < 250;
                /* #255 R07 (reviews 7711121540, 7715915028): two blocks are one send only with one gen, the same 17 bytes
                 * and the sender's split (_lmTeamUnitsOut: no slot in both, a version 2 slot of 1-6 only behind a full
                 * version 1 block of five); each slot counts once. Exact only when the send is proven (both bound to one
                 * plain record: sure) or one version stands alone; an inferred pair, a held total or the newest block
                 * alone is not (row._lmAggExact false) */
                var one = !behind;
                if (one && in1 && in2 && b1!.key !== b2!.key) one = false;
                if (one && s1 && s2) {
                    for (i = 0; i < s2.slots.length && one; i++) {
                        var sl = s2.slots[i].slot;
                        if (sl <= 6 && s1.slots.length < 5) one = false;
                        for (k = 0; k < s1.slots.length && one; k++) if (s1.slots[k].slot === sl) one = false;
                    }
                }
                if (one && !in1 && !in2) one = false;
                if (one) {
                    if (s1 && in1) from.push(s1);
                    if (s2 && in2) from.push(s2);
                    if (!from.length) from.push((in1 ? b1 : b2)!);
                    exact = !S.lost && (!(in1 && in2) || (b1!.sure && b2!.sure));
                    /* an open send (a version that may still come) is exact only when the send before it had the same
                     * versions (S.prevVer, kept by _lmTeamUnitsIn when a newer send began): the sender's versions change
                     * only when a sixth or a seventh-slot player comes or goes (documented limit: within those 250 ms
                     * such a change is not seen yet) */
                    if (open && exact) exact = S.prevVer === ((in1 ? 1 : 0) | (in2 ? 2 : 0));
                } else if (S.agg >= 0 && S.aggSlots && now - S.aggAt < 3000 && now >= S.aggAt) {
                    total = S.agg;
                    slots = S.aggSlots.slice();
                } else {
                    var nb = !s1 ? s2! : !s2 ? s1 : (s1.gen > s2.gen ? s1 : s2);
                    from.push(nb);
                }
                if (from.length) {
                    total = from[0].head;
                    /* #255 R16 (reassessments 7729977752, 7747996565): the record's player has no nick of his own: opcode 30
                     * carries his owner's, which is his P1's (sendPlayerNick), and the block leaves the record's player out
                     * by slot, so a block without slot 1 is either P1 in front or P1 dead (_lmTeamUnitsOut). He is listed
                     * unnamed; the row keeps the owner's nick and the total (video-skins.ts names him by the row) */
                    slots.push({ nick: '', mass: from[0].head });
                    for (k = 0; k < from.length; k++) {
                        for (i = 0; i < from[k].slots.length; i++) {
                            total += from[k].slots[i].mass;
                            slots.push({ nick: from[k].slots[i].nick, mass: from[k].slots[i].mass });
                        }
                    }
                    /* a settled total of one send only (both versions of one send, or one version alone) is the one
                     * held; its time is that send's (its blocks'), not this tick's */
                    if (one && !open) { S.agg = total; S.aggAt = sendAt; S.aggSlots = slots.slice(); }
                }
                var row: LmTop5Row | null = null;
                for (i = 0; i < this.top5.length && !row; i++) if (this.top5[i] && this.top5[i].id === owner.id) row = this.top5[i];
                if (!row) {
                    row = { id: owner.id, nick: owner.nick, x: owner.x, y: owner.y, mass: 0, color: owner.color, skin: owner.skinURL, gameSkin: owner._lmGameSkin || '', lbgpi: owner.lbgpi };
                    this.top5.push(row);
                }
                row.mass = total;
                row._lmSlots = slots;
                row._lmAggExact = exact;
            }
        },
        /*
         * ═══════════════════════════════════════════════════════════════
         * MAP ORIENTATION / MINIMAP COORDINATE SYNCHRONISATION
         * ═══════════════════════════════════════════════════════════════
         *
         * Agar.io can expose equivalent worlds with X and/or Y mirrored.
         *
         * Legend Mod represents the four transformations as:
         *
         *     vnr 0 = [0, 0]   normal
         *     vnr 1 = [1, 0]   mirror X
         *     vnr 2 = [1, 1]   mirror X + Y
         *     vnr 3 = [0, 1]   mirror Y
         *
         * IMPORTANT:
         *
         * window.legendmod.vector is a LOOKUP TABLE.
         *
         * It must never be modified to represent current state.
         * The old implementation did:
         *
         *     var mat = vector[vnr];
         *     mat[0] = ...
         *
         * which modifies the lookup-table row itself because arrays are
         * references in JavaScript.  After several rotations, vector[] can
         * therefore stop meaning [normal, X, XY, Y].
         *
         * The code below treats vector as immutable and changes ONLY vnr.
         */

        dematrix(mat) {
            if (
                !mat ||
                mat.length < 2
            ) {
                return 0;
            }

            var flipX =
                !!mat[0];

            var flipY =
                !!mat[1];

            if (
                !flipX &&
                !flipY
            ) {
                return 0;
            }

            if (
                flipX &&
                !flipY
            ) {
                return 1;
            }

            if (
                flipX &&
                flipY
            ) {
                return 2;
            }

            return 3;
        },

        /*
         * Return canonical flip state without trusting a possibly modified
         * vector[] row left by old/hot-reloaded code.
         */
        _getRotationMatrix(vnr) {
            switch (
                Number(vnr)
            ) {
                case 1:
                    return [
                        true,
                        false
                    ];

                case 2:
                    return [
                        true,
                        true
                    ];

                case 3:
                    return [
                        false,
                        true
                    ];

                case 0:
                default:
                    return [
                        false,
                        false
                    ];
            }
        },

        /*
         * Restore the public vector lookup table to its canonical values.
         *
         * This also repairs a table already corrupted by the previous
         * setvnr()/settechvnr() implementation during a hot reload.
         */
        _resetRotationVectorTable() {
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
        },

        /*
         * Change local world orientation to an ABSOLUTE vnr.
         *
         * Friend/minimap coordinates are deliberately NOT transformed.
         * They are the external reference frame that our world must match.
         */
        _applyAbsoluteVnr(newVnr) {
            newVnr =
                Number(newVnr);

            if (
                !Number.isFinite(
                    newVnr
                ) ||
                newVnr < 0 ||
                newVnr > 3
            ) {
                return false;
            }

            newVnr =
                newVnr | 0;

            var oldVnr =
                Number(
                    window.legendmod.vnr
                );

            if (
                !Number.isFinite(
                    oldVnr
                ) ||
                oldVnr < 0 ||
                oldVnr > 3
            ) {
                oldVnr = 0;
            }

            oldVnr =
                oldVnr | 0;

            var oldMat =
                this._getRotationMatrix(
                    oldVnr
                );

            var newMat =
                this._getRotationMatrix(
                    newVnr
                );

            /*
             * Always repair the canonical public table before exposing
             * the new vnr.
             */
            this._resetRotationVectorTable();

            if (
                oldVnr === newVnr
            ) {
                window.legendmod.vnr =
                    newVnr;

                return false;
            }

            window.legendmod.vnr =
                newVnr;

            /*
             * Convert every LOCAL world-coordinate store from the old
             * orientation into the new one.
             *
             * translateX/translateY are self-inverse, so an axis changes
             * exactly when oldFlip XOR newFlip is true.
             */
            this._retranslateAllOnFlip(
                oldMat[0],
                oldMat[1],
                newMat
            );

            return true;
        },

        /*
         * The absolute vnr that turns our RAW quadrant fingerprint `own`
         * (window.legendmod.bgpi) into a teammate's quadrant `b` (what its
         * opcode 43 carries: its fingerprint in the frame it draws in).
         * -1: one of them is not a quadrant.
         *
         * Quadrants from calculatebgpi():
         *
         *     0 = right / top
         *     1 = left  / top
         *     2 = left  / bottom
         *     3 = right / bottom
         *
         * The transform is whether the two disagree on the horizontal
         * and/or vertical half of the map.
         */
        _lmVnrFor(bIn, ownIn) {
            var b = Number(bIn), own = Number(ownIn);
            if (!Number.isInteger(b) || b < 0 || b > 3 || !Number.isInteger(own) || own < 0 || own > 3) return -1;
            var needFlipX = (b === 1 || b === 2) !== (own === 1 || own === 2);
            var needFlipY = (b === 2 || b === 3) !== (own === 2 || own === 3);
            return needFlipX ? (needFlipY ? 2 : 1) : (needFlipY ? 3 : 0);
        },

        /*
         * Align our local Agar.io orientation with the orientation reported
         * by a teammate (b = its lbgpi) and lock it (setrot): the one
         * alignment commit of updatevnr. The transform is absolute
         * (_applyAbsoluteVnr): the same evidence again changes nothing.
         */
        setvnr(b) {
            var targetVnr = this._lmVnrFor(b, window.legendmod.bgpi);
            if (targetVnr < 0) return false;
            window.legendmod.setrot = 1;
            window.legendmod.rotcnt = 0;
            this._applyAbsoluteVnr(targetVnr);
            return true;
        },

        /*
         * Our orientation as teammates must read it (opcode 43): the raw
         * fingerprint (bgpi) moved into the frame we draw and send every
         * position, wave and ping in (vnr applied). A teammate's setvnr()
         * turns its own frame into this one. The raw bgpi was sent before:
         * a sender that was itself rotated (a manual rotation, or two
         * players who turned to each other at their first exchange: both
         * then drew the other's raw frame and stayed mirrored for good)
         * aligned its teammates to a frame it did not send in.
         * -1: not known (bgpi 4 while the top player crosses a centre line).
         */
        _lmShownBgpi(raw, vnr) {
            var q = Number(raw), v = Number(vnr);
            if (!Number.isInteger(q) || q < 0 || q > 3) return -1;
            var mat = this._getRotationMatrix(Number.isInteger(v) && v >= 0 && v <= 3 ? v : 0);
            var left = (q === 1 || q === 2) !== mat[0];
            var bottom = (q === 2 || q === 3) !== mat[1];
            return left ? (bottom ? 2 : 1) : (bottom ? 3 : 0);
        },

        /*
         * Re-translate all LOCAL world coordinate stores when one or both
         * orientation axes change.
         *
         * DO NOT add application.teamPlayers here.
         *
         * Their coordinates came from the relay and are the reference
         * coordinates against which our local world is being corrected.
         */
        _retranslateAllOnFlip(
            oldFlipX,
            oldFlipY,
            newMat
        ) {
            var legendmod =
                window.legendmod;

            if (
                !legendmod ||
                !newMat
            ) {
                return;
            }

            var newFlipX =
                !!newMat[0];

            var newFlipY =
                !!newMat[1];

            var xFlipped =
                !!oldFlipX !==
                newFlipX;

            var yFlipped =
                !!oldFlipY !==
                newFlipY;

            if (
                !xFlipped &&
                !yFlipped
            ) {
                return;
            }

            legendmod._lmCoordRev = ((legendmod._lmCoordRev || 0) + 1) | 0;

            /*
             * 0. A connection whose border is not known yet (connecting,
             * reconnecting, waiting for the main border) holds its cells as
             * they came: spect.js getX is the identity until then, without
             * the flip, and its border places them from that frame
             * (_lmReproject). They are not drawn positions, so they are not
             * flipped (flipped, the border took the flipped place as the raw
             * one: drawn across the map, a pellet for good). Cells of its
             * earlier socket (removal fade) were drawn: they are flipped.
             */
            var sps =
                typeof window.spects !== 'undefined' && window.spects ? window.spects : null;
            /** @type {Record<number, unknown> | null} connection number -> its connectionGeneration */
            var unplaced: Record<number, unknown> | null = null;
            for (var si = 0; sps && si < sps.length; si++) {
                if (sps[si] && sps[si].number > 0 && !sps[si].mapOffsetFixed) {
                    (unplaced || (unplaced = {}))[sps[si].number] = sps[si].connectionGeneration;
                }
            }
            /** @param {LmCell} c */
            var isUnplaced = function (c: LmCell) {
                if (!unplaced) return false;
                var n = typeof c._lmSrc === 'number' && c._lmSrc > 0 ? c._lmSrc : (typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0);
                return n > 0 && Object.prototype.hasOwnProperty.call(unplaced, n) && c._lmGen === unplaced[n];
            };
            /* Transform outstanding handover displacements on exactly the placed cells
             * whose positions are flipped below. Unplaced cells still use raw coordinates. */
            if (typeof _lmMbEase !== 'undefined' && typeof _lmMbEase.reproject === 'function') {
                _lmMbEase.reproject(xFlipped ? -1 : 1, yFlipped ? -1 : 1, function (cell: LmCell) {
                    return !isUnplaced(cell) && !!legendmod.indexedCells && legendmod.indexedCells[cell.id] === cell;
                });
            }
            /* the jelly perimeter (its points and the centre of its last step) is drawn too:
             * left, the next step laid it out and dented it at the old place */
            /** @param {LmCell} c a cell (its jelly points) */
            var flipJelly = function (c: LmCell) {
                var pts = c.points;
                for (var pj = 0; pts && pj < pts.length; pj++) {
                    var jp = pts[pj];
                    if (jp) lmCoords.reflectPoint(jp, xFlipped, yFlipped);
                }
                if (xFlipped && typeof c._lmJellyCX === 'number' && Number.isFinite(c._lmJellyCX)) c._lmJellyCX = legendmod.translateX(c._lmJellyCX);
                if (yFlipped && typeof c._lmJellyCY === 'number' && Number.isFinite(c._lmJellyCY)) c._lmJellyCY = legendmod.translateY(c._lmJellyCY);
                if (typeof lmJellyReindexAfterTransform === 'function') lmJellyReindexAfterTransform(c, xFlipped ? -1 : 1, yFlipped ? -1 : 1,
                    xFlipped ? legendmod.translateX(c.x) : c.x, yFlipped ? legendmod.translateY(c.y) : c.y);
            };

            /*
             * 1. ALL indexed live/removed world cells.
             *
             * Update both interpolated and target positions.
             */
            if (
                legendmod.indexedCells
            ) {
                for (
                    var id in
                    legendmod.indexedCells
                ) {
                    if (
                        !Object.prototype
                            .hasOwnProperty
                            .call(
                                legendmod.indexedCells,
                                id
                            )
                    ) {
                        continue;
                    }

                    var cell =
                        legendmod.indexedCells[
                            id
                        ];

                    if (!cell || isUnplaced(cell)) {
                        continue;
                    }

                    flipJelly(cell);

                    /* now, target, old and interpolation start reflected, the extrapolation velocity's sign
                     * turned: the converter's one reflection of a drawn cell (#253 ROOT-A09-07) */
                    lmCoords.reflectCell(cell, xFlipped, yFlipped);
                }
            }

            /*
             * 1b. Cells still animating their removal (not in indexedCells).
             */
            if (
                legendmod.removedCells
            ) {
                for (var ri = 0; ri < legendmod.removedCells.length; ri++) {
                    var rc = legendmod.removedCells[ri];
                    if (!rc || isUnplaced(rc)) continue;
                    flipJelly(rc);
                    lmCoords.reflectCell(rc, xFlipped, yFlipped);
                }
            }

            /*
             * 1c. Death markers: stored in the local frame plus the map offset.
             */
            if (this.deathLocations && this.deathLocations.length) {
                var dOffX = LM.isLegendWorld ? 0 : (ogario.mapOffsetX || 0);
                var dOffY = LM.isLegendWorld ? 0 : (ogario.mapOffsetY || 0);
                for (var di = 0; di < this.deathLocations.length; di++) {
                    var dl = this.deathLocations[di];
                    if (!dl) continue;
                    if (xFlipped && dl.x != null) dl.x = legendmod.translateX(dl.x - dOffX) + dOffX;
                    if (yFlipped && dl.y != null) dl.y = legendmod.translateY(dl.y - dOffY) + dOffY;
                }
            }

            /*
             * 1d. #229 F11: own minimap drawings (app-minimap.js lmMdSend), kept in world units of
             * the frame they were drawn in (lmMdToWorld: (local + lmWaveOffset) * lmTeamScale), like
             * own pings and waves turn with our local frame. A teammate's stroke came from the relay
             * in the team frame our world is being aligned to: it stays, as teamPlayers do.
             */
            var md = this._lmMd;
            if (md && md.strokes && md.strokes.length && (xFlipped || yFlipped)) {
                var mdKX = this.lmTeamScale(0), mdKY = this.lmTeamScale(1);
                var mdOffX = this.lmWaveOffsetX(), mdOffY = this.lmWaveOffsetY();
                for (var mi = 0; mi < md.strokes.length; mi++) {
                    var sk = md.strokes[mi];
                    if (!sk || !sk.own || !sk.pts) continue;
                    for (var mj = 0; mj + 1 < sk.pts.length; mj += 2) {
                        if (xFlipped) sk.pts[mj] = Math.round((legendmod.translateX(sk.pts[mj]! / mdKX - mdOffX) + mdOffX) * mdKX);
                        if (yFlipped) sk.pts[mj + 1] = Math.round((legendmod.translateY(sk.pts[mj + 1]! / mdKY - mdOffY) + mdOffY) * mdKY);
                    }
                }
            }

            /*
             * 2. Ghost cells.
             */
            if (
                legendmod.ghostCells
            ) {
                for (
                    var gi = 0;
                    gi <
                    legendmod.ghostCells.length;
                    gi++
                ) {
                    var ghost =
                        legendmod.ghostCells[
                            gi
                        ];

                    if (ghost) lmCoords.reflectPoint(ghost, xFlipped, yFlipped);
                }
            }

            /*
             * 3. Predicted ghost cells.
             */
            if (
                window.predictedGhostCells
            ) {
                for (
                    var pi = 0;
                    pi <
                    window.predictedGhostCells.length;
                    pi++
                ) {
                    var predicted =
                        window.predictedGhostCells[
                            pi
                        ];

                    if (predicted) lmCoords.reflectPoint(predicted, xFlipped, yFlipped);
                }
            }

            /*
             * 4. Primary player aggregate coordinates.
             *
             * These are derived from world-cell coordinates but may survive
             * until the next player-position calculation, so keep them
             * synchronous with the flip.
             */
            if (xFlipped) {
                if (
                    legendmod.playerX != null
                ) {
                    legendmod.playerX =
                        legendmod.translateX(
                            legendmod.playerX
                        );
                }

                if (
                    legendmod.playerXTrue != null
                ) {
                    legendmod.playerXTrue =
                        legendmod.translateX(
                            legendmod.playerXTrue
                        );
                }
            }

            if (yFlipped) {
                if (
                    legendmod.playerY != null
                ) {
                    legendmod.playerY =
                        legendmod.translateY(
                            legendmod.playerY
                        );
                }

                if (
                    legendmod.playerYTrue != null
                ) {
                    legendmod.playerYTrue =
                        legendmod.translateY(
                            legendmod.playerYTrue
                        );
                }
            }

            /*
             * 5. Camera position.
             *
             * Without this the cells are correct but one frame can jump to
             * the opposite side of the map.
             */
            if (xFlipped) {
                if (
                    legendmod.viewX != null
                ) {
                    legendmod.viewX =
                        legendmod.translateX(
                            legendmod.viewX
                        );
                }

                if (
                    legendmod.viewXTrue != null
                ) {
                    legendmod.viewXTrue =
                        legendmod.translateX(
                            legendmod.viewXTrue
                        );
                }
            }

            if (yFlipped) {
                if (
                    legendmod.viewY != null
                ) {
                    legendmod.viewY =
                        legendmod.translateY(
                            legendmod.viewY
                        );
                }

                if (
                    legendmod.viewYTrue != null
                ) {
                    legendmod.viewYTrue =
                        legendmod.translateY(
                            legendmod.viewYTrue
                        );
                }
            }

            /*
             * Keep renderer camera cache synchronous if it currently exists.
             */
            if (
                typeof drawRender !==
                    'undefined' &&
                drawRender
            ) {
                if (
                    xFlipped &&
                    drawRender.camX != null
                ) {
                    drawRender.camX =
                        legendmod.translateX(
                            drawRender.camX
                        );
                }

                if (
                    yFlipped &&
                    drawRender.camY != null
                ) {
                    drawRender.camY =
                        legendmod.translateY(
                            drawRender.camY
                        );
                }
            }
            /*
             * 5a. World Spectate pan (Legend World / Expanding Land): an offset from
             * viewX/viewY, so the camera point is view + pan. Flipped with the view
             * (translate(view + pan) = translate(view) - pan): the spectate view stays
             * on the same place.
             */
            lmCoords.panFlip(legendmod, xFlipped, yFlipped);
            /*
             * 5b. What is sent between frames: the cursor (getCursorPosition, each
             * frame), a running line split's locked target, and each placed unit's
             * centre (spect.js calculatePlayerMassAndPosition, each frame), which its
             * cursor loop sends every 40 ms (hold, freeze, keep moving, pause). Left,
             * the main socket and the units aimed at the mirrored place until the
             * next frame; a hidden tab draws none (teammate orientation still runs).
             * Flipped, they keep aiming at the same server point; each unit's held camera box too, placed or not (B007).
             */
            if (xFlipped && Number.isFinite(legendmod.cursorX)) legendmod.cursorX = legendmod.translateX(legendmod.cursorX);
            if (yFlipped && Number.isFinite(legendmod.cursorY)) legendmod.cursorY = legendmod.translateY(legendmod.cursorY);
            var lst = legendmod.lineSplitTarget;
            if (lst) {
                if (xFlipped && Number.isFinite(lst.x)) lst.x = legendmod.translateX(lst.x);
                if (yFlipped && Number.isFinite(lst.y)) lst.y = legendmod.translateY(lst.y);
            }
            /* the free spectate follows' held spots (drawn coordinates, sent each frame while the
             * player is not seen: the leaderboard follow's last place of his ghost, _lmSpecLbPt; the
             * clicked player's last centre and history chain, _lmSpecCell): left, the camera went to the
             * mirrored place and returning cells mismatched old cellHist / canonHist (#146 LM-B21) */
            var lbPt = legendmod._lmSpecLbPt;
            if (lbPt) {
                if (xFlipped && Number.isFinite(lbPt.x)) lbPt.x = legendmod.translateX(lbPt.x);
                if (yFlipped && Number.isFinite(lbPt.y)) lbPt.y = legendmod.translateY(lbPt.y);
            }
            // The death snapshot may be used after the map flips but before Watch
            // killer is clicked. Reproject it in the same frame as the live follows.
            var deathKiller = legendmod._lmKiller;
            if (deathKiller && deathKiller.seq === (legendmod._connectSeq || 0) &&
                deathKiller.coordRev === ((legendmod._lmCoordRev - 1) | 0)) {
                if (xFlipped && typeof deathKiller.x === 'number' && Number.isFinite(deathKiller.x)) deathKiller.x = legendmod.translateX(deathKiller.x);
                if (yFlipped && typeof deathKiller.y === 'number' && Number.isFinite(deathKiller.y)) deathKiller.y = legendmod.translateY(deathKiller.y);
                deathKiller.coordRev = legendmod._lmCoordRev;
            }
            var specCur: LmSpecCellRecord | null | undefined = legendmod._lmSpecCell;
            while (specCur) {
                if (xFlipped && Number.isFinite(specCur.x)) specCur.x = legendmod.translateX(specCur.x);
                if (yFlipped && Number.isFinite(specCur.y)) specCur.y = legendmod.translateY(specCur.y);
                specCur.coordRev = legendmod._lmCoordRev;
                if (specCur.cellHist) {
                    for (var chKey in specCur.cellHist) {
                        var chEnt = specCur.cellHist[chKey];
                        if (!chEnt) continue;
                        if (xFlipped && Number.isFinite(chEnt.x)) chEnt.x = legendmod.translateX(chEnt.x);
                        if (yFlipped && Number.isFinite(chEnt.y)) chEnt.y = legendmod.translateY(chEnt.y);
                    }
                }
                if (specCur.canonHist) {
                    for (var cnhKey in specCur.canonHist) {
                        var cnhEnt = specCur.canonHist[cnhKey];
                        if (!cnhEnt) continue;
                        if (xFlipped && Number.isFinite(cnhEnt.x)) cnhEnt.x = legendmod.translateX(cnhEnt.x);
                        if (yFlipped && Number.isFinite(cnhEnt.y)) cnhEnt.y = legendmod.translateY(cnhEnt.y);
                    }
                }
                specCur = specCur.next;
            }
            /* the hold point (targetX/Y, drawn coordinates, set once from the player's centre by
             * Pause or a dead target: resetTargetPosition), which sendPosition sends every 40 ms
             * while paused: left, the paused player ran to the mirrored place. A live teammate
             * target is the teammate's position (not flipped, as application.teamPlayers) and is
             * set again with each of its updates. */
            if (legendmod.pause || !legendmod.targeting || this.targetStatus === 2) {
                if (xFlipped && Number.isFinite(legendmod.targetX)) legendmod.targetX = legendmod.translateX(legendmod.targetX);
                if (yFlipped && Number.isFinite(legendmod.targetY)) legendmod.targetY = legendmod.translateY(legendmod.targetY);
            }
            /* the last Limit position direction (_lmLineDir: 0 up, then clockwise in eighths, drawn
             * coordinates), kept while the cursor rests on the cell: mirrored with the map, or the
             * cell turned to the mirrored server direction. The keep-moving offsets (distX/Y) are
             * server / world units and stay as they are. */
            /** @param {LmConnection | LmMbUnit | null | undefined} o the connection or a unit */
            var flipDir = function (o: LmConnection | LmMbUnit | null | undefined) {
                if (!o || !Number.isInteger(o._lmLineDir)) return;
                /* Number.isInteger checked it above */
                if (xFlipped) o._lmLineDir = (8 - /** @type {number} */ ((o._lmLineDir) as number)) % 8;
                if (yFlipped) o._lmLineDir = (12 - /** @type {number} */ ((o._lmLineDir) as number)) % 8;
            };
            flipDir(legendmod);
            for (si = 0; sps && si < sps.length; si++) {
                var sp = sps[si]; flipDir(sp); if (!sp) continue;
                if (typeof lmMbCameraHoldFlip === 'function') lmMbCameraHoldFlip(sp, xFlipped, yFlipped, legendmod);
                if (sp.mapOffsetFixed && xFlipped && Number.isFinite(sp.playerX)) sp.playerX = legendmod.translateX(sp.playerX);
                if (sp.mapOffsetFixed && yFlipped && Number.isFinite(sp.playerY)) sp.playerY = legendmod.translateY(sp.playerY);
            }
            var H = window._lmHooks; if (H && H.has('mapFlip')) H.emit('mapFlip', { conn: legendmod, x: xFlipped, y: yFlipped }); /* B008: the Director's own points */
            /* 5b-fx. Active spawn bursts: stored in the renderer's centred world frame; translate with Rotate Map */
            if (typeof drawRender !== 'undefined' && drawRender) {
                if (drawRender._spawnEffects && typeof drawRender._spawnEffects.rotate === 'function') {
                    drawRender._spawnEffects.rotate(function (x, y) {
                        return {
                            x: xFlipped && Number.isFinite(x) ? legendmod.translateX(x) : x,
                            y: yFlipped && Number.isFinite(y) ? legendmod.translateY(y) : y
                        };
                    });
                }
                if (drawRender._spawnEffect && drawRender._spawnEffect.active) {
                    if (xFlipped && Number.isFinite(drawRender._spawnEffect.x)) drawRender._spawnEffect.x = legendmod.translateX(drawRender._spawnEffect.x);
                    if (yFlipped && Number.isFinite(drawRender._spawnEffect.y)) drawRender._spawnEffect.y = legendmod.translateY(drawRender._spawnEffect.y);
                }
            }
            /* 5c. the minimap trails (drawn positions of the last minute): P1's and each unit's */
            /** @param {{ x: number, y: number }[] | null | undefined} trail */
            var flipTrail = function (trail: { x: number, y: number }[] | null | undefined) {
                for (var ti = 0; trail && ti < trail.length; ti++) {
                    if (!trail[ti]) continue;
                    if (xFlipped && Number.isFinite(trail[ti].x)) trail[ti].x = legendmod.translateX(trail[ti].x);
                    if (yFlipped && Number.isFinite(trail[ti].y)) trail[ti].y = legendmod.translateY(trail[ti].y);
                }
            };
            flipTrail(this._lmTrail);
            var mbTrails = typeof _lmMbTrails !== 'undefined' ? _lmMbTrails : null;
            for (var tj = 2; mbTrails && tj < mbTrails.length; tj++) if (mbTrails[tj]) flipTrail(/** @type {LmMbTrail} checked just before */ ((mbTrails[tj]) as LmMbTrail).pts);
            /* 5d. our own pings and waves (sendTeamPing / sendTeamWave: our frame, at most 20 and 30) turn
             * with the map; a teammate's (readWavePing, a team chat command) stays in the team's frame,
             * as application.teamPlayers: it is where the teammate marked it, the frame we turn into */
            var pings = legendmod._lmPings;
            for (var pk = 0; pings && pk < pings.length; pk++) {
                var pg = pings[pk];
                if (!pg || pg.own !== true) continue;
                if (xFlipped && Number.isFinite(pg.x)) pg.x = legendmod.translateX(pg.x);
                if (yFlipped && Number.isFinite(pg.y)) pg.y = legendmod.translateY(pg.y);
            }
            var waves = legendmod.Waves;
            for (var wk = 0; waves && wk < waves.length; wk++) {
                var wv = waves[wk];
                if (!wv || wv.sender !== 'wave:self') continue;
                if (xFlipped && Number.isFinite(wv.x)) wv.x = legendmod.translateX(wv.x);
                if (yFlipped && Number.isFinite(wv.y)) wv.y = legendmod.translateY(wv.y);
            }
            /* 6. the reconciled food list: its pellets are placed again where they are now */
            if (typeof lmFoodReplaceAll === 'function') lmFoodReplaceAll();
            /* and LM.food's box (calMinMax: the main server view) made again from where the pellets
             * are now, as after the tab snap: kept, it only grew from the pre-flip place, the main
             * view spanned both sides of the map and the hide step hid the Full Map cells between
             * them (rev: the GPU food copy is made again too) */
            if (typeof _lmFoodBox !== 'undefined') {
                _lmFoodBox.ok = false;
                _lmFoodBox.rev++;
            }
        },

        /*
         * Manual minimap/world orientation selector.
         *
         * OLD BUG:
         *
         *     var mat = vector[vnr];
         *     mat[0] = ...
         *
         * changed the vector lookup-table row itself and did NOT reliably
         * make vnr equal to b.
         *
         * This version applies b as an absolute canonical orientation.
         */
        settechvnr(b) {
            b =
                Number(b);

            if (
                !Number.isFinite(b) ||
                b < 0 ||
                b > 3
            ) {
                return false;
            }

            return this._applyAbsoluteVnr(
                b | 0
            );
        },

        /*
         * #213 the team orientation state of this game connection
         * (window.legendmod._lmOri). _lmConnResetOrientation drops it with
         * vnr and setrot on every new connection and counts _lmOriGen up:
         * evidence counted for an older connection (a teammate's _lmOriG) is
         * not used. why: 'founder' (we set the frame), 'peer' (aligned to a
         * teammate), 'merge' (a founder that gave way once), 'manual'.
         * commits: alignment commits (a no-op included); flips: those that
         * changed vnr.
         * #235 the local diagnostic of a pending one (updatevnr, a few
         * assignments a team tick; no identifiers, no payloads): pend why it
         * waits ('reference': our raw quadrant unknown, also for a founder
         * nobody joined, whose asks wait with their budget kept, 'relay': relay
         * closed, 'baseline': a teammate's quadrant held but no fresh record
         * of it yet, 'sample': one fresh sample, not two, 'candidate': two
         * ticks to the commit, 'conflict': teammates disagree, 'alone' /
         * 'stale': nobody with fresh evidence, founding counts down;
         * 'unconfirmed': a founder nobody joined spent its 30 asks while a
         * teammate showed a quadrant; '': set),
         * peers / samples / stale the living teammates with a quadrant, those
         * with a fresh sample and those whose quadrant got none for 12 s;
         * want: ask for samples (_lmOriAsk), asks / askAt how often and
         * when (retries: those of a spectating founder nobody joined); degraded
         * 'stale': founded while a teammate's quadrant could not be
         * confirmed (the merge rules still join its frame once).
         */
        _lmOriState() {
            var lm = window.legendmod;
            var gen = Number(lm._lmOriGen) || 0;
            var o = lm._lmOri;
            if (!o || o.gen !== gen) {
                o = lm._lmOri = {
                    gen: gen, why: '', joined: false, ownQ: -1, ownN: 0, ownSeq: 0, cand: -1, candN: 0, aloneN: 0, commits: 0, flips: 0,
                    pend: '', peers: 0, samples: 0, stale: 0, want: false, asks: 0, askAt: 0, retries: 0, degraded: ''
                };
            }
            return o;
        },

        /* owner 2026-12-14: the Rotate Map icon (#RotateLeft) is shown in an arena only until a Legend Mod
         * teammate's orientation applies there (ori.joined: we turned into a teammate's frame, a peer or a merge,
         * or a teammate joined ours); a new connection (_lmOriGen), Practice and replays show it again, and so
         * does no teammate at all. A class (ogario.v3.css), written on a change only, once a team tick */
        _lmRotateIconSync() {
            var lm = window.legendmod, o = lm && lm._lmOri;
            var sess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            var aligned = !!o && o.gen === (Number(lm._lmOriGen) || 0) && !!o.joined && sess !== 'practice' && sess !== 'replay';
            /* a page without the HUD (or a partial document of a node test): nothing to write */
            var el = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('RotateLeft') : null;
            if (el && el.classList.contains('lm-rotate-team-frame') !== aligned) el.classList.toggle('lm-rotate-team-frame', aligned);
            return aligned;
        },

        /* #235 ORI-N01: a pending client asks its teammates for the team frame: 43 255 (no quadrant of its own yet),
         * the 2 bytes a pending client sent before, routed as every 43 to the Agile relay only (never Delta's
         * socket). A teammate in a frame answers with its quadrant (sendPlayerPosition, _lmQNeeds), to a dead or
         * spectating asker too: a spectator gets fresh samples without a life and without made-up evidence. Only
         * while updatevnr waits for samples of a living teammate with a quadrant (ori.want); bounded per
         * connection: once a second for 8 times, then once in 10 s. true: sent.
         * #235 ORI-R235-01 (review 7686333143): spectating: no life of ours to send (sendPlayerPosition). Locked, only a
         * spectating founder nobody joined that founded degraded (a teammate's quadrant had no fresh record) asks on,
         * once in 10 s, at most 30 times (ori.retries): a teammate in a frame answers a spectator only on a request, so
         * without one its late-founder merge never got the records it needs (it waited for a spawn). A playing founder
         * sends its quadrant, which teammates in another frame answer (_lmQNeeds).
         * #235 ORI-R235-04 (review 7696427749): every spectating founder nobody joined, not only a degraded one: one that
         * founded before its teammate was there (the roster late, the teammate dead then) had no samples either */
        _lmOriAsk(spectating?: boolean) {
            var lm = window.legendmod;
            if (!lm || window.manualRotationLocked || lm.isLegendWorld || !this.playerID || !this.isSocketOpen()) return false;
            var ori = this._lmOriState();
            if (!ori.want) return false;
            /* #235 ORI-R235-07 (review 7701313413): want is the last team tick's; sendPlayerPosition asks before this
             * tick's updatevnr, so our raw quadrant is checked here too: unknown now (bgpi 4), no ask is sent or counted */
            var ownNow = Number(lm.bgpi);
            if (!(Number.isInteger(ownNow) && ownNow >= 0 && ownNow <= 3)) return false;
            var retry = !!lm.setrot;
            if (retry && (!spectating || ori.why !== 'founder' || ori.joined || ori.retries >= 30)) return false;
            var now = Date.now(), at = ori.askAt || 0;
            if (!(now < at || now - at >= (ori.asks < 8 && !retry ? 900 : 10000))) return false;
            var v = this.createView(2);
            v.setUint8(0, 43);
            v.setUint8(1, 255);
            var sent = this.sendBuffer(v);
            /* given to the relay (sent, or cached by the wrapper): sendPlayerPosition's own 43 255 (a change) is not sent behind it */
            if (sent) this._lmSentBgpi = 255;
            /* #235 ORI-R235-12 (review 7730801968): only a request handed to Agile spends the budget (_lmOriHanded) */
            if (!sent || !this._lmOriHanded()) return false;
            ori.asks++;
            if (retry) ori.retries++;
            ori.askAt = now;
            return true;
        },
        /* #235 ORI-R235-12 (review 7730801968): opcode 43 (an orientation request or answer) goes to the Agile relay only
         * (standby-server send). Through the relay wrapper it is handed to the transport only while its Agile connection
         * is ready (canSendAgile); otherwise the wrapper only caches it (the last one goes out when Agile is back), which
         * is no request of the ask budget and no answer of the refresh pacing. Any other socket: handed when sent */
        _lmOriHanded() {
            var s = this.socket as { isFake?: boolean; canSendAgile?: () => boolean } | null;
            return !(s && s.isFake === true && typeof s.canSendAgile === 'function') || !!s.canSendAgile();
        },
        /* an answer (43 with our quadrant): true only when it was handed to Agile */
        _lmOriSend(v) {
            var handed = this._lmOriHanded();
            return !!this.sendBuffer(v) && handed;
        },

        /* #213 ORI-R06: a teammate heard alive in the last 3 s (the evidence window of updatevnr) that may
         * still turn into our frame: one with no quadrant (a newcomer still pending, or a Delta or older one
         * that sends none), or one whose quadrant is in another frame than ours (a founder nobody joined,
         * which gives way once). #235 ORI-N01: or one that asked for ours in the last 3 s (_lmQReqAt: its
         * _lmOriAsk), alive or not: a spectator sends no position */
        _lmQNeeds(p, now) {
            if (!p) return false;
            var asked = typeof p._lmQReqAt === 'number' && now >= p._lmQReqAt && now - p._lmQReqAt < 3000;
            /* #235 ORI-R235-11: a position dated after now (the clock went back) is not heard */
            if (!asked && (!p.alive || !(p.mass > 0) || typeof p.updateTime !== 'number' || !(now >= p.updateTime && now - p.updateTime < 3000))) return false;
            var q = Number(p.lbgpi);
            if (!(Number.isInteger(q) && q >= 0 && q <= 3)) return true;
            var lm = window.legendmod, t = this._lmVnrFor(q, lm.bgpi);
            return t >= 0 && t !== lm.vnr;
        },

        /* #213 the one alignment of a pending (or a founder's merge): q, a teammate's quadrant, through
         * setvnr (absolute, locks setrot); a no-op when we are already in its frame */
        _lmOriCommit(q, why) {
            var lm = window.legendmod, ori = this._lmOriState(), before = lm.vnr;
            if (!this.setvnr(q)) return false;
            ori.why = why;
            ori.joined = true;
            ori.cand = -1;
            ori.candN = 0;
            ori.pend = '';
            ori.want = false;
            ori.degraded = '';
            ori.commits++;
            if (lm.vnr !== before) ori.flips++;
            return true;
        },

        /*
         * Team orientation (#213), once a team tick (updateTeamPlayers):
         * one frame per team, and a newcomer turns into it once.
         *
         * - Pending (setrot false: a new game connection,
         *   _lmConnResetOrientation): we send no quadrant (opcode 43 255,
         *   sendPlayerPosition), so only teammates with a set frame give
         *   one. When every teammate with a quadrant leads to the same vnr,
         *   and theirs and ours (bgpi) were each the same on two ticks in a
         *   row, on two ticks in a row, setvnr turns us into it and locks.
         *   Evidence is a fresh observation only: a living teammate whose
         *   last packet is under 3 s old, the relay open, and a quadrant
         *   counts once per record that carries one (_lmQSeq, readPpv7;
         *   a position packet is no orientation sample, ORI-R06) received
         *   after our own quadrant last changed (a cached value read again
         *   is no second sample). Locked teammates send theirs again while
         *   a teammate shows none (sendPlayerPosition, bounded), and to a
         *   pending one that asks (#235 _lmOriAsk: a spectator too).
         *   Teammates that disagree: we wait. Nobody with fresh evidence for
         *   six ticks in a row with the relay open and our own fingerprint
         *   known on each: our frame is the team's (founder), locked as it
         *   is, nothing turns. #235 ORI-N02: a quadrant only held (a
         *   baseline: the relay's snapshot, or one from before our quadrant
         *   changed) holds founding back for 12 s, a sample for 12 s after
         *   it; a baseline that never gets a fresh record no longer keeps
         *   us pending forever (diagnostic: ori.pend, ori.degraded).
         *   #235 review 7686333143: a frame is chosen only on samples under
         *   12 s old; older ones hold another frame back up to 24 s; a
         *   spectator that founded degraded asks on (bounded) so it can
         *   still join its teammate's frame once. #235 review 7696427749:
         *   any spectating founder nobody joined asks on (30 at most, then
         *   pend 'unconfirmed'); two samples count only within 12 s of
         *   each other. #235 review 7701313413: a teammate's death or
         *   changed / invalid quadrant between two ticks breaks its run of
         *   samples (_lmQBrk); no ask while our raw quadrant is unknown.
         * - Locked: nothing turns again in this connection: not a bigger
         *   teammate, a mass or leaderboard change, a death, a late relay
         *   packet, a multibox focus or a Full Map tile. Only a founder no
         *   teammate has joined yet gives way once, to a teammate with a
         *   lower relay id that was founder at the same time (two players
         *   who joined at once); a founder a teammate joined never does.
         *   A late founder (every teammate dead or spectating for the six
         *   ticks, so it set a frame of its own) gives way once, too, to
         *   higher relay ids that keep another frame: at once when two of
         *   them share it (a frame with joiners, those never turn), after
         *   eight ticks for one alone (a peer, or a founder that
         *   had joiners: it never gives way; a founder nobody joined gives
         *   way to our lower id within about three ticks, so no swap).
         *   #235 review 7715998943: a founder nobody joined gives way to a
         *   lower relay id only while no higher relay ids keep an
         *   established other frame (two of them, or one for 8 ticks);
         *   one higher id alone for less is the tie-break exception (it may
         *   be a simultaneous founder). A sample is dated when its record
         *   arrived (_lmQAt), not when a team tick reads it.
         *
         * The mass rule before (follow the biggest living teammate, a bigger
         * one again) turned players again and again during a game whenever
         * a teammate's quadrant was read at another moment than ours.
         *
         * Expanding Land / Legend World is excluded: its coordinates are
         * authoritative and not mirrored. FFA and Experimental take part.
         */
        updatevnr() {
            var ORI_VETO_MS = 12000;
            if (
                window.legendmod.ws &&
                (
                    window.legendmod.ws.includes(
                        "expanding.land"
                    ) ||
                    window.legendmod.ws.includes(
                        "legendmod.ml"
                    )
                )
            ) {
                return;
            }

            /*
             * Practice and replays are no arena of the relay's teammates: Practice starts unrotated
             * (practice.js sets vnr 0 and keeps the bgpi of the arena before it), a replay carries the
             * orientation it was taken in. A living teammate of the live room flipped their world.
             */
            var _lmSess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            if (_lmSess === 'practice' || _lmSess === 'replay') {
                return;
            }

            var lm = window.legendmod;
            var ori = this._lmOriState();
            ori.want = false;
            /* calculatebgpi() returns 4 while the top player crosses a centre line and during its
             * settling window: no evidence then */
            var own = Number(lm.bgpi);
            var ownOk = Number.isInteger(own) && own >= 0 && own <= 3;
            if (!ownOk) {
                if (ori.ownQ !== -1) ori.ownSeq++;
                ori.ownQ = -1;
                ori.ownN = 0;
                /* founding needs six valid ticks in a row, not six in all */
                ori.aloneN = 0;
            } else if (ori.ownQ === own) {
                ori.ownN++;
            } else {
                ori.ownQ = own;
                ori.ownN = 1;
                ori.ownSeq++;
            }
            /* teammate evidence only through an open relay, from a living teammate heard in the last 3 s (the
             * age-out of updateTeamPlayers, which runs after this): a cached quadrant of a dead, gone or
             * silent teammate is no observation */
            var relayOpen = typeof this.isSocketOpen === 'function' && !!this.isSocketOpen();
            var now = Date.now();
            var locked = !!lm.setrot || !!window.manualRotationLocked;
            var myId = Number(this.playerID) || 0;
            var anyValid = false, agree = false, conflict = false, cand = -1, candQ = -1;
            /* ORI-R07, pending: the frames of teammates with one fresh sample (not yet enough to choose one, but
             * enough to hold a choice back) */
            var weak = -1, weakMixed = false;
            /* #235 ORI-R235-02: the frames (bit per vnr) of teammates whose two samples are older than ORI_VETO_MS but
             * under twice that: they choose no frame, they hold another one back */
            var heldMask = 0;
            /* locked: the one other frame of teammates with a higher relay id, and how many keep it */
            var hiCand = -1, hiQ = -1, hiN = 0, hiConflict = false;
            /* #235 ORI-R235-08: every frame (bit per vnr) of those higher relay ids, and the ones two or more of them keep */
            var hiSeen = 0, hiMulti = 0;
            /* #235 the diagnostic counts: living teammates with a quadrant, with a fresh sample, with none for 12 s */
            var peersN = 0, samplesN = 0, staleN = 0;
            for (var i = 0; i < this.teamPlayers.length; i++) {
                var p = this.teamPlayers[i];
                if (!p) continue;
                var q = Number(p.lbgpi);
                var at = typeof p.updateTime === 'number' ? p.updateTime : 0;
                /* #235 ORI-R235-11 (review 7730801968): a position dated after now (the clock went back) is no fresh life */
                var fresh = relayOpen && !!p.alive && p.mass > 0 && at > 0 && now >= at && now - at < 3000;
                /* ORI-R06: the records that carried a quadrant, not every packet (updateTime) */
                var qSeq = p._lmQSeq || 0;
                var ok = fresh && Number.isInteger(q) && q >= 0 && q <= 3;
                var seenQ = ok ? q : -1;
                /* a sample is one record with a quadrant (_lmQSeq moves), counted after our quadrant last changed
                 * (ownSeq): both observations then refer to the same reference at compatible times. A
                 * new quadrant came in a packet of its own and counts; the one held when our quadrant
                 * changed, or from an older connection, waits for the next packet. A cached quadrant shown
                 * again after a silent tick (-1, then the same record) is no new record: no sample (ORI-R06) */
                /* #235 ORI-R235-06 (review 7701313413): a death or a changed / invalid quadrant received since the last
                 * tick (_lmQBrk, readPpv7) is a break as if this tick had seen it: the record after it is a first
                 * sample, held since now */
                var qBrk = p._lmQBrk || 0;
                var broke = (p._lmOriI || 0) !== qBrk;
                /* #235 ORI-R235-09 (review 7715998943): a sample is dated when its record arrived (_lmQAt, readPpv7), not
                 * when this tick reads it: a team tick delayed 15 s made the record held since then a fresh first sample,
                 * and the 12 s between two samples measured ticks, not records. None (an entry this build's readPpv7 did
                 * not make) is now, as before. #235 ORI-R235-11 (review 7730801968): a receipt time ahead of the clock (it
                 * went back after the record came) is no fresh sample: dated 0, it holds nothing and corroborates
                 * nothing (before: dated now, so one more record turned us) */
                var qAt = typeof p._lmQAt === 'number' && p._lmQAt > 0 ? (p._lmQAt > now ? 0 : p._lmQAt) : now;
                if (broke || p._lmOriG !== ori.gen || p._lmOriQ !== seenQ || p._lmOriS !== ori.ownSeq) {
                    /* #235 ORI-N02: since when this quadrant is held in this connection (not restarted when only
                     * ours changes) */
                    if (broke || p._lmOriG !== ori.gen || p._lmOriQ !== seenQ) p._lmOriB = now;
                    p._lmOriI = qBrk;
                    p._lmOriN = ok && p._lmOriG === ori.gen && p._lmOriS === ori.ownSeq && qSeq !== p._lmOriT ? 1 : 0;
                    p._lmOriG = ori.gen;
                    p._lmOriQ = seenQ;
                    p._lmOriS = ori.ownSeq;
                    p._lmOriT = qSeq;
                    if (p._lmOriN) p._lmOriAt = qAt;
                } else if (ok && qSeq !== p._lmOriT) {
                    p._lmOriT = qSeq;
                    /* #235 ORI-R235-05 (review 7696427749): two samples corroborate only within ORI_VETO_MS of each other;
                     * a record after the last one expired is a first sample again. Before, it was a second (or later)
                     * one and its own age alone decided, so an expired sample counted again. Within the window (a
                     * teammate repeats its quadrant at least every 10 s to one that asks) the count goes on, so that
                     * cadence still reaches the 8 ticks of a lone late founder's merge */
                    var qGap = qAt - (p._lmOriAt || 0);
                    p._lmOriN = (p._lmOriN || 0) >= 1 && qGap >= 0 && qGap < ORI_VETO_MS ? (p._lmOriN || 0) + 1 : 1;
                    p._lmOriAt = qAt;
                }
                /* a sample dated after now (the clock went back) is no fresh evidence: it expires, nothing is held on it */
                if ((p._lmOriAt || 0) > now) p._lmOriAt = 0;
                if (!ok) continue;
                /* #235 ORI-N02: what holds the founder back is fresh evidence: a sample under ORI_VETO_MS old, or a
                 * quadrant held for under ORI_VETO_MS that waits for its first sample (a baseline). A baseline
                 * that gets no fresh record in that time is no evidence: before, it held founding forever while
                 * nothing could turn us (no second sample) */
                peersN++;
                if (now < (p._lmOriB || 0)) p._lmOriB = now;
                var sampled = (p._lmOriN || 0) >= 1 && now - (p._lmOriAt || 0) < ORI_VETO_MS;
                if (sampled) samplesN++;
                if (sampled || now - (p._lmOriB || 0) < ORI_VETO_MS) anyValid = true;
                else staleN++;
                if ((p._lmOriN || 0) < 1 || ori.ownN < 2) continue;
                var t = this._lmVnrFor(q, own);
                if (t < 0) continue;
                /* a teammate in our frame (one fresh record is enough: it only marks a founder joined, which
                 * then never turns; a turn needs two) */
                if (locked && t === lm.vnr) {
                    agree = true;
                    continue;
                }
                if ((p._lmOriN || 0) < 2) {
                    /* ORI-R07: while pending, one fresh sample of another frame holds the commit back, as two
                     * would; only while that sample is under ORI_VETO_MS old (a locked teammate repeats its
                     * quadrant at least every 10 s to a pending one, sendPlayerPosition), so a teammate that never
                     * sends it again does not hold us forever */
                    if (!locked && now - (p._lmOriAt || 0) < ORI_VETO_MS) {
                        if (weak < 0) weak = t;
                        else if (weak !== t) weakMixed = true;
                    }
                    continue;
                }
                /* #235 ORI-R235-02 (review 7686333143): a frame is chosen (a pending commit, a founder's merge) only on a
                 * sample under ORI_VETO_MS old, as the single-sample veto and the baseline above: before, two samples
                 * of any age did, so a teammate whose positions went on but whose last quadrant record was old still
                 * turned us. Older samples hold a fresh candidate of another frame back until twice that (a teammate in
                 * a frame repeats its quadrant at least every 10 s to one that asks or shows another frame); a
                 * teammate in our frame (agree above) only marks a founder joined, which never turns, at any age */
                if (!sampled) {
                    if (now - (p._lmOriAt || 0) < 2 * ORI_VETO_MS) heldMask |= 1 << t;
                    continue;
                }
                if (locked) {
                    if (!(myId > 0 && Number(p.id) > 0 && Number(p.id) < myId)) {
                        if (hiSeen & (1 << t)) hiMulti |= 1 << t;
                        hiSeen |= 1 << t;
                        if (hiCand < 0) {
                            hiCand = t;
                            hiQ = q;
                            hiN = 1;
                        } else if (hiCand !== t) {
                            hiConflict = true;
                        } else {
                            hiN++;
                        }
                        continue;
                    }
                }
                if (cand < 0) {
                    cand = t;
                    candQ = q;
                } else if (cand !== t) {
                    conflict = true;
                }
            }

            ori.peers = peersN;
            ori.samples = samplesN;
            ori.stale = staleN;
            if (locked) {
                ori.pend = '';
                /* #235 ORI-R235-01: a founder nobody joined asks on for samples while a living teammate shows a quadrant
                 * (_lmOriAsk: spectating only, bounded). ORI-R235-04 (review 7696427749): any such founder, not only one
                 * that founded degraded. Its 30 asks spent unjoined: pend 'unconfirmed' (its frame was never confirmed by
                 * a teammate), not '' as if it had aligned */
                var unjoinedFounder = relayOpen && peersN > 0 && ori.why === 'founder' && !ori.joined;
                /* #235 ORI-R235-07 (review 7701313413): not while our raw quadrant is unknown (bgpi 4: a centre line,
                 * its settling window): no answer could count then, and a long wait spent all 30 asks before one
                 * could. It waits (pend 'reference') with its budget kept; the asks go on once it is valid again */
                ori.want = unjoinedFounder && ownOk && ori.retries < 30;
                if (unjoinedFounder && !ownOk) ori.pend = 'reference';
                else if (unjoinedFounder && !ori.want) ori.pend = 'unconfirmed';
                if (ori.why !== 'founder' || ori.joined) return;
                /* #235 ORI-R235-08 (review 7715998943): how many team ticks in a row each frame of the higher relay ids was
                 * kept (fresh corroborated samples) */
                var hiRun = ori.hiRun || (ori.hiRun = [0, 0, 0, 0]);
                var hiFixed = hiMulti;
                for (var hf = 0; hf < 4; hf++) {
                    hiRun[hf] = hiSeen & (1 << hf) ? (hiRun[hf] || 0) + 1 : 0;
                    if ((hiRun[hf] || 0) >= 8) hiFixed |= 1 << hf;
                }
                if (agree) {
                    ori.joined = true;
                    ori.want = false;
                    ori.pend = '';
                }
                /* no lower relay id in another frame: the higher ids' one frame (a late founder) */
                var need = 2;
                if (!agree && !conflict && cand < 0 && hiCand >= 0 && !hiConflict) {
                    cand = hiCand;
                    candQ = hiQ;
                    /* one alone: 8 ticks (team ticks: a second each), well past the ~3 of the tie-break */
                    need = hiN >= 2 ? 2 : 8;
                }
                if (cand >= 0 && (heldMask & ~(1 << cand)) !== 0) conflict = true;
                /* #235 ORI-R235-08 (review 7715998943): the lower relay id's frame is no merge while higher relay ids keep
                 * an established other frame: two or more of them (joiners, which never turn), or one alone for 8 ticks
                 * (past the ~3 ticks in which a founder nobody joined gives way: no simultaneous founder any more). Before,
                 * the higher ids were read only with no lower candidate. Documented exception (the #213 tie-break of
                 * founders who joined at once): one higher relay id alone in another frame for fewer than 8 ticks holds no
                 * merge into a lower id's frame; it may be such a founder, which gives way to the lowest id itself, and
                 * holding back on it left three simultaneous founders in three frames for good */
                if (cand >= 0 && (hiFixed & ~(1 << cand)) !== 0) conflict = true;
                if (agree || conflict || cand < 0) {
                    ori.cand = -1;
                    ori.candN = 0;
                    /* #235 ORI-R235-10 (review 7720646129): a merge held back by teammates in other frames (a fresh or
                     * held one against the candidate, or higher relay ids that disagree among themselves with no lower
                     * candidate) says so: pend 'conflict', as a pending newcomer's. An unknown own quadrant keeps
                     * 'reference'; a spent budget stays readable in want / retries */
                    if (!agree && ori.pend !== 'reference' && (conflict || (cand < 0 && hiCand >= 0 && hiConflict))) ori.pend = 'conflict';
                    return;
                }
                if (ori.cand === cand) ori.candN++;
                else {
                    ori.cand = cand;
                    ori.candN = 1;
                }
                if (ori.candN >= need) this._lmOriCommit(candQ, 'merge');
                return;
            }

            if (!ownOk) {
                ori.pend = 'reference';
                return;
            }
            /* #235 ORI-N01: a living teammate shows a quadrant: ask for its samples (_lmOriAsk, bounded) */
            ori.want = relayOpen && peersN > 0;
            if (anyValid) ori.aloneN = 0;
            if (cand >= 0 && (weakMixed || (weak >= 0 && weak !== cand) || (heldMask & ~(1 << cand)) !== 0)) conflict = true;
            if (conflict || cand < 0) {
                ori.cand = -1;
                ori.candN = 0;
            }
            if (conflict) {
                ori.pend = 'conflict';
                return;
            }
            if (cand >= 0) {
                if (ori.cand === cand) ori.candN++;
                else {
                    ori.cand = cand;
                    ori.candN = 1;
                }
                ori.pend = 'candidate';
                if (ori.candN >= 2) this._lmOriCommit(candQ, 'peer');
                return;
            }
            if (anyValid) {
                ori.pend = samplesN > 0 ? 'sample' : 'baseline';
                return;
            }
            if (!relayOpen) {
                ori.pend = 'relay';
                ori.aloneN = 0;
                return;
            }
            ori.pend = staleN > 0 ? 'stale' : 'alone';
            if (++ori.aloneN < 6) return;
            lm.setrot = 1;
            lm.rotcnt = 0;
            ori.why = 'founder';
            ori.joined = false;
            /* founded although a living teammate showed a quadrant no fresh record confirmed: no turn now; its later
             * records join its frame once through the merge rules above */
            ori.degraded = staleN > 0 ? 'stale' : '';
            ori.pend = '';
            ori.want = false;
            ori.commits++;
        },
        updateTeamPlayers() {
            /*
             * Normal high-frequency teammate position packet.
             */
            this.sendPlayerPosition();

            this.chatUsers = {};
            this.top5 = [];

            /*
             * Run AFTER receiving/sending current state so any newly learned
             * teammate lbgpi can immediately align the local world.
             *
             * This now also operates in :ffa and :experimental.
             */
            this.updatevnr();
            /* the Rotate Map icon after this tick's orientation (an application assembled without it: nothing) */
            if (typeof this._lmRotateIconSync === 'function') this._lmRotateIconSync();
            if (window.legendmod.delstate >= 0) { //Sonia3
                window.legendmod.delstate += 1; //Sonia3
                //if (window.legendmod.delstate > 3) window.legendmod.delstate = -1; //Sonia3
                if (window.legendmod.delstate > 3) window.legendmod.delstate = -1; //Sonia3
            } //Sonia3
            /* #228: a target no longer in the team list (AgarTool's player left, an entry made room) is
             * cleared at once: its id may come back as another player */
            if (this.targetID) {
                var _lmTgIn = false;
                for (var _lmTgI = 0; _lmTgI < this.teamPlayers.length && !_lmTgIn; _lmTgI++) {
                    if (this.teamPlayers[_lmTgI] && this.teamPlayers[_lmTgI].id === this.targetID) _lmTgIn = true;
                }
                if (!_lmTgIn) this._lmTargetLeft();
            }
            /* A target that left the party or disconnected stayed on "[dead]" until cancelled by
             * hand. A dead target normally comes back alive on respawn; clear it after 60 s. */
            /* #257 TT-R11 (review 7720687838): the timer is the selected teammate's current unavailable spell's
             * (setTargetStatus starts and ends it); one of another selection starts again */
            if (this.targetStatus === 2 && this.targetID) {
                if (!this._lmTargetDeadAt || this._lmTargetDeadId !== this.targetID) {
                    this._lmTargetDeadAt = Date.now();
                    this._lmTargetDeadId = this.targetID;
                }
                if (Date.now() - this._lmTargetDeadAt > 60000) {
                    this._lmTargetDeadAt = 0;
                    this._lmTargetDeadId = 0;
                    this.cancelTargeting();
                }
            } else {
                this._lmTargetDeadAt = 0;
                this._lmTargetDeadId = 0;
            }
            var t = 0;
            for (; t < this.teamPlayers.length; t++) {
                var e = this.teamPlayers[t];
                /* positions arrive once per second: two lost updates (2 s) hid a live teammate */
                /* an alive teammate has its updateTime (set with alive); a temporary (socket 3) one has none
                 * and leaves 6 s after its last update (lmTempTeammateExpired, team-panels.js) */
                /* #235 / #255 (clock set back, as R235-11 and R28): a last update dated after now is no fresh life either;
                 * otherwise unchanged (an entry without updateTime, a temporary one, is left to lmTempTeammateExpired) */
                var _lmUt = e.updateTime, _lmNow = Date.now();
                if (e.alive && (_lmNow - /** @type {number} */ ((_lmUt) as number) >= 3000 || (typeof _lmUt === 'number' && _lmNow < _lmUt) || 0 === e.mass ||
                    (typeof lmTempTeammateExpired === 'function' && lmTempTeammateExpired(e, Date.now())))) {
                    e.alive = false;
                    /* #228 TT-R06: with targeting off too (it stays off; the point is not moved) */
                    if (this.targetID && e.id === this.targetID && this.targetStatus !== 2) {
                        this.setTargetStatus(2);
                    }
                }
                if (e.alive) {
                    this.top5.push({
                        "id": e.id,
                        "nick": e.nick,
                        "x": e.x,
                        "y": e.y,
                        "mass": e.mass,
                        "color": e.color,
                        "skin": e.skinURL,
                        "gameSkin": e._lmGameSkin || "",
                        "lbgpi": e.lbgpi
                    });
                    /* #255 R37: an AgarTool / Agarbot.ovh place whose frame is not verified, or no observed place: no minimap
                     * dot and no sector on the list (_lmTgSeen, the one rule of both) */
                    if (e._lmNoDot) this.top5[this.top5.length - 1]!._lmNoDot = true;
                    if (e.positionInitialized === false) this.top5[this.top5.length - 1]!.positionInitialized = false;
                    /* an Agarbot.ovh mass that is not believable (modules/ovh.js): shown as unknown, not as a number */
                    if (e._lmMassUnknown) this.top5[this.top5.length - 1]!._lmMassUnknown = true;
                    /* Expanding Land: his raw centred coordinates (minimapCell.setPosition), for the list's sector (#270) */
                    if (e._elRawCoords) this.top5[this.top5.length - 1]!._elRawCoords = true;
                }
                /* Relay identity and chat membership survive a game death. */
                if (typeof e.id === 'number' && e.nick && !this.isChatUserMuted(e.id)) {
                    this.addChatUser(e.id, e.nick);
                }
            }
            this._lmTeamUnitsTick(Date.now());
            this.top5.sort(function (row, conf) {
                return conf.mass - row.mass;
            });
            this._lmTeamDerivedSync();
            this.displayTop5();
            /* #228: the open Team Target actions follow who can be selected now, and the selected teammate's skin
             * whether it is still on the list (owner 2026-12-14; only changed values are written); the live
             * target's distance and combined mass follow the player you control now (app-targeting.js) */
            if (this._lmTargetMenuOpen) this._lmTargetHudSync();
            else if (this.targetID && typeof this._lmTargetHudSync === 'function') this._lmTargetHudSync();
            if (typeof this._lmTargetReapply === 'function') this._lmTargetReapply();

        },
        updateParties(t) {
            this.parties = [];
            for (var e = t.getUint8(1), i = 2, s = 0; s < e; s++) {
                for (var o = ''; ;) {
                    var a = t.getUint16(i, true);
                    if (0 === a) break;
                    o += String.fromCharCode(a), i += 2;
                }
                i += 2, this.parties.push(o);
            }
        },
        /* ─── §4.18 Chat System ─── */
    });
    window._lmCore_app_ppv7 = true;
})();
