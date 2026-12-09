// @ts-check
/* native-proto.js — agar.io native (protobuf) messages: the Data envelope type (mesega), the compressed request
 * decoder, the pending opcode-130 league requests, the protobuf varint encoder and the native ping
 * (ReqPing and its round trip). Moved unchanged from agar-config/agar-actions.js (#80 G9). At its end
 * LmPbNode, the reader of the opcode 102 messages (DEP-DECODE).
 */

/* The schema is parsed once, by proto.decoder.js (window._lmProtoRoot), whose window.decodeMobileData
 * is the one envelope decoder (it decodes exactly what was received). protobuf.min.js did not load:
 * proto.decoder.js already logged it. The agar.io messages cannot be read or sent then (mesega stays
 * undefined), but everything after this line must still be defined. */
window.mesega = window._lmProtoRoot ? window._lmProtoRoot.lookupType("Data") : undefined;
var compressed = window._lmProtoRoot ? window._lmProtoRoot.lookupType("uncompressedData") : undefined;

/*
 * Envelopes with contentType != 1 carry the Req zlib-compressed in compressedData
 * (official client: haxe_zip_Uncompress.run, i.e. RFC 1950). Inflate with the
 * browser's DecompressionStream and decode the inner message. Returns a Promise.
 */
/*
 * Pending opcode-130 league requests, oldest first. The official client does not
 * read leagueRequestType in the 131 reply (the server can leave it out, which
 * decodes as 0): the reply answers the request it registered for.
 *   _lmTakePendingLeagueRequest(0, type)  -> queue a sent request
 *   _lmTakePendingLeagueRequest(type)     -> remove that type, return it
 *   _lmTakePendingLeagueRequest()         -> remove and return the oldest (0 if none)
 * Entries older than 30 s were never answered and are dropped.
 */
/** @type {Array<{ type: number, at: number, current: () => boolean }>} */
window._lmPendingLeagueRequests = [];
/** @param {number} [type] @param {number} [queueType] @returns {number} */
window._lmTakePendingLeagueRequest = function (type?: number, queueType?: number): number {
    var list = window._lmPendingLeagueRequests;
    var now = Date.now();
    for (var i = list.length - 1; i >= 0; i--) {
        if (now - list[i].at > 30000 || !list[i].current()) list.splice(i, 1);
    }
    if (queueType) {
        var owner = window.legendmod;
        if (!owner || typeof owner._lmAccountResponseContext !== 'function') return 0;
        list.push({ type: queueType, at: now, current: owner._lmAccountResponseContext() });
        return queueType;
    }
    if (type === 1 || type === 2) {
        for (var i = 0; i < list.length; i++) {
            if (list[i].type === type) { list.splice(i, 1); break; }
        }
        return type;
    }
    return list.length ? ((list.shift() as { type: number, at: number, current: () => boolean })).type : 0;
};

/** Bounded decompressed payload limit (16 MiB), concurrent inflate cap, and global waiter cap for opcode 102. */
var LM_MAX_INFLATE_BYTES = 16 * 1024 * 1024;
var LM_MAX_CONCURRENT_INFLATE = 4;
var LM_MAX_INFLATE_WAITERS = 64;
var LM_MAX_OPTIONAL_CONCURRENT_INFLATE = 1;
var LM_MAX_OPTIONAL_INFLATE_WAITERS = 8;
var _lmActiveInflates = 0;
var _lmActiveOptionalInflates = 0;
var _lmInflateWaiters: Array<{ run: () => void; cancel: (e: unknown) => void; valid?: (() => boolean) | undefined; optional?: boolean }> = [];

async function _lmWithInflateSlot<T>(fn: () => Promise<T>, stillValid?: () => boolean, options?: { optional?: boolean }): Promise<T> {
    if (stillValid && !stillValid()) throw new Error('Obsolete inflate cancelled');
    var isOptional = !!(options && options.optional);
    var acquire: Promise<void>;
    if (_lmActiveInflates < LM_MAX_CONCURRENT_INFLATE && (!isOptional || _lmActiveOptionalInflates < LM_MAX_OPTIONAL_CONCURRENT_INFLATE)) {
        _lmActiveInflates++;
        if (isOptional) _lmActiveOptionalInflates++;
        acquire = Promise.resolve();
    } else {
        /* Evict stale waiters first so obsolete epochs never consume scarce global queue capacity.
         * A throwing validity predicate must reject only that waiter, not the new submission. */
        for (var wi = _lmInflateWaiters.length - 1; wi >= 0; wi--) {
            var w = _lmInflateWaiters[wi];
            try {
                if (!w.valid || w.valid()) continue;
            } catch (err) {
                _lmInflateWaiters.splice(wi, 1);
                w.cancel(err);
                continue;
            }
            _lmInflateWaiters.splice(wi, 1);
            w.cancel(new Error('Obsolete inflate evicted'));
        }
        /* Mandatory work may shed a queued optional waiter when the shared queue is full, never active work. */
        if (!isOptional && _lmInflateWaiters.length >= LM_MAX_INFLATE_WAITERS) {
            for (var oi = _lmInflateWaiters.length - 1; oi >= 0; oi--) {
                if (_lmInflateWaiters[oi].optional) {
                    var shed = _lmInflateWaiters.splice(oi, 1)[0];
                    var shedErr: Error & { lmOptionalDropped?: boolean } = new Error('Optional inflate shed for mandatory work');
                    shedErr.lmOptionalDropped = true;
                    shed.cancel(shedErr);
                    break;
                }
            }
        }
        if (isOptional) {
            var optWaiting = 0;
            for (var owi = 0; owi < _lmInflateWaiters.length; owi++) {
                if (_lmInflateWaiters[owi].optional) optWaiting++;
            }
            if (optWaiting >= LM_MAX_OPTIONAL_CONCURRENT_INFLATE * LM_MAX_OPTIONAL_INFLATE_WAITERS || _lmInflateWaiters.length >= LM_MAX_INFLATE_WAITERS) {
                var optFull: Error & { lmOptionalDropped?: boolean } = new Error('Optional inflate queue full');
                optFull.lmOptionalDropped = true;
                throw optFull;
            }
        } else if (_lmInflateWaiters.length >= LM_MAX_INFLATE_WAITERS) {
            /* lmOverload: refused for capacity, not a broken or an obsolete message (proto-account.js
             * onMobileData ends that session's queue rather than skip it: #146 LM-B55) */
            var full: Error & { lmOverload?: boolean } = new Error('Global inflate queue full');
            full.lmOverload = true;
            throw full;
        }
        acquire = new Promise<void>(function (resolve, reject) {
            _lmInflateWaiters.push({ run: resolve, cancel: reject, valid: stillValid, optional: isOptional });
        });
    }
    var release = function () {
        if (isOptional && _lmActiveOptionalInflates > 0) _lmActiveOptionalInflates--;
        var wakeFirst = function (wantOptional: boolean): boolean {
            for (var wi = 0; wi < _lmInflateWaiters.length; ) {
                var next = _lmInflateWaiters[wi];
                if (!!next.optional !== wantOptional) { wi++; continue; }
                _lmInflateWaiters.splice(wi, 1);
                try {
                    if (next.valid && !next.valid()) {
                        next.cancel(new Error('Obsolete inflate skipped'));
                        continue;
                    }
                } catch (err) {
                    /* No permit has been granted to this waiter. Keep handing off the owner's permit. */
                    next.cancel(err);
                    continue;
                }
                if (wantOptional) _lmActiveOptionalInflates++;
                next.run();
                return true;
            }
            return false;
        };
        /* Mandatory FIFO always precedes eligible optional work. */
        if (wakeFirst(false)) return;
        if (_lmActiveOptionalInflates < LM_MAX_OPTIONAL_CONCURRENT_INFLATE && wakeFirst(true)) return;
        if (_lmActiveInflates > 0) _lmActiveInflates--;
    };
    /* B28-R1: a rejected acquisition has no permit. Await outside the finally;
     * after acquisition all exits (including throwing predicates) release exactly once. */
    await acquire;
    try {
        if (stillValid && !stillValid()) throw new Error('Obsolete inflate skipped');
        return await fn();
    } finally {
        release();
    }
}

async function _lmReadBoundedStream(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
    var reader = stream.getReader();
    var chunks: Uint8Array[] = [];
    var total = 0;
    try {
        while (true) {
            var step = await reader.read();
            if (step.done) {
                var out = new Uint8Array(total), off = 0;
                for (var ci = 0; ci < chunks.length; ci++) {
                    out.set(chunks[ci], off);
                    off += chunks[ci].byteLength;
                }
                return out;
            }
            var chunk = step.value;
            if (chunk && chunk.byteLength) {
                if (total + chunk.byteLength > LM_MAX_INFLATE_BYTES) {
                    var limitErr = new RangeError('Decompressed protobuf payload exceeds ' + LM_MAX_INFLATE_BYTES + ' bytes');
                    if (typeof reader.cancel === 'function') {
                        try { await reader.cancel(limitErr); } catch (_cancelErr) { }
                    }
                    throw limitErr;
                }
                chunks.push(chunk);
                total += chunk.byteLength;
            }
        }
    } finally {
        if (typeof reader.releaseLock === 'function') {
            try { reader.releaseLock(); } catch (_lockErr) { }
        }
    }
}

/** @param {Uint8Array | ArrayBuffer} bytes @param {() => boolean} [stillValid] @param {{ optional?: boolean }} [options] @returns {Promise<LmProtoMessage>} the inflated message (uncompressedData) */
window.decodeCompressedMobileData = function (bytes: Uint8Array | ArrayBuffer, stillValid?: () => boolean, options?: { optional?: boolean }): Promise<LmProtoMessage> {
    try {
        if (stillValid && !stillValid()) return Promise.reject(new Error('Obsolete inflate skipped'));
    } catch (err) {
        return Promise.reject(err);
    }
    if (!compressed) return Promise.reject(new Error('uncompressedData schema not loaded'));
    if (typeof DecompressionStream !== 'function') {
        return Promise.reject(new Error('DecompressionStream not supported'));
    }
    /* zlib (RFC 1950) per the official client; fall back to raw deflate and gzip
     * so an unexpected format is not silently dropped. */
    /** @type {CompressionFormat[]} */
    var formats: CompressionFormat[] = ['deflate', 'deflate-raw', 'gzip'];
    /** @param {number} i @returns {Promise<LmProtoMessage>} */
    var attempt = async function (i: number): Promise<LmProtoMessage> {
        var ds = new DecompressionStream(formats[i]);
        var inputStream = new Blob([(bytes as BlobPart)]).stream();
        var pipePromise: Promise<void> | null = null;
        var readPromise: Promise<Uint8Array>;
        try {
            if (typeof inputStream.pipeTo === 'function' && ds && ds.writable && ds.readable) {
                try {
                    pipePromise = inputStream.pipeTo(ds.writable as WritableStream<Uint8Array>);
                } catch (pipeSyncErr) {
                    pipePromise = Promise.reject(pipeSyncErr);
                }
                readPromise = _lmReadBoundedStream(ds.readable as ReadableStream<Uint8Array>);
            } else {
                readPromise = _lmReadBoundedStream(inputStream.pipeThrough(ds as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
            }
        } catch (setupErr) {
            if (pipePromise) {
                await Promise.allSettled([pipePromise]);
            }
            throw setupErr;
        }
        var results = pipePromise
            ? await Promise.allSettled([readPromise, pipePromise])
            : await Promise.allSettled([readPromise]);
        var readRes = results[0]!;
        var pipeRes = results.length > 1 ? results[1]! : null;
        if (readRes.status === 'rejected') {
            var readErr = readRes.reason as Error | null | undefined;
            if (readErr && readErr.name === 'RangeError') throw readErr;
            if (stillValid && !stillValid()) throw readErr;
            if (i + 1 < formats.length) return attempt(i + 1);
            throw readErr;
        }
        if (pipeRes && pipeRes.status === 'rejected') {
            var pipeErr = pipeRes.reason as Error | null | undefined;
            if (stillValid && !stillValid()) throw pipeErr;
            if (i + 1 < formats.length) return attempt(i + 1);
            throw pipeErr;
        }
        try {
            return ((compressed as LmProtobufType<LmProtoMessage>)).decode(readRes.value);
        } catch (decodeErr) {
            if (stillValid && !stillValid()) throw decodeErr;
            if (i + 1 < formats.length) return attempt(i + 1);
            throw decodeErr;
        }
    };
    return _lmWithInflateSlot(function () { return attempt(0); }, stillValid, options);
};

/** @param {number} value @returns {number[]} */
function encodeProtoVarint(value: number): number[] {
    var number = Number(value);

    if (
        !Number.isSafeInteger(number) ||
        number < 0
    ) {
        throw new RangeError(
            'Invalid protobuf varint value: ' +
            value
        );
    }

    /** @type {number[]} */
    var bytes: number[] = [];

    do {
        var byte = number % 128;

        number =
            Math.floor(number / 128);

        if (number > 0) {
            byte |= 0x80;
        }

        bytes.push(byte);
    } while (number > 0);

    return bytes;
}

function ReqPing() {
    if (
        !legendmod.integrity ||
        !window.core ||
        typeof window.core
            .proxyMobileData !==
            'function'
    ) {
        return;
    }

    /* Not established yet (no 241 key): sendMessage() would drop it anyway. */
    if (legendmod.connectionIntegrity && !legendmod.clientKey) {
        return;
    }

    /*
     * Same values as Delta's working ping: a small pingId and
     * previousRoundtrip = 1. The old random 31-bit previousRoundtrip told
     * the server the last round trip took up to ~24 days.
     */
    /* The pong (type 31) answers with the same pingId: count up so each
     * pong is matched to its own ping (lmNativePingSent / lmNativePongRtt). */
    var pingId =
        (legendmod._lmPingId || 0) % 999 + 1; /* 1..999, never 0 (the proto3 default) */
    legendmod._lmPingId = pingId;

    var previousRoundtrip =
        1;

    /* agario_proto_Ping: field 1 = pingId, field 2 = previousRoundtrip
     * (agario/mc/agario.js writeTo); they were swapped. */
    var pingPayload = [8]
        .concat(
            encodeProtoVarint(
                pingId
            )
        )
        .concat([16])
        .concat(
            encodeProtoVarint(
                previousRoundtrip
            )
        );

    var uncompressedPayload =
        [8, 30, 242, 1]
            .concat(
                encodeProtoVarint(
                    pingPayload.length
                )
            )
            .concat(pingPayload);

    var packet = [8, 1, 18]
        .concat(
            encodeProtoVarint(
                uncompressedPayload
                    .length
            )
        )
        .concat(
            uncompressedPayload
        );

    /* AP-03: a ping is waited for only when it can go out (socket open) and did go out:
     * proxyMobileData returns true only when the socket took the message (LM.sendMessage),
     * with or without the integrity cipher; a refused or dropped send, or a throw, means
     * no pong will come. */
    if (!legendmod.socket || legendmod.socket.readyState !== 1) return;
    window.agarpingstarted =
        Date.now();
    lmNativePingSent(legendmod, pingId, performance.now());

    var pingSent = false;
    try {
        pingSent = window.core.proxyMobileData(
            new Uint8Array(packet)
        ) === true;
    } catch (e) {
        pingSent = false;
    }
    if (!pingSent) lmNativePingDrop(legendmod, pingId);
}

/* Pings still waiting for their pong, per connection (the reconnect counter and socket
 * of the connection that sent them). At most 8 are kept, so pongs that never come
 * cannot grow the table; a pong of an old connection or an unknown id changes nothing. */
/** @param {LmConnection} lm @param {number} id @param {number} now */
function lmNativePingSent(lm: LmConnection, id: number, now: number) {
    var t = lm._lmPingWait;
    if (!t || t.seq !== (lm._connectSeq || 0) || t.socket !== lm.socket) {
        t = lm._lmPingWait = { seq: lm._connectSeq || 0, socket: lm.socket, sent: {}, count: 0 };
    }
    if (!Object.prototype.hasOwnProperty.call(t.sent, id)) {
        if (t.count >= 8) { t.sent = {}; t.count = 0; }
        t.count++;
    }
    t.sent[id] = now;
}
/* a ping that did not go out: no pong will answer it */
/** @param {LmConnection} lm @param {number} id */
function lmNativePingDrop(lm: LmConnection, id: number) {
    var t = lm._lmPingWait;
    if (t && Object.prototype.hasOwnProperty.call(t.sent, id)) { delete t.sent[id]; t.count--; }
}
/* AP-03: the round trip of a pong, or null. A pong naming its ping is matched to it. A pong
 * without an id is taken only when exactly one ping of this connection waits (then it can only
 * answer that one) and is marked approximate: lm._lmPingApprox. lm._lmPingAt is the time
 * (performance.now) of the last value, for its age. */
/** @param {LmConnection} lm @param {{ pingId?: number } | null | undefined} pong @param {number} now @returns {number | null} */
function lmNativePongRtt(lm: LmConnection, pong: { pingId?: number } | null | undefined, now: number): number | null {
    var t = lm._lmPingWait;
    if (!pong || !t || t.seq !== (lm._connectSeq || 0) || t.socket !== lm.socket) return null;
    /** @type {string | number | undefined} */
    var id: string | number | undefined;
    var approx = false;
    if (!Object.prototype.hasOwnProperty.call(pong, 'pingId')) {
        if (t.count !== 1) return null;
        for (var k in t.sent) if (Object.prototype.hasOwnProperty.call(t.sent, k)) { id = k; break; }
        if (id === undefined) return null;
        approx = true;
    } else {
        id = pong.pingId;
        if (!Number.isInteger(id) || !Object.prototype.hasOwnProperty.call(t.sent, (id as number))) return null;
    }
    var rtt = now - t.sent[(id as string | number)];
    delete t.sent[(id as string | number)];
    t.count--;
    if (!Number.isFinite(rtt) || rtt < 0 || rtt > 30000) return null;
    lm._lmPingApprox = approx;
    lm._lmPingAt = now;
    /* #125 NET-04: the last 16 round trips of this connection (kept with its waiting pings, so a
     * new connection starts an empty history; one ping every 3 s, protocols/agario.js: about 48 s),
     * their count and jitter */
    var hist = t.hist || (t.hist = []);
    hist.push(rtt);
    if (hist.length > 16) hist.shift();
    lm._lmPingSamples = hist.length;
    lm._lmPingJitter = lmRttJitter(hist);
    return rtt;
}
/* #125 NET-04: the jitter of round trips, oldest first: the mean change between one and the next (ms),
 * as RFC 3550 counts it but not smoothed; null with fewer than two */
/** @param {readonly number[]} hist @returns {number | null} */
function lmRttJitter(hist: readonly number[]): number | null {
    if (hist.length < 2) return null;
    var sum = 0;
    for (var i = 1; i < hist.length; i++) sum += Math.abs(hist[i] - hist[i - 1]);
    return sum / (hist.length - 1);
}
window.lmNativePongRtt = lmNativePongRtt;

/* LmPbNode (window._lmPbNode; moved from input-handlers.js, where it was Node): the protobuf reader of
 * an opcode 102 message for packet-dispatcher.js, over a DataView from offset (moved on by each read).
 * Its varints are read strictly (readU32Varint, also the envelope walk of _lmOp102Raw): at most 5
 * bytes and the 5th at most 15, a uint32; -1 for a longer, larger or cut one, on which readUint32
 * throws a RangeError (packet-dispatcher.js skips the message). */
(function () {
    class LmPbNode {
        view: DataView;
        offset: number;
        contentType: number;
        uncompressedSize: number;
        /** @param {DataView} view @param {number} offset the read position */
        constructor(view: DataView, offset: number) {
            this.view = view;
            this.offset = offset;
            this.contentType = 1;
            this.uncompressedSize = 0;
        }
        setContentType(): void {
            this.contentType = this.readUint32();
        }
        setUncompressedSize(): void {
            this.uncompressedSize = this.readUint32();
        }
        /** @param {number} bytes1 @param {number} bytes2 @returns {boolean} */
        compareBytesGt(bytes1: number, bytes2: number): boolean {
            const byte_1 = bytes1 < 0;
            const byte_2 = bytes2 < 0;
            if (byte_1 != byte_2) {
                return byte_1;
            }
            return bytes1 > bytes2;
        }
        /* the rest of a varint */
        skipByte(): void {
            while (this.readByte() >= 128) { }
        }
        readByte(): number {
            return this.view.getUint8(this.offset++);
        }
        /** a uint32 varint ending before end, or -1 @param {number} end @returns {number} */
        readU32Varint(end: number): number {
            var v = 0, shift = 0, n = 0;
            while (this.offset < end) {
                var byte = this.view.getUint8(this.offset++);
                if (n === 4) {
                    if ((byte & 128) || byte > 15) return -1;
                }
                v += (byte & 127) * Math.pow(2, shift);
                if (!(byte & 128)) return v;
                shift += 7;
                n++;
            }
            return -1;
        }
        readUint32(): number {
            var v = this.readU32Varint(this.view.byteLength);
            if (v < 0) throw new RangeError('opcode 102: a protobuf varint is malformed or cut short');
            return v;
        }
        readFlag(): number {
            return this.readUint32() >>> 3;
        }
    }
    window._lmPbNode = LmPbNode;
})();


        /*const pingId = ~~(Math.random()*1000);const ping = Date.now();
        const buffer = mesega.encode({
            contentType: 1,
            uncompressedData: {
                type: 30,
                pingField: {
                    pingId:pingId,
                    previousRoundtrip: 1
                }
            }
        }).finish()

        window.core.proxyMobileData(buffer);
        this.once('pongField',(pongField)=>{
            const pong = Date.now()
            this.client.ping = pong - ping
            this.client.emit('ping')
        })*/

window._lmCore_native_proto = true;
