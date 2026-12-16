// @ts-check
/* ws-packet-guard.js — handleMessage and the malformed packet guard (_lmBadPacket).
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after map-event.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /* Every game packet (live and replay) comes here. An empty packet is ignored, and a
         * handler that reads past the end of a truncated or unexpected packet (RangeError
         * from the DataView) drops that packet with a warning instead of an uncaught error
         * in the socket handler. The handlers below check their lengths where a short packet
         * would leave half-updated state (leaderboard, friends, ghost cells, view). */
        handleMessage(data) {
            var _lmRx = this.lastPacketReceived = Date.now();
            if (!data || typeof data.getUint8 !== 'function' || !(data.byteLength >= 1)) return;
            this._lmPrevRxOp2 = this._lmPrevRxOp;
            this._lmPrevRxOp = this._lmLastRxOp;
            this._lmLastRxOp = data.getUint8(0);
            this._lmLastRxBytes = data.byteLength;
            var _lmRxSeq = this._connectSeq, _lmRxSock = this.socket;
            var _lmWuBad = this._lmWuBadN, _lmPktBad = this._lmBadPktN || 0, _lmPktIgn = this._lmIgnPktN || 0, _lmPktAborted = this._lmAbortedPktN || 0;
            var _lmFz = window.clientProfiler && window.clientProfiler.freeze, _lmFs = 0;
            try { if (_lmFz && _lmFz.diagnosticOnly && _lmFz.enterScope) _lmFs = _lmFz.enterScope(25, 0); } catch (e) { }
            try {
                this._lmHandlePacket(data);
                /* a world update read only in part (_lmWuIncomplete), an aborted/superseded update (_lmAbortPkt),
                 * a handler rejection (_lmRejectPkt), an ignored unknown/unsupported packet (_lmIgnorePkt) or a
                 * generation/socket replacement during handling never advances the active connection's lastValidPacket (#134 LM-B27, #146 LM-B20/RA-04-02) */
                if (this._connectSeq === _lmRxSeq && this.socket === _lmRxSock &&
                    this._lmWuBadN === _lmWuBad && (this._lmBadPktN || 0) === _lmPktBad &&
                    (this._lmIgnPktN || 0) === _lmPktIgn && (this._lmAbortedPktN || 0) === _lmPktAborted) {
                    this.lastValidPacket = _lmRx;
                }
            } catch (e) {
                /* A retired receive must not count its RangeError against the replacement connection. */
                if (this._connectSeq !== _lmRxSeq || this.socket !== _lmRxSock) {
                    if (!(e instanceof RangeError)) throw e;
                    return;
                }
                this._lmBadPacket('Protocol', data.getUint8(0), data.byteLength, e);
            } finally {
                try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFs); } catch (e) { }
            }
        },
        _lmRejectPkt() {
            this._lmBadPktN = (this._lmBadPktN || 0) + 1;
            window.lmCounters && window.lmCounters.inc('invalidPackets');
            /* #264 DCE-03 / DCE-14: registered packet rejection evidence (opcode & length only, never payload) */
            if (typeof window.lmDiagCode === 'function') {
                var srv = this.serverType === 'expandingland' || this.serverType === 'deltio' || this.serverType === 'senpa' || this.serverType === 'garix' || this.serverType === 'sigmally' ? this.serverType : (this.integrity ? 'agario' : 'other');
                var pev: LmDiagEvidenceMap = {
                    cause: 'handler',
                    op: Math.max(0, Math.min(255, Number(this._lmLastRxOp) || 0)),
                    bytes: Math.max(0, Math.min(1000000, Number(this._lmLastRxBytes) || 0)),
                    compressed: this._lmLastRxOp === 255 ? 'yes' : 'no',
                    role: this === window.legendmod ? 'main' : 'unit',
                    server: srv,
                    state: this.play ? 'playing' : 'menu'
                };
                if (typeof this._lmPrevRxOp === 'number' && this._lmPrevRxOp >= 0 && this._lmPrevRxOp <= 255) pev['opPrev'] = Math.floor(this._lmPrevRxOp);
                if (typeof this._lmPrevRxOp2 === 'number' && this._lmPrevRxOp2 >= 0 && this._lmPrevRxOp2 <= 255) pev['opPrev2'] = Math.floor(this._lmPrevRxOp2);
                if (typeof this.protocolVersion === 'number' && this.protocolVersion >= 0 && this.protocolVersion <= 999999999) pev['protoVer'] = Math.floor(this.protocolVersion);
                if (typeof this.clientVersion === 'number' && this.clientVersion >= 0 && this.clientVersion <= 999999999) pev['clientVer'] = Math.floor(this.clientVersion);
                window.lmDiagCode('world.packet-rejected', 'handler', undefined, pev);
            }
        },
        _lmIgnorePkt() {
            this._lmIgnPktN = (this._lmIgnPktN || 0) + 1;
        },
        _lmAbortPkt() {
            this._lmAbortedPktN = (this._lmAbortedPktN || 0) + 1;
        },
        /* The one guard of every protocol's parsers: a packet cut short throws a RangeError, which is
         * counted and logged (once per 5 s); any other error is rethrown. */
        _lmBadPacket(tag, opcode, bytes, e) {
            if (!(e instanceof RangeError)) throw e;
            this._lmBadPktN = (this._lmBadPktN || 0) + 1;
            window.lmCounters && window.lmCounters.inc('invalidPackets');
            if (typeof window.lmDiagCode === 'function') {
                var srv = this.serverType === 'expandingland' || this.serverType === 'deltio' || this.serverType === 'senpa' || this.serverType === 'garix' || this.serverType === 'sigmally' ? this.serverType : (this.integrity ? 'agario' : 'other');
                var bev: LmDiagEvidenceMap = {
                    cause: 'truncated',
                    op: Math.max(0, Math.min(255, Number(opcode) || 0)),
                    bytes: Math.max(0, Math.min(1000000, Number(bytes) || 0)),
                    compressed: Number(opcode) === 255 ? 'yes' : 'no',
                    errName: 'RangeError',
                    role: this === window.legendmod ? 'main' : 'unit',
                    server: srv,
                    state: this.play ? 'playing' : 'menu'
                };
                if (typeof this._lmPrevRxOp === 'number' && this._lmPrevRxOp >= 0 && this._lmPrevRxOp <= 255) bev['opPrev'] = Math.floor(this._lmPrevRxOp);
                if (typeof this._lmPrevRxOp2 === 'number' && this._lmPrevRxOp2 >= 0 && this._lmPrevRxOp2 <= 255) bev['opPrev2'] = Math.floor(this._lmPrevRxOp2);
                if (typeof this.protocolVersion === 'number' && this.protocolVersion >= 0 && this.protocolVersion <= 999999999) bev['protoVer'] = Math.floor(this.protocolVersion);
                if (typeof this.clientVersion === 'number' && this.clientVersion >= 0 && this.clientVersion <= 999999999) bev['clientVer'] = Math.floor(this.clientVersion);
                window.lmDiagCode('world.packet-rejected', 'truncated', undefined, bev, undefined, undefined, { error: e });
            }
            var _lmNow = Date.now();
            if (!(/** @type {number} */ ((this._lmBadPacketAt) as number) > _lmNow - 5000)) { /* undefined: false, the first one logs */
                this._lmBadPacketAt = _lmNow;
                console.warn('[' + tag + '] Ignoring a truncated packet (opcode ' + opcode + ', ' + bytes + ' bytes):', e.message);
            }
        }
    });
    window._lmCore_ws_packet_guard = true;
})();
