// @ts-check
/* native-proto.js — agar.io native (protobuf) messages: the Data envelope decoder (mesega), the compressed request
 * decoder, the pending opcode-130 league requests, the protobuf varint encoder and the native ping
 * (ReqPing and its round trip). Moved unchanged from agar-config/agar-actions.js (#80 G9).
 */

/* protobuf.min.js did not load: proto.decoder.js already logged it. The agar.io messages cannot be
 * read or sent then (mesega stays undefined), but everything after this line must still be defined. */
var root = typeof protobuf !== "undefined" ? protobuf.parse(proto, { keepCase: true }).root : undefined;
window.mesega = root ? root.lookupType("Data") : undefined;
var compressed = root ? root.lookupType("uncompressedData") : undefined;
/** @param {Uint8Array} data @returns {LmProtoEnvelope} */
function decodeMobileData(data: Uint8Array): LmProtoEnvelope {
    /*
     * Decode exactly what was received.
     * Never hide a malformed packet by
     * deleting bytes from its tail.
     */
    return ((window.mesega as LmProtobufType<LmProtoEnvelope>)).decode(data);
}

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

/** @param {Uint8Array | ArrayBuffer} bytes @returns {Promise<LmProtoMessage>} the inflated message (uncompressedData) */
window.decodeCompressedMobileData = function (bytes: Uint8Array | ArrayBuffer): Promise<LmProtoMessage> {
    if (typeof DecompressionStream !== 'function') {
        return Promise.reject(new Error('DecompressionStream not supported'));
    }
    /* zlib (RFC 1950) per the official client; fall back to raw deflate and gzip
     * so an unexpected format is not silently dropped. */
    /** @type {CompressionFormat[]} */
    var formats: CompressionFormat[] = ['deflate', 'deflate-raw', 'gzip'];
    /** @param {number} i @returns {Promise<LmProtoMessage>} */
    var attempt = function (i: number): Promise<LmProtoMessage> {
        var stream = new Blob([(bytes as BlobPart)]).stream().pipeThrough(new DecompressionStream(formats[i]));
        return new Response(stream).arrayBuffer().then(function (buf) {
            return ((compressed as LmProtobufType<LmProtoMessage>)).decode(new Uint8Array(buf));
        }).catch(function (err) {
            if (i + 1 < formats.length) return attempt(i + 1);
            throw err;
        });
    };
    return attempt(0);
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
    var t = (lm._lmPingWait as { seq: number, socket: WebSocket | null, sent: Record<string, number>, count: number } | undefined);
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
    var t = (lm._lmPingWait as { seq: number, socket: WebSocket | null, sent: Record<string, number>, count: number } | undefined);
    if (t && Object.prototype.hasOwnProperty.call(t.sent, id)) { delete t.sent[id]; t.count--; }
}
/* AP-03: the round trip of a pong, or null. A pong naming its ping is matched to it. A pong
 * without an id is taken only when exactly one ping of this connection waits (then it can only
 * answer that one) and is marked approximate: lm._lmPingApprox. lm._lmPingAt is the time
 * (performance.now) of the last value, for its age. */
/** @param {LmConnection} lm @param {{ pingId?: number } | null | undefined} pong @param {number} now @returns {number | null} */
function lmNativePongRtt(lm: LmConnection, pong: { pingId?: number } | null | undefined, now: number): number | null {
    var t = (lm._lmPingWait as { seq: number, socket: WebSocket | null, sent: Record<string, number>, count: number } | undefined);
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
    return rtt;
}
window.lmNativePongRtt = lmNativePongRtt;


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
