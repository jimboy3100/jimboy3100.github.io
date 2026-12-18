// @ts-check
/* ws-receive.js — Socket receive (onMessage, which hands each message to its family's protocol adapter,
 * #80 A6) and the Senpa world update walk.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-client.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /** @param {LmSocketMessage | DataView} message the socket's message (its family's adapter reads it) */
        onMessage(message: LmSocketMessage | DataView) {
            /* Opt-in developer research (developers/physics-lab/capture.js; off: this one read and check per
             * message): the callback time before decoding, then in the finally the replay index the message
             * was recorded at (the recorder's packet index, packet-dispatcher.js, moved past it) */
            var _lmPhysicsTrace = window.LMPhysicsCapture;
            if (_lmPhysicsTrace) {
                try { _lmPhysicsTrace.onReceive(this); }
                catch (e) { if (window.LMPhysicsCapture === _lmPhysicsTrace) window.LMPhysicsCapture = undefined; }
            }
            /* the main connection's receive and cb in the role timing (core/world/profiler-net.js; off:
             * this one check); the finally reports it also when the family's reading throws */
            var _lmNp = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null, _lmRxT = -1;
            if (_lmNp) { try { _lmRxT = _lmNp.receive(this); } catch (eN) { _lmNp = null; } }
            var _lmFz = window.clientProfiler && window.clientProfiler.freeze;
            var _lmFs = 0;
            try { if (_lmFz && _lmFz.diagnosticOnly && _lmFz.enterScope) _lmFs = _lmFz.enterScope(0, 0); } catch (e) { }
            try {
                /* when the page handled the last message (the play gate, lmPlayBlockReason) */
                var _lmNd = this._lmND;
                if (_lmNd && _lmNd.live && (!_lmNd.seq || _lmNd.seq === (this._connectSeq || 0))) _lmNd.msgAt = performance.now();
                var _lmRawMsg = (message && typeof message === 'object' && 'data' in message) ? message.data : message;
                var _lmMsgBytes = _lmRawMsg ? (typeof _lmRawMsg.byteLength === 'number' ? _lmRawMsg.byteLength : (typeof (_lmRawMsg as unknown as { length?: number }).length === 'number' ? (_lmRawMsg as unknown as { length: number }).length : 0)) : 0;
                var _lmPreBad = this._lmBadPktN || 0, _lmPreIgn = this._lmIgnPktN || 0, _lmPreWu = this._lmWuBadN, _lmPreAborted = this._lmAbortedPktN || 0;
                /* the generation the message came on: a handler that connects again synchronously (opcode 85's
                 * bots auto-respawn, a script's hook) owns the watchdog and state after it (#146 LM-B12) */
                var _lmRxSeq = this._connectSeq, _lmRxSock = this.socket;

                /* the family's reading of the message: Sigmally and Senpa (their own parsers), Garix and the agar.io
                 * family (the stream: cipher, handleMessage); their adapters (#80 A6, ../protocols/) */
                window.lmProtocolAdapterFor(this).onMessage(this, /** @type {LmSocketMessage} */ ((message) as LmSocketMessage));
                /* End the handshake watchdog only on a non-empty, non-rejected/non-ignored/non-aborted protocol packet
                 * of the connection that is still this one. */
                if (_lmMsgBytes >= 1 && this._connectSeq === _lmRxSeq && this.socket === _lmRxSock &&
                    (this._lmBadPktN || 0) === _lmPreBad && (this._lmIgnPktN || 0) === _lmPreIgn &&
                    this._lmWuBadN === _lmPreWu && (this._lmAbortedPktN || 0) === _lmPreAborted) {
                    if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
                    if (this._lmConnState === 'handshaking') this._lmConnRx();
                }
            } finally {
                try { if (_lmFz && _lmFz.leaveScope) _lmFz.leaveScope(_lmFs); } catch (e) { }
                if (_lmPhysicsTrace) {
                    try { _lmPhysicsTrace.afterReceive(this); }
                    catch (e) { if (window.LMPhysicsCapture === _lmPhysicsTrace) window.LMPhysicsCapture = undefined; }
                }
                if (_lmNp) { try { _lmNp.packet(this, _lmRxT, message instanceof DataView ? message : message && message.data); } catch (eN) { } }
            }
        },
        /* The one walk over a Senpa world update (onMessage opcode 20, raw: the whole packet with
         * its opcode; Delta ProtocolSenpa). Its own layout, not _lmWorldWalk's (counted records, a
         * type byte instead of flags): u16 eaten x {u32 eater, u32 victim}; u16 added x {u32 id,
         * i32 x, i32 y, u16 size, u8 type, then type 0: u16 player + u24 colour, 2: u24 colour,
         * 5: u16 n + n bytes (anti-cheat challenge), any other type nothing}; u16 moved x {u32 id,
         * i32 x, i32 y, u16 size}; u16 removed x u32 id (an id 0 ends it early, so a count bigger
         * than the packet is fine when that 0 is inside it); then optional extras, left alone.
         * Little-endian, colours big-endian u24. Without on it changes and decodes nothing: returns
         * the offset after the removals, or -1 when any section or record does not fit. With on
         * (after such a check passed) it hands over each part decoded, in packet order:
         * on.eat(eater, victim), on.add(r) (r.id, r.x, r.y, r.size, r.type, r.player, r.color, r.ac:
         * a copy of the challenge; one object, reused), on.move(id, x, y, size), on.rem(id). */
        _lmSenpaWorldWalk(raw, on) {
            var len = raw.length, o = 1, n, t, e, id,
                dv = on ? new DataView(raw.buffer, raw.byteOffset, raw.byteLength) : null,
                r = on ? /** @type {LmSenpaAddRecord} */ (({ id: 0, x: 0, y: 0, size: 0, type: 0, player: -1, color: 0, ac: null }) as LmSenpaAddRecord) : null;
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            o += 2;
            if (o + 8 * n > len) return -1;
            /* dv and r are made only with on */
            if (dv) for (; n--; o += 8) /** @type {LmSenpaWorldHandlers} */ ((on) as LmSenpaWorldHandlers).eat(dv.getUint32(o, true), dv.getUint32(o + 4, true));
            else o += 8 * n;
            if (on && on.eatsDone) on.eatsDone();
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            for (o += 2; n--; o = e) {
                if (o + 15 > len) return -1;
                t = raw[o + 14];
                e = o + 15 + (t === 0 ? 5 : t === 2 ? 3 : t === 5 ? 2 : 0);
                if (e > len) return -1;
                if (t === 5 && (e += raw[o + 15] | raw[o + 16] << 8) > len) return -1;
                if (dv && r) {
                    r.id = dv.getUint32(o, true);
                    r.x = dv.getInt32(o + 4, true);
                    r.y = dv.getInt32(o + 8, true);
                    r.size = dv.getUint16(o + 12, true);
                    r.type = t;
                    r.player = t === 0 ? dv.getUint16(o + 15, true) : -1;
                    id = t === 0 ? o + 17 : o + 15;
                    r.color = t === 0 || t === 2 ? raw[id] << 16 | raw[id + 1] << 8 | raw[id + 2] : 0;
                    r.ac = t === 5 ? raw.slice(o + 17, e) : null;
                    /** @type {LmSenpaWorldHandlers} */ ((on) as LmSenpaWorldHandlers).add(r);
                }
            }
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            o += 2;
            if (o + 14 * n > len) return -1;
            if (dv) for (; n--; o += 14) /** @type {LmSenpaWorldHandlers} */ ((on) as LmSenpaWorldHandlers).move(dv.getUint32(o, true), dv.getInt32(o + 4, true), dv.getInt32(o + 8, true), dv.getUint16(o + 12, true));
            else o += 14 * n;
            if (o + 2 > len) return -1;
            n = raw[o] | raw[o + 1] << 8;
            for (o += 2; n--;) {
                if (o + 4 > len) return -1;
                id = (raw[o] | raw[o + 1] << 8 | raw[o + 2] << 16 | raw[o + 3] << 24) >>> 0;
                o += 4;
                if (0 === id) break;
                if (on) on.rem(id);
            }
            return o;
        },
    });
    window._lmCore_ws_receive = true;
})();
