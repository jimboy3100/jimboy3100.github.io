// @ts-check
/* sigmally.js — the Sigmally protocol adapter (#80 A6, registry.js). Moved whole out of the Sigmally
 * branches of LM.onOpen (ws-client.js: the "SIG 0.0.1" hello and the 5 s ping through the opcode map)
 * and LM.onMessage (ws-receive.js: the hello echo with the 256-byte opcode map, then each message
 * decoded through the inverse map and read here; opcode 16 is _handleSigmallyCellUpdate, 49
 * _handleSigmallyLeaderboard). Sigmally games are not recorded: their messages never reach
 * handleMessage (LmUnrecordedServerType). A message cut short is counted by _lmBadPacket.
 * Its connect step opens the socket for LM.connect (ws-client.js); the opcode maps and handshake flag stay on
 * the connection (_lmResetSigHandshake, ws-close.js).
 */
(function () {
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

    adapters.sigmally = {
        name: 'sigmally',
        /* the hello: the server answers with the opcode map (onMessage) */
        onOpen(conn) {
            var hello = 'SIG 0.0.1';
            var hBuf = new ArrayBuffer(hello.length + 1);
            var hArr = new Uint8Array(hBuf);
            for (var hi = 0; hi < hello.length; hi++) hArr[hi] = hello.charCodeAt(hi);
            hArr[hello.length] = 0; // null terminator
            /** @type {WebSocket} */ ((conn.socket) as WebSocket).send(hBuf); /* the socket that just opened */
            conn.connectionOpened = true;
            // Start Sigmally ping interval (every 5 seconds)
            var self = conn;
            if (conn.sigPingInterval) clearInterval(conn.sigPingInterval);
            conn.sigPingInterval = setInterval(function () {
                if (self.isSocketOpen() && self.sigOpcodeMap && self.sigHandshakeDone) {
                    var pw = new ArrayBuffer(3);
                    var pv = new DataView(pw);
                    pv.setUint8(0, self.sigOpcodeMap[254]);
                    pv.setUint16(1, (self.sigPingId = (self.sigPingId + 1) % 65536), true);
                    /* #125 NET-03: the round trip starts only for a ping that was queued */
                    if (lmSendViewBytes(self.socket, pv)) self.pingTime = Date.now();
                }
            }, 5000);
            console.log('%c[Sigmally]%c Handshake: sent hello "' + hello + '"', 'color:#3af', 'color:inherit');
        },
        /* the socket of connect(): a standard WebSocket (no fingerprint; the handshake is the hello of
         * onOpen, not 254 / 255), the connection's one binding and post-connect step */
        connect(conn, url, seq) {
            var sock = conn._lmConnBind(url, seq);
            /* no socket (the constructor threw): onClose ran, no post-connect setup */
            if (!sock) return;
            conn._lmConnAfterSocket(true);
            /* Sigmally can require a captcha before play (Delta ProtocolSigmally.captchaFlow2:
             * GET https://<host>/server/recaptcha/v3 -> {version: none|turnstile|v2|v3}).
             * Legend Mod has no widget for Sigmally's site keys, so it only tells the user
             * why a spawn may be ignored. Runs alongside the connection, never delays or
             * changes it; a failed or blocked request is ignored. */
            try {
                var captchaUrl = new URL(url);
                captchaUrl.protocol = 'https:';
                captchaUrl.port = '';
                captchaUrl.pathname = '/server/recaptcha/v3';
                captchaUrl.search = '';
                captchaUrl.hash = '';
                if (typeof window.fetch === 'function') { /* an old browser may lack it */
                    fetch(captchaUrl.toString(), { credentials: 'omit' }).then(function (r): Promise<unknown> { return r.json(); }).then(function (res) {
                        var version = res && typeof res === 'object' && 'version' in res && res.version ? String(res.version) : 'none';
                        if (version === 'none' || conn.socket !== sock) return;
                        console.warn('%c[Sigmally]%c This server asks for a captcha (' + version + '); Legend Mod cannot solve it, so spawning may be ignored', 'color:#3af', 'color:inherit');
                        /* the toast: the uiNotice hook (core/ui/match-results.js) */
                        if (typeof conn._lmUiNotice === 'function') conn._lmUiNotice('warning', '<b>[Sigmally]:</b> ' + lmT('game1.sigmally.captcha'));
                    }).catch(function () { });
                }
            } catch (eCaptcha) { }
        },
        onMessage(conn, message) {
            var rawData: unknown = message ? message.data : null;
            if (Object.prototype.toString.call(rawData) !== '[object ArrayBuffer]') {
                if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                return;
            }
            var raw = new Uint8Array(/** @type {ArrayBuffer} */ ((rawData) as ArrayBuffer));
            if (!conn.sigHandshakeDone) {
                // First message: hello echo + 256-byte opcode mapping table
                // Read zero-terminated hello string
                var helloEnd = 0;
                while (helloEnd < raw.length && raw[helloEnd] !== 0) helloEnd++;
                var textDec = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder('utf-8'));
                var helloStr = textDec.decode(raw.subarray(0, helloEnd));
                if (helloStr !== 'SIG 0.0.1') {
                    console.warn('%c[Sigmally]%c Invalid hello response: "' + helloStr + '", disconnecting', 'color:#3af', 'color:inherit');
                    if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                    /** @type {WebSocket} */ ((conn.socket) as WebSocket).close(); /* the socket the message came from */
                    return;
                }
                // Next 256 bytes are the opcode mapping table (qe)
                var mapStart = helloEnd + 1; // skip null terminator
                if (raw.length < mapStart + 256) {
                    console.warn('%c[Sigmally]%c Hello response too short for opcode map', 'color:#3af', 'color:inherit');
                    if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                    /** @type {WebSocket} */ ((conn.socket) as WebSocket).close(); /* the socket the message came from */
                    return;
                }
                var fwdMap = new Uint8Array(256); // outgoing encode
                var invMap = new Uint8Array(256); // incoming decode
                var seenMap = new Uint8Array(256);
                for (var mi = 0; mi < 256; mi++) {
                    var mapped = raw[mapStart + mi];
                    if (seenMap[mapped]) {
                        console.warn('%c[Sigmally]%c Non-bijective opcode map (duplicate ' + mapped + '), disconnecting', 'color:#3af', 'color:inherit');
                        if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                        /** @type {WebSocket} */ ((conn.socket) as WebSocket).close();
                        return;
                    }
                    seenMap[mapped] = 1;
                    fwdMap[mi] = mapped;
                    invMap[mapped] = mi;
                }
                conn.sigOpcodeMap = fwdMap;
                conn.sigOpcodeMapInverse = invMap;
                conn.sigHandshakeDone = true;
                console.log('%c[Sigmally]%c Handshake complete — opcode map received', 'color:#3af', 'color:inherit');
                if (window._lmHooks) window._lmHooks.emit('connectionKeyed', { conn: conn });
                return;
            }

            // Subsequent messages: decode opcode byte 0 through inverse map
            // Modify in-place before creating DataView
            if (raw.length === 0) {
                if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                return; // empty frame: getUint8(0) would throw
            }
            raw[0] = /** @type {Uint8Array} */ ((conn.sigOpcodeMapInverse) as Uint8Array)[raw[0]]; /* set with sigHandshakeDone */
            var data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
            var opcode = data.getUint8(0);
            var _rxSock = conn.socket, _rxSeq = conn._connectSeq || 0;

            /* the parsers ran outside handleMessage's guard: a cut packet threw out of onmessage */
            try {
            switch (opcode) {
                case 16: {
                    // Sigmally cell update (different format from agar.io)
                    /* only an accepted update is world traffic (#146 LM-B38: false, an incomplete one) */
                    var rejected = conn._lmWuBadN, aborted = conn._lmAbortedPktN || 0;
                    var applied = conn._handleSigmallyCellUpdate(data);
                    if (conn.socket !== _rxSock || (conn._connectSeq || 0) !== _rxSeq) return;
                    if (applied) { if (conn._lmND) conn._lmWuRx(); }
                    else if (conn._lmWuBadN === rejected && (conn._lmAbortedPktN || 0) === aborted && conn._lmAbortPkt) conn._lmAbortPkt();
                    break;
                }
                case 17: {
                    // Viewport: same as agar.io — Float32 x, y, scale
                    if (data.byteLength < 13) { if (conn._lmRejectPkt) conn._lmRejectPkt(); break; }
                    var vx = data.getFloat32(1, true);
                    var vy = data.getFloat32(5, true);
                    var vs = data.getFloat32(9, true);
                    /* #119: as agar.io's opcode 17, a camera that is not finite (or a scale not above 0) is
                     * refused here, before the camera, zoom and world view take it */
                    if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vs) || vs <= 0) { if (conn._lmRejectPkt) conn._lmRejectPkt(); break; }
                    /* as agar.io's opcode 17: only a multibox frame keeps the camera */
                    if (!conn._lmMbFramed) {
                        conn.viewX = window.legendmod.vector[window.legendmod.vnr][0] ? conn.translateX(vx) : vx;
                        conn.viewY = window.legendmod.vector[window.legendmod.vnr][1] ? conn.translateY(vy) : vy;
                    }
                    conn.viewXTrue = window.legendmod.vector[window.legendmod.vnr][0] ? conn.translateX(vx) : vx;
                    conn.viewYTrue = window.legendmod.vector[window.legendmod.vnr][1] ? conn.translateY(vy) : vy;
                    conn.scale = vs;
                    break;
                }
                case 32: {
                    // Own cell ID
                    if (data.byteLength < 5) { if (conn._lmRejectPkt) conn._lmRejectPkt(); break; }
                    var cellId = /** @type {CellId} */ ((data.getUint32(1, true)) as CellId);
                    if (conn.playerCellIDs.indexOf(cellId) === -1) conn.playerCellIDs.push(cellId);
                    if (conn._playerCellIDSet) conn._playerCellIDSet.add(cellId);
                    if (!conn.play) conn.playerColor = null;
                    var _sigOwnC = conn.indexedCells[cellId];
                    if (_sigOwnC && !_sigOwnC.removed && !_sigOwnC.isPlayerCell && !_sigOwnC.isFood && !_sigOwnC.isVirus && !_sigOwnC.isEjected && !((_sigOwnC.spectator || 0) > 0)) {
                        conn._lmOwnCellAdopt(_sigOwnC, _sigOwnC.color, _sigOwnC._lmRawColor || null);
                    }
                    /* P1's life starts, acknowledged (own-cell-lifecycle.ts) */
                    if (!conn.play) {
                        conn.playerColor = null;
                        conn._lmLifeStart(true);
                    }
                    break;
                }
                case 49: {
                    // Sigmally leaderboard: [count:u32] then per-entry [id:u32][nick:utf8\0][u32][u32]
                    conn._handleSigmallyLeaderboard(data);
                    break;
                }
                case 64: {
                    // Map bounds: 4x Float64
                    /* a cut border is a rejected packet, as agar.io's _lmOp64 (#134 LM-B27) */
                    if (data.byteLength < 33) { if (conn._lmRejectPkt) conn._lmRejectPkt(); break; }
                    var minX = data.getFloat64(1, true);
                    var minY = data.getFloat64(9, true);
                    var maxX = data.getFloat64(17, true);
                    var maxY = data.getFloat64(25, true);
                    /* the one border path of every server (map-bounds.js): the connection's
                     * border snapshot (_lmServerBorder), setMapOffset's private-server map (bounds,
                     * mapOffsetX = -(min + max) / 2, mapSize / mapOffset) and LMEvents connectionReady.
                     * An invalid border changes nothing. */
                    if (!conn._lmOnServerBorder(minX, minY, maxX, maxY, 'sigmally')) {
                        if (conn._lmRejectPkt) conn._lmRejectPkt();
                        break;
                    }
                    conn.mapSizeW = maxX - minX;
                    conn.mapSizeH = maxY - minY;
                    console.log('%c[Sigmally]%c Map bounds: ' + minX + ',' + minY + ' → ' + maxX + ',' + maxY, 'color:#3af', 'color:inherit');
                    break;
                }
                case 18:
                    // ClearAll: the whole world goes
                    conn.flushCellsData(false);
                    break;
                case 20:
                    // ClearOwned: only which cells are ours (as agar.io's 20)
                    conn._lmClearOwned();
                    break;
                case 254: {
                    // Pong response
                    if (conn.pingTime) {
                        conn.ping = Date.now() - conn.pingTime;
                        /* the main connection's: also where the stats line reads the main ping (#253 ROOT-A01-07: it
                         * showed none on Sigmally). The pong names no ping: approximate (~), as an agar.io pong
                         * without an id (AP-03) */
                        if (conn === window.legendmod && typeof conn._lmMainPingRecord === 'function' &&
                            !(typeof lmIsReplayConn === 'function' && lmIsReplayConn(conn))) {
                            conn._lmMainPingRecord(conn.ping, performance.now(), true, null, 0);
                        }
                    }
                    break;
                }
                default:
                    if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                    break;
            }
            } catch (eSg) {
                if (conn.socket !== _rxSock || (conn._connectSeq || 0) !== _rxSeq) {
                    if (!(eSg instanceof RangeError)) throw eSg;
                    return;
                }
                conn._lmBadPacket('Sigmally', opcode, raw.length, eSg);
            }
        },
        /* the 5 s ping of onOpen */
        onClose(conn) {
            if (conn.sigPingInterval) { clearInterval(conn.sigPingInterval); conn.sigPingInterval = null; }
        }
    };
    window._lmCore_protocol_sigmally = true;
})();
