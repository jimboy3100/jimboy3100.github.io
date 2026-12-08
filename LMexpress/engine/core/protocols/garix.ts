// @ts-check
/* garix.js — the Garix protocol adapter (#80 A6, registry.js). Moved whole out of the Garix branch of
 * LM.onOpen (ws-client.js): the opcode-171 handshake instead of 254 / 255 and the keepalive started
 * from it (LM._startGarixPing, ws-close.js; DualInfo 161 starts it too when it is missing). Its
 * messages are a stream like agar.io's (lmProtocolStreamMessage: handleMessage and its Garix cases).
 * Its connect step opens the socket with the fingerprint subprotocol (moved out of LM.connect, ARCH-A8).
 */
(function () {
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

    adapters.garix = {
        name: 'garix',
        onOpen(conn) {
            conn.garixProtocol = 1;
            conn.garixClientTime = Math.floor(Date.now() / 1000);
            var gView = conn.createView(9);
            gView.setUint8(0, 171); // 0xAB
            gView.setUint32(1, conn.garixProtocol, true);
            gView.setUint32(5, conn.garixClientTime, true);
            conn.sendBuffer(gView);
            conn.connectionOpened = true;
            /* Keepalive from onOpen, as Delta does: waiting for DualInfo (161)
             * let the server drop the client after 8 s when 161 was late. */
            conn._startGarixPing();
            console.log('%c[Garix]%c Handshake step 1: sent opcode 171 (proto=' + conn.garixProtocol + ' time=' + conn.garixClientTime + ')', 'color:#f8a', 'color:inherit');
        },
        /* the socket of connect(): Garix wants the browser fingerprint as its subprotocol, made lazily
         * on the first Garix connection; then the connection's one binding and post-connect step */
        connect(conn, url, seq) {
            (async function () {
                await window.legendmod._generateGarixFingerprint();
                /* A newer connect() ran during the await: do not open a second socket. */
                if (conn._connectSeq !== seq || conn.serverType !== 'garix') return;
                /* no socket (the constructor threw): onClose ran, no post-connect setup */
                if (!conn._lmConnBind(url, seq, conn.garixFingerprint ? { protocols: [conn.garixFingerprint] } : undefined)) return;
                conn._lmConnAfterSocket(true);
            })();
        },
        /* the stream message step (registry.js) */
        onMessage: window.lmProtocolStreamMessage,
        /* the [254] + [200][time] keepalive (_startGarixPing) */
        onClose(conn) {
            if (conn.garixPingInterval) { clearInterval(conn.garixPingInterval); conn.garixPingInterval = null; }
        }
    };
    window._lmCore_protocol_garix = true;
})();
