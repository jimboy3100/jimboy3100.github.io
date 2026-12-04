// @ts-check
/* ws-packet-guard.js — handleMessage and the malformed packet guard (_lmBadPacket).
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after map-event.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /* Every game packet (live and replay) comes here. An empty packet is ignored, and a
         * handler that reads past the end of a truncated or unexpected packet (RangeError
         * from the DataView) drops that packet with a warning instead of an uncaught error
         * in the socket handler. The handlers below check their lengths where a short packet
         * would leave half-updated state (leaderboard, friends, ghost cells, view). */
        handleMessage(data) {
            var _lmRx = this.lastPacketReceived = Date.now();
            if (!data || typeof data.getUint8 !== 'function' || !(data.byteLength >= 1)) return;
            var _lmWuBad = this._lmWuBadN;
            try {
                this._lmHandlePacket(data);
                /* a world update read only in part (_lmWuIncomplete counts it) is not a valid packet */
                if (this._lmWuBadN === _lmWuBad) this.lastValidPacket = _lmRx;
            } catch (e) {
                this._lmBadPacket('Protocol', data.getUint8(0), data.byteLength, e);
            }
        },
        /* The one guard of every protocol's parsers: a packet cut short throws a RangeError, which is
         * counted and logged (once per 5 s); any other error is rethrown. */
        _lmBadPacket(tag, opcode, bytes, e) {
            if (!(e instanceof RangeError)) throw e;
            window.lmCounters && window.lmCounters.inc('invalidPackets');
            var _lmNow = Date.now();
            if (!(/** @type {number} */ ((this._lmBadPacketAt) as number) > _lmNow - 5000)) { /* undefined: false, the first one logs */
                this._lmBadPacketAt = _lmNow;
                console.warn('[' + tag + '] Ignoring a truncated packet (opcode ' + opcode + ', ' + bytes + ' bytes):', e.message);
            }
        }
    });
    window._lmCore_ws_packet_guard = true;
})();
