// @ts-check
/* agario.js — the agar.io protocol family's adapters (#80 A6, registry.js): the 254 / 255 handshake
 * of LM.onOpen, the stream message step (lmProtocolStreamMessage) and their keepalives. Moved whole out
 * of the standard branch of LM.onOpen (ws-client.js), which branched on connectionIntegrity in the
 * same places:
 * - agario: with the agar.io keys (official servers, delt.io, an Expanding Land socket that says so):
 *   254 + master.protocolVersion, 255 + the client version (delt.io: its own), the ReqPing timer;
 * - legacy: without keys (protocol 5-10: Imsolo, Agar2, MultiOgar, private servers): 254 +
 *   window.customProtol, 255 + window.customClient (cellz.io: also sent as 80);
 * - raga: Raga.pw (LMexpress/protocols/Raga.md), the agar.io protocol with its keys and its own hello:
 *   102, 1 + a host name before the 254 / 255 of `agario`, and the client key made from that host name
 *   (packet-dispatcher.js opcode 241), not from the URL; no ReqPing (its 102 is not agar.io's protobuf).
 * They mark the connection opened after the 255 and say on the play gate (_lmND) what went out. The
 * cellz.io check reads the main connection's address (window.legendmod.ws, the LM of ws-client.js).
 */
(function () {
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

    /* The agar.io hello of `agario` and `raga`: 254 + the protocol version, 255 + clientVersion; the
     * connection is opened after it (sendMessage ciphers the packets after the 241 key). */
    function agarHello(conn: LmConnection, clientVersion: number): boolean {
        var view = conn.createView(5);
        view.setUint8(0, 254);
        /* master.protocolVersion is the one source (setProtocolVersion changes only it;
         * spect.js reads it too): the player's copy follows it at every handshake, and
         * the in-page bots get the version the player sent */
        if (window.master && window.master.protocolVersion != null) conn.protocolVersion = window.master.protocolVersion;
        view.setUint32(1, conn.protocolVersion, true);
        window.gameBots.protocolVersion = conn.protocolVersion;
        var _ok254 = conn.sendMessage(view) === true;
        if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
            conn._lmND.sent254 = _ok254;
        }
        view = conn.createView(5);
        view.setUint8(0, 255);
        view.setUint32(1, clientVersion, true);
        window.gameBots.clientVersion = conn.clientVersion;
        var _okTail = conn.sendMessage(view) === true;
        var _opened = _ok254 && _okTail;
        if (_opened) conn.connectionOpened = true;
        if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
            conn._lmND.sent255 = _okTail;
        }
        return _opened;
    }

    /* Raga.pw's hello host name: "live-arena-", up to 6 random letters or digits, then the fixed tail
     * its servers expect (the base64 of the base64 of "agar.io"); new for each socket. */
    var RAGA_HOST_TAIL = 'WVdkaGNpNXBidz09';
    /** @returns {string} */
    function ragaHelloHost(): string {
        return 'live-arena-' + Math.random().toString(36).replace(/[^a-z0-9]+/g, '').substring(0, 6) + RAGA_HOST_TAIL;
    }

    adapters.agario = {
        name: 'agario',
        onOpen(conn) {
            /* delt.io: version 0 disables Delta's cipher (no 241 key), and
             * sendMessage waits for that key, so always send a real version. */
            conn._deltioClientVersion = conn.clientVersion || 31200;
            agarHello(conn, conn.serverType === 'deltio' ? conn._deltioClientVersion : conn.clientVersion);
            /* 3s, the same cadence Delta uses on official servers */
            if (!conn.pingInterval) conn.pingInterval = setInterval(ReqPing, 3000);
        },
        /* the stream message step (registry.js) */
        onMessage: window.lmProtocolStreamMessage,
        /* the ReqPing timer (onOpen) and delt.io's 0xFE heartbeat (_finishConnect) */
        onClose(conn) {
            if (conn.pingInterval) { clearInterval(conn.pingInterval); conn.pingInterval = null; }
            if (conn._deltioHeartbeatInterval) { clearInterval(conn._deltioHeartbeatInterval); conn._deltioHeartbeatInterval = null; }
        }
    };

    adapters.raga = {
        name: 'raga',
        onOpen(conn) {
            /* its hello first, as it is (no key yet): 102, 1, the host name, 0. The host name is kept
             * for the client key of this socket's 241 (a later socket sends a new one). */
            var host = conn._lmRagaHost = ragaHelloHost();
            var view = conn.createView(host.length + 3);
            view.setUint8(0, 102);
            view.setUint8(1, 1);
            for (var i = 0; i < host.length; i++) view.setUint8(2 + i, host.charCodeAt(i) & 255);
            view.setUint8(2 + host.length, 0);
            var _okRagaHello = conn.sendMessage(view) === true;
            var _okAgar = agarHello(conn, conn.clientVersion);
            if (!_okRagaHello || !_okAgar) conn.connectionOpened = false;
        },
        /* the stream message step (registry.js): agar.io's cipher with its 241 key */
        onMessage: window.lmProtocolStreamMessage,
        /* no keepalive of its own */
        onClose() { }
    };

    adapters.legacy = {
        name: 'legacy',
        onOpen(conn) {
            var view = conn.createView(5);
            view.setUint8(0, 254);
            view.setUint32(1, window.customProtol, true);
            window.gameBots.protocolVersion = window.customProtol;
            var _ok254 = conn.sendMessage(view) === true;
            if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
                conn._lmND.sent254 = _ok254;
            }
            view = conn.createView(5);
            view.setUint8(0, 255);
            var _isCellz = /** @type {string} */ ((window.legendmod.ws) as string).includes("cellz.io");
            var _sent255Before80 = false;
            view.setUint32(1, window.customClient, true);
            window.gameBots.clientVersion = window.customClient;
            if (_isCellz) { /* set by connect() */
                _sent255Before80 = conn.sendMessage(view) === true;
                view.setUint8(0, 80);
            }
            var _okTail = conn.sendMessage(view) === true;
            if (_ok254 && (!_isCellz || _sent255Before80) && _okTail) conn.connectionOpened = true;
            if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
                conn._lmND.sent255 = _sent255Before80 || (!_isCellz && _okTail);
            }
        },
        /* the stream message step (registry.js) */
        onMessage: window.lmProtocolStreamMessage,
        /* the Imsolo / Agar2 0xFE heartbeat (_finishConnect) */
        onClose(conn) {
            if (conn.imsoloHeartbeatInterval) { clearInterval(conn.imsoloHeartbeatInterval); conn.imsoloHeartbeatInterval = null; }
        }
    };
    window._lmCore_protocol_agario = true;
})();
