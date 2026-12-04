// @ts-check
/* agario.js — the agar.io protocol family's adapters (#80 A6, registry.js): the 254 / 255 handshake
 * of LM.onOpen, the stream message step (lmProtocolStreamMessage) and their keepalives. Moved whole out
 * of the standard branch of LM.onOpen (ws-client.js), which branched on connectionIntegrity in the
 * same places:
 * - agario: with the agar.io keys (official servers, delt.io, an Expanding Land socket that says so):
 *   254 + master.protocolVersion, 255 + the client version (delt.io: its own), the ReqPing timer;
 * - legacy: without keys (protocol 5-10: Imsolo, Agar2, MultiOgar, private servers): 254 +
 *   window.customProtol, 255 + window.customClient (cellz.io: also sent as 80).
 * Both mark the connection opened after the 255 and say on the play gate (_lmND) what went out. The
 * cellz.io check reads the main connection's address (window.legendmod.ws, the LM of ws-client.js).
 */
(function () {
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

    adapters.agario = {
        name: 'agario',
        onOpen(conn) {
            var view = conn.createView(5);
            view.setUint8(0, 254);
            /* master.protocolVersion is the one source (setProtocolVersion changes only it;
             * spect.js reads it too): the player's copy follows it at every handshake, and
             * the in-page bots get the version the player sent */
            if (window.master && window.master.protocolVersion != null) conn.protocolVersion = window.master.protocolVersion;
            view.setUint32(1, conn.protocolVersion, true);
            window.gameBots.protocolVersion = conn.protocolVersion;
            var _ok254 = conn.sendMessage(view);
            if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
                conn._lmND.sent254 = _ok254 === true;
            }
            view = conn.createView(5);
            view.setUint8(0, 255);
            /* delt.io: version 0 disables Delta's cipher (no 241 key), and
             * sendMessage waits for that key, so always send a real version. */
            conn._deltioClientVersion = conn.clientVersion || 31200;
            view.setUint32(1, conn.serverType === 'deltio' ? conn._deltioClientVersion : conn.clientVersion, true);
            window.gameBots.clientVersion = conn.clientVersion;
            /* 3s, the same cadence Delta uses on official servers */
            if (!conn.pingInterval) conn.pingInterval = setInterval(ReqPing, 3000);
            var _okTail = conn.sendMessage(view) === true;
            conn.connectionOpened = true;
            if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
                conn._lmND.sent255 = _okTail;
            }
        },
        /* the stream message step (registry.js) */
        onMessage: window.lmProtocolStreamMessage,
        /* the ReqPing timer (onOpen) and delt.io's 0xFE heartbeat (_finishConnect) */
        onClose(conn) {
            if (conn.pingInterval) { clearInterval(conn.pingInterval); conn.pingInterval = null; }
            if (conn._deltioHeartbeatInterval) { clearInterval(conn._deltioHeartbeatInterval); conn._deltioHeartbeatInterval = null; }
        }
    };

    adapters.legacy = {
        name: 'legacy',
        onOpen(conn) {
            var view = conn.createView(5);
            view.setUint8(0, 254);
            view.setUint32(1, window.customProtol, true);
            window.gameBots.protocolVersion = window.customProtol;
            var _ok254 = conn.sendMessage(view);
            if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
                conn._lmND.sent254 = _ok254 === true;
            }
            view = conn.createView(5);
            view.setUint8(0, 255);
            var _sent255Before80 = false;
            view.setUint32(1, window.customClient, true);
            window.gameBots.clientVersion = window.customClient;
            if (/** @type {string} */ ((window.legendmod.ws) as string).includes("cellz.io")) { /* set by connect() */
                _sent255Before80 = conn.sendMessage(view) === true;
                view.setUint8(0, 80);
            }
            var _okTail = conn.sendMessage(view) === true;
            conn.connectionOpened = true;
            if (conn._lmND && (!conn._lmND.seq || conn._lmND.seq === (conn._connectSeq || 0))) {
                conn._lmND.sent255 = _sent255Before80 || (!/** @type {string} */ ((window.legendmod.ws) as string).includes("cellz.io") && _okTail);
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
