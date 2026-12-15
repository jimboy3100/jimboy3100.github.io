// @ts-check
/* registry.js — the protocol adapters of the main connection (#80 A6) and the one choice of the
 * adapter for a connection. An adapter is the family's part of three socket steps of LM (ws-client.js
 * and its slices), each given the original connection: onOpen(conn) its handshake and keepalive
 * (LM.onOpen, after the connection state and watchdog), onMessage(conn, message) its reading of one
 * socket message (LM.onMessage, after the play gate and watchdog bookkeeping) and onClose(conn) the
 * stop of its socket keepalives (LM._clearKeepalives: at each connect(), closeConnection() and
 * onClose, every family's, because the type may already be the next server's).
 *
 * Adapters are stable objects, one per family, made once at load: they keep no connection, cipher,
 * timer or user state (those stay on the connection) and allocate nothing per message.
 * lmProtocolAdapterFor(conn) picks one from the connection's own serverType and connectionIntegrity
 * at each call, as the if-chains it replaces did: Sigmally, Senpa, Garix, delt.io (deltio.js: Delta's own
 * protocol), else the agar.io family (agario.js): `raga` for Raga.pw, `agario` with the agar.io keys
 * (connectionIntegrity: official servers, an Expanding Land socket that says so), `legacy` without (protocol 5-10 servers:
 * Imsolo, Agar2, MultiOgar, private). Only decoding that is the same code stays shared (lmProtocolStreamMessage).
 * Spect units (spect.js) have their own connection and parser.
 */
(function () {
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

    /* The message step of the stream families (agar.io, legacy, Garix): the agar.io cipher when the
     * connection has a key, then handleMessage (ws-packet-guard.js),
     * which records the packet for replays and dispatches it. */
    /** @param {LmConnection} conn @param {LmSocketMessage} message */
    window.lmProtocolStreamMessage = function (conn: LmConnection, message: LmSocketMessage) {
        /* a text frame (a string: these protocols are binary, the socket's binaryType is arraybuffer) is no
         * packet of theirs: ignored and counted, never the handshake's first packet; new DataView threw a
         * TypeError out of the socket's message handler for each one */
        var raw: unknown = message.data;
        if (!raw || typeof raw !== 'object' || typeof (raw as { byteLength?: unknown }).byteLength !== 'number') {
            if (conn._lmIgnorePkt) conn._lmIgnorePkt();
            return;
        }
        var view = new DataView(message.data);
        if (conn.protocolKey) {
            view = conn.shiftMessage(view, conn.protocolKey ^ conn.clientVersion);
        }
        conn.handleMessage(view);
    };

    /** @param {LmConnection} conn @returns {LmProtocolAdapter} */
    window.lmProtocolAdapterFor = function (conn: LmConnection): LmProtocolAdapter {
        var type = conn.serverType;
        if (type === 'sigmally') return adapters.sigmally;
        if (type === 'senpa') return adapters.senpa;
        if (type === 'garix') return adapters.garix;
        /* delt.io: Delta's own protocol (deltio.js), never the agar.io hello or keys */
        if (type === 'deltio') return adapters.deltio;
        /* Raga.pw: the agar.io family with its own hello and key text (agario.js) */
        if (type === 'raga') return adapters.raga;
        return conn.connectionIntegrity ? adapters.agario : adapters.legacy;
    };
    window._lmCore_protocol_registry = true;
})();
