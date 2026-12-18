// @ts-check
/* runtime-globals.js — Replay recorder budgets, IP/AWS regions, gamemode/skin helpers.
 * Extracted from LMexpress/engine/ogario.v4.js (L7923-L9015).
 */
/* Source script - test
Decoded simplified and modified by MGx, Adam, Jimboy3100, Snez, Volum, Alexander Lulko, Sonia, Yahnych, Davi SH
This is part of the Legend mod project

*/
//window.testobjects = {};
var consoleMsgLM = "[Client] ";
//var agarTesterArena = "wss://livec-arena-12luq8l.tech.agar.io"
window.clanTagLc = "ZZX";
window.externalScriptMassBar = []

/* arrays used as maps (key -> recording; protocol key -> recorded data: app.d.ts RecordedArenasSpecifications):
 * Object.assign of an empty map gives the same empty array, with the string index an array literal lacks */
window.RecordedProtocol = Object.assign<never[], Record<string, LmRecording>>([], {})
window.RecordedProtocolArenas = []
window.RecordedArenasSpecifications = Object.assign<never[], Record<string, unknown[]>>([], {})
window.catholicCalculator = 0;
/* the Physics Lab capture hook (developers/physics-lab/capture.js sets it while a trace runs): an own
 * property from the start, so the one read per message and send (ws-receive.js, ws-actions.js) does
 * not search the window's prototype chain */
window.LMPhysicsCapture = undefined;
/* Replay Studio data recorded next to the packets (LMexpress/modules/replaystudio.js reads it):
 * the time of every packet (ms since the recording started) and a few cheap samples: mass,
 * cells and leaderboard place (4/s, while playing), the cursor (at most 10/s, while playing),
 * own deaths, spawns, kills, virus pops and splits. It lives on the recording's packet array
 * as ._lm, so it is freed together with it. Nothing is kept during a replay or on connections
 * that are not recorded (_lmRecLive is set per connection by its owner, ws-replay.js lmSetRecLive). */
window._lmRecM = function () {
    if (!window._lmRecLive) return null;
    var a = window.RecordedProtocol[String(window.temporaryRecordedProtocol)]; /* String: the key the index made (null: 'null') */
    /* the same limits as the packets (lmRecRoom), so the timeline ends where the packets end */
    return a && a._lm && lmRecRoom(window.catholicCalculator, window._lmRecSlotBytes, window._lmRecFull) ? a._lm : null;
};
/* Replay memory. Every game is recorded, and only the latest game's recording stays in memory:
 * when a new recording becomes a game (window._lmRecKeepLatest) the older ones are freed, except
 * a replay that is playing and one being saved. One recording stops at 90000 packets or 100 MiB,
 * and at a budget that depends on the device (lmRecByteBudget), counted with the kept ones: when
 * it is used up the others are freed (the playing and saving ones stay), then the current
 * recording stops like at 100 MiB. Only memory is freed: the Replay Studio library (IndexedDB)
 * and saved .lm files are not touched. Both checks are called from the packet recording branch. */
var LM_REC_PKT_OVERHEAD = 64; /* the DataView, its ArrayBuffer object and the time slot of a packet */
/**
 * @param {number} count packets recorded
 * @param {number | undefined} bytes their bytes (window._lmRecSlotBytes, unset at first)
 * @param {boolean | undefined} full the budget stopped the recording (window._lmRecFull)
 * @returns {boolean}
 */
function lmRecRoom(count: number, bytes: number | undefined, full: boolean | undefined): boolean {
    return count < 90000 && (bytes || 0) < 104857600 && !full;
}
/* AP-04: the server's clock now (ms), from the last opcode 242 anchor (lm._lmServerClock) and the
 * monotonic clock: a jump of Date.now() does not move it. null when the anchor belongs to another
 * connection (generation), is missing, or is older than 30 s (or the age is not a real one): the
 * caller then uses the wall-clock estimate (Date.now() - serverTimeDiff). The generation is the
 * instance's own connection counter, the one its 242 handler stores: the main client's _connectSeq
 * (packet-dispatcher), a Spect unit's connectionGeneration (spect.js; a Spect has no _connectSeq).
 * During a replay the age is the recording's time between the anchor packet and the playback
 * position (lmReplayClockMs, replay-runtime.js), never the real time since the packet was handled
 * (a seek, another speed or a pause would move the countdown): null when the recording has no
 * packet times, so the caller's fallback applies. */
/**
 * @param {LmConnection | LmMbUnit} lm the main client or a Spect unit
 * @param {number} nowMono performance.now()
 * @returns {number | null}
 */
function lmNativeServerNow(lm: LmConnection | LmMbUnit, nowMono: number): number | null {
    var c = lm && lm._lmServerClock;
    if (!c) return null;
    var gen = lm._connectSeq === undefined && typeof lm.connectionGeneration === 'number' ? lm.connectionGeneration : (lm._connectSeq || 0);
    if (c.generation !== gen) return null;
    var age;
    if (typeof lmIsReplayConn === 'function' ? lmIsReplayConn(lm) : typeof lm.ws === 'string' && lm.ws.indexOf('imsolo.pro.replay') !== -1) {
        var rpNow = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(/** @type {LmConnection} */ ((lm) as LmConnection)) : null; /* it reads only ws and the replay fields, which a unit has too */
        if (rpNow === null || typeof c.replayMs !== 'number') return null;
        age = rpNow - c.replayMs;
    } else age = nowMono - c.receivedMono;
    if (!isFinite(age) || age < 0 || age > 30000) return null;
    return c.serverMs + age;
}
/* DUP-03: the agar.io packet cipher, one implementation for the main connection (LM.shiftKey /
 * LM.shiftMessage, ws-client.js) and the multibox units and Full Map tiles (Spect.shiftKey /
 * Spect.shiftMessage, spect.js). Each caller says whether its connection runs without the cipher
 * (plain): the main connection passes window.disableIntegrity, a Spect never does (spect.js says
 * why). The client key steps once per message that went out (murmur-like step). */
/**
 * @param {number} key the client key
 * @param {boolean} [plain] no cipher: the next key is 0
 * @returns {number} the next key
 */
function lmShiftKey(key: number, plain?: boolean): number {
    if (plain) return 0;
    key = Math.imul(key, 1540483477) | 0;
    key = (Math.imul(key >>> 24 ^ key, 1540483477) | 0) ^ 114296087;
    key = Math.imul(key >>> 13 ^ key, 1540483477) | 0;
    return key >>> 15 ^ key;
}
/* C16: pure agar.io initial client-key hash shared by LM.generateClientKey (ws-client.js) and
 * Spect.generateClientKey (spect.js); callers own URL null/empty validation and key storage.
 * keyText: the key's text when the server does not take it from the URL (Raga.pw: the host name its
 * client sent in the hello, as it was sent, LMexpress/protocols/Raga.md); else host + path of ip. */
/** @param {string} ip @param {Uint8Array} options @param {string} [keyText] @returns {number} */
function lmGenerateClientKey(ip: string, options: Uint8Array, keyText?: string): number {
    var x = null;
    var suggestedValue = 1540483477;
    /* key input: host + path (no trailing slash) of the server URL */
    var ipCheck: string;
    if (typeof keyText === 'string' && keyText) ipCheck = keyText;
    else {
        var parsedUrl = new URL(ip);
        ipCheck = parsedUrl.hostname + parsedUrl.pathname.replace(/\/$/g, '');
    }

    var newLength = ipCheck.length + options.byteLength;
    var uint8Arr = new Uint8Array(newLength);
    var value = 0;
    for (; value < ipCheck.length; value++) {
        uint8Arr[value] = ipCheck.charCodeAt(value);
    }
    uint8Arr.set(options, ipCheck.length);
    var dataview = new DataView(uint8Arr.buffer);
    var type = newLength - 1;
    var tailOffset = (type - 4 & -4) + 4 | 0;
    var newValue = type ^ 255;
    var offset = 0;
    for (; type > 3;) {
        x = Math.imul(dataview.getInt32(offset, true), suggestedValue) | 0;
        newValue = (Math.imul(x >>> 24 ^ x, suggestedValue) | 0) ^ (Math.imul(newValue, suggestedValue) | 0);
        type = type - 4;
        offset = offset + 4;
    }
    switch (type) {
        case 3:
            newValue = uint8Arr[tailOffset + 2] << 16 ^ newValue;
            newValue = uint8Arr[tailOffset + 1] << 8 ^ newValue;
            break;
        case 2:
            newValue = uint8Arr[tailOffset + 1] << 8 ^ newValue;
            break;
        case 1:
            break;
        default:
            x = newValue;
            break;
    }
    if (x != newValue) {
        x = Math.imul(uint8Arr[tailOffset] ^ newValue, suggestedValue) | 0;
    }
    newValue = x >>> 13;
    x = newValue ^ x;
    x = Math.imul(x, suggestedValue) | 0;
    newValue = x >>> 15;
    x = newValue ^ x;
    return x;
}
/* Byte i of the view, counted from the view's own start (any byteOffset), XOR key byte i % 4 (the
 * low byte first), in place; returns the same view. That is the key XORed over each 4 bytes read
 * as a little-endian word: a DataView (received packets, createView) goes 4 bytes a step (a
 * DataView reads any offset, either platform byte order) and its last 1-3 bytes one at a time.
 * write: the view is a Buffer (readUInt8 / writeUInt8), one byte at a time. plain: the bytes
 * stay as they are. */
/**
 * @template {DataView | LmCipherBuffer} T
 * @param {T} view
 * @param {number} key
 * @param {boolean} [write] view is a Buffer
 * @param {boolean} [plain] no cipher
 * @returns {T}
 */
function lmShiftMessage<T extends DataView | LmCipherBuffer>(view: T, key: number, write?: boolean, plain?: boolean): T {
    if (plain) return view;
    var i = 0;
    if (write) {
        var b = /** @type {LmCipherBuffer} */ ((view) as LmCipherBuffer);
        for (; i < b.length; i++) b.writeUInt8(b.readUInt8(i) ^ key >>> i % 4 * 8 & 255, i);
        return view;
    }
    var d = /** @type {DataView} */ ((view) as DataView);
    for (var words = d.byteLength & ~3; i < words; i += 4) d.setUint32(i, d.getUint32(i, true) ^ key, true);
    for (; i < d.byteLength; i++) d.setUint8(i, d.getUint8(i) ^ key >>> i % 4 * 8 & 255);
    return view;
}
/* JS-C04: shared whole-buffer / sliced-subview socket send used by LM.sendBuffer (ws-client.js)
 * and Spect.sendBuffer (spect.js); callers enforce their own socket-open gate. */
/**
 * @param {{ send(data: ArrayBufferLike): void } | null | undefined} socket
 * @param {ArrayBufferView | null | undefined} data
 * @returns {boolean}
 */
function lmSendViewBytes(socket: { send(data: ArrayBufferLike): void } | null | undefined, data: ArrayBufferView | null | undefined): boolean {
    var buf = data && data.buffer;
    if (!socket || !data || !buf) return false;
    try {
        socket.send(data.byteOffset === 0 && data.byteLength === buf.byteLength
            ? buf
            : buf.slice(data.byteOffset, data.byteOffset + data.byteLength));
    } catch (e) {
        return false;
    }
    return true;
}
/* #125 NET-01: outgoing backpressure for the periodic aim only (the cursor timer's LM.sendPosition,
 * a unit's cursor loop, sendCursor). WebSocket.bufferedAmount: the bytes the browser accepted and has
 * not handed to the network yet (not TCP occupancy or remote congestion: 0 can come with a high RTT).
 * At or over 16 KiB (the largest candidate of 1 / 4 / 16 KiB until measured) a periodic aim is not
 * built, encrypted or sent: nothing is committed (last aim, time, key, keep-moving offset, profiler
 * success) and the next tick computes it from the input of then (no queue, no catch-up). Unknown (no
 * finite number: a native adapter, the Practice socket) sends as before. Splits, feeds and their aims,
 * spawn, handshake, keepalives and every other send never ask. Each deferred aim counts
 * (lmCounters aimDeferred). */
/**
 * @param {{ readonly bufferedAmount?: unknown } | null | undefined} socket
 * @returns {boolean} true: hold this periodic aim back
 */
function lmAimBackpressure(socket: { readonly bufferedAmount?: unknown } | null | undefined): boolean {
    var q = socket ? socket.bufferedAmount : undefined;
    if (typeof q !== 'number' || !Number.isFinite(q) || q < 16384) return false;
    if (window.lmCounters) window.lmCounters.inc('aimDeferred');
    return true;
}
/* ═══ The manual action policy of the main player and the Multibox units (#253 RC-05) ═══
 * One object (lmActionPolicy) decides what an aim, a split or a feed means, for LM.sendPosition /
 * sendSplit / sendEject (core/world/ws-aim-auth.js, ws-actions.js), every unit's (spect/unit-send.js,
 * unit-socket.js) and window.core's router and the split macros (core-init.js, app-input-actions.js)
 * alike. Each player keeps its own socket, coordinate frame, last-sent state, protocol encoding and
 * pacing: the policy takes plain values and keeps nothing (no state, no allocation). */
class LmActionPolicy {
    /** Limit position / dance (MB-A04): the aim goes 50000 from the player's own centre (ox, oy) in one of
     * 8 directions (0 up, 1 up-right, 2 right ... 7 up-left). Limit position (straight) snaps the cursor's
     * (cx, cy) offset to the nearest; the cursor right on the centre keeps the last direction (last); dance
     * spins with the clock (now, 40 ms a step). Writes the aim into out and returns its direction; -1: no
     * direction yet (Limit position, the cursor on the centre and none before), out is the cursor.
     * @param {{ x: number, y: number }} out @param {boolean} straight @param {number} cx @param {number} cy
     * @param {number} ox @param {number} oy @param {number | undefined} last @param {number} now @returns {number} */
    lineAim(out: { x: number, y: number }, straight: boolean, cx: number, cy: number, ox: number, oy: number, last: number | undefined, now: number): number {
        var dx = cx - ox, dy = cy - oy;
        var d = !straight ? ~~((now / 40) % 8) : dx || dy ? (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 10) % 8 : typeof last === 'number' ? last : -1;
        if (!(d >= 0 && d <= 7)) {
            out.x = cx;
            out.y = cy;
            return -1;
        }
        /* the step on each axis: x +1 for 1..3, -1 for 5..7; y -1 for 7, 0, 1, +1 for 3..5 */
        out.x = d === 0 || d === 4 ? ox : d < 4 ? ox + 50000 : ox - 50000;
        out.y = d === 2 || d === 6 ? oy : d >= 3 && d <= 5 ? oy + 50000 : oy - 50000;
        return d;
    }
    /** "Inactive players" (MB-A05): what an inactive player aims at now: 'target' the point of its last aim,
     * 'move' on by the offset of its last aim, 'hold' its own centre. mode: lmMbInactiveMode(); pointOk /
     * offsetOk: that player has a point / offset it may use now (of its own life and connection, not on
     * Pause or through an unverified orientation), each kept in its own frame (the main player's server
     * space, a unit's world units).
     * @param {string} mode @param {boolean} pointOk @param {boolean} offsetOk @returns {'target' | 'move' | 'hold'} */
    inactiveAim(mode: string, pointOk: boolean, offsetOk: boolean): 'target' | 'move' | 'hold' {
        return mode === 'target' && pointOk ? 'target' : mode === 'move' && offsetOk ? 'move' : 'hold';
    }
    /** MB-A06: the very same target as the last one that went out (the int32 setInt32 writes, the protocol
     * key, connection generation and life it went with) less than 1 s ago. The hold of an inactive player
     * sends that again only as this 1 s keepalive; a changed target goes at once.
     * @param {number} x @param {number} y @param {unknown} key @param {unknown} gen @param {unknown} life
     * @param {number | undefined} lastX @param {number | undefined} lastY @param {unknown} lastKey
     * @param {unknown} lastGen @param {unknown} lastLife @param {number | undefined} lastAt @param {number} now
     * @returns {boolean} */
    repeats(x: number, y: number, key: unknown, gen: unknown, life: unknown, lastX: number | undefined, lastY: number | undefined,
        lastKey: unknown, lastGen: unknown, lastLife: unknown, lastAt: number | undefined, now: number): boolean {
        /* (no time: nothing went out yet, or a new socket cleared it: never a repeat) */
        return !!lastAt && now - lastAt < 1000 && (x | 0) === (Number(lastX) | 0) && (y | 0) === (Number(lastY) | 0) && key === lastKey &&
            gen === lastGen && life === lastLife;
    }
    /** MB-A03: the one opcode of a double / triple / quad split (count 2 / 3 / 4) on the servers that have
     * them (Imsolo, Agar2, Garix, private: 28 / 26 / 27); 0: none there, the split goes out count times.
     * @param {string | null | undefined} serverType @param {number} count @returns {number} */
    multiSplitOp(serverType: string | null | undefined, count: number): number {
        if (serverType !== 'imsolo' && serverType !== 'agar2' && serverType !== 'garix' && serverType !== 'private') return 0;
        return count === 2 ? 28 : count === 3 ? 26 : count === 4 ? 27 : 0;
    }
    /** MB-A07: what an action opcode that went out was: a split of that many pieces (17: 1, 28: 2, 26: 3,
     * 27: 4), -1 a feed (21), 0 anything else. Its notices stay each sender's own (the main player's
     * splitSent / ejectSent hooks and recorder events, a unit's unitSplitSent / unitEjectSent and merge timing).
     * @param {number} op @returns {number} */
    actionKind(op: number): number {
        return op === 17 ? 1 : op === 28 ? 2 : op === 26 ? 3 : op === 27 ? 4 : op === 21 ? -1 : 0;
    }
    /** MB-A07: LMEvents 'split' for a split that went out (count pieces asked for, before: the own cells then;
     * unit: a Multibox unit's number, none for the main player), only while a script listens.
     * @param {number} count @param {number} before @param {number} [unit] */
    emitSplit(count: number, before: number, unit?: number): void {
        var E = window.LMEvents;
        if (!E || typeof E._has !== 'function' || !E._has('split')) return;
        if (unit === undefined) E.emit('split', { time: Date.now(), count: count, before: before });
        else E.emit('split', { time: Date.now(), count: count, before: before, unit: unit });
    }
    /** MB-A08: is b still the player a was taken for (two lmActiveUnit(true) records): the same player,
     * socket, connection, life and focus (a switch away and back counts, lmMbPlayers.focusSeq). window.core's
     * router (a bound held or timed action) and the split macros (which also ask for the same main socket and
     * session) compare with it.
     * @param {LmCoreBound} a @param {LmCoreBound} b @returns {boolean} */
    sameUnit(a: LmCoreBound, b: LmCoreBound): boolean {
        return a.target === b.target && a.sock === b.sock && a.gen === b.gen && a.life === b.life && a.lifeGen === b.lifeGen && a.focus === b.focus;
    }
    /** #267 MB-A01 (spawn): the one spawn request of the agar.io-family protocol (agar.io, Expanding Land, private
     * servers), the main player's (ws-spawn.js sendNick) and a unit's (spect/unit-send.js sendNick): opcode 0, then
     * join ('<skin>' + nick on Expanding Land, else the nick) in one UTF-8 encoding (#146 LM-B04: the server reads
     * UTF-8; a lone surrogate becomes U+FFFD), a 0, the token and a 0. make: the sender's own createView (its
     * buffer); the send, its checks and its pacing stay each sender's. @param {(len: number) => DataView} make
     * @param {string} join @param {string} token @returns {DataView} */
    spawnView(make: (len: number) => DataView, join: string, token: string): DataView {
        var bytes = new TextEncoder().encode(join);
        var view = make(1 + bytes.length + 1 + token.length + 1);
        new Uint8Array(view.buffer, view.byteOffset, view.byteLength).set(bytes, 1);
        var pos = 1 + bytes.length + 1;
        for (var i = 0; i < token.length; i++, pos++) view.setUint8(pos, token.charCodeAt(i));
        return view;
    }
    /** the UTF-8 length of a text as spawnView writes it (a unit's skin prefix limits) @param {string} s @returns {number} */
    utf8Len(s: string): number {
        return new TextEncoder().encode(s).length;
    }
}
var lmActionPolicy = new LmActionPolicy();
/* #80 A2: shared encrypt -> sendBuffer -> protocol audit -> shiftKey sequence for LM and Spect */
/**
 * @param {LmAuditSource & { clientKey: number | null, shiftMessage(view: DataView, key: number, write?: boolean): DataView, shiftKey(key: number): number, sendBuffer(data: ArrayBufferView | null | undefined): boolean }} sender
 * @param {DataView} message
 * @param {boolean} encrypted
 * @param {boolean} mainAudit
 * @returns {boolean}
 */
function lmSendCipherSequence(sender: LmAuditSource & { clientKey: number | null, shiftMessage(view: DataView, key: number, write?: boolean): DataView, shiftKey(key: number): number, sendBuffer(data: ArrayBufferView | null | undefined): boolean }, message: DataView, encrypted: boolean, mainAudit: boolean): boolean {
    if (encrypted) {
        if (!sender.clientKey) return false;
        message = sender.shiftMessage(message, sender.clientKey);
        if (!sender.sendBuffer(message)) return false;
        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) {
            try { window.lmProtocolAudit.sent(sender, message, mainAudit && window.disableIntegrity == true ? 0 : sender.clientKey); } catch (eP) { }
        }
        sender.clientKey = sender.shiftKey(sender.clientKey);
        /* #225 3E: the bytes that went out, for the role timing's transport rows (off: this one check; a throwing
         * profiler never fails the send) */
        if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.out(sender, message.byteLength); } catch (eP) { } }
        return true;
    }
    var sentOk = sender.sendBuffer(message);
    if (window._lmProtocolAuditEnabled && sentOk && window.lmProtocolAudit) { try { window.lmProtocolAudit.sent(sender, message, 0); } catch (eP) { } }
    if (sentOk && window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.out(sender, message.byteLength); } catch (eP) { } }
    return sentOk;
}
/* #80 E1: shared split/eat mass-threshold formulas for LM and Spect */
/**
 * @param {LmConnection | { playerMass: number, STE?: number, MTE?: number, BMTE?: number, BSTE?: number, TTE?: number, PTE?: number }} unit
 * @param {number} mass
 * @param {{ dominatedRate: number, dominationRate: number }} settings
 * @returns {void}
 */
function lmApplyMassThresholds(unit: LmConnection | { playerMass: number, STE?: number, MTE?: number, BMTE?: number, BSTE?: number, TTE?: number, PTE?: number }, mass: number, settings: { dominatedRate: number, dominationRate: number }): void {
    unit.STE = Math.floor(mass * settings.dominatedRate / 2);
    unit.MTE = Math.floor(mass * settings.dominatedRate);
    unit.BMTE = Math.ceil(mass * settings.dominationRate);
    unit.BSTE = Math.ceil(mass * settings.dominationRate * 2);
    unit.TTE = Math.ceil(mass / 6);
    unit.PTE = Math.floor(mass * 0.66);
}
/* #80 B1: DOM reads/toggles kept out of engine/core/world/world-session.js */
/**
 * Derives the concise Full Map status descriptor for HUD tooltips and state attributes.
 * @returns {{ key: string, args: number[], state: 'off' | 'pending' | 'unavailable' | 'connecting' | 'active' | 'degraded' | 'failed' }}
 */
function lmFullMapStatus(): { key: string, args: number[], state: 'off' | 'pending' | 'unavailable' | 'connecting' | 'active' | 'degraded' | 'failed' } {
    var lm = window.legendmod;
    if (window.lmSpecMode !== 'full') return { key: 'pkg.fmg4w.fmOff', args: [], state: 'off' };
    if (!lm || typeof window.lmFullMapHealth !== 'function') {
        return { key: 'pkg.fmg4w.fmNotReady', args: [], state: 'pending' };
    }
    if (typeof lm._lmSpecLocal === 'function' && lm._lmSpecLocal()) {
        return { key: 'pkg.fmg4w.fmLocal', args: [], state: 'pending' };
    }
    if (typeof lm._lmFullMapModeOff === 'function' && lm._lmFullMapModeOff()) {
        return { key: 'pkg.fmg4w.fullMapModeOff', args: [], state: 'unavailable' };
    }
    if (!lm.integrity || lm.serverType === 'sigmally' || lm.serverType === 'senpa' ||
        lm.serverType === 'raga' || lm.serverType === 'deltio' ||
        (window._lmIsRoomUrl && window._lmIsRoomUrl(lm.ws))) {
        return { key: 'game2.spPrivateNoFull', args: [], state: 'unavailable' };
    }
    if (!lm.isSocketOpen() || !lm._lmConnIs('live')) {
        return { key: 'pkg.fmg4w.fmWaitConnection', args: [], state: 'pending' };
    }
    if (typeof lm._lmFullMapWaitRound === 'function' && lm._lmFullMapWaitRound()) {
        return { key: 'pkg.fmg4w.fmWaitRound', args: [], state: 'pending' };
    }
    if (lm._lmLbSeq !== (lm._connectSeq || 0) || lm._lmFullMapCrowd === undefined) {
        return { key: 'pkg.fmg4w.fmWaitPopulation', args: [], state: 'pending' };
    }
    if (lm._lmFullMapCrowd === true) {
        return { key: 'pkg.fmg4w.fmCrowded', args: [], state: 'pending' };
    }
    if (!lm.mapOffsetFixed) {
        return { key: 'pkg.fmg4w.fmWaitBorder', args: [], state: 'pending' };
    }
    var h = window.lmFullMapHealth();
    if (!h.planned) return { key: 'pkg.fmg4w.fmPlanUnavailable', args: [], state: 'failed' };
    var args = [h.covering, h.planned];
    // Status only: raw diagnostic counts are not proof that all reported entries are ready.
    if (h.covering === h.planned && h.contributing === h.planned && h.live === h.planned &&
        h.missing === 0 && h.perTile.length === h.planned &&
        h.perTile.every((tile, index) => tile.tile === index && tile.state === 'live' && tile.covers && tile.contributes === true)) {
        return { key: 'pkg.fmg4w.fmActive', args: args, state: 'active' };
    }
    if (h.failed || h.refused || h.captcha || h.stalled ||
        (h.missing && (lm._lmSpecRetryAt || 0) > Date.now())) {
        return { key: 'pkg.fmg4w.fmDegraded', args: args, state: 'degraded' };
    }
    if (h.covering > 0) return { key: 'pkg.fmg4w.fmDegraded', args: args, state: 'degraded' };
    return { key: 'pkg.fmg4w.fmConnecting', args: args, state: 'connecting' };
}
/**
 * @param {'token' | 'specShow' | 'specStatus'} op
 * @param {boolean=} noSp
 * @returns {string | boolean}
 */
function lmWorldDom(op: 'token' | 'specShow' | 'specStatus', noSp?: boolean): string | boolean {
    if (op === 'specStatus') {
        var button = typeof document !== 'undefined' && document.getElementById ? document.getElementById('set-fullSpectator') : null;
        if (!button || typeof lmFullMapStatus !== 'function' ||
            typeof button.setAttribute !== 'function' || typeof button.getAttribute !== 'function' ||
            (button.style && button.style.display === 'none')) return false;
        var st = lmFullMapStatus();
        var label = typeof lmT === 'function' ? lmT(st.key, st.args) : st.key;
        if (button.title !== label) {
            button.title = label;
            button.setAttribute('aria-label', label);
        }
        var requested = window.lmSpecMode === 'full';
        var pressed = requested ? 'true' : 'false';
        if (button.getAttribute('aria-pressed') !== pressed) {
            button.setAttribute('aria-pressed', pressed);
        }
        if (button.dataset && button.dataset['lmFullmapStatus'] !== st.state) {
            button.dataset['lmFullmapStatus'] = st.state;
        }
        if (button.classList) button.classList.toggle('lm-fullmap-requested', requested);
        return true;
    }
    if (typeof $ !== 'function') return op === 'token' ? '' : false;
    /* #270 SESSION-01: the current server's token, never a typed draft not joined (_lmTokenBoxValue) */
    if (op === 'token') return _lmTokenBoxValue('server-token');
    /* specShow: the spectator buttons, for every player; none on Sigmally / Senpa (noSp: no spectator there) */
    $('#set-fullSpectator')[noSp ? 'hide' : 'show']();
    $('#set-ingameSpectator')[noSp ? 'hide' : 'show']();
    if (!noSp) lmWorldDom('specStatus');
    return true;
}
/**
 * @param {number} deviceMemory GB (navigator.deviceMemory; not a number > 0: unknown)
 * @param {boolean} mobile
 * @returns {number} bytes
 */
function lmRecByteBudget(deviceMemory: number, mobile: boolean): number {
    var mb = deviceMemory > 0 ? Math.max(64, Math.min(mobile ? 160 : 320, deviceMemory * 48)) : (mobile ? 150 : 300);
    return mb * 1048576;
}
/* memory one packet keeps alive: a view over part of a bigger buffer keeps all of it (live
 * packets are views over their own WebSocket buffer, so this is their length) */
/** @param {ArrayBufferView | null | undefined} d @returns {number} */
function lmRecPacketBytes(d: ArrayBufferView | null | undefined): number {
    if (!d) return 0;
    var n = d.byteLength || 0, b = d.buffer && d.buffer.byteLength;
    return b > n ? b : n;
}
/* size of a kept recording, cached on the array until its length changes */
/** @param {LmRecording | null | undefined} a @returns {number} */
function lmRecArrBytes(a: LmRecording | null | undefined): number {
    if (!a || !a.length) return 0;
    if (a._lmBytesN === a.length) return /** @type {number} */ ((a._lmBytes) as number); /* set with _lmBytesN */
    var n = 0;
    for (var i = 0; i < a.length; i++) n += lmRecPacketBytes(a[i]) + LM_REC_PKT_OVERHEAD;
    a._lmBytes = n;
    a._lmBytesN = a.length;
    return n;
}
/* entries: the other kept recordings, oldest first, { key, bytes, keep }; cur: bytes of the one
 * being recorded. Returns the keys to free (oldest first, never keep ones) and whether the
 * current recording still does not fit and has to stop. */
/**
 * @param {{ key: string, bytes: number, keep: boolean }[]} entries
 * @param {number} cur
 * @param {number} budget
 * @returns {{ evict: string[], stop: boolean, total: number }}
 */
function lmRecBudgetPlan(entries: { key: string, bytes: number, keep: boolean }[], cur: number, budget: number): { evict: string[], stop: boolean, total: number } {
    var total = cur, /** @type {string[]} */ evict: string[] = [], i;
    for (i = 0; i < entries.length; i++) total += entries[i].bytes || 0;
    for (i = 0; i < entries.length && total > budget; i++) {
        if (entries[i].keep) continue;
        evict.push(entries[i].key);
        total -= entries[i].bytes || 0;
    }
    return { evict: evict, stop: total > budget, total: total };
}
/* All recording-removal paths share the same ownership rule. Only the
 * connection replacement path may release its previous (short) live slot. */
/** @param {string} key @param {boolean} [releasePrevious] */
function lmRecCanEvict(key: string, releasePrevious?: boolean) {
    var a = window.RecordedProtocol && window.RecordedProtocol[key];
    return (releasePrevious === true || key !== window.temporaryRecordedProtocol) &&
        key !== (window.legendmod && window.legendmod.playingReplayServer) && !(a && a._lmSaving);
}
/** @param {string} key @param {boolean} [releasePrevious] @returns {boolean} */
function lmRecDrop(key: string, releasePrevious?: boolean): boolean {
    var list = window.RecordedProtocolArenas, rp = window.RecordedProtocol;
    if (!Array.isArray(list) || !rp || !lmRecCanEvict(key, releasePrevious)) return false;
    var idx = list.indexOf(key);
    if (idx !== -1) list.splice(idx, 1);
    delete rp[key];
    if (window.RecordedArenasSpecifications) delete window.RecordedArenasSpecifications[key];
    var studio = window.LMReplayStudio;
    if (studio && typeof studio.recordingEvicted === 'function') {
        try { studio.recordingEvicted(key); } catch (e) { console.warn('[Replays] Eviction notification failed', e); }
    }
    return true;
}
/* called every MiB of recorded packets from the 11th packet of a recording on (first right after
 * window._lmRecKeepLatest: a connection of 10 packets or fewer never frees the last game) */
window._lmRecBudgetCheck = function () {
    var list = window.RecordedProtocolArenas, rp = window.RecordedProtocol, cur = window.temporaryRecordedProtocol;
    if (!Array.isArray(list) || !rp) return;
    /* deviceMemory: undefined outside Chromium, which lmRecByteBudget's > 0 test turns into "unknown" */
    if (!window._lmRecBudget) window._lmRecBudget = lmRecByteBudget(/** @type {number} */ ((navigator.deviceMemory) as number), typeof isMobile !== 'undefined' && isMobile);
    var entries = [];
    for (var i = 0; i < list.length; i++) {
        var k = list[i], a = rp[k];
        if (k === cur) continue;
        entries.push({ key: k, bytes: lmRecArrBytes(a), keep: !lmRecCanEvict(k) });
    }
    var plan = lmRecBudgetPlan(entries, (window._lmRecSlotBytes || 0) + window.catholicCalculator * LM_REC_PKT_OVERHEAD, window._lmRecBudget);
    for (i = 0; i < plan.evict.length; i++) lmRecDrop(plan.evict[i]);
    if (plan.evict.length) console.info('[Replays] Memory budget: freed ' + plan.evict.length + ' older recording(s) from memory');
    if (plan.stop && !window._lmRecFull) {
        window._lmRecFull = true;
        console.info('[Replays] Memory budget reached: this recording stops here');
    }
};
/* Only the latest game stays in memory: frees every other recording except a replay that is
 * playing and one being saved (the keep rule of the budget). Called at the current recording's
 * 11th packet: a connection that got 10 packets or fewer (a failed connect or reconnect, not
 * listed as a replay) frees nothing, so it never costs the last game. */
window._lmRecKeepLatest = function () {
    var list = window.RecordedProtocolArenas, rp = window.RecordedProtocol;
    if (!Array.isArray(list) || !rp) return;
    var freed = 0;
    for (var i = list.length - 1; i >= 0; i--) {
        if (lmRecDrop(list[i])) freed++;
    }
    if (freed) console.info('[Replays] Only the latest game is kept: freed ' + freed + ' older recording(s) from memory');
};
/* event types: d death (best mass), s spawn, k own cell ate a player cell (its mass),
 * v own cell popped a virus, p split sent (1 split, 2 double...), f feeding */
/** @param {string} type @param {number | string} v */
window._lmRecEv = function (type: string, v: number | string) {
    var m = window._lmRecM();
    if (m && m.e.length < 60000) m.e.push(Date.now() - m.t0, type, Math.round(+v || 0));
};
/** @param {number} x @param {number} y */
window._lmRecCur = function (x: number, y: number) {
    var m = window._lmRecM(), n = Date.now();
    if (!m || n - m.ct < 100 || m.c.length > 120000 || !isFinite(x) || !isFinite(y)) return;
    m.ct = n;
    /* #229 R1: x, y are in the client frame (Rotate Map: legendmod.vector[vnr] flips an axis); a recording
     * with cf 1 keeps them in server coordinates, so the Studio paints them in the playback's frame.
     * translateX/translateY are self-inverse. */
    var lm = window.legendmod, ax = m.cf === 1 && lm && lm.vector ? lm.vector[lm.vnr] : null;
    if (ax && ax[0]) x = lm.translateX(x);
    if (ax && ax[1]) y = lm.translateY(y);
    m.c.push(n - m.t0, Math.round(x), Math.round(y));
};
/** @param {LmConnection} lm */
window._lmRecSample = function (lm: LmConnection) {
    var m = window._lmRecM(), n = Date.now();
    if (!m || n - m.st < 250 || m.s.length > 80000) return;
    m.st = n;
    m.s.push(n - m.t0, Math.round(+lm.playerMass || 0), lm.playerCells ? lm.playerCells.length : 0, ~~lm.playerPosition);
    /* the Dying Light director's clock, every 5 s once the theme was on in this recording */
    if (m.dl && n - (m.dlt || 0) >= 5000) { m.dlt = n; window._lmRecDl(); }
};
/* Dying Light in a recording, so a replay can show that look (LMexpress/utils/dyinglight.js). _lm.dl lists
 * { t, on, i, cy, ck, ps }: ms since the recording started, on (1/0), the intensity, the Day and
 * night setting (1/0), the director's clock at t (ms of visible time since the theme was turned
 * on, its 10 minute cycle position is ck % 600000; absent when the director does not run) and ps 1
 * while that clock stands still (a hidden tab). Only changes are kept: the state at the start
 * (when on), turning on or off, another intensity or Day and night, the clock stopping or going
 * again, or drifting 2 s from the last entry. No dl (older recordings, or the theme never on in
 * this one) means the normal look. */
var LM_REC_DL_MAX = 512;
/** @returns {LmRecDlState | null} */
function lmRecDlState(): LmRecDlState | null {
    var DL = window.LMDyingLight, D = window.LMDyingLightDirector, s = window.defaultmapsettings, info = null, i = '';
    try {
        if (!DL || typeof DL.isEnabled !== 'function' || !DL.isEnabled()) return null;
        i = typeof DL.intensity === 'function' ? DL.intensity() : '';
        info = D && typeof D.info === 'function' ? D.info() : null;
    } catch (e) { return null; }
    /** @type {LmRecDlState} */
    var st: LmRecDlState = { on: 1, i: typeof i === 'string' ? i : '', cy: s && s.dyingLightCycle === false ? 0 : 1 };
    if (info && info.on && isFinite(info.clock)) {
        st.ck = Math.max(0, Math.round(info.clock));
        if (!info.running) st.ps = 1;
    }
    return st;
}
/* the entry to add at t for the state now, or null when nothing changed */
/**
 * @param {LmRecDlEntry[] | null | undefined} list
 * @param {number} t
 * @param {LmRecDlState | null} st
 * @returns {LmRecDlEntry | null}
 */
function lmRecDlNext(list: LmRecDlEntry[] | null | undefined, t: number, st: LmRecDlState | null): LmRecDlEntry | null {
    var last = list && list.length ? list[list.length - 1] : null;
    if (!st) return last && last.on ? { t: t, on: 0 } : null;
    /* last.ck: set whenever st.ck is (the (last.ck == null) === (st.ck == null) test before it) */
    if (last && last.on && last.i === st.i && last.cy === st.cy && !last.ps === !st.ps && (last.ck == null) === (st.ck == null) &&
        (st.ck == null || Math.abs(/** @type {number} */ ((last.ck) as number) + (last.ps ? 0 : t - last.t) - st.ck) < 2000)) return null;
    /** @type {LmRecDlEntry} */
    var e: LmRecDlEntry = { t: t, on: 1, i: st.i, cy: st.cy };
    if (st.ck != null) e.ck = st.ck;
    if (st.ps) e.ps = 1;
    return e;
}
/* at: the time of the change (Date.now() when absent) */
/** @param {number} at (callers without one pass undefined, which fails the at > 0 test) */
window._lmRecDl = function (at: number) {
    var m = window._lmRecM();
    if (!m) return;
    var t = Math.max(0, (at > 0 ? at : Date.now()) - m.t0);
    if (m.dl && m.dl.length && t < m.dl[m.dl.length - 1].t) t = m.dl[m.dl.length - 1].t;
    var e = lmRecDlNext(m.dl, t, lmRecDlState());
    if (!e) return;
    if (!m.dl) m.dl = [];
    if (m.dl.length < LM_REC_DL_MAX) m.dl.push(e);
};
if (window.LMEvents && typeof window.LMEvents.on === 'function') {
    window.LMEvents.on('dyingLightChange', function () { window._lmRecDl(); });
    window.LMEvents.on('settingsChange', function (d) { if (d && d.key === 'dyingLightCycle') window._lmRecDl(); });
}
/* A hidden tab gets no frames, so no 4/s sample sees the director's clock stop there: the stop
 * and the start again are taken at the visibility change itself, read after the director's own
 * handler has paused or resumed it (only once the theme was on in this recording). */
if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', function () {
        var m = window._lmRecM();
        if (!m || !m.dl) return;
        var at = Date.now();
        setTimeout(function () { window._lmRecDl(at); }, 0);
    });
}
//window.fpsloopsetter=60
//window.specificRecordedProtocol = []
window.chatLimit = 15;
/* window.LMscore: 0 until the account's stats (agar-identity.js lmIdentitySet owns it, STATE-9b) */
//inject gamepad libraries if Mobile
//var isMobile = window.orientation > -1; //false for PC, true for mobile 
/* jQuery.browser no longer exists (jQuery 3), so detect a touch-only device the same way play.html does (touch laptops have a
 * mouse or trackpad, which hovers; a phone's stylus does not: LMmobile.js _lmmTouchOnly). */
/* matchMedia: missing in old browsers and test sandboxes (its declared type is always set) */
var isMobile: boolean = !!(/** @type {typeof matchMedia | undefined} */ ((window.matchMedia) as typeof matchMedia | undefined) && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches);

// make sure the page doesn't send referrer information to imgur for image message to work
$(function () {
    $('head').append('<meta name="referrer" content="no-referrer">');
});

/* the arena token packing: region index + IPv4 bytes <-> one number */
const ranges = [10, 255, 255, 255, 255];
/** @param {number[]} ip @returns {number} */
function toLong(ip: number[]): number {
    let result = 0;
    for (let i = 0; i < ip.length; i++) {
        const value = ip[i];
        let temp = 1;
        for (let j = 0; j < i; j++) temp *= ranges[j] + 2;
        result += Math.floor((value / ranges[i]) * (ranges[i] + 1) + 0.5) * temp;
    }
    return result;
}
/** @param {number} packed @returns {number[]} */
function fromLong(packed: number): number[] {
    const arr = new Array(ranges.length).fill(0);
    for (let i = ranges.length; i--;) {
        let divisor = 1;
        for (let j = 0; j < i; j++) divisor *= ranges[j] + 2;
        const value = Math.floor(packed / divisor);
        packed -= value * divisor;
        arr[i] = Math.round((value / (ranges[i] + 1)) * ranges[i]);
    }
    return arr;
}

const awsRegions = [
    'us-east-1',
    'sa-east-1',
    'eu-west-2',
    'eu-central-1',
    'ap-northeast-1',
    'ap-southeast-1',

    'us-east-2',
    'us-west-1',
    'us-west-2',
    'af-south-1',
    'ap-east-1',
    'ap-south-2',
    'ap-southeast-3',
    'ap-southeast-4',
    'ap-south-1',
    'ap-northeast-3',
    'ap-northeast-2',
    'ap-southeast-2',
    'ca-central-1',
    'ca-west-1',
    'eu-west-1',
    'eu-south-1',
    'eu-west-3',
    'eu-south-2',
    'eu-north-1',
    'eu-central-2',
    'il-central-1',
    'me-south-1',
    'me-central-1'
];

function changeregion() {
    window._lmGamemodeSeq = (window._lmGamemodeSeq || 0) + 1;
    if ($('#region').val() === "Private") {
        /* true, true: build the list and return to the last private server the player used */
        deleteGamemode(true, true);
    } else {
        /* Leaving Private: the private socket replaced agar.io without an onDisconnect,
         * so master still thinks it is connected and setRegion/setGameMode with the
         * same values would not reconnect. Also when no Private list was built: a server
         * joined by the Join box, a link or the server search shows Private in #region
         * (the connectTarget hook), and picking the region of the arena before did nothing. */
        var _lmRgConn = window.legendmod;
        if (window.master && (window.gamemodeBackup || (_lmRgConn && _lmRgConn.ws && _lmRgConn.serverType !== 'agario'))) window.master.connectionActive = false;
        if (window.gamemodeBackup) {
            $('#gamemode').empty();
            $("#gamemode").append(window.gamemodeBackup);
            window.gamemodeBackup = null;
            $('#gamemode option[value=":ffa"]').prop('selected', 'selected').change();
        }
        master.setRegion($('#region').val());
    }
}

/* Server / party token boxes: updateServerInfo leaves a box alone while the player types in it
 * (focused, changed since it was last written); a join from it lets it be written again. */
document.addEventListener('input', function (e) {
    /* any element (or none): t.matches below tells an element, the selector a token box */
    var t = /** @type {LmTokenBox | null} */ ((e.target) as LmTokenBox | null);
    if (t && t.matches && t.matches('#server-ws, #server-token, #party-token, .party-token')) t._lmTyped = true;
}, true);
/** @param {string} sel */
function _lmTokenBoxDone(sel: string) {
    $(sel).each(/** @this {LmTokenBox} */ function (this: LmTokenBox) { this._lmTyped = false; });
}
/** @param {string} sel @param {unknown} value */
function _lmSetTokenBox(sel: string, value: unknown) {
    $(sel).each(/** @this {LmTokenBox} */ function (this: LmTokenBox) {
        /* the current server's value, for _lmTokenBoxValue while the box holds the player's typing */
        this._lmWrote = value == null ? '' : String(value);
        /* kept: the value it would have shown, for code that reads the box as the current server */
        if (this._lmTyped && this === document.activeElement) { this._lmHeld = value == null ? '' : String(value); return; }
        this._lmTyped = false;
        this._lmHeld = null;
        $(this).val(value);
    });
}
/* The box's value, or the current server's while the box keeps the player's typing. */
/** @param {string} id @returns {string} */
function _lmTokenBoxValue(id: string): string {
    var el = /** @type {LmTokenBox | null} */ ((document.getElementById(id)) as LmTokenBox | null);
    if (el && el._lmHeld != null && el._lmTyped && el === document.activeElement) return String(el._lmHeld);
    /* typed since the last write and not joined (also after the box lost focus): the box
     * does not say the current server, the value last written there does */
    if (el && el._lmTyped && el._lmWrote != null) return String(el._lmWrote);
    return String($('#' + id).val() || '');
}
/* The Private list entries with a fixed address (the load-balanced ones get theirs on each pick).
 * delt.io and Garix lists from Delta's client (servers/feeds.ts, its public entries). */
/** @type {Record<string, string>} */
var _lmPrivateListUrls: Record<string, string> = {
    5001: 'wss://ffa.legendmod.ml:8080',
    5002: 'wss://api.legendmod.ml/el-teams',
    9001: 'wss://ffa.garix.io',
    9002: 'wss://instant.garix.io',
    9003: 'wss://teams.garix.io',
    9004: 'wss://mega.garix.io',
    9005: 'wss://dual.garix.io',
    9006: 'wss://macro.garix.io',
    10020: 'wss://party.delt.io',
    10021: 'wss://party2.delt.io',
    10022: 'wss://ffa.delt.io',
    10023: 'wss://solo.delt.io',
    10024: 'wss://party.na.delt.io',
    10025: 'wss://exp.delt.io',
    10026: 'wss://dag.delt.io',
    10027: 'wss://rookery.delt.io',
    10028: 'wss://arctida.delt.io'
};
/* A server joined without the list (Join box, ?sip= link, previous server hotkey, a script) is
 * shown in the list: it kept the last picked entry (Expanding Land FFA while on Teams), and the
 * server history, the match history and the address bar link took that wrong mode. No change
 * event: the connection is already being made. */
/** @param {unknown} url */
function _lmSyncPrivateList(url: unknown) {
    var u = String(url || '').replace(/\/+$/, ''), v = '';
    Object.keys(_lmPrivateListUrls).forEach(function (k) { if (_lmPrivateListUrls[k] === u) v = k; });
    if (!v || typeof $ !== 'function' || $('#region').val() !== 'Private' || $('#gamemode').val() === v) return;
    if (!$('#gamemode option[value="' + v + '"]').length) return;
    $('#gamemode').val(v);
    /* the room window puts this back when it closes without joining */
    window._lmPrivGmPrev = v;
}
window._lmSyncPrivateList = _lmSyncPrivateList;

/* The game mode a Private list entry plays: the delt.io party servers (10020, 10021, 10024) party,
 * Garix Teams (9003) teams, the others FFA. Used by the list's change handler and by ?sip= links
 * (auto-join.js joinSIPonstart1). */
/** @param {unknown} val the list entry's value @returns {':party' | ':teams' | ':ffa'} */
function _lmPrivateGameMode(val: unknown): ':party' | ':teams' | ':ffa' {
    var v = parseInt(String(val), 10);
    return v === 10020 || v === 10021 || v === 10024 ? ':party' : v === 9003 ? ':teams' : ':ffa';
}
/* delt.io's game servers take only Delta's own client protocol (since Delta's server commit 92df5473,
 * 2026-11-27): Legend Mod speaks it since 2026-12-15 (protocols/deltio.js, owner: "if handshake works,
 * then add back the delta servers"), so its entries are shown again. true: hidden (a saved pick of one
 * starts on 5001; a direct link or the Join box still tries the address). An entry whose server refuses
 * the handshake (close 1007) is hidden for the rest of the session (_lmDeltioListHide, one [delt.io] line). */
var LM_DELTIO_LIST_UNAVAILABLE = false;
/** @type {Record<string, boolean>} the delt.io list values hidden in this session */
var _lmDeltioListDown: Record<string, boolean> = {};
/* A delt.io server refused this client: its Private list entry goes for this session (protocols/deltio.js). */
/** @param {string} url */
function _lmDeltioListHide(url: string) {
    var u = String(url || '').replace(/\/+$/, '');
    Object.keys(_lmPrivateListUrls).forEach(function (k) {
        var v = parseInt(k, 10);
        if (v < 10020 || v > 10028 || _lmPrivateListUrls[k] !== u) return;
        _lmDeltioListDown[k] = true;
        /* (called from the socket's close: a page without the list throws nothing into it) */
        try { if (typeof $ === 'function') $('#gamemode option[value="' + k + '"]').remove(); } catch (e) { }
    });
}
window._lmDeltioListHide = _lmDeltioListHide;
/* The ImSolo entries (6-10) are not shown either (owner 2026-12-13; a saved pick of one starts on 5001).
 * Their change handling below stays as on 2026-12-11 (6618586cc); a direct link or the Join box still
 * plays an ImSolo address. false: the entries are shown again. */
var LM_IMSOLO_LIST_HIDDEN = true;

/* Raga.pw (LMexpress/protocols/Raga.md): the skins of its config (one request, kept for the page;
 * after a failed one the next use asks again, at most every 30 s), asked only by a Raga connection's
 * world update (lmRagaSkinUrl): nothing on a gameplay path waits for it, a skin id not known yet stays
 * as it is. The request ends after 8 s at the latest. Its modes are not in the Private list (owner
 * 2026-12-13, #231: Raga, Sigmally, Senpa.io and Gota.io are not offered there; a direct link or the
 * Join box still plays a Raga address). */
var LM_RAGA_API = 'https://minions.raga.pw/ragamode/';
interface LmRagaMode { readonly id: number; readonly type: string; readonly label: string }
interface LmRagaConfig { readonly modes: readonly LmRagaMode[]; readonly skins: Readonly<Record<string, string>> }
var _lmRagaCfg: LmRagaConfig | null = null;
var _lmRagaCfgReq: Promise<LmRagaConfig | null> | null = null;
var _lmRagaCfgFailAt = 0;
/* The config's JSON as Legend Mod uses it, or null: modes with an id 0-999 and a type of letters,
 * digits, - and _ (label: its full or short name, else the type, at most 40 characters), skins with
 * such an ident and an https address. Anything else in it is left out. */
/** @param {unknown} raw @returns {LmRagaConfig | null} */
function lmRagaParseConfig(raw: unknown): LmRagaConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    var o = raw as { gameModes?: unknown, skins?: unknown };
    var modes: LmRagaMode[] = [], skins: Record<string, string> = Object.create(null), seen: Record<string, boolean> = Object.create(null);
    var name = function (v: unknown): string { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : ''; };
    if (Array.isArray(o.gameModes)) o.gameModes.forEach(function (m: unknown) {
        if (!m || typeof m !== 'object') return;
        var r = m as { id?: unknown, type?: unknown, fullName?: unknown, shortName?: unknown };
        var id = r.id, type = typeof r.type === 'string' ? r.type : '';
        if (typeof id !== 'number' || !(id >= 0 && id < 1000) || id % 1 !== 0 || !/^[a-z0-9_-]{1,40}$/i.test(type) || seen[id]) return;
        seen[id] = true;
        modes.push({ id: id, type: type, label: name(r.fullName) || name(r.shortName) || type });
    });
    if (Array.isArray(o.skins)) o.skins.forEach(function (s: unknown) {
        if (!s || typeof s !== 'object') return;
        var r = s as { ident?: unknown, url?: unknown };
        if (typeof r.ident === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(r.ident) && typeof r.url === 'string' && /^https:\/\/[^\s"'<>]{1,300}$/i.test(r.url)) skins[r.ident] = r.url;
    });
    return modes.length || Object.keys(skins).length ? { modes: modes, skins: skins } : null;
}
/* fetch and read its body with an 8 s deadline over both (the abort ends a stalled body too; without
 * AbortController the request runs on). read gets the response and returns what its body gives. The
 * Private list's ImSolo load balancer; Raga.pw's config (lmRagaConfig); the browser bots'
 * core (agar-actions.js LMBotsWorkerSocket); a sound to store (app-audio.js setSound). */
/** @template T @param {string} url @param {RequestInit} init @param {(r: Response) => Promise<T>} read @returns {Promise<T>} */
function _lmFetchWithin<T>(url: string, init: RequestInit, read: (r: Response) => Promise<T>): Promise<T> {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    if (ctl) init.signal = ctl.signal;
    var tm = ctl ? setTimeout(function () { (ctl as AbortController).abort(); }, 8000) : null;
    var done = function () { if (tm) clearTimeout(tm); };
    return fetch(url, init).then(read).then(function (v) { done(); return v; }, function (e) { done(); throw e; });
}
/** @returns {Promise<LmRagaConfig | null>} */
function lmRagaConfig(): Promise<LmRagaConfig | null> {
    if (_lmRagaCfg) return Promise.resolve(_lmRagaCfg);
    if (_lmRagaCfgReq) return _lmRagaCfgReq;
    if (Date.now() - _lmRagaCfgFailAt < 30000) return Promise.resolve(null);
    var failed = function (): null { _lmRagaCfgReq = null; _lmRagaCfgFailAt = Date.now(); return null; };
    _lmRagaCfgReq = _lmFetchWithin(LM_RAGA_API + 'config', { cache: 'no-store' }, function (r): Promise<unknown> { return r.ok ? r.json() : Promise.resolve(null); })
        .then(function (j: unknown) {
            var cfg = lmRagaParseConfig(j);
            if (!cfg) return failed();
            _lmRagaCfgReq = null;
            return (_lmRagaCfg = cfg);
        }, failed);
    return _lmRagaCfgReq;
}
/* A skin id of a Raga cell as the address to draw: %rm_<name> its uploaded skins, another %<ident> the
 * config's skin of that ident; anything else as it is (also while the config is not loaded: asked for
 * here, the next records get the address). One string test for most records. */
/** @param {string} skin @returns {string} */
function lmRagaSkinUrl(skin: string): string {
    if (skin.charAt(0) !== '%') return skin;
    var id = skin.slice(1);
    if (id.indexOf('rm_') === 0) return /^[a-z0-9_.-]{1,80}$/i.test(id) ? LM_RAGA_API + 'skins/normal/' + id : skin;
    if (!_lmRagaCfg) { lmRagaConfig(); return skin; }
    return Object.prototype.hasOwnProperty.call(_lmRagaCfg.skins, id) ? _lmRagaCfg.skins[id] : skin;
}

/* restoreLast: only from the region picker (changeregion). Replays keep 5001 exactly as before;
 * ?sip= links (joinSIPonstart) select their m= afterwards and join their own server. */
/** @param {boolean} [temp] @param {boolean} [restoreLast] */
function deleteGamemode(temp?: boolean, restoreLast?: boolean) {
    var _lmSavedPs = '';
    if (restoreLast === true) {
        try { _lmSavedPs = String((window.lmStore || window.localStorage).getItem('lmLastPrivateServer') || '').replace(/[^0-9]/g, ''); } catch (e) { }
    }
    var privateModOptions

    privateModOptions = [
        {
            text: '👑 Expanding Land FFA',
            value: 5001
        }, {
            text: '👑 Expanding Land Teams',
            value: 5002
        }, {
            text: '🔒 ' + lmT('room'),
            value: 5003
        }, {
            text: 'Arctida',
            value: 6
        }, {
            text: 'Dagestan',
            value: 7
        }, {
            text: 'Rookery',
            value: 8
        }, {
            text: 'Maxisplit',
            value: 9
        }, {
            text: 'Exp Rookery',
            value: 10
        }, {
            text: 'Delta EU Party 1',
            value: 10020
        }, {
            text: 'Delta EU Party 2',
            value: 10021
        }, {
            text: 'Delta EU FFA',
            value: 10022
        }, {
            text: 'Delta EU FFA Arcade',
            value: 10023
        }, {
            text: 'Delta US Party',
            value: 10024
        }, {
            text: 'Delta Experimental',
            value: 10025
        }, {
            text: 'Delta Dagestyle',
            value: 10026
        }, {
            text: 'Delta Rookery',
            value: 10027
        }, {
            text: 'Delta Arctida',
            value: 10028
        }, {
            /* Garix: Delta's public entries (feeds.ts CUSTOM_STATIC), its own protocol (protocols/garix.js) */
            text: 'NA-Garix FFA',
            value: 9001
        }, {
            text: 'NA-Garix Instant',
            value: 9002
        }, {
            text: 'NA-Garix Teams',
            value: 9003
        }, {
            text: 'NA-Garix Mega',
            value: 9004
        }, {
            text: 'NA-Garix Dual',
            value: 9005
        }, {
            text: 'NA-Garix Macro',
            value: 9006
        }
    ];
    if (!window.gamemodeBackup) {
        window.gamemodeBackup = $("#gamemode").html();
    }
    $('#gamemode').empty();
    /* Raga.pw, Sigmally, Senpa.io and Gota.io are not in this list and nothing here asks for theirs (#231) */
    $.each(privateModOptions, /** @param {number} _i @param {{ text: string, value: number, disabled?: boolean }} el */ function (_i: number, el: { text: string, value: number, disabled?: boolean }) {
        if ((LM_DELTIO_LIST_UNAVAILABLE || _lmDeltioListDown[String(el.value)]) && el.value >= 10020 && el.value <= 10028) return;
        if (LM_IMSOLO_LIST_HIDDEN && el.value >= 6 && el.value <= 10) return;
        /* the number becomes the option's value text */
        var opt = new Option(el.text, /** @type {string} */ ((/** @type {unknown} */ (((el.value)) as unknown)) as string));
        if (el.disabled) opt.disabled = true;
        $('#gamemode').append(opt);
    });
    /* the saved server must still be in the list and enabled, otherwise 5001 as before */
    var _lmStartPs = (_lmSavedPs && $('#gamemode option[value="' + _lmSavedPs + '"]:not(:disabled)').length) ? _lmSavedPs : '5001';
    $('#gamemode').val(_lmStartPs);
    $('#gamemode option[value="' + _lmStartPs + '"]').prop('selected', true);
    /* With temp === true the change is triggered right after the handler is bound
       (end of this function); triggering it again here connected twice in 100 ms. */
    /* A connect made within these 100 ms (a ?sip= link joins its own server right after this
       call) stays: the timer selects and connects 5001 only when nothing connected meanwhile. */
    var _lmArmedLm = window.legendmod;
    var _lmArmedWs = _lmArmedLm ? _lmArmedLm.ws : null, _lmArmedSeq = _lmArmedLm ? _lmArmedLm._connectSeq : 0;
    if (temp !== true) setTimeout(function () {
        var _lmNowLm = window.legendmod;
        if (_lmNowLm && (_lmNowLm.ws !== _lmArmedWs || _lmNowLm._connectSeq !== _lmArmedSeq)) return;
        if ($('#region').val() !== 'Private') return;
        var gmEl = $('#gamemode')[0] as HTMLSelectElement | undefined;
        if (!gmEl) return;
        $('#gamemode').val('5001');
        $('#gamemode option[value="5001"]').prop('selected', true);
        gmEl.selectedIndex = 0; /* #gamemode is the <select> of play.html */
        $('#gamemode').trigger('change');
    }, 100);
    $('#gamemode').off('change').on('change', /** @param {{ isTrigger?: unknown } | undefined} _lmGmEv jQuery's event (isTrigger: from .trigger / .change) */ function (_lmGmEv: { isTrigger?: unknown } | undefined) {
        /* Load-balancer replies arrive later; drop them if the user picked something else. */
        var _lmGmSeq = window._lmGamemodeSeq = (window._lmGamemodeSeq || 0) + 1;
        /** @param {number} val */
        var _lmGmStale = function (val: number) {
            return _lmGmSeq !== window._lmGamemodeSeq || parseInt($('#gamemode').val()) !== val || $('#region').val() !== "Private";
        };
        /* Private room (5003): no server of its own, it opens the room window (create / join /
         * public rooms) and is not remembered as the last private server */
        if ($('#region').val() == "Private" && $('#gamemode').val() == 5003) {
            if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen();
            return;
        }
        /* the room window puts this back when it closes without joining */
        window._lmPrivGmPrev = String($('#gamemode').val() || '');
        if ($('#region').val() == "Private") {
            /* remember only the player's own pick, not the automatic 5001 selection */
            if (!(_lmGmEv && _lmGmEv.isTrigger)) {
                try { (window.lmStore || window.localStorage).setItem('lmLastPrivateServer', String($('#gamemode').val() || '')); } catch (e) { }
            }
        } else { }
        // Reset gameMode to FFA (default), a delt.io or Garix server (below) to its own: one write
        var _lmGmVal = $('#gamemode').val(), _lmGmPick = parseInt(_lmGmVal);
        /* #253 RC-01 (as #232 ARCH-R05): lmSetGameMode sends gameModeChange at once; a choice made in it
         * (another pick of this list, a connect(), an account-domain switch, master's newer attempt) owns
         * the connection from then on: this pick connects nothing over it */
        var _lmGmLm = window.legendmod;
        var _lmGmIntent = _lmGmLm && typeof _lmGmLm._lmConnIntent === 'function' ? _lmGmLm._lmConnIntent() : null;
        lmSetGameMode(_lmPrivateGameMode(_lmGmVal), 'private list');
        if (_lmGmSeq !== window._lmGamemodeSeq || (_lmGmLm && _lmGmIntent && !_lmGmLm._lmConnOwns(_lmGmIntent))) return;
        // Expanding Land FFA - only active private server
        if ($('#gamemode').val() == 5001) {
            core.connect(_lmPrivateListUrls[5001]);
        }
        // Expanding Land Teams (same server, separate accounts and progress)
        else if ($('#gamemode').val() == 5002) {
            core.connect(_lmPrivateListUrls[5002]);
        }
        // Imsolo servers (Arctida, Dagestan, Rookery, Maxisplit, Exp Rookery): use ImSolo load balancer API with fallback to hardcoded URLs
        else if ($('#gamemode').val() == 6 || $('#gamemode').val() == 7 || $('#gamemode').val() == 8 || $('#gamemode').val() == 9 || $('#gamemode').val() == 10) {
            (/** @param {number} val */ function connectImsolo(val: number) {
                /** @type {Record<number, { url: string, fallback: string }>} */
                var imsoloLbMap: Record<number, { url: string, fallback: string }> = {
                    6: { url: 'https://loadbalancer.static.imsolo.pro/getserver/selfeed', fallback: 'wss://arctida.ws.imsolo.pro/' },
                    7: { url: 'https://loadbalancer.static.imsolo.pro/getserver/megasplit', fallback: 'wss://dagestan.ws.imsolo.pro/' },
                    8: { url: 'https://loadbalancer.static.imsolo.pro/getserver/rookery', fallback: 'wss://rookery.ws.imsolo.pro/' },
                    9: { url: 'https://loadbalancer.static.imsolo.pro/getserver/maxisplit', fallback: 'wss://maxisplit.ws.imsolo.pro/' },
                    10: { url: 'https://loadbalancer.static.imsolo.pro/getserver/exprookery', fallback: 'wss://exprookery.ws.imsolo.pro/' }
                };
                var cfg = imsoloLbMap[val];
                if (!cfg) return;
                /* within 8 s (a load balancer that never answers or stalls its body): else the fallback */
                _lmFetchWithin(cfg.url, {}, function (r): Promise<{ gameurl?: string } | null> { return r.json(); }).then(/** @param {{ gameurl?: string } | null} data the load balancer's JSON */ function (data: { gameurl?: string } | null) {
                    if (_lmGmStale(val)) return;
                    if (data && data.gameurl) {
                        console.log('%c[ImSolo]%c Load balancer: ' + data.gameurl, 'color:#f3a', 'color:inherit');
                        core.connect(data.gameurl);
                    } else {
                        console.log('%c[ImSolo]%c No gameurl in response, using fallback', 'color:#f93', 'color:inherit');
                        core.connect(cfg.fallback);
                    }
                }).catch(/** @param {Error} err fetch and json() reject with an Error (TypeError, SyntaxError) */ function (err: Error) {
                    if (_lmGmStale(val)) return;
                    console.log('%c[ImSolo]%c API failed (' + err.message + '), using fallback', 'color:#f33', 'color:inherit');
                    core.connect(cfg.fallback);
                });
            })(parseInt($('#gamemode').val()));
        }
        // delt.io servers (10020-10028) and Garix servers (9001-9006), lists from Delta's client (servers/feeds.ts)
        else if ((_lmGmPick >= 10020 && _lmGmPick <= 10028) || (_lmGmPick >= 9001 && _lmGmPick <= 9006)) {
            core.connect(_lmPrivateListUrls[_lmGmPick]);
        } else {
            if (typeof LM !== 'undefined' && LM) lmSetLegendWorld(false, 'mode pick', LM);
            if (typeof ogario !== 'undefined' && ogario) lmSetLegendWorld(false, 'mode pick', ogario);
            if (window.master && typeof window.master.setGameMode === 'function') {
                window.master.setGameMode($('#gamemode').val());
            }
        }

    });
    if (temp === true) {
        $('#gamemode option[value="' + _lmStartPs + '"]').prop('selected', 'selected').change();
    }
}




/* the old Dying Light flag (LMexpress.js moves it into the setting); storage the browser blocks
 * throws here, which stopped the rest of this file */
/** @type {string | null} */
var dyinglight1load: string | null = null;
try { dyinglight1load = localStorage.getItem("dyinglight1load"); } catch (e) { }

var _RE_EMOJI = /(?:[\u2700-\u27bf]|(?:\ud83c[\udde6-\uddff]){2}|[\ud800-\udbff][\udc00-\udfff]|[\u0023-\u0039]\ufe0f?\u20e3|\u3299|\u3297|\u303d|\u3030|\u24c2|\ud83c[\udd70-\udd71]|\ud83c[\udd7e-\udd7f]|\ud83c\udd8e|\ud83c[\udd91-\udd9a]|\ud83c[\udde6-\uddff]|\ud83c[\ude01-\ude02]|\ud83c\ude1a|\ud83c\ude2f|\ud83c[\ude32-\ude3a]|\ud83c[\ude50-\ude51]|\u203c|\u2049|[\u25aa-\u25ab]|\u25b6|\u25c0|[\u25fb-\u25fe]|\u00a9|\u00ae|\u2122|\u2139|\ud83c\udc04|[\u2600-\u26FF]|\u2b05|\u2b06|\u2b07|\u2b1b|\u2b1c|\u2b50|\u2b55|\u231a|\u231b|\u2328|\u23cf|[\u23e9-\u23f3]|[\u23f8-\u23fa]|\ud83c\udccf|\u2934|\u2935|[\u2190-\u21ff])/g;
/* Hoisted clan-tag strip regex — compiled once instead of per-cell per-frame */
var _RE_CLAN_TAG = /^\[.*?\]\s*|^℄[^\s]*\s*/g;

/* "My custom colour" in both renderers. Drawn while I play: the main player in the game or a
 * multibox unit alive (Cell.draw tested that, the WebGL batch the main player's cells or the
 * selected unit's, so with the main player dead and no unit selected only Canvas2D drew it).
 * lmOwnBodyColor: the colour an own cell (main player or unit) is drawn with, or null. */
/** @returns {boolean} */
function lmOwnColorPlaying(): boolean {
    var lm = window.legendmod;
    return !!(lm && (lm.play || (lm.playerCellsMulti && lm.playerCellsMulti.length)));
}
/** @param {LmCell | null | undefined} cell @returns {string | null} */
function lmOwnBodyColor(cell: LmCell | null | undefined): string | null {
    /* a main copy drawn for a unit's own cell (_lmOwnProxy): that cell's colour */
    var px = cell ? cell._lmOwnProxy : null;
    if (!cell || !(cell.isPlayerCell || cell.isPlayerCellMulti || px) || !lmOwnColorPlaying()) return null;
    var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
    var own = typeof ogarcopythelb !== 'undefined' ? ogarcopythelb : null;
    return ms && ms.myCustomColor && own && own.color && window.legendmod.gameMode != ':teams' ? own.color : (px && px.color) || null;
}
/* The colour a setting draws a cell's body in instead of its own, or null. One rule for Canvas2D
 * (Cell.draw) and both WebGL batch paths, applied as the cell is drawn (after the colour
 * caches): no cell's colour is changed, so a setting turned off shows the cells' own colours in
 * the next frame, without waiting for packets. Viruses, food and ejected mass keep theirs.
 *  - "No colors" (noColors): every player cell in the renderers' neutral grey.
 *  - "Simplified cell colors" (oneColoredSpectator, the id saved settings and imports use):
 *    another player's cell seen through another connection (spectator > 0: a multibox player's
 *    or a Full Map tile's) in the food colour. Not own or unit cells, not teammates (a nick on
 *    the team list) and not in Teams (the team colours). It used to write the food colour into
 *    the connection's cells (spect.js) and stop the copies of a cell sharing one colour. */
/** @param {LmCell} cell (what it reads of one: an Expanding Land death piece's cell too) @returns {string | null} */
function lmBodyColorOverride(cell: Pick<LmCell, 'isVirus' | 'isFood' | 'isEjected' | 'spectator' | 'isPlayerCell' | 'isPlayerCellMulti' | 'targetNick'>): string | null {
    var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
    if (!ms || !(ms.noColors || ms.oneColoredSpectator) || cell.isVirus || cell.isFood || cell.isEjected) return null;
    if (ms.noColors) return '#808080';
    if (!(typeof cell.spectator === 'number' && cell.spectator > 0) || cell.isPlayerCell || cell.isPlayerCellMulti) return null;
    var lm = window.legendmod, mates = window._lmTeammateNickSet;
    if (lm && lm.gameMode === ':teams') return null;
    if (mates && cell.targetNick && mates.has(cell.targetNick)) return null;
    var ds = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
    return (ds && ds.foodColor) || null;
}
/** @param {LmCell} cell @returns {boolean} */
function lmCellSkinFades(cell: LmCell): boolean {
    var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
    var ds = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
    if (!ms || !ds || !(ds.skinsAlpha < 0.99)) return false;
    var own = !!((cell && (cell._lmOwnProxy || cell)).isPlayerCell);
    return !!(own ? ms.myTransparentSkin : ms.transparentSkins);
}
/* the tinted colours of one brightness and saturation (_lmCellTintFor), by body colour: the key is
 * the colour string itself, so a body costs no key string per cell per frame (it was colour + '|' +
 * brightness + '|' + saturation for every tinted body in every frame, in both PixiJS packers and
 * Cell.draw); emptied when either setting changes, and at 512 colours as before */
/** @type {Map<string, string>} */
var _lmCellTintCache: Map<string, string> = new Map(), _lmCellTintFor = { br: 0, sat: 0 };
/** @param {LmCell} cell @param {string} hex @returns {string} */
function lmCellBodyTint(cell: LmCell, hex: string): string {
    var ds = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
    if (!ds || !hex || (cell && (cell.isFood || cell.isVirus))) return hex;
    var br = Number(ds.cellBrightness) || 0, sat = Number(ds.cellSaturation) || 0;
    if (br === 0 && sat === 0) return hex;
    var rgba = typeof lmColorRgba === 'function' ? lmColorRgba(hex) : null;
    if (!rgba || !(rgba[3] > 0)) return hex;
    if (_lmCellTintFor.br !== br || _lmCellTintFor.sat !== sat) {
        _lmCellTintCache.clear();
        _lmCellTintFor.br = br;
        _lmCellTintFor.sat = sat;
    }
    var key = hex;
    var hit = _lmCellTintCache.get(key);
    if (hit !== undefined) return hit;
    var r = rgba[0], g = rgba[1], b = rgba[2], alpha = rgba[3];
    if (isNaN(r) || isNaN(g) || isNaN(b)) return hex;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
        var d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        h /= 6;
    }
    if (sat > 0) s += (1 - s) * Math.min(1, sat / 100);
    else if (sat < 0) s *= Math.max(0, 1 + sat / 100);
    if (br > 0) l += (1 - l) * Math.min(1, br / 100);
    else if (br < 0) l *= Math.max(0, 1 + br / 100);
    var hue2rgb = function (p: number, q: number, t: number) {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    var nr = l, ng = l, nb = l;
    if (s > 0) {
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        nr = hue2rgb(p, q, h + 1 / 3);
        ng = hue2rgb(p, q, h);
        nb = hue2rgb(p, q, h - 1 / 3);
    }
    var toChan = function (x: number) {
        return Math.max(0, Math.min(255, Math.round(x * 255)));
    };
    var toHex = function (x: number) {
        var v = x.toString(16);
        return v.length < 2 ? '0' + v : v;
    };
    var cr = toChan(nr), cg = toChan(ng), cb = toChan(nb);
    var out = alpha >= 0.9999
        ? '#' + toHex(cr) + toHex(cg) + toHex(cb)
        : 'rgba(' + cr + ',' + cg + ',' + cb + ',' + Number(alpha.toFixed(4)) + ')';
    if (_lmCellTintCache.size >= 512) _lmCellTintCache.clear();
    _lmCellTintCache.set(key, out);
    return out;
}
/* "Player 1 & 2" glow (multiBoxShadow), on while a multibox unit is alive. lmMbShadowColor: an
 * own cell (the main player's, or a unit's on its own connection) glows in its player's profile
 * colour: the main player's profile (selectedProfile), a unit's its slot's (mbSlots[unit number],
 * else selectedOldProfile, the profile spect.js gives the unit's nick and colour); null for any
 * other cell. It was matched by nick against those two profiles: an enemy with that nick glowed
 * too, and no cell glowed while the main player was dead. */
/** @returns {boolean} */
function lmMbShadowOn(): boolean {
    var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null, lm = window.legendmod;
    return !!(ms && ms.multiBoxShadow && lm && lm.playerCellsMulti && lm.playerCellsMulti.length);
}
/** @param {LmCell | null | undefined} cell @returns {string | null} */
function lmMbShadowColor(cell: LmCell | null | undefined): string | null {
    if (!cell || !lmMbShadowOn()) return null;
    /* a main copy drawn for a unit's own cell (_lmOwnProxy) glows as that cell. MB-R23 / MB-R35:
     * a unit cell (and a proxy's) glows only with the one ownership read (_lmMbOwnLive, as the
     * ring), so its owner below is that validated _lmOwner, never a unit guessed by number */
    /** @type {LmCell | null | undefined} */
    var px: LmCell | null | undefined = cell._lmOwnProxy;
    if (px && _lmMbOwnLive(px)) cell = px;
    const source = cell.spectator, unit = typeof source === 'number' && source > 0;
    if (unit ? !_lmMbOwnLive(cell) : !cell.isPlayerCell) return null;
    var app = window.application, pr = typeof profiles !== 'undefined' ? profiles : null;
    if (!app || !pr) return null;
    /* a unit's cell glows in its player's slot profile (mbSlots by slot, P2..P6), not by its
     * connection number (which grows past the slots with Full Map tiles) */
    var idx = !unit ? app.selectedProfile : (typeof lmMbProfileIdx === 'function' ?
        lmMbProfileIdx(cell._lmOwner) :
        (app.mbSlots && source < app.mbSlots.length ? app.mbSlots[source] : app.selectedOldProfile));
    /* idx null (an mbSlots entry without a profile) reads pr['null']: undefined, so no colour */
    var p = pr[/** @type {number} */ ((idx) as number)];
    return (p && p.color) || null;
}
/* Cells draw skins at all: "No skins" is off and custom skins, vanilla (agar.io) skins or the
 * own vanilla skin are on. Which skin a cell gets is decided by application.customSkinKey. */
/** @returns {boolean} */
function lmSkinsShown(): boolean {
    /* (top level: the game state is window.legendmod, LM only inside the main closure) */
    var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null, lm = window.legendmod;
    return !!(ms && (ms.customSkins || ms.vanillaSkins || ms.ownVanillaSkin) && lm && lm.showCustomSkins);
}
/* Dying Light in the world renderers. While it is on, another real player's cell that has no
 * skin of its own is drawn with the theme's skin (LMDyingLight.getFallbackSkinKey) by every skin
 * path (Cell.draw, the WebGL fixed-circle batch, the WebGL jelly resolver) through
 * lmWorldSkinKey, so Canvas2D and WebGL show the same cell the same way and WebGL stays on; its
 * scene is drawn as the map background (lmDlBackground) without changing the Theme's background
 * setting. _lmDl is refreshed once per frame (lmDlSync): while it is off a cell costs one boolean
 * check. Without LMDyingLight (only the old expansion script) its saved switch gives its one
 * zombie icon. */
var _lmDl = false, /** @type {LmDyingLightApi | null} */ _lmDlApi: LmDyingLightApi | null = null;
/* _lmDlVirus: the customSkinsCache key of its infected virus picture (LMDyingLight.virusTexture)
 * while it is on, else null (set by lmDlSync). Cell.draw (lmDlVirusDraw) and both WebGL virus
 * paths draw it inside the virus body over the virus colour, at the body's alpha times
 * LM_DL_VIRUS_A (the colour, and so the size colours of Virus colours, stays visible), under
 * the stroke, the spikes, the glow and the mass. */
/** @type {string | null} */
var _lmDlVirus: string | null = null, LM_DL_VIRUS_A = 0.55;
/* The cache key of the infected virus picture (loaded through loadSkin when needed, as
 * lmDlSkinKey), or null: LMDyingLight's while it is on and not suppressed (setEffect('virus')),
 * without it (only the old expansion's saved switch) its old virus icon. */
/** @param {LmDyingLightApi | null} api @returns {string | null} */
function lmDlVirusKey(api: LmDyingLightApi | null): string | null {
    var app = window.application, url = null;
    try {
        if (api) url = typeof api.virusTexture === 'function' ? api.virusTexture() : null;
        else url = typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings.commanderImageDyingLightvirus : null;
    } catch (e) { url = null; }
    if (!url || typeof url !== 'string' || !app || !app.customSkinsCache || typeof app._lmSkinCacheKey !== 'function') return null;
    var key = app._lmSkinCacheKey(url);
    if (!app.customSkinsCache.hasOwnProperty(key)) app.loadSkin(app.customSkinsCache, url, undefined, true);
    return key;
}
/* Cell.draw of a virus while _lmDlVirus is set, right after the body is filled: the picture
 * clipped to that same body path (the jelly perimeter, the static spikes or the circle), r
 * the virus radius (the jelly perimeter: its largest point, as a jelly skin), at the alpha of
 * the body times LM_DL_VIRUS_A, without the cell shadow (the body already casts it). */
/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {LmCell} cell
 * @param {number} r
 * @param {boolean} jelly
 */
function lmDlVirusDraw(ctx: CanvasRenderingContext2D, cell: LmCell, r: number, jelly: boolean) {
    var app = window.application;
    var node = app && app.customSkinsCache ? app.getCachedSkin(app.customSkinsCache, _lmDlVirus) : null;
    if (!node) return;
    var vr = jelly && cell.maxPointRad > 0 ? cell.maxPointRad : r;
    ctx.save();
    try {
        ctx.clip();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.shadowBlur = 0;
        ctx.globalAlpha *= LM_DL_VIRUS_A;
        ctx.drawImage(node, cell.x - vr, cell.y - vr, 2 * vr, 2 * vr);
    } catch (e) { }
    ctx.restore();
}
/* Its threat look asks for this (LMDyingLight.needsThreatData, _lmDlThr per frame): compareCells
 * then judges, in its own pass over the cells, how close the nearest danger to the player you
 * control is, and keeps only these numbers (read-only for others, window.lmDlThreat()):
 * t (performance.now of that frame), unit (the multibox unit, 0 = main player), level (0 none,
 * 1 a bigger player near, 2 one that can split onto one of your cells from where it is), valid
 * (false while not playing or not asked). Nobody asks while Dying Light is off. */
var _lmDlThr = false, _lmDlThreat = { t: 0, unit: 0, level: 0, valid: false }, LM_DL_THR_MS = 240;
window.lmDlThreat = function () { return _lmDlThreat; };
/** @returns {boolean} Dying Light is on */
function lmDlSync(): boolean {
    var dl = window.LMDyingLight, on = false, api = null, thr = false;
    try {
        if (dl && typeof dl.isEnabled === 'function') {
            on = !!dl.isEnabled();
            api = on ? dl : null;
            thr = !!(api && typeof api.needsThreatData === 'function' && api.needsThreatData());
        } else {
            on = typeof dyinglight1load !== 'undefined' && dyinglight1load === 'yes';
        }
    } catch (e) { on = false; api = null; thr = false; }
    _lmDl = on;
    _lmDlApi = api;
    _lmDlVirus = on ? lmDlVirusKey(api) : null;
    if (!thr && _lmDlThr) { _lmDlThreat.valid = false; _lmDlThreat.level = 0; }
    _lmDlThr = thr;
    return on;
}
/* The split reach of the indicators, one place for every user: a cell of radius r reaches
 * r * mult + offset with a split. An indicator model (the ring sizes the mod always drew), not the
 * server's exact eat boundary, the same on every server. Users: the split range rings
 * (render-2d-rings.js drawSplitRange, drawDoubleSplitRange, the triple split range and the
 * draw2Circles wrapper: the ring batches take (offset, mult) as before), the Dying Light threat
 * level below, the special-skin split waves (cell-model.js drawSpecialSkinDancer) and the launch
 * envelope of a split piece around its parent (mergetimer.js, singleSplitReach). Plain numbers
 * and functions: nothing is built per cell. Not here, on purpose: the split guide's 700 (the cursor
 * line's length cap), the mass ratios (Domination rate settings, compareCells), the merge time
 * (mergetimer.js), autoplay / bot distances and Practice's own physics. */
/** @type {LmPhysicsRules} */
var lmPhysicsRules: LmPhysicsRules = {
    SPLIT_DISTANCE: 760,         /* one split's reach beyond the radius */
    TWO_SPLIT_DISTANCE: 1520,    /* two split distances (2 x 760): the slow double split, Dying Light's "near" */
    SINGLE_SPLIT_MULT: 1,        /* single split: r + 760 */
    QUICK_DOUBLE_SPLIT_MULT: 2,  /* quick double split: 2r + 760 */
    SLOW_DOUBLE_SPLIT_MULT: 1.5, /* slow double split: 1.5r + 1520 */
    TRIPLE_SPLIT_MULT: 3,        /* triple split: 3r + 760 */
    /* the radius of each ring, as the ring batches compute it (r * mult + offset) */
    singleSplitReach: function (r) { return r * lmPhysicsRules.SINGLE_SPLIT_MULT + lmPhysicsRules.SPLIT_DISTANCE; },
    quickDoubleSplitReach: function (r) { return r * lmPhysicsRules.QUICK_DOUBLE_SPLIT_MULT + lmPhysicsRules.SPLIT_DISTANCE; },
    slowDoubleSplitReach: function (r) { return r * lmPhysicsRules.SLOW_DOUBLE_SPLIT_MULT + lmPhysicsRules.TWO_SPLIT_DISTANCE; },
    tripleSplitReach: function (r) { return r * lmPhysicsRules.TRIPLE_SPLIT_MULT + lmPhysicsRules.SPLIT_DISTANCE; }
};
/* The threat level of one other player's cell (size = its mass) for the own cells: 2 when it can
 * split onto one of them and that cell is inside its split reach (its size + 760, or 2 x size +
 * 760 for a double split, the split range rings: lmPhysicsRules), 1 when it is bigger than one of
 * them and that cell is within its size + 1520 (two split distances), else 0. The ratios are the
 * opponent colours' (Domination rate). */
/**
 * @param {LmCell} cell
 * @param {number} size
 * @param {ArrayLike<LmCell | null | undefined>} own
 * @param {number} domRate
 * @param {number} horizon ms (LM_THR_HORIZON): also the closest distance within it (callers without
 *   one pass undefined, which fails the horizon > 0 test: the static judgement)
 * @param {number} now the packets' clock (read only with a horizon)
 * @returns {number} 0, 1 or 2
 */
function lmDlThreatLevel(cell: LmCell, size: number, own: ArrayLike<LmCell | null | undefined>, domRate: number, horizon: number, now: number): number {
    var lvl = 0, cs = cell.size, split = lmPhysicsRules.SPLIT_DISTANCE, near = lmPhysicsRules.TWO_SPLIT_DISTANCE, mc = 0, vx = 0, vy = 0, ex = 0, ey = 0, oconf = null;
    /* horizon > 0 (ms, LM_THR_HORIZON) and now (the packets' clock): the distance is also the
     * closest one within the horizon at both cells' observed speeds (lmClosestApproach, only when
     * both are trusted: lmObsMotionConf, lmThrOwnConf), never more than the drawn one (the static
     * judgement, unchanged). That motion is followed from where the packets put both cells at time
     * now (the last packet's position, targetX / targetY, moved on by its speed for that packet's
     * age, under LM_THR_AGE_MS), not from the drawn, interpolated places: a main and a tile copy of
     * different ages are compared at one time. _lmThrConf: the trust (0..1) of a speed that brings
     * it at least 24 units nearer than that common-time distance and into a split reach, else 0
     * (static; the gap between the drawn and the packet place, the animation's lag, is no motion) */
    _lmThrConf = 0;
    if (horizon > 0 && (mc = lmObsMotionConf(cell, now)) > 0) {
        vx = cell._lmVX!; vy = cell._lmVY!;
        ex = cell.targetX + vx * (now - cell.updateTime!);
        ey = cell.targetY + vy * (now - cell.updateTime!);
        oconf = lmThrOwnConf(own, now);
    }
    for (var i = 0; i < own.length; i++) {
        var c = own[i];
        if (!c || c.removed || !(c.size > 0)) continue;
        var r = size / (~~(c.size * c.size * 0.01) || 1);
        if (r < domRate) continue;
        /* the reach is from the own cell's edge: compared squared from its centre */
        var dx = cell.x - c.x, dy = cell.y - c.y, d2 = dx * dx + dy * dy, e, m2 = d2, oc = 0, md0 = 0, md2 = Infinity;
        /* only when the speeds (L1 bound) can bring it into the widest reach */
        if (oconf && (oc = oconf[i]) > 0) {
            var cvx = Number(c._lmVX), cvy = Number(c._lmVY), oa = now - Number(c.updateTime);
            var rvx = vx - cvx, rvy = vy - cvy;
            var mx = ex - (c.targetX + cvx * oa), my = ey - (c.targetY + cvy * oa);
            md0 = mx * mx + my * my;
            e = cs + c.size + near + cs + (Math.abs(rvx) + Math.abs(rvy)) * horizon;
            if (md0 <= e * e) {
                md2 = lmClosestApproach(mx, my, rvx, rvy, horizon);
                if (md2 < m2) m2 = md2;
            }
        }
        if (r >= domRate * 2) {
            e = cs + split + c.size;
            /* the quick double split: one radius more (2 x size + 760) */
            if (r >= domRate * 4) e += cs;
            if (m2 <= e * e) {
                if (!mc) return 2;
                if (md2 <= e * e && Math.sqrt(md0) - Math.sqrt(md2) >= 24 && Math.min(mc, oc) > _lmThrConf) _lmThrConf = Math.min(mc, oc);
                /* no other piece can give more than the opponent's own trust */
                if (_lmThrConf >= mc) return 2;
                lvl = 2;
                continue;
            }
        }
        if (!lvl) { e = cs + near + c.size; if (m2 <= e * e) lvl = 1; }
    }
    return lvl;
}
/* The cells that may get the Dying Light skin: real player bodies only (no food, ejected mass,
 * virus, removed cell or hidden copy of a cell another connection draws), never an own cell of
 * the main player or of a multibox unit (nor the main copy drawn for one, _lmOwnProxy), mass more than 12 as before, a cell with a name (a cell
 * without one shows no skin in any path) and no Teams (no skins there). */
/** @param {LmCell | null | undefined} cell @returns {boolean} */
function lmDlSkinCell(cell: LmCell | null | undefined): boolean {
    var lm = window.legendmod;
    return !!(cell && !cell.removed && !cell.invisible && !cell._lmMbPosDup &&
        !cell.isFood && !cell.isEjected && !cell.isVirus &&
        !cell.isPlayerCell && !cell.isPlayerCellMulti && !cell._lmOwnProxy &&
        cell.size * cell.size >= 1300 &&
        cell.targetNick && String(cell.targetNick).trim() &&
        !(lm && lm.gameMode === ':teams'));
}
/* The customSkinsCache key of a cell's Dying Light skin, loading it when needed (as
 * customSkinKey does), or null. */
/** @param {LmCell} cell @returns {string | null} */
function lmDlSkinKey(cell: LmCell): string | null {
    if (!lmDlSkinCell(cell)) return null;
    var app = window.application, url = null;
    try {
        if (_lmDlApi) url = typeof _lmDlApi.getFallbackSkinKey === 'function' ? _lmDlApi.getFallbackSkinKey(cell) : null;
        else url = typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings.commanderImageDyingLight : null;
    } catch (e) { url = null; }
    if (!url || typeof url !== 'string' || !app || !app.customSkinsCache || typeof app._lmSkinCacheKey !== 'function') return null;
    var key = app._lmSkinCacheKey(url);
    if (!app.customSkinsCache.hasOwnProperty(key)) app.loadSkin(app.customSkinsCache, url, undefined, true);
    return key;
}
/* The skin key a cell is drawn with in the world: a live camera skin first (#245, voice/camera-skins.js:
 * the player's own camera on his own cells, a teammate's on his; one boolean while none is live); then its
 * own (normalKey from customSkinKey, also while it loads, failed or is a video); else, while Dying Light is
 * on, its skin. */
/** @param {LmCell} cell @param {string | null | undefined} normalKey @returns {string | null} */
function lmWorldSkinKey(cell: LmCell, normalKey: string | null | undefined): string | null {
    var cam = window.LmCameraSkins;
    if (cam && cam.live) {
        var camKey = cam.keyFor(cell);
        if (camKey) return camKey;
    }
    return normalKey || (_lmDl ? lmDlSkinKey(cell) : null);
}
/* The map background while Dying Light is on: { url, img, alpha } from LMDyingLight.getBackground()
 * (img: an image it loaded itself; alpha: its own, else the Theme's background alpha), or null. */
/** @returns {LmDlBackground | null} */
function lmDlBackground(): LmDlBackground | null {
    if (!_lmDl || !_lmDlApi || typeof _lmDlApi.getBackground !== 'function') return null;
    try {
        var bg = _lmDlApi.getBackground();
        return bg && (bg.img || (bg.url && typeof bg.url === 'string')) ? bg : null;
    } catch (e) { return null; }
}
/* A background alpha setting as 0..1 (not a number: 1). */
/** @param {unknown} v @returns {number} */
function lmBgAlpha(v: unknown): number {
    var a = Number(v);
    if (!Number.isFinite(a)) a = 1;
    return Math.max(0, Math.min(1, a));
}
/* How long a Dying Light scene and the background before or after it cross-fade. */
var LM_BG_FADE_MS = 3000;
/* Back to the Theme's background after Dying Light: a shorter fade, and a Theme image that has not
 * come within LM_BG_BACK_WAIT_MS ends the scene anyway (the plain background until it comes). */
var LM_BG_BACK_FADE_MS = 800, LM_BG_BACK_WAIT_MS = 2500;
/* A map background image that can be drawn (loaded, not failed). */
/** @param {LmBgPic | null | undefined} pic @returns {pic is LmBgPic & { _failed?: false | undefined }} */
function lmBgReady(pic: LmBgPic | null | undefined): pic is LmBgPic & { _failed?: false | undefined } {
    return !!(pic && !pic._failed && (
        (pic.naturalWidth > 0 && pic.naturalHeight > 0) ||
        (pic.width > 0 && pic.height > 0)));
}
var _lmColorRgbaCache = new Map();
/** @param {unknown} c @returns {readonly [number, number, number, number] | null} [r,g,b,a] 0..1, or null if invalid */
function lmColorRgba(c: unknown): readonly [number, number, number, number] | null {
    if (typeof c !== 'string') return null;
    var v = _lmColorRgbaCache.get(c);
    if (v !== undefined) return v;
    var s = c.trim();
    v = null;
    if (s) {
        if (s.charCodeAt(0) === 35) {
            var h = s.slice(1);
            if (/^[0-9a-f]+$/i.test(h) && (h.length === 3 || h.length === 4 || h.length === 6 || h.length === 8)) {
                if (h.length < 6) h = h.replace(/./g, '$&$&');
                v = [
                    parseInt(h.slice(0, 2), 16) / 255,
                    parseInt(h.slice(2, 4), 16) / 255,
                    parseInt(h.slice(4, 6), 16) / 255,
                    h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
                ];
            }
        } else if (s.toLowerCase() === 'transparent') {
            v = [0, 0, 0, 0];
        } else {
            var rm = /^rgba?\(\s*([^()]*?)\s*\)$/i.exec(s);
            if (rm) {
                var body = rm[1]!, parts: string[], alphaRaw: string | undefined;
                if (body.indexOf(',') >= 0) {
                    parts = body.split(/\s*,\s*/);
                    if (parts.length === 4) alphaRaw = parts.pop();
                } else {
                    var slash = body.split(/\s*\/\s*/);
                    if (slash.length <= 2) {
                        parts = slash[0]!.split(/\s+/);
                        alphaRaw = slash[1];
                    } else {
                        parts = [];
                    }
                }
                if (parts.length === 3) {
                    var pct = /%$/.test(parts[0]!);
                    var ok = true, rgb = [0, 0, 0];
                    for (var i = 0; i < 3; i++) {
                        var ch = /^(\d+(?:\.\d+)?|\.\d+)(%?)$/.exec(parts[i]!);
                        if (!ch || (ch[2] === '%') !== pct) { ok = false; break; }
                        var val = +ch[1]!;
                        if (val > (pct ? 100 : 255)) { ok = false; break; }
                        rgb[i] = pct ? val / 100 : val / 255;
                    }
                    var aVal = 1;
                    if (ok && alphaRaw !== undefined) {
                        var am = /^(\d+(?:\.\d+)?|\.\d+)(%?)$/.exec(alphaRaw);
                        if (!am) ok = false;
                        else {
                            aVal = +am[1]!;
                            if (aVal > (am[2] === '%' ? 100 : 1)) ok = false;
                            else if (am[2] === '%') aVal /= 100;
                        }
                    }
                    if (ok) v = [rgb[0]!, rgb[1]!, rgb[2]!, aVal];
                }
            }
            if (!v && typeof document !== 'undefined') {
                try {
                    var x = ((_lmColorCtx || (_lmColorCtx = document.createElement('canvas').getContext('2d'))) as CanvasRenderingContext2D | null);
                    if (x) {
                        x.fillStyle = '#000000';
                        x.fillStyle = s;
                        var a = String(x.fillStyle);
                        x.fillStyle = '#ffffff';
                        x.fillStyle = s;
                        if (a === String(x.fillStyle)) {
                            var m = /^#([0-9a-f]{6})$/i.exec(a);
                            if (m) {
                                v = [
                                    parseInt(m[1]!.slice(0, 2), 16) / 255,
                                    parseInt(m[1]!.slice(2, 4), 16) / 255,
                                    parseInt(m[1]!.slice(4, 6), 16) / 255,
                                    1
                                ];
                            } else {
                                m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(a);
                                if (m) v = [+m[1]! / 255, +m[2]! / 255, +m[3]! / 255, m[4] === undefined ? 1 : +m[4]!];
                            }
                        }
                    }
                } catch (e) { }
            }
        }
    }
    if (_lmColorRgbaCache.size > 500) _lmColorRgbaCache.clear();
    _lmColorRgbaCache.set(c, v);
    return v;
}
/* A CSS colour as 0xRRGGBB for the WebGL renderers, -1 when it is no colour. Canvas2D draws every
 * colour the Theme tab accepts (#rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba(), names); WebGL read
 * only #rgb and #rrggbb and drew the others grey (a green virus became grey whenever no skin made
 * the frame fall back to Canvas2D). The alpha of the colour itself is not used. Cached per string. */
var _lmColorIntCache = new Map(), /** @type {CanvasRenderingContext2D | null} */ _lmColorCtx: CanvasRenderingContext2D | null = null;
/** @param {unknown} c @returns {number} 0xRRGGBB, -1: no colour */
function lmColorInt(c: unknown): number {
    if (typeof c !== 'string') return -1;
    var v = _lmColorIntCache.get(c);
    if (v !== undefined) return v;
    var s = c.trim(), h = s.charAt(0) === '#' ? s.slice(1) : '';
    v = -1;
    if (h && /^[0-9a-f]+$/i.test(h) && (h.length === 3 || h.length === 4 || h.length === 6 || h.length === 8)) {
        if (h.length < 6) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
        v = parseInt(h.slice(0, 6), 16);
    } else if (s && !h) {
        if (typeof lmColorRgba === 'function') {
            var cr = lmColorRgba(s);
            if (cr) v = ((Math.round(cr[0] * 255) & 255) << 16) | ((Math.round(cr[1] * 255) & 255) << 8) | (Math.round(cr[2] * 255) & 255);
        } else {
            /* rgb(), hsl(), names: the browser parses it as Canvas2D does (an invalid value leaves
             * fillStyle unchanged, so two different starting values tell it apart) */
            try {
                /* a new canvas's 2d context (a null one would throw into the catch below) */
                var x = /** @type {CanvasRenderingContext2D} */ ((_lmColorCtx || (_lmColorCtx = document.createElement('canvas').getContext('2d'))) as CanvasRenderingContext2D);
                x.fillStyle = '#000000';
                x.fillStyle = s;
                var a = String(x.fillStyle);
                x.fillStyle = '#ffffff';
                x.fillStyle = s;
                if (a === String(x.fillStyle)) {
                    var m = /^#([0-9a-f]{6})$/i.exec(a) || /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(a);
                    if (m) v = m.length === 2 ? parseInt(m[1], 16) : ((+m[1] & 255) << 16) | ((+m[2] & 255) << 8) | (+m[3] & 255);
                }
            } catch (e) { }
        }
    }
    if (_lmColorIntCache.size > 500) _lmColorIntCache.clear();
    _lmColorIntCache.set(c, v);
    return v;
}
/* The font family of a cell label (nick, mass, merge timer, chat bubble): the family setting
 * (Ubuntu when empty), then sans-serif and the colour emoji fonts unless it names sans-serif
 * itself. Canvas2D (irenderfromagario) and the WebGL labels both take it from here, so while the
 * chosen webfont is still loading, or for a glyph it lacks (emoji, CJK), both fall back to the
 * same fonts and a label keeps its look when a frame changes renderer. */
/** @param {string | null | undefined} family @returns {string} */
function lmLabelFamily(family: string | null | undefined): string {
    var f = family || 'Ubuntu';
    var out = f.includes('sans-serif') ? f : f + ', sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"';
    lmFontFamiliesUse(out);
    return out;
}
/* The font families canvas text with a cache keyed by the font revision is drawn with (below):
 * window._lmFontFams, names without quotes in lower case. Added where those fonts are made:
 * lmLabelFamily (nick, mass, merge and chat labels, the measured widths), the native FX text key
 * (lmFontUse) and the minimap sectors. A font list or font seen once is not split again. */
var _lmFontSeen: Set<string> | undefined;
/** @param {string} name @returns {string} */
function lmFontFamilyName(name: string): string {
    return String(name).trim().replace(/^["']|["']$/g, '').trim().toLowerCase();
}
/** @param {string | null | undefined} families a CSS font-family list */
function lmFontFamiliesUse(families: string | null | undefined): void {
    var seen = _lmFontSeen || (_lmFontSeen = new Set<string>());
    if (!families || seen.has(families)) return;
    if (seen.size > 256) seen.clear();
    seen.add(families);
    var set = window._lmFontFams || (window._lmFontFams = new Set<string>());
    var parts = families.split(',');
    for (var i = 0; i < parts.length; i++) {
        var n = lmFontFamilyName(parts[i]);
        if (n) set.add(n);
    }
}
/** @param {string | null | undefined} font a CSS font shorthand (its families after the size) */
function lmFontUse(font: string | null | undefined): void {
    var seen = _lmFontSeen || (_lmFontSeen = new Set<string>());
    if (!font || seen.has(font)) return;
    var m = /\d(?:px|pt|em|rem|%)(?:\s*\/\s*\S+)?\s+(.+)$/.exec(font);
    lmFontFamiliesUse(m ? m[1] : font);
    if (seen.size > 256) seen.clear();
    seen.add(font);
}
/* The font revision (#74 PX-70): one more each time fonts that canvas text uses finish loading
 * (FontFaceSet loadingdone, fired also when some of them failed: loadingerror follows it and is
 * not counted). A label raster cached under an older revision may show a fallback font: the text
 * cache keys (getOrCreateTextTexture, the native FX text), the mass style, the measured label
 * widths (_lmEmCheck), the PixiJS text offsets (_lmPixiTextOff) and the minimap sectors carry it,
 * so the next frame makes them again; old entries leave by the caches' own trimming. Only a load
 * with a face of a family that text uses (window._lmFontFams) counts: a font of the page only (its
 * panels, icons, another subset) made every label again. A load event without its faces, or
 * before any such family is known, counts as before. One listener for the page (_lmFontWatch: a
 * second load of this script adds none); no FontFaceSet: stays 0. */
(function () {
    var fs = typeof document !== 'undefined' && document ? document.fonts : null;
    if (!fs || typeof fs.addEventListener !== 'function' || window._lmFontWatch === fs) return;
    fs.addEventListener('loadingdone', function (e) {
        var faces = e ? e.fontfaces : null, used = window._lmFontFams;
        if (faces && faces.length && used && used.size) {
            var hit = false;
            for (var i = 0; i < faces.length && !hit; i++) {
                var face = faces[i];
                hit = !face || typeof face.family !== 'string' || used.has(lmFontFamilyName(face.family));
            }
            if (!hit) return;
        }
        window._lmFontRev = (window._lmFontRev || 0) + 1;
    });
    window._lmFontWatch = fs;
})();
/* A picture that is (almost) fully transparent or a solid black disc is no skin: placeholder
 * and broken skin links (a chat teammate without a skin) drew black cells and black avatars in
 * the team list. Checked once per URL on a 24x24 copy; a picture the browser will not let us
 * read (no CORS) is kept. The URLs found are remembered for the page (_lmBlankSkins). */
window._lmBlankSkins = window._lmBlankSkins || {};
/** @param {CanvasImageSource} img @param {boolean} [allowDarkOrSparse] @returns {boolean} */
function _lmSkinLooksEmpty(img: CanvasImageSource, allowDarkOrSparse?: boolean): boolean {
    try {
        var sz = 24, c = document.createElement('canvas');
        c.width = sz;
        c.height = sz;
        /* a new canvas's 2d context (a null one would throw into the catch: false) */
        var x = /** @type {CanvasRenderingContext2D} */ ((c.getContext('2d', { willReadFrequently: true })) as CanvasRenderingContext2D);
        x.drawImage(img, 0, 0, sz, sz);
        var d = x.getImageData(0, 0, sz, sz).data, opaque = 0, dark = 0;
        if (allowDarkOrSparse) {
            /* Official player-created drawings may legitimately be solid dark/black or sparse strokes;
             * only reject completely transparent empty bitmaps (0 visible pixels across the sample). */
            for (var v = 0; v < d.length; v += 4) if (d[v + 3] > 0) return false;
            return true;
        }
        for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 24) continue;
            opaque++;
            if (d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40) dark++;
        }
        return opaque < sz * sz * 0.03 || dark >= opaque * 0.97;
    } catch (e) {
        return false;
    }
}

/* ── Fallback gradient avatar for skinless cells ──
 * Generates a deterministic radial gradient canvas from a player name hash.
 * Replaces the flat #808080 grey with unique, visually distinct cell colors.
 *
 * Cache: LRU Map capped at 200 entries (one 128×128 canvas ≈ 65KB each).
 */
/** @type {Map<string, HTMLCanvasElement>} */
var _fallbackGradientCache: Map<string, HTMLCanvasElement> = new Map();
var _FALLBACK_GRADIENT_MAX = 200;
var _FALLBACK_GRADIENT_SIZE = 128; /* px — small since it's stretched over the cell */

/** @param {string} str @returns {number} */
function _djb2Hash(str: string): number {
    var hash = 5381;
    for (var i = 0; i < str.length; i++) {
        hash = ((hash << 5) + hash) + str.charCodeAt(i); /* hash * 33 + c */
        hash = hash & hash; /* convert to 32-bit int */
    }
    return Math.abs(hash);
}

/** @param {string | number} nameOrId @returns {HTMLCanvasElement} */
function _getFallbackGradient(nameOrId: string | number): HTMLCanvasElement {
    var key = String(nameOrId || 'cell');

    /* LRU hit: move to end */
    if (_fallbackGradientCache.has(key)) {
        var cached = /** @type {HTMLCanvasElement} */ ((_fallbackGradientCache.get(key)) as HTMLCanvasElement); /* has(key) above */
        _fallbackGradientCache.delete(key);
        _fallbackGradientCache.set(key, cached);
        return cached;
    }

    /* Generate deterministic colors from name hash */
    var hash = _djb2Hash(key);
    var hue1 = hash % 360;
    var hue2 = (hue1 + 35 + (hash >> 8) % 30) % 360; /* offset 35–65° for contrast */
    var sat = 55 + (hash >> 16) % 25;  /* 55–80% saturation — vibrant but not neon */
    var lit1 = 45 + (hash >> 12) % 15; /* 45–60% lightness — rich, not washed out */
    var lit2 = 35 + (hash >> 20) % 15; /* 35–50% for the outer ring — darker edge */

    var color1 = 'hsl(' + hue1 + ',' + sat + '%,' + lit1 + '%)';
    var color2 = 'hsl(' + hue2 + ',' + (sat - 10) + '%,' + lit2 + '%)';

    /* Render gradient canvas */
    var sz = _FALLBACK_GRADIENT_SIZE;
    var cvs = document.createElement('canvas');
    cvs.width = sz;
    cvs.height = sz;
    var gCtx = /** @type {CanvasRenderingContext2D} */ ((cvs.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
    var grad = gCtx.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
    grad.addColorStop(0, color1);
    grad.addColorStop(0.7, color2);
    grad.addColorStop(1, color2);
    gCtx.fillStyle = grad;
    gCtx.fillRect(0, 0, sz, sz);

    /* Clip to circle for clean edges when drawn as drawImage */
    var cvs2 = document.createElement('canvas');
    cvs2.width = sz;
    cvs2.height = sz;
    var gCtx2 = /** @type {CanvasRenderingContext2D} */ ((cvs2.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
    gCtx2.beginPath();
    gCtx2.arc(sz / 2, sz / 2, sz / 2, 0, Math.PI * 2);
    gCtx2.clip();
    gCtx2.drawImage(cvs, 0, 0);

    /* LRU eviction */
    if (_fallbackGradientCache.size >= _FALLBACK_GRADIENT_MAX) {
        var oldestKey = _fallbackGradientCache.keys().next().value;
        if (oldestKey) _fallbackGradientCache.delete(oldestKey);
    }

    _fallbackGradientCache.set(key, cvs2);
    return cvs2;
}

/** @param {string} string @returns {string} */
function removeEmojis(string: string): string {
    _RE_EMOJI.lastIndex = 0;
    return string.replace(_RE_EMOJI, '');
}

/* Skin asset resolver (engine/skinresolver.js): the one definition of skin URLs, their cache
 * identity, the places to try and the skin kinds (custom, vanilla, premium, level, flag). Every
 * entry loads it before this file: play.html in order
 * (developers/tests/loader-contract.js), engine/ogario.v4.js first of the modules it adds; it works
 * without its registry. Only if its download failed is it asked once more; until it arrives
 * this stand-in loads each skin under its own URL and knows no skin kinds. */
/** @type {LmSkinResolverStub | null} */
var _lmSkinResStub: LmSkinResolverStub | null = null;
/** @returns {LmSkinResolver} window.LMSkinResolver, else the stand-in */
function _lmSkinRes(): LmSkinResolver {
    if (window.LMSkinResolver) return window.LMSkinResolver;
    if (!_lmSkinResStub) {
        /* load: added by feature-loaders.js; without it the call throws into the catch */
        try { /** @type {NonNullable<LmLoader['load']>} */ ((window._lmLoader.load) as NonNullable<LmLoader['load']>)('skinResolver', 'https://www.legendmod.ml/LMexpress/engine/skinresolver.js'); } catch (e) { }
        var none = function () { return ''; };
        _lmSkinResStub = {
            version: 0,
            resolve: function (u) { return u ? { key: u, cands: [u], path: '', kind: 'other' } : null; },
            key: function (u) { return u; },
            next: none, vanilla: none, level: none, flag: none, custom: none, officialCustomUrl: none, idUrl: none,
            isOfficialCustomUrl: function () { return false; },
            classify: function () { return 'unknown'; },
            buildVanillaMap: function () { return Object.create(null); }
        };
    }
    return _lmSkinResStub;
}
/* The one VanillaSkinUrlMap builder: the agar.io configuration was loaded or replaced, the player
 * logged in, or the resolver / its registry arrived. It used to be built in two places (config and
 * login) with the mirror address written in each. */
function _lmBuildVanillaSkinUrlMap() {
    if (window.EquippableSkins || window.FreeSkins) {
        /* no prototype: cells look up their skin name here ("constructor" found Object) */
        window.VanillaSkinUrlMap = _lmSkinRes().buildVanillaMap(window.EquippableSkins, window.SpineSkinMap, window.FreeSkins);
    }
    var app = window.application;
    if (app) {
        try { if (typeof app._lmRefreshConfigSkins === 'function') app._lmRefreshConfigSkins(); } catch (e) { }
        try { if (typeof app._lmReconcileSkinAliases === 'function') app._lmReconcileSkinAliases(); } catch (e) { }
        try { if (typeof app._lmScheduleSkinRecovery === 'function') app._lmScheduleSkinRecovery(); } catch (e) { }
    }
    /* the profile's skin preview may have waited for these pictures */
    try { if (window._lmVanillaPreviewSync) window._lmVanillaPreviewSync(); } catch (e) { }
}
window._lmBuildVanillaSkinUrlMap = _lmBuildVanillaSkinUrlMap;
/* called by LMexpress/engine/skinresolver.js when it arrives after this file */
window._lmOnSkinResolver = function () {
    window.LMSkinResolver.onChange(_lmBuildVanillaSkinUrlMap);
    _lmBuildVanillaSkinUrlMap();
};
if (window.LMSkinResolver) window.LMSkinResolver.onChange(_lmBuildVanillaSkinUrlMap);
if (window.LMEvents && typeof window.LMEvents.on === 'function') {
    window.LMEvents.on('gameModeChange', function (ev) {
        if (ev && ev.mode && ev.mode !== 'teams' && window.application && typeof window.application._lmScheduleSkinRecovery === 'function') {
            window.application._lmScheduleSkinRecovery();
        }
    });
}

Object.defineProperty(HTMLMediaElement.prototype, 'playing', {
    get: function (this: HTMLMediaElement) {
        return !!(this.currentTime > 0 && !this.paused && !this.ended && this.readyState > 2);
    }
});

/* Called with new: the <video> it returns is the result (an object returned by a constructor
 * replaces `this`), so the instance type Video is that element as loadSkin keeps it (see
 * interface Video in developers/types/runtime-globals.d.ts). */
/**
 * @constructor
 * @param {string} [src]
 * @param {boolean} [append] append it to the page
 */
function Video(src?: string, append?: boolean) {
    var v = document.createElement("video");
    /* the source goes on the element (it was written into defaultmapsettings, as undefined by every caller) */
    if (src) {
        v.src = src;
    }
    if (append === true) {
        document.body.appendChild(v);
    }
    return v;
}

/** @param {number} option */
window.changeOnline = function (option: number) {
    //console.log("online switcher")
    //8, 1, 18, 13, 8, 80, 130, 5, 8, 10, 6, 8, 2, 16, 13, 32, 0
    var bytes = [8, 1, 18, 13, 8, 80, 130, 5, 8, 10, 6, 8, 2, 16, 13, 32, option];
    window.core.proxyMobileData(bytes);
}


/** @param {unknown} [_slot] (not used) */
function autocoins(_slot?: unknown) {
    if (legendmod.integrity && window.loggedIn && window.lmAccountReady()) {
        /* Official FreeCoinsService claims only when the hourlyBonus timer is 0: the login
         * timer and the hourly digger sent 110 during the cooldown (refused). Unknown timer
         * (no list yet) still claims; 2 s of slack for a timer firing on the deadline. */
        var _hbLeft = typeof window.getLiveTimedEventSecondsRemaining === 'function'
            ? window.getLiveTimedEventSecondsRemaining('hourlyBonus') : null;
        if (_hbLeft !== null && _hbLeft > 2) {
            /* updateEvents already re-armed coinsTimer for the deadline. */
        } else if (window.application && typeof window.application.activateTimedEvent === 'function') {
            window.application.activateTimedEvent("hourlyBonus");
        } else {
            // Fallback: raw bytes
            var bytes = [8, 1, 18, 18, 8, 110, 242, 6, 13, 10, 11]
            let massBoostName = "hourlyBonus";
            for (let i = 0; i < massBoostName.length; i++) {
                bytes.push(massBoostName.charCodeAt(i));
            }
            window.core.proxyMobileData(bytes);
        }
        if (defaultmapsettings.potionsDrinker) {
            autoRandomPotionDigger();
        }
    }
}

window.autoRandomPotion = 0;

/*
 * Account requests are valid only after the server confirmed this connection's
 * login (protobuf type 11). Applies to official agar.io servers only.
 */
window.lmAccountReady = function () {
    var lm = window.legendmod;
    if (!lm || lm.serverType !== 'agario') return true;
    return lm.loginConfirmed === true && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen();
};

/*
 * Selective External-Bot Relay Guard:
 * Blocks only external bot daemon WebSockets (e.g. third-party localhost bot panels or known
 * external bot relay domains) on the main page without affecting Legend Mod's own isolated
 * Web Worker bots (LMBotsWorkerSocket), official/private game servers, or non-bot addons.
 */
(function () {
    if (typeof window === 'undefined' || typeof window.WebSocket !== 'function') return;
    var OrigWS = window.WebSocket;
    if ((OrigWS as unknown as { _lmBotGuard?: boolean })._lmBotGuard) return;

    var PAGE_HOST = (typeof location !== 'undefined' && location.hostname ? location.hostname : '').toLowerCase();
    var ENFORCE = PAGE_HOST === 'agar.io' || PAGE_HOST === 'www.agar.io'
        || PAGE_HOST === 'www.legendmod.ml' || PAGE_HOST === 'legendmod.ml'
        || PAGE_HOST === 'jimboy3100.github.io' || PAGE_HOST === 'expanding.land';
    if (!ENFORCE) return;

    function isAllowedHost(h: string): boolean {
        return h === 'agar.io' || h.slice(-8) === '.agar.io'
            || h === 'miniclippt.com' || h.slice(-15) === '.miniclippt.com'
            || h === 'miniclip.com' || h.slice(-11) === '.miniclip.com'
            || h === 'legendmod.ml' || h.slice(-13) === '.legendmod.ml'
            || h === 'expanding.land' || h.slice(-15) === '.expanding.land'
            || h === 'jimboy3100.github.io'
            || h === 'agartool.io' || h.slice(-11) === '.agartool.io'
            || h === 'hslo.io' || h.slice(-8) === '.hslo.io'
            || h === 'sigmally.com' || h.slice(-13) === '.sigmally.com'
            || h === 'senpa.io' || h.slice(-9) === '.senpa.io'
            || h === 'discord.com' || h.slice(-12) === '.discord.com'
            || h === 'discordapp.com' || h.slice(-15) === '.discordapp.com';
    }

    function canonWsUrl(raw: string): string {
        var u = new URL(raw, typeof location !== 'undefined' ? location.href : undefined);
        return (u.protocol + '//' + u.host + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase();
    }

    function isLoopbackHost(h: string): boolean {
        var clean = h.replace(/\.+$/, '');
        return clean === 'localhost' || clean.slice(-10) === '.localhost'
            || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)
            || clean === '0.0.0.0' || clean === '[::1]' || clean === '::1'
            || /^\[(?:0+:)+0*1\]$/.test(clean)
            || /^\[::ffff:(?:127\.|7f)/i.test(clean);
    }

    function isCurrentMainGameUrl(raw: string): boolean {
        try {
            var norm = canonWsUrl(raw);
            var lm = window.legendmod;
            if (lm && typeof lm.ws === 'string' && lm.ws && canonWsUrl(lm.ws) === norm) return true;
        } catch (e) { }
        return false;
    }

    function isExternalBotRelayUrl(rawUrl: string): boolean {
        try {
            var u = new URL(rawUrl, typeof location !== 'undefined' ? location.href : undefined);
            if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return false;
            var h = (u.hostname || '').toLowerCase();
            if (!h || isAllowedHost(h)) return false;
            if (isCurrentMainGameUrl(u.href)) return false;
            if (isLoopbackHost(h)) return true;
            if (/(?:free-?agario-?bots|freeagarbots|agarbots|ogarbots|ogar-?bots|senpa-?bots|deltabots|agario-?bots|\/bots-?ws|\/botserver)/i.test(u.hostname + u.pathname)) {
                return true;
            }
            return false;
        } catch (e) {
            return false;
        }
    }

    var warnShown = false;
    /* The constructor this guard forwards to. It is not fixed: standby-server.js's relay hook (loaded
     * before this file) owns window.WebSocket until the first relay socket and then hands the native
     * constructor back (_lmBotGuardRestore below). Forwarding to the hook forever added its fingerprint
     * subprotocol to every later game socket, and a server that answers no subprotocol (Expanding Land)
     * then failed every handshake ("Sent non-empty 'Sec-WebSocket-Protocol' header but no response"). */
    var inner = OrigWS;
    var GuardWS = function (url: string | URL, protocols?: string | string[]) {
        var raw = String(url);
        if (isExternalBotRelayUrl(raw)) {
            if (!warnShown) {
                warnShown = true;
                try { console.warn('[Legend Mod] Blocked external bot relay WebSocket:', raw); } catch (e) { }
            }
            throw new Error('[Legend Mod] External bot relay WebSocket blocked');
        }
        return protocols !== undefined ? new inner(raw, protocols) : new inner(raw);
    };
    GuardWS.prototype = OrigWS.prototype;
    Object.defineProperty(GuardWS, '_lmBotGuard', { value: true });
    /* from -> to: the wrapper under this guard gives the global back (true when it was the guard's inner one) */
    Object.defineProperty(GuardWS, '_lmBotGuardRestore', {
        value: function (from: unknown, to: unknown): boolean {
            if (from !== inner || typeof to !== 'function') return false;
            inner = to as typeof WebSocket;
            GuardWS.prototype = inner.prototype;
            return true;
        }
    });
    Object.defineProperty(GuardWS, 'CONNECTING', { value: OrigWS.CONNECTING });
    Object.defineProperty(GuardWS, 'OPEN', { value: OrigWS.OPEN });
    Object.defineProperty(GuardWS, 'CLOSING', { value: OrigWS.CLOSING });
    Object.defineProperty(GuardWS, 'CLOSED', { value: OrigWS.CLOSED });
    try {
        window.WebSocket = GuardWS as unknown as typeof WebSocket;
    } catch (e) { }
})();

window._lmCore_runtime_globals = true;
