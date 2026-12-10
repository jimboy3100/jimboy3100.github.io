// prettier-ignore
/*

██╗     ███████╗ ██████╗ ███████╗███╗   ██╗██████╗ ███╗   ███╗ ██████╗ ██████╗ 
██║     ██╔════╝██╔════╝ ██╔════╝████╗  ██║██╔══██╗████╗ ████║██╔═══██╗██╔══██╗
██║     █████╗  ██║  ███╗█████╗  ██╔██╗ ██║██║  ██║██╔████╔██║██║   ██║██║  ██║
██║     ██╔══╝  ██║   ██║██╔══╝  ██║╚██╗██║██║  ██║██║╚██╔╝██║██║   ██║██║  ██║
███████╗███████╗╚██████╔╝███████╗██║ ╚████║██████╔╝██║ ╚═╝ ██║╚██████╔╝██████╔╝
╚══════╝╚══════╝ ╚═════╝ ╚══════╝╚═╝  ╚═══╝╚═════╝ ╚═╝     ╚═╝ ╚═════╝ ╚═════╝ 


              This script is part of the legendmod and delta.
              When the ogario falls, script starts a standby 
              server to support chat and messages. If you find
              bugs, write to us https://discord.gg/nYyVeY7
  
                                                                                                    
                                                                                                        */

function webgl(): Uint8Array {
    var canvas: LmStandbyOffscreenCanvas,
        ctx: WebGLRenderingContext | null,
        width = 256,
        height = 128;
    canvas = new OffscreenCanvas(width, height) as unknown as LmStandbyOffscreenCanvas;
    (canvas.width = width),
        (canvas.height = height),
        (ctx =
            canvas.getContext('webgl2') ||
            canvas.getContext('experimental-webgl2') ||
            canvas.getContext('webgl') ||
            canvas.getContext('experimental-webgl') ||
            canvas.getContext('moz-webgl'));

    try {
        var f =
            'attribute vec2 attrVertex;varying vec2 varyinTexCoordinate;uniform vec2 uniformOffset;void main(){varyinTexCoordinate=attrVertex+uniformOffset;gl_Position=vec4(attrVertex,0,1);}';
        var g =
            'precision mediump float;varying vec2 varyinTexCoordinate;void main() {gl_FragColor=vec4(varyinTexCoordinate,0,1);}';
        var _buffer = ctx!.createBuffer() as LmStandbyGlBuffer;

        ctx!.bindBuffer(ctx!.ARRAY_BUFFER, _buffer);

        var i = new Float32Array([-0.2, -0.9, 0, 0.4, -0.26, 0, 0, 0.7321, 0]);

        ctx!.bufferData(ctx!.ARRAY_BUFFER, i, ctx!.STATIC_DRAW);
        _buffer.itemSize = 3;
        _buffer.numItems = 3;

        var j = ctx!.createProgram() as LmStandbyGlProgram;
        var k = ctx!.createShader(ctx!.VERTEX_SHADER)!;

        ctx!.shaderSource(k, f);
        ctx!.compileShader(k);

        var l = ctx!.createShader(ctx!.FRAGMENT_SHADER)!;

        ctx!.shaderSource(l, g);
        ctx!.compileShader(l);
        ctx!.attachShader(j, k);
        ctx!.attachShader(j, l);
        ctx!.linkProgram(j);
        ctx!.useProgram(j);

        j.vertexPosAttrib = ctx!.getAttribLocation(j, 'attrVertex');
        j.offsetUniform = ctx!.getUniformLocation(j, 'uniformOffset');
        ctx!.enableVertexAttribArray(j.vertexPosArray!);
        ctx!.vertexAttribPointer(j.vertexPosAttrib, _buffer.itemSize, ctx!.FLOAT, !1, 0, 0);
        ctx!.uniform2f(j.offsetUniform, 1, 1);
        ctx!.drawArrays(ctx!.TRIANGLE_STRIP, 0, _buffer.numItems);
    } catch (e) {}

    var n = new Uint8Array(width * height * 4);
    ctx!.readPixels(0, 0, width, height, ctx!.RGBA, ctx!.UNSIGNED_BYTE, n);
    return n;
}

var weirdoitem: string | undefined = undefined;
(function () {
    /* blocked storage (a third-party frame, a strict privacy mode) throws on access: as nothing stored
     * (this file loads before modules/utils/_namespace.js, so no lmUtil.lsGet yet) */
    var stored: string | undefined;
    try {
        if (localStorage['fnp2']) {
            stored = localStorage['fnp2'] || localStorage['fnp'];
            delete localStorage['fnp'];
        }
    } catch (e) { }
    if (stored) {
        weirdoitem = stored;
    } else {
        Object.assign(FingerprintJS.sources, {
            hash1: function () {
                try {
                    return webgl();
                } catch (e) {}
                return false;
            }
        });
        FingerprintJS.load({})
            .then(function (fp) {
                return fp.get();
            })
            .then(function (r) {
                if (r.visitorId) {
                    weirdoitem = r.visitorId;
                    try { localStorage['fnp2'] = r.visitorId; } catch (e) { }
                }
            });
    }
})();

/* "Team relay: Delta v7 (experimental)" (relayDeltaV7, off by default): the relay socket speaks Delta's own
 * /delta7 protocol instead of LM's /ws one (never both on one socket). Read at each new relay socket; once a
 * /delta7 socket failed (captcha, server disconnect, no handshake, closed before registration) the page
 * stays on /ws (_lmRelayV7Off holds the reason). */
var LM_RELAY_V7_URL = 'wss://chat.delt.io/delta7?protocol=v1';
var LM_RELAY_ALT_DEFAULT = 'wss://api.legendmod.ml/team-ws';
var lmRelayV7Said: Record<string, boolean> = {};
var _lmRelayWrapperSeq = 0;
var _lmRelaySockSeq = 0;
function lmRelayAltUrl(): string {
    try {
        var custom = (window as LmStandbyWindow)._lmAltRelayUrl;
        if (typeof custom === 'string') return custom;
    } catch (e) { }
    return LM_RELAY_ALT_DEFAULT;
}
function lmNotifyAltRelayOpen(): void {
    var msg = typeof lmT === 'function' ? lmT('game1.relay.altOpen') : '';
    if (!msg || msg === 'game1.relay.altOpen') msg = 'Socket down, alternative socket open';
    console.log('[Relay] ' + msg);
    try {
        if (typeof toastr !== 'undefined' && toastr && typeof toastr.info === 'function') {
            toastr.info(msg);
        }
    } catch (e) { }
}
var LM_RELAY_V7_REASONS: Record<LmRelayV7Reason, string> = {
    captcha: 'captcha requested (opcode 15)',
    disconnect: 'server disconnect (opcode 254)',
    timeout: 'no handshake and registration within 8 s',
    closed: 'closed before registration'
};
function lmRelayV7Wanted(): boolean {
    if ((window as LmStandbyWindow)._lmRelayV7Off) return false;
    try {
        return typeof defaultmapsettings !== 'undefined' && !!defaultmapsettings && defaultmapsettings.relayDeltaV7 === true &&
            typeof lmPpv7Codec !== 'undefined' && typeof lmPpv7Codec.v7Players === 'function';
    } catch (e) {
        return false;
    }
}
/* a console line once per page (the server's code and freeze opcodes, the features /delta7 has no form for) */
function lmRelayV7Once(key: string, text: string): void {
    if (lmRelayV7Said[key]) return;
    lmRelayV7Said[key] = true;
    console.log('[Relay] /delta7 ' + text);
}

if (!(window as LmStandbyWindow).recovery) {
    (window as LmStandbyWindow).recovery = true;

    var ws = function (this: LmRelayWrapper, url: string, protocol?: string | string[]): LmRelayWrapper {
        /* add the fingerprint only when the caller passed no subprotocols (Garix passes its own),
         * and never to official agar.io game servers: their client sends none, and a server that
         * does not answer a requested subprotocol makes the browser fail the handshake */
        var officialGame = /agario\.miniclippt\.com|\.agar\.io(?::|\/|$)/.test(String(url));
        if (!officialGame && weirdoitem && weirdoitem.length && (protocol == null || (Array.isArray(protocol) && !protocol.length))) protocol = weirdoitem;
        var self = this;
        this.isFake = true;

        if (!!~url.indexOf('ogario')) {
        } else return new this.WebSocket(url, protocol) as unknown as LmRelayWrapper;

        this.url = url;
        this.readyState = this.OPEN = 1;
        this.sockets = [];
        this.cached = {};

        var socketsEach = function (this: LmRelayWrapper, fn: (sock: string | LmInnerSocket, idx: number) => void): void {
            for (var i = 0; this.sockets.length > i; i++) fn(this.sockets[i], i);
        }.bind(this);
        var _lmClosed = false;
        this._lmClosed = false;
        var relayGen = ++_lmRelayWrapperSeq;
        var altUrl = lmRelayAltUrl();
        var altIdx = -1;
        var altRoomBufs: Record<number, ArrayBuffer> = {};
        var altStateBufs: Record<number, ArrayBuffer> = {};
        var altSpfxBuf: ArrayBuffer | null = null;
        var lmTabId = ((Math.random() * 0xFFFF) | 0) || 1;
        var altPingSeq = 0;
        var masterPeers: Record<number, true> = {};
        var altPeers: Record<number, true> = {};
        var altBufferedPeers: Record<number, { meta?: ArrayBuffer; pos?: ArrayBuffer; quad?: ArrayBuffer; deltaAlias?: number }> = {};
        var altBufferedCount = 0;
        var roomSeq = 0;
        var altRoomReadySeq = -1;
        var pendingMasterExtras: Record<number, ArrayBuffer> = {};
        var pendingMasterExtrasCount = 0;
        var _lmAltToastShown = false;
        var _lmAppOpenFired = false;
        var stateSeq = 0;
        var masterSentSeq = -1;
        this._lmAltFullMode = false;
        function emitSynthetic(buf: ArrayBuffer): void {
            if (_lmClosed || typeof self.settedOnmsg !== 'function') return;
            try {
                self.settedOnmsg({ data: buf } as MessageEvent<ArrayBuffer>);
            } catch (e) { }
        }
        function buildPidFrame(op: number, pid: number, len: number): ArrayBuffer {
            var b = new ArrayBuffer(len);
            var v = new DataView(b);
            v.setUint8(0, op);
            if (len >= 5 && op === 0) v.setUint32(1, pid >>> 0, true);
            else if (len >= 3) v.setUint16(1, pid & 0xFFFF, true);
            return b;
        }
        function flushTrackedPeers(map: Record<number, true>): void {
            for (var key in map) {
                if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
                var pid = Number(key);
                delete map[pid];
                if (pid > 0) emitSynthetic(buildPidFrame(12, pid, 5));
            }
        }
        function clearProtoTimer(so: LmInnerSocket | undefined): void {
            if (!so || so._lmProtoTimer === null || so._lmProtoTimer === undefined) return;
            clearTimeout(so._lmProtoTimer);
            so._lmProtoTimer = null;
        }
        function clearPongTimer(so: LmInnerSocket | undefined): void {
            if (!so || so._lmPongTimer === null || so._lmPongTimer === undefined) return;
            clearTimeout(so._lmPongTimer);
            so._lmPongTimer = null;
        }
        function clearDrainTimer(so: LmInnerSocket | undefined): void {
            if (!so || so._lmDrainTimer === null || so._lmDrainTimer === undefined) return;
            clearTimeout(so._lmDrainTimer);
            so._lmDrainTimer = null;
        }
        function armDrainTimer(so: LmInnerSocket): void {
            if (_lmClosed || !altUrl || so._lmV7 || so._lmDrainTimer !== null && so._lmDrainTimer !== undefined) return;
            var snapshotBuf = so.bufferedAmount || 0;
            if (!(snapshotBuf > 0)) return;
            so._lmDrainTimer = setTimeout(function () {
                so._lmDrainTimer = null;
                if (_lmClosed || self.sockets[0] !== so || so.readyState !== 1 || !so._lmProtoReady || self._lmAltFullMode) return;
                if ((so.bufferedAmount || 0) >= snapshotBuf && snapshotBuf > 0) {
                    triggerPrimaryFailover();
                    if (so.readyState < 2) {
                        try { so.close(); } catch (e) { }
                    }
                }
            }, 6000);
        }
        function buildSingleRecord16(raw: ArrayBuffer, start: number, end: number): ArrayBuffer {
            var segLen = Math.max(0, end - start);
            var out = new ArrayBuffer(1 + segLen + 2);
            var dst = new Uint8Array(out);
            dst[0] = 16;
            dst.set(new Uint8Array(raw, start, segLen), 1);
            return out;
        }
        function isLmWaveType(type: number): boolean {
            return type >= 4 && type <= 11;
        }
        function isLmOutgoingWave(view: DataView): boolean {
            return view.byteLength === 14 && view.getUint8(0) === 45 && isLmWaveType(view.getUint8(5));
        }
        function isPlainPos30(view: DataView): boolean {
            return view.byteLength === 17 && view.getUint8(0) === 30;
        }
        function isValidExtendedPos30(view: DataView): boolean {
            if (view.byteLength < 20 || view.getUint8(0) !== 30) return false;
            if (view.getUint8(17) !== 0x4C || view.getUint8(18) !== 1) return false;
            var count = view.getUint8(19);
            if (count > 5) return false;
            var off = 20;
            for (var k = 0; k < count; k++) {
                if (off + 14 > view.byteLength) return false;
                var len = view.getUint8(off + 13);
                if (len > 15 || off + 14 + len * 2 > view.byteLength) return false;
                off += 14 + len * 2;
            }
            return off === view.byteLength;
        }
        function isLegacyPrimaryPacket(view: DataView): boolean {
            if (!view.byteLength) return false;
            var op = view.getUint8(0);
            switch (op) {
                case 0:
                case 5:
                case 1:
                case 2:
                case 3:
                case 9:
                case 10:
                case 11:
                case 12:
                case 13:
                case 14:
                case 15:
                case 16:
                case 17:
                case 18:
                case 20:
                case 41:
                case 42:
                case 100:
                    return true;
                case 30:
                    return isPlainPos30(view);
                default:
                    return false;
            }
        }
        function isValidSpfxId(s: string): boolean {
            if (!s || s.length > 64) return false;
            var parts = s.split(';');
            if (parts.length > 2) return false;
            for (var i = 0; i < parts.length; i++) {
                var part = parts[i]!;
                if (!part || part.length > 32 || !/^[A-Za-z0-9_]+$/.test(part)) return false;
            }
            return true;
        }
        function isValidSpfxPacket(view: DataView): boolean {
            if (view.byteLength < 2 || view.getUint8(0) !== 46) return false;
            var slen = view.getUint8(1);
            if (slen > 64 || view.byteLength !== 2 + slen) return false;
            if (slen === 0) return true;
            var s = '';
            for (var i = 0; i < slen; i++) {
                var b = view.getUint8(2 + i);
                if (b > 127) return false;
                s += String.fromCharCode(b);
            }
            return isValidSpfxId(s);
        }
        function hasRoomRegBuf(): boolean {
            return !!(altRoomBufs[16] || altRoomBufs[9] || (self.cached && self.cached[16]));
        }
        function isCurrentReadyAlt(alt: LmInnerSocket | string | undefined): alt is LmInnerSocket {
            return !_lmClosed && altIdx >= 0 && typeof alt === 'object' && alt !== null &&
                alt === self.sockets[altIdx] && alt.readyState === 1 && !!alt._lmOpened &&
                !!alt._lmProtoReady && !!alt.playerID &&
                roomSeq > 0 && altRoomReadySeq === roomSeq && hasRoomRegBuf();
        }
        function flushPendingMasterExtrasFor(pid: number): void {
            var buf = pendingMasterExtras[pid];
            if (!buf) return;
            delete pendingMasterExtras[pid];
            if (pendingMasterExtrasCount > 0) pendingMasterExtrasCount--;
            emitSynthetic(buf);
        }
        function clearEchoTimer(so: LmInnerSocket | undefined): void {
            if (!so || so._lmEchoTimer === null || so._lmEchoTimer === undefined) return;
            clearTimeout(so._lmEchoTimer);
            so._lmEchoTimer = null;
        }
        function armEchoTimer(so: LmInnerSocket): void {
            if (_lmClosed || !altUrl || so._lmV7 || so._lmEchoTimer !== null && so._lmEchoTimer !== undefined) return;
            so._lmEchoTimer = setTimeout(function () {
                so._lmEchoTimer = null;
                if (_lmClosed || self.sockets[0] !== so || so.readyState !== 1 || !so._lmProtoReady || self._lmAltFullMode) return;
                triggerPrimaryFailover();
                if (so.readyState < 2) {
                    try { so.close(); } catch (e) { }
                }
            }, 6000);
        }
        function masterProtoReady(): boolean {
            var head = self.sockets[0];
            return typeof head === 'object' && head !== null && head.isOpened() && !!head._lmProtoReady && !self._lmAltFullMode;
        }
        function altOp43Packet(raw: ArrayBuffer): ArrayBuffer {
            var rv = new DataView(raw);
            if (rv.byteLength < 2) return raw;
            var q = rv.getUint8(1);
            var head = self.sockets[0];
            var deltaPid = !self._lmAltFullMode && typeof head === 'object' && head !== null && head.isOpened() && head._lmProtoReady && head.playerID ? (head.playerID >>> 0) : 0;
            var p = new ArrayBuffer(6);
            var pv = new DataView(p);
            pv.setUint8(0, 43);
            pv.setUint8(1, q);
            pv.setUint32(2, deltaPid, true);
            return p;
        }
        function altOp44Packet(raw: ArrayBuffer): ArrayBuffer {
            var rv = new DataView(raw);
            if (rv.byteLength < 6) return raw;
            var head = self.sockets[0];
            var deltaPid = !self._lmAltFullMode && typeof head === 'object' && head !== null && head.isOpened() && head._lmProtoReady && head.playerID ? (head.playerID >>> 0) : 0;
            var accId = rv.getUint32(1, true);
            var len = rv.getUint8(5);
            var strBytes = Math.min(len * 2, Math.max(0, rv.byteLength - 6));
            var safeLen = Math.floor(strBytes / 2) & 0xFF;
            var out = new ArrayBuffer(12 + safeLen * 2);
            var ov = new DataView(out);
            ov.setUint8(0, 44);
            ov.setUint32(1, deltaPid, true);
            ov.setUint16(5, lmTabId & 0xFFFF, true);
            ov.setUint32(7, accId >>> 0, true);
            ov.setUint8(11, safeLen);
            for (var k = 0; k < safeLen; k++) {
                ov.setUint16(12 + k * 2, rv.getUint16(6 + k * 2, true), true);
            }
            return out;
        }
        function altExtraPacket(code: number, raw: ArrayBuffer): ArrayBuffer {
            return code === 43 ? altOp43Packet(raw) : code === 44 ? altOp44Packet(raw) : raw;
        }
        function buildAltAliasPacket(deltaPid: number): ArrayBuffer {
            var out = new ArrayBuffer(12);
            var ov = new DataView(out);
            ov.setUint8(0, 44);
            ov.setUint32(1, deltaPid >>> 0, true);
            ov.setUint16(5, lmTabId & 0xFFFF, true);
            ov.setUint32(7, 0, true);
            ov.setUint8(11, 0);
            return out;
        }
        function markAltAliasSent(alt: LmInnerSocket, pkt: ArrayBuffer): void {
            var dv = new DataView(pkt);
            if (!dv.byteLength) return;
            var op = dv.getUint8(0);
            var dp = op === 43 && dv.byteLength >= 6 ? dv.getUint32(2, true) : (op === 44 && dv.byteLength >= 12 ? dv.getUint32(1, true) : 0);
            if (dp) alt._lmAliasSentPid = dp >>> 0;
        }
        function sendAltExtPos30(data: ArrayBuffer): boolean {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return false;
            var view = new DataView(data);
            if (!isValidExtendedPos30(view)) return false;
            var alt = altUrl ? ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras') : null;
            if (!alt || !isCurrentReadyAlt(alt)) return false;
            if ((alt.bufferedAmount || 0) > 262144) return false;
            var outAlt = packetForSocket(data, alt);
            if (!outAlt) return false;
            try {
                if (!self._lmAltFullMode) {
                    var head = self.sockets[0];
                    var deltaPid = typeof head === 'object' && head !== null && head.isOpened() && head._lmProtoReady && head.playerID ? (head.playerID >>> 0) : 0;
                    if (deltaPid && alt._lmAliasSentPid !== deltaPid) {
                        var aliasPkt = buildAltAliasPacket(deltaPid);
                        alt.send(aliasPkt);
                        alt._lmAliasSentPid = deltaPid;
                    }
                }
                alt.send(outAlt);
                return true;
            } catch (e) {
                if (alt.readyState < 2) {
                    try { alt.close(); } catch (eClose) { }
                }
                return false;
            }
        }
        function sendAltSpfx(data: ArrayBuffer): boolean {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return false;
            var view = new DataView(data);
            if (!isValidSpfxPacket(view)) return false;
            altSpfxBuf = data.slice(0);
            var alt = altUrl ? ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras') : null;
            if (!alt || !isCurrentReadyAlt(alt)) return false;
            if ((alt.bufferedAmount || 0) > 262144) return false;
            try {
                if (!self._lmAltFullMode && self.cached && self.cached[10] && !alt._lmSpfxNickSent) {
                    alt.send(self.cached[10].buffer);
                    alt._lmSpfxNickSent = true;
                }
                alt.send(altSpfxBuf);
                return true;
            } catch (e) {
                if (alt.readyState < 2) {
                    try { alt.close(); } catch (eClose) { }
                }
                return false;
            }
        }
        function replayAltExtras(so: LmInnerSocket): void {
            if (_lmClosed || so.readyState !== 1) return;
            altRoomReadySeq = -1;
            var order = [16, 17, 18, 11, 15, 9, 43, 44];
            var seqSnap = roomSeq;
            var sentAll = true;
            for (var k = 0; k < order.length; k++) {
                var code = order[k]!;
                var b = altRoomBufs[code];
                if (!b) continue;
                var out = altExtraPacket(code, b);
                try {
                    so.send(out);
                    markAltAliasSent(so, out);
                } catch (e) { sentAll = false; break; }
            }
            if (sentAll && seqSnap > 0 && seqSnap === roomSeq && hasRoomRegBuf()) {
                altRoomReadySeq = seqSnap;
                if (altSpfxBuf) {
                    try {
                        if (self.cached && self.cached[10] && !so._lmSpfxNickSent) {
                            so.send(self.cached[10].buffer);
                            so._lmSpfxNickSent = true;
                        }
                        so.send(altSpfxBuf);
                    } catch (e) { }
                }
            }
        }
        function replayAltFull(so: LmInnerSocket): void {
            if (_lmClosed || so.readyState !== 1) return;
            altRoomReadySeq = -1;
            var seqSnap = roomSeq;
            var roomOrder = [16, 17, 18, 11, 15];
            for (var r = 0; r < roomOrder.length; r++) {
                var rb = altRoomBufs[roomOrder[r]!] || (self.cached[roomOrder[r]!] && self.cached[roomOrder[r]!]!.buffer);
                if (rb) try { so.send(rb); } catch (e) { return; }
            }
            if (altRoomBufs[9]) {
                try { so.send(altRoomBufs[9]); } catch (e) { return; }
            }
            if (seqSnap > 0 && seqSnap === roomSeq && hasRoomRegBuf()) {
                altRoomReadySeq = seqSnap;
            }
            var metaOrder = [10, 12, 13, 14, 3];
            for (var m = 0; m < metaOrder.length; m++) {
                var mo = metaOrder[m]!;
                var mb = altStateBufs[mo] || (self.cached[mo] && self.cached[mo]!.buffer);
                if (mb) try { so.send(mb); } catch (e) { return; }
            }
            if (so.playerID && self.cached[20]) {
                var p20 = packetForSocket(self.cached[20].buffer, so);
                if (p20) try { so.send(p20); } catch (e) { return; }
            }
            if (altRoomBufs[43]) {
                try { so.send(altOp43Packet(altRoomBufs[43])); } catch (e) { return; }
            }
            if (altRoomBufs[44]) {
                try { so.send(altOp44Packet(altRoomBufs[44])); } catch (e) { return; }
            }
            if (altSpfxBuf && altRoomReadySeq === seqSnap) {
                try { so.send(altSpfxBuf); } catch (e) { }
            }
            try { so.send(new Uint8Array([4]).buffer); } catch (e) { }
        }
        function replayMasterRecovery(so: LmInnerSocket): void {
            if (_lmClosed || so.readyState !== 1) return;
            masterSentSeq = stateSeq;
            for (var hs = 0; hs < 2; hs++) {
                var hc = hs === 0 ? 0 : 5;
                var hb = altStateBufs[hc] || (self.cached[hc] && self.cached[hc]!.buffer);
                if (hb) try { so.send(hb); } catch (e) { return; }
            }
            var seq = [16, 17, 18, 11, 15];
            for (var k = 0; k < seq.length; k++) {
                var buf = altRoomBufs[seq[k]!] || (self.cached[seq[k]!] && self.cached[seq[k]!]!.buffer);
                if (buf) try { so.send(buf); } catch (e) { return; }
            }
            if (altRoomBufs[9]) {
                try { so.send(altRoomBufs[9]); } catch (e) { return; }
            }
            var tail = [10, 12, 13, 14, 3];
            for (var j = 0; j < tail.length; j++) {
                var tc = tail[j]!;
                var tb = altStateBufs[tc] || (self.cached[tc] && self.cached[tc]!.buffer);
                if (tb) try { so.send(tb); } catch (e) { return; }
            }
        }
        function deliverAltBufferedPeers(): void {
            for (var k in altBufferedPeers) {
                if (!Object.prototype.hasOwnProperty.call(altBufferedPeers, k)) continue;
                var pid = Number(k);
                var entry = altBufferedPeers[pid];
                delete altBufferedPeers[pid];
                if (!entry) continue;
                altPeers[pid] = true;
                if (entry.meta) emitSynthetic(entry.meta);
                if (entry.pos) emitSynthetic(entry.pos);
                if (entry.quad) emitSynthetic(entry.quad);
            }
            altBufferedCount = 0;
        }
        function activateAltFull(so: LmInnerSocket): void {
            if (_lmClosed || so.readyState !== 1 || !self._lmAltFullMode) return;
            flushTrackedPeers(masterPeers);
            if (!_lmAltToastShown) {
                _lmAltToastShown = true;
                lmNotifyAltRelayOpen();
            }
            if (!_lmAppOpenFired && typeof self.onopen === 'function') {
                _lmAppOpenFired = true;
                self.onopen();
                if (self._lmOpenOwner !== true) {
                    replayAltFull(so);
                } else {
                    if (altRoomBufs[43]) try { so.send(altOp43Packet(altRoomBufs[43])); } catch (e) { }
                    if (altRoomBufs[44]) try { so.send(altOp44Packet(altRoomBufs[44])); } catch (e) { }
                    if (altSpfxBuf) try { so.send(altSpfxBuf); } catch (e) { }
                }
            } else {
                if (so.playerID) emitPlayerIdOrCached20(so);
                replayAltFull(so);
                deliverAltBufferedPeers();
            }
        }
        function emitPlayerIdOrCached20(so: LmInnerSocket): void {
            if (!so.playerID) return;
            emitSynthetic(buildPidFrame(0, so.playerID, 5));
            emitSynthetic(new Uint8Array([1]).buffer);
        }
        function ensureAltSocket(mode: 'extras' | 'full'): LmInnerSocket | null {
            if (_lmClosed || !altUrl) return null;
            if (mode === 'full') self._lmAltFullMode = true;
            if (altIdx >= 0) {
                var cur = self.sockets[altIdx];
                if (typeof cur === 'object' && cur !== null) {
                    if (mode === 'full' && cur.readyState === 1 && cur._lmOpened) {
                        activateAltFull(cur);
                    } else if (mode === 'full' && cur.readyState === 3 && cur._lmRetryTimer === null) {
                        altIdx = -1;
                    } else {
                        return cur;
                    }
                } else {
                    return null;
                }
            }
            if (altIdx >= 0) return self.sockets[altIdx] as LmInnerSocket;
            altIdx = self.sockets.push(altUrl) - 1;
            socketInit(altUrl, altIdx);
            var created = self.sockets[altIdx];
            return typeof created === 'object' && created !== null ? created : null;
        }
        function triggerPrimaryFailover(): void {
            if (_lmClosed || !altUrl) return;
            flushTrackedPeers(masterPeers);
            ensureAltSocket('full');
        }
        function packetForSocket(buffer: ArrayBuffer, socket: LmInnerSocket | undefined): ArrayBuffer | null {
            if (Object.prototype.toString.call(buffer) !== '[object ArrayBuffer]' || !buffer.byteLength) return null;
            var view = new DataView(buffer);
            var op = view.getUint8(0);
            /* our u16 player id in the quadrant answer 42 (at 1) and a wave 45 (at 1 and 3): this socket's.
             * Before its ID (opcode 0) after a reopen they carried the previous connection's: not sent then */
            if (op === 42 || op === 45) {
                if (!socket || !socket.playerID || view.byteLength < (op === 45 ? 5 : 3)) return null;
                var c16 = buffer.slice(0), v16 = new DataView(c16);
                v16.setUint16(1, socket.playerID & 0xFFFF, true);
                if (op === 45) v16.setUint16(3, socket.playerID & 0xFFFF, true);
                return c16;
            }
            var idOffset = op === 100 ? 2 : (op === 20 || op === 30 ? 1 : -1);
            if (idOffset < 0) return buffer;
            if (view.byteLength < idOffset + 4) return null;
            var copy = buffer.slice(0);
            new DataView(copy).setUint32(idOffset, (socket && socket.playerID) || 0, true);
            return copy;
        }
        this.close = function (): void {
            if (_lmClosed) return;
            _lmClosed = true;
            self._lmClosed = true;
            self.readyState = 3;
            self.cached = {};
            socketsEach(function (entry) {
                if (typeof entry === 'string') return;
                var s = entry;
                if (s._lmRetryTimer !== null) clearTimeout(s._lmRetryTimer);
                s._lmRetryTimer = null;
                clearProtoTimer(s);
                clearEchoTimer(s);
                clearPongTimer(s);
                clearDrainTimer(s);
                if (s.imAliveTimer !== null) clearTimeout(s.imAliveTimer);
                s.imAliveTimer = null;
                if (s._lmV7) s._lmV7.stop();
                s.onopen = s.onmessage = s.onclose = s.onerror = null;
                s.queue.length = 0;
                if (s.readyState < 2) {
                    try { s.close(); } catch (e) { }
                }
            });
            masterPeers = {};
            altPeers = {};
            altBufferedPeers = {};
            altBufferedCount = 0;
            roomSeq = 0;
            altRoomReadySeq = -1;
            pendingMasterExtras = {};
            pendingMasterExtrasCount = 0;
            altSpfxBuf = null;
            if ((window as LmStandbyWindow).ogarioWS === self) (window as LmStandbyWindow).ogarioWS = null;
        };
        this.newOnmsg = function (this: LmInnerSocket, event: MessageEvent<ArrayBuffer>): void {
            if (_lmClosed || !this || self.sockets.indexOf(this) < 0) return;
            var t = 11808;
            var p = 40;
            if (!event || Object.prototype.toString.call(event.data) !== '[object ArrayBuffer]' || event.data.byteLength < 1) return;
            if (this._lmV7) {
                this._lmV7.onData(event.data);
                return;
            }
            var message = new DataView(event.data);
            var opcode = message.getUint8(0);
            var isAltSock = altIdx >= 0 && this === self.sockets[altIdx];
            if (!isAltSock && this === self.sockets[0]) {
                clearEchoTimer(this);
                clearDrainTimer(this);
            }
            var masterActive = masterProtoReady();
            var masterOpen = typeof self.sockets[0] === 'object' && self.sockets[0] !== null && self.sockets[0].isOpened() && !self._lmAltFullMode;
            try {
                switch (opcode) {
                    case 0:
                        if (message.byteLength < 5) return;
                        this.playerID = message.getUint32(1, true);
                        this._lmProtoReady = true;
                        clearProtoTimer(this);
                        if (!isAltSock && this === self.sockets[0]) {
                            var wasAltFull = !!self._lmAltFullMode;
                            if (wasAltFull) {
                                self._lmAltFullMode = false;
                                _lmAltToastShown = false;
                                flushTrackedPeers(altPeers);
                                altBufferedPeers = {};
                                altBufferedCount = 0;
                                pendingMasterExtras = {};
                                pendingMasterExtrasCount = 0;
                                if (masterSentSeq !== stateSeq) {
                                    replayMasterRecovery(this);
                                }
                            }
                            if (altIdx >= 0) {
                                var altSock = self.sockets[altIdx];
                                if (typeof altSock === 'object' && altSock !== null && altSock.readyState === 1) {
                                    if (wasAltFull) altSock._lmAliasSentPid = 0;
                                    if (altRoomBufs[43] || altRoomBufs[44]) {
                                        if (altRoomBufs[43]) try { var o43 = altOp43Packet(altRoomBufs[43]); altSock.send(o43); markAltAliasSent(altSock, o43); } catch (e) { }
                                        if (altRoomBufs[44]) try { var o44 = altOp44Packet(altRoomBufs[44]); altSock.send(o44); markAltAliasSent(altSock, o44); } catch (e) { }
                                    } else if (wasAltFull && altIdx === self.sockets.length - 1) {
                                        try {
                                            if (altSock._lmRetryTimer !== null) clearTimeout(altSock._lmRetryTimer);
                                            altSock._lmRetryTimer = null;
                                            if (altSock.imAliveTimer !== null) clearTimeout(altSock.imAliveTimer);
                                            altSock.imAliveTimer = null;
                                            altSock.onopen = altSock.onmessage = altSock.onclose = altSock.onerror = null;
                                            altSock.queue.length = 0;
                                            altSock.close();
                                        } catch (e) { }
                                        self.sockets.pop();
                                        altIdx = -1;
                                    }
                                }
                            }
                            if (typeof self.settedOnmsg === 'function') {
                                self.settedOnmsg(event);
                            }
                            if (wasAltFull && self.cached[20]) {
                                var restore20 = packetForSocket(self.cached[20].buffer, this);
                                if (restore20) try { this.send(restore20); } catch (e) { }
                            }
                            return;
                        }
                        if (typeof self.settedOnmsg === 'function' && !masterOpen) {
                            self.settedOnmsg(event);
                        }
                        return;
                    case 1:
                        if (isAltSock && masterOpen) return;
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        break;
                    //todo: hello server toast
                    case 100:
                        if (isAltSock && masterOpen && message.byteLength >= p + 2 && message.getInt16(p) == t)
                            try {
                                display(p + 6, message);
                            } catch (e) {
                                //console.error(typeof toastr/*,Failed display toast*/)
                            }
                        if (isAltSock && masterOpen) return;
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        break;
                    case 12:
                        if (message.byteLength >= 3) {
                            var pid12 = message.getUint16(1, true);
                            if (isAltSock) {
                                delete altPeers[pid12];
                                if (altBufferedPeers[pid12]) {
                                    delete altBufferedPeers[pid12];
                                    if (altBufferedCount > 0) altBufferedCount--;
                                }
                                if (pendingMasterExtras[pid12]) {
                                    delete pendingMasterExtras[pid12];
                                    if (pendingMasterExtrasCount > 0) pendingMasterExtrasCount--;
                                }
                            } else {
                                delete masterPeers[pid12];
                            }
                        }
                        if (isAltSock && masterOpen) return;
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        break;
                    case 20:
                    case 30:
                        if (!isAltSock && opcode === 30 && message.byteLength !== 17) return;
                        var validExtPos30 = isAltSock && opcode === 30 ? isValidExtendedPos30(message) : false;
                        if (isAltSock && opcode === 30 && !isPlainPos30(message) && !validExtPos30) return;
                        var newlySeenMasterPid = 0;
                        if (message.byteLength >= 5) {
                            var pid32 = message.getUint32(1, true);
                            if (pid32) {
                                if (isAltSock) {
                                    if (masterOpen || !self._lmAltFullMode) {
                                        if (!altBufferedPeers[pid32] && altBufferedCount < 250) {
                                            altBufferedPeers[pid32] = {};
                                            altBufferedCount++;
                                        }
                                        if (altBufferedPeers[pid32]) {
                                            if (opcode === 20) altBufferedPeers[pid32]!.meta = event.data.slice(0);
                                            else if (message.byteLength >= 17) altBufferedPeers[pid32]!.pos = event.data.slice(0, 17);
                                        }
                                    } else {
                                        altPeers[pid32] = true;
                                    }
                                } else {
                                    if (!masterPeers[pid32]) newlySeenMasterPid = pid32;
                                    masterPeers[pid32] = true;
                                }
                            }
                        }
                        if (isAltSock && masterOpen) {
                            if (validExtPos30 && masterActive) {
                                var extPid32 = message.getUint32(1, true);
                                var extAlias = altBufferedPeers[extPid32];
                                var extDeltaPid = extAlias && extAlias.deltaAlias && masterPeers[extAlias.deltaAlias] ? (extAlias.deltaAlias >>> 0) : 0;
                                if (extDeltaPid && typeof self.settedOnmsg === 'function') {
                                    self.settedOnmsg({ data: event.data, lmRoute: 'agile', lmAltColorPid: extDeltaPid, lmExtPosOnly: true } as LmWaveMessageEvent);
                                }
                            }
                            return;
                        }
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        if (!isAltSock && newlySeenMasterPid && pendingMasterExtras[newlySeenMasterPid]) {
                            if (typeof self.settedOnmsg === 'function') self.settedOnmsg(event);
                            flushPendingMasterExtrasFor(newlySeenMasterPid);
                            return;
                        }
                        break;
                    case 16:
                        if (!isAltSock) {
                            if (!this._lmProtoReady && self._lmAltFullMode) return;
                            if (typeof lmPpv7Codec !== 'undefined' && typeof lmPpv7Codec.read16 === 'function') {
                                var b16 = lmPpv7Codec.read16(message);
                                if (b16 && b16.records) {
                                    for (var ri = 0; ri < b16.records.length; ri++) {
                                        var recId = b16.records[ri]!.playerID;
                                        if (recId) masterPeers[recId] = true;
                                    }
                                }
                            } else if (message.byteLength >= 3) {
                                var mp16 = message.getUint16(1, true);
                                if (mp16) masterPeers[mp16] = true;
                            }
                        } else if (!masterOpen && self._lmAltFullMode) {
                            if (message.byteLength >= 3) {
                                var ap16 = message.getUint16(1, true);
                                if (ap16) altPeers[ap16] = true;
                            }
                        } else if (masterActive) {
                            if (typeof lmPpv7Codec !== 'undefined' && typeof lmPpv7Codec.walk16 === 'function') {
                                var walked: Array<{ rec: LmPpv7Record; single: ArrayBuffer }> = [];
                                lmPpv7Codec.walk16(message, function (rec, start, end) {
                                    var single = buildSingleRecord16(event.data, start, end);
                                    if (rec.playerID) {
                                        if (altBufferedPeers[rec.playerID]) {
                                            altBufferedPeers[rec.playerID]!.quad = single;
                                        }
                                        walked.push({ rec: rec, single: single });
                                    }
                                });
                                if (walked.length > 1) {
                                    var rAlias16 = walked[0]!.rec.playerID & 0xFFFF;
                                    var dAlias = walked[walked.length - 1]!.rec.playerID;
                                    if (rAlias16 && dAlias && rAlias16 !== (dAlias & 0xFFFF)) {
                                        if (!altBufferedPeers[rAlias16] && altBufferedCount < 250) {
                                            altBufferedPeers[rAlias16] = {};
                                            altBufferedCount++;
                                        }
                                        if (altBufferedPeers[rAlias16]) {
                                            altBufferedPeers[rAlias16]!.deltaAlias = dAlias >>> 0;
                                        }
                                    }
                                    var cand = walked[walked.length - 1]!;
                                    if (cand.rec.playerID && masterPeers[cand.rec.playerID]) {
                                        emitSynthetic(cand.single);
                                        return;
                                    }
                                    /* Dual alias pair [rustPid, deltaPid] received before Delta 20/30: buffer Delta alias only
                                     * so app.teamPlayers never gets a ghost rustPid entry or corrupts a coinciding Delta peer. */
                                    if (cand.rec.playerID && pendingMasterExtrasCount < 64) {
                                        if (!pendingMasterExtras[cand.rec.playerID]) pendingMasterExtrasCount++;
                                        pendingMasterExtras[cand.rec.playerID] = cand.single;
                                    }
                                    return;
                                }
                            } else if (message.byteLength >= 3) {
                                var qp16 = message.getUint16(1, true);
                                if (qp16 && altBufferedPeers[qp16]) {
                                    altBufferedPeers[qp16]!.quad = event.data.slice(0);
                                }
                            }
                        }
                        break;
                    case 41:
                    case 42:
                        if (isAltSock && masterOpen) return;
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        break;
                    case 45:
                        if (message.byteLength < 14) return;
                        var waveType = message.getUint8(5);
                        if (!isLmWaveType(waveType)) return;
                        if (isAltSock) {
                            if (message.byteLength !== 14) return;
                            var dispPid = 0;
                            if (masterOpen) {
                                var wPid = message.getUint16(1, true);
                                var aliasEntry = altBufferedPeers[wPid];
                                dispPid = aliasEntry && aliasEntry.deltaAlias && masterPeers[aliasEntry.deltaAlias] ? (aliasEntry.deltaAlias >>> 0) : 0;
                            }
                            if (typeof self.settedOnmsg === 'function') {
                                self.settedOnmsg({ data: event.data, lmRoute: 'agile', lmAltColorPid: dispPid, lmAltExtrasOnly: !!masterOpen, lmWaveRoomSeq: roomSeq, lmWaveRelayGen: this._lmConnGen || relayGen } as LmWaveMessageEvent);
                            }
                            return;
                        }
                        if (!this._lmProtoReady && self._lmAltFullMode) return;
                        if (waveType >= 9) return;
                        if (typeof self.settedOnmsg === 'function') {
                            self.settedOnmsg({ data: event.data, lmRoute: 'primary', lmAltColorPid: 0, lmWaveRoomSeq: roomSeq, lmWaveRelayGen: this._lmConnGen || relayGen } as LmWaveMessageEvent);
                        }
                        return;
                    case 46:
                        if (!isAltSock) return;
                        if (!this._lmProtoReady && self._lmAltFullMode) return;
                        if (message.byteLength < 11) return;
                        if (typeof self.settedOnmsg === 'function') {
                            self.settedOnmsg({ data: event.data, lmRoute: 'agile', lmWaveRoomSeq: roomSeq, lmWaveRelayGen: this._lmConnGen || relayGen } as LmWaveMessageEvent);
                        }
                        return;
                    case 246:
                        if (isAltSock && message.byteLength >= 5) {
                            var pong = new Uint8Array(5);
                            pong[0] = 247;
                            pong[1] = message.getUint8(1);
                            pong[2] = message.getUint8(2);
                            pong[3] = message.getUint8(3);
                            pong[4] = message.getUint8(4);
                            try { this.send(pong.buffer); } catch (e) { }
                        }
                        return;
                    case 247:
                        if (isAltSock) clearPongTimer(this);
                        return;
                }
                if (typeof self.settedOnmsg === 'function') self.settedOnmsg(event);
            } catch (e) {
                //console.error('Opcode',opcode,message)
            }
        };

        Object.defineProperty(this, 'onmessage', {
            set: function (this: LmRelayWrapper, a: ((event: MessageEvent<ArrayBuffer>) => void) | null | undefined) {
                this.settedOnmsg = a;
            },
            get: function (this: LmRelayWrapper) {
                return this.settedOnmsg;
            }
        });

        this.sendWaveNow = function (this: LmRelayWrapper, data: ArrayBuffer): LmWaveSubmission | null {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return null;
            var view = new DataView(data);
            if (!isLmOutgoingWave(view)) return null;
            /* AG-01: ALL outgoing opcode 45 waves (4..11) travel exclusively on Agile */
            var alt = altUrl ? ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras') : null;
            if (!alt || !isCurrentReadyAlt(alt)) return null;
            if ((alt.bufferedAmount || 0) > 262144) return null;
            var outAlt = packetForSocket(data, alt);
            if (!outAlt) return null;
            try {
                alt.send(outAlt);
                return { route: 'agile', senderID: alt.playerID >>> 0, relayGen: alt._lmConnGen || relayGen, roomSeq: roomSeq };
            } catch (e) {
                if (alt.readyState < 2) {
                    try { alt.close(); } catch (eClose) { }
                }
                return null;
            }
        }.bind(this);

        this.sendExtPos30Now = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            return sendAltExtPos30(data);
        }.bind(this);

        this.sendSpfxNow = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            return sendAltSpfx(data);
        }.bind(this);

        this.send = function (this: LmRelayWrapper, data: ArrayBuffer): void {
            var message = new DataView(data);
            if (self._lmClosed || !message.byteLength) return;
            var opcode = message.getUint8(0);
            if (opcode === 45) {
                if (isLmOutgoingWave(message)) self.sendWaveNow!(data);
                return;
            }
            if (opcode === 46) {
                sendAltSpfx(data);
                return;
            }
            if (opcode === 30 && message.byteLength !== 17) {
                if (isValidExtendedPos30(message)) sendAltExtPos30(data);
                return;
            }
            if (opcode !== 43 && opcode !== 44 && !isLegacyPrimaryPacket(message)) return;
            switch (opcode) {
                case 0:
                case 5:
                    if (message.byteLength >= 3) {
                        altStateBufs[opcode] = message.buffer.slice(0);
                    }
                    break;
                case 13:
                case 14:
                    altStateBufs[opcode] = message.buffer.slice(0);
                    break;
                /* the life state: spawn 1, death 2 and join 3 share one entry, so a reopen tells the
                 * last of them (it cached the join only: a living player was told as joined, not alive) */
                case 1:
                case 2:
                    if (message.byteLength === 1) {
                        self.cached[3] = new DataView(message.buffer.slice(0));
                        stateSeq++;
                    }
                    break;
                case 3:
                case 10:
                case 11:
                case 12:
                case 15:
                case 16:
                case 17:
                case 18:
                case 20:
                    self.cached[opcode] = new DataView(message.buffer.slice(0));
                    stateSeq++;
                    break;
            }
            if (opcode === 9 || opcode === 13 || opcode === 14) {
                stateSeq++;
            }
            if (opcode === 9 || opcode === 11 || opcode === 15 || opcode === 16 || opcode === 17 || opcode === 18) {
                roomSeq++;
                altBufferedPeers = {};
                altBufferedCount = 0;
                pendingMasterExtras = {};
                pendingMasterExtrasCount = 0;
            }
            if (opcode === 9 || opcode === 11 || opcode === 15 || opcode === 16 || opcode === 17 || opcode === 18 || opcode === 43 || opcode === 44) {
                altRoomBufs[opcode] = message.buffer.slice(0);
            }
            if ((opcode === 43 || opcode === 44) && altIdx < 0 && altUrl && !_lmClosed) {
                ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras');
            }

            var head = self.sockets[0];
            var masterCanRoute = typeof head === 'object' && head !== null && head.isOpened() && !self._lmAltFullMode;
            var altFull = self._lmAltFullMode || !(typeof head === 'object' && head !== null && head.isOpened());
            socketsEach(function (entry, idx) {
                if (typeof entry === 'string') return;
                var s = entry;
                var isAltSock = altIdx >= 0 && idx === altIdx;
                if (!isAltSock && (opcode === 43 || opcode === 44)) return;
                if (!isAltSock && self._lmAltFullMode && !masterCanRoute) return;
                if (isAltSock && !altFull) {
                    if (opcode !== 9 && opcode !== 11 && opcode !== 15 && opcode !== 16 && opcode !== 17 && opcode !== 18 && opcode !== 43 && opcode !== 44 && !(opcode === 10 && altSpfxBuf !== null)) return;
                }
                if (s.readyState !== undefined && s.readyState !== 1) {
                    /* Drop transient positions and ephemeral chat while disconnected; only bound
                     * connecting-time handshake writes so outage loops cannot grow queues unbounded. */
                    if (s.readyState === 0 && (opcode === 0 || opcode === 5) && s.queue.length < 32) {
                        s.queue.push(message.buffer.slice(0));
                    }
                    return;
                }
                if (s.readyState !== undefined && s.queue.length >= 512) return;
                s.queue.push(message.buffer);
            });

            this.sendAll();
        }.bind(this);

        this.sendAll = function (this: LmRelayWrapper): void {
            if (_lmClosed) return;
            socketsEach(
                function (entry) {
                    if (typeof entry === 'string') return;
                    var s = entry;
                    if (s.readyState != 1) return;
                    for (; s.queue.length > 0; ) {
                        var data = s.queue.shift()!;
                        /* /delta7: LM's packet becomes Delta's (or state only), never sent as it is */
                        if (s._lmV7) {
                            s._lmV7.fromApp(data);
                            continue;
                        }
                        var isAltSend = altIdx >= 0 && s === self.sockets[altIdx];
                        if (!isAltSend && !isLegacyPrimaryPacket(new DataView(data))) continue;
                        var out = packetForSocket(data, s);
                        if (!out) continue;
                        if (isAltSend) {
                            var opOut = new DataView(out).getUint8(0);
                            if (opOut === 43 || opOut === 44) {
                                out = altExtraPacket(opOut, out);
                                markAltAliasSent(s, out);
                            }
                        }
                        try {
                            if (self.sockets[0] === s && (s.bufferedAmount || 0) > 262144) {
                                throw new Error('Relay socket backpressure stalled');
                            }
                            s.send(out);
                            if (altIdx >= 0 && s === self.sockets[altIdx]) {
                                var sentAltOp = new DataView(out).getUint8(0);
                                if ((sentAltOp === 9 || sentAltOp === 11 || sentAltOp === 15 || sentAltOp === 16 || sentAltOp === 17 || sentAltOp === 18) && hasRoomRegBuf()) {
                                    altRoomReadySeq = roomSeq;
                                }
                            }
                            if (self.sockets[0] === s && s._lmProtoReady && !self._lmAltFullMode) {
                                var sentView = new DataView(out);
                                var sentOp = sentView.getUint8(0);
                                if (sentOp === 45 || (sentOp === 100 && sentView.byteLength >= 10 && sentView.getUint32(6, true) === 0)) {
                                    armEchoTimer(s);
                                }
                                if ((s.bufferedAmount || 0) > 0) armDrainTimer(s);
                            }
                        } catch (e) {
                            var brokenIdx = self.sockets.indexOf(s);
                            if (brokenIdx === masterid && altUrl) {
                                triggerPrimaryFailover();
                            }
                            if (s.readyState < 2) {
                                try { s.close(); } catch (eClose) { }
                            }
                            break;
                        }
                    }
                }
            );
        }.bind(this);

        var display = function (p: number, m: DataView): string {
            for (var text = '', length = p; length < m.byteLength; length += 2) {
                var ch = m.getUint16(length, true);
                if (ch == 0) break;
                text += String.fromCharCode(ch);
            }
            //window.toastr && toastr.info(text)
            return text;
        };
        var socketInit = function (s: string | LmInnerSocket, i: number): void {
            var relayUrl = typeof s === 'string' ? s : s.url;
            var _lmRetryDelay = 0; /* per relay socket, survives reconnects */
            var isAlt = altIdx >= 0 && i === altIdx;
            var socketCloseListener = function (): void {
                if (_lmClosed) return;
                var useV7 = i === masterid && lmRelayV7Wanted();
                /* /delta7 gets no subprotocol: Delta's is its own transformed fingerprint, never imitated */
                var so = (self.sockets[i] = (useV7 ? new self.WebSocket(LM_RELAY_V7_URL) : new self.WebSocket(relayUrl, weirdoitem ? weirdoitem : undefined)) as unknown as LmInnerSocket);
                so._lmV7 = useV7 ? v7Transport(so) : null;
                so._lmOpened = false;
                so._lmProtoReady = false;
                so._lmAliasSentPid = 0;
                so._lmSpfxNickSent = false;
                so._lmConnGen = ++_lmRelaySockSeq;
                so._lmProtoTimer = null;
                so._lmEchoTimer = null;
                so._lmPongTimer = null;
                so._lmDrainTimer = null;
                so.master = !isAlt && ((self.sockets.length === 1) || (masterid == i)); //(s.indexOf('ogario.eu') > -1)
                so.playerID = 0;
                so.binaryType = 'arraybuffer';
                so.queue = [];
                so.onmessage = self.newOnmsg;
                so.isOpened = function (): boolean {
                    return so.readyState == so.OPEN;
                };
                so.imAliveTimer = null;
                so._lmRetryTimer = null;
                so.imAlive = function (): void {
                    if (so.imAliveTimer !== null) clearTimeout(so.imAliveTimer);
                    so.imAliveTimer = setTimeout(function () {
                        so.imAliveTimer = null;
                        if (_lmClosed || self.sockets[i] !== so || so.readyState !== 1) return;
                        try {
                            if (!isAlt && !so._lmV7 && altUrl && (so.bufferedAmount || 0) > 262144) {
                                throw new Error('Relay socket keepalive backpressure stalled');
                            }
                            so.send(1);
                            if (!isAlt && !so._lmV7 && altUrl && (so.bufferedAmount || 0) > 0) {
                                armDrainTimer(so);
                            }
                            if (isAlt) {
                                var p246 = new DataView(new ArrayBuffer(5));
                                p246.setUint8(0, 246);
                                p246.setUint32(1, (++altPingSeq) >>> 0, true);
                                clearPongTimer(so);
                                so.send(p246.buffer);
                                so._lmPongTimer = setTimeout(function () {
                                    so._lmPongTimer = null;
                                    if (_lmClosed || self.sockets[i] !== so || so.readyState !== 1) return;
                                    if (so.readyState < 2) {
                                        try { so.close(); } catch (eClose) { }
                                    }
                                }, 6000);
                            }
                            so.imAlive();
                        } catch (e) {
                            if (so.readyState < 2) {
                                try { so.close(); } catch (eClose) { }
                            }
                        }
                    }, 25 * 1000);
                };

                so.onopen = function (): void {
                    if (_lmClosed || self.sockets[i] !== so) return;
                    _lmRetryDelay = 0;
                    so._lmOpened = true;
                    /* /delta7: Delta's handshake first; the party data below only fills its state */
                    if (so._lmV7) so._lmV7.onOpen();
                    if (isAlt) {
                        if (self._lmAltFullMode) {
                            activateAltFull(so);
                        } else {
                            replayAltExtras(so);
                        }
                        self.sendAll();
                        if (!_lmClosed && self.sockets[i] === so && so.readyState === 1) so.imAlive();
                        return;
                    }
                    if (!so._lmV7 && altUrl) {
                        clearProtoTimer(so);
                    clearEchoTimer(so);
                    clearPongTimer(so);
                    clearDrainTimer(so);
                        so._lmProtoTimer = setTimeout(function () {
                            so._lmProtoTimer = null;
                            if (_lmClosed || self.sockets[i] !== so || so.readyState !== 1 || so._lmProtoReady) return;
                            triggerPrimaryFailover();
                            try { so.close(); } catch (e) { }
                        }, 8000);
                    }
                    if (self._lmAltFullMode) {
                        /* Primary reopened while Rust is active: prove readiness (opcode 0) before switching back */
                        replayMasterRecovery(so);
                        self.sendAll();
                        if (!so._lmV7 && !_lmClosed && self.sockets[i] === so && so.readyState === 1) so.imAlive();
                        return;
                    }
                    var appOpen = false;
                    if (so.master && typeof self.onopen === 'function') {
                        appOpen = true;
                        _lmAppOpenFired = true;
                        self.onopen();
                    }
                    /* one owner of the open-time state: an application that says so (_lmOpenOwner, Legend
                     * Mod's app-ppv7.js) sent all of it in that onopen; the replay sent most of it again */
                    if (!(appOpen && self._lmOpenOwner === true)) for (var opcode in self.cached) {
                        if (so._lmV7) {
                            if (self.sockets[i] === so) so._lmV7.fromApp(self.cached[opcode].buffer);
                            continue;
                        }
                        var op = Number(opcode);
                        if (op === 20) continue; /* metadata waits for opcode 0 ID assignment */
                        if (!isLegacyPrimaryPacket(new DataView(self.cached[opcode].buffer))) continue;
                        var out = packetForSocket(self.cached[opcode].buffer, so);
                        if (out && !_lmClosed && self.sockets[i] === so && so.readyState === 1) {
                            try { so.send(out); } catch (e) { break; }
                        }
                    }
                    self.sendAll();
                    /* /delta7 keeps alive with the server's 246 ping, not LM's text "1" */
                    if (!so._lmV7 && !_lmClosed && self.sockets[i] === so && so.readyState === 1) so.imAlive();
                };
                so.onclose = function (ev?: CloseEvent): void {
                    if (_lmClosed || self.sockets[i] !== so) return;
                    /* /delta7 closed before its registration: the session falls back to /ws */
                    if (so._lmV7 && so._lmV7.onClose(ev)) return;
                    //console.log('[Router]: disconnected', s);
                    clearProtoTimer(so);
                    clearEchoTimer(so);
                    clearPongTimer(so);
                    clearDrainTimer(so);
                    so._lmOpened = false;
                    so._lmProtoReady = false;
                    so._lmAliasSentPid = 0;
                    so._lmSpfxNickSent = false;
                    so.playerID = 0;
                    if (isAlt) {
                        altRoomReadySeq = -1;
                        altBufferedPeers = {};
                        altBufferedCount = 0;
                        if (altIdx >= 0 && typeof self.sockets[altIdx] === 'object' && self.sockets[altIdx]) {
                            (self.sockets[altIdx] as LmInnerSocket)._lmAliasSentPid = 0;
                        }
                    }
                    if (so.imAliveTimer !== null) clearTimeout(so.imAliveTimer);
                    so.imAliveTimer = null;
                    if (!isAlt && i === masterid && altUrl && !so._lmV7) {
                        triggerPrimaryFailover();
                    }
                    /* back off while the relay is down (5 s, 10 s, 20 s ... 60 s) instead of
                     * a failed connection every 5 s forever; reset after a successful open */
                    var _lmDelay = Math.min(60000, (_lmRetryDelay || 2500) * 2);
                    _lmRetryDelay = _lmDelay;
                    if (so._lmRetryTimer !== null) clearTimeout(so._lmRetryTimer);
                    so._lmRetryTimer = setTimeout(function () {
                        so._lmRetryTimer = null;
                        if (_lmClosed || self.sockets[i] !== so) return;
                        socketCloseListener();
                    }, _lmDelay);
                };
            };
            /* The /delta7 transport of the inner socket so: Delta's handshake (two zero bytes, the server's
             * 0 with our u16 connection id), one tab registration (1 -> the server's 1 with our u16 player
             * id), the room (9), our player (16, quadrant always -1), chat (25), waves (45), the pong (247)
             * and others' quadrants (42, read only), all in Delta's layouts (protocols/ppv7.js). The application keeps speaking LM's /ws
             * packets: fromApp keeps what they say and sends Delta's form, onData gives it LM's form of
             * Delta's. Never: server-sent code (248/252), the freeze (253), the local IP (133), the mod
             * detector (134), WebRTC. Every handler and timer checks that so is still this relay's
             * socket (live), so a replaced socket writes nothing. */
            function v7Transport(so: LmInnerSocket): LmRelayV7 {
                var C = lmPpv7Codec;
                var sent: LmRelayV7Sent = {};
                var peers: Record<number, number> = {}, peerCount = 0;
                var st: LmRelayV7 = {
                    conn: -1, tab: Math.floor(Math.random() * 2147483647) + 1, pid: 0,
                    nick: '', skin: '', cColor: null, pColor: null, x: null, y: null, mass: 0, alive: false,
                    room: ['', '', '', 'FFA', ''], token16: false, roomSent: '',
                    timer: null, roomTimer: null, openedAt: 0, firstOp: -1,
                    stop: stop, onOpen: onOpen, onClose: onClose, onData: onData, fromApp: fromApp, sendWave: sendWave
                };
                /* no handshake and registration within 8 s: fall back */
                st.timer = setTimeout(function () {
                    st.timer = null;
                    if (live() && !st.pid) fallback('timeout');
                }, 8000);
                return st;

                function live(): boolean {
                    return !_lmClosed && self.sockets[i] === so && so._lmV7 === st;
                }
                function stop(): void {
                    if (st.timer !== null) clearTimeout(st.timer);
                    if (st.roomTimer !== null) clearTimeout(st.roomTimer);
                    st.timer = st.roomTimer = null;
                }
                function out(buf: ArrayBuffer): void {
                    if (!live() || so.readyState !== 1) return;
                    try {
                        so.send(buf);
                    } catch (e) {
                        if (so.readyState < 2) {
                            try { so.close(); } catch (eClose) { }
                        }
                    }
                }
                /* a packet in LM's /ws form to the application (its relay onmessage) */
                function deliver(buf: ArrayBuffer): void {
                    if (!live() || typeof self.settedOnmsg !== 'function') return;
                    try {
                        self.settedOnmsg({ data: buf } as MessageEvent<ArrayBuffer>);
                    } catch (e) { }
                }
                /* why it fell back, for the console line: the close (code, reason, wasClean), the stage
                 * reached, how long the socket was open and the first server opcode */
                function diag(ev?: CloseEvent): string {
                    var parts: string[] = [];
                    if (ev && typeof ev.code === 'number') {
                        parts.push('code ' + ev.code + (ev.reason ? ', reason "' + String(ev.reason).slice(0, 120) + '"' : ', no reason') + ', wasClean ' + !!ev.wasClean);
                    }
                    parts.push(st.pid ? 'after op 1 (player id ' + st.pid + ')' : st.conn >= 0 ? 'after op 0 (connection id ' + st.conn + ')' :
                        st.firstOp < 0 ? 'before any server message' : 'before op 0');
                    parts.push(st.openedAt ? 'open ' + Math.max(0, Date.now() - st.openedAt) + ' ms' : 'never opened');
                    parts.push(st.firstOp < 0 ? 'no server opcode' : 'first server opcode ' + st.firstOp);
                    return ' (' + parts.join('; ') + ')';
                }
                /* the session goes to /ws: one console line and one toast, then this socket's place gets a
                 * /ws socket at once (lmRelayV7Wanted is false from now on) */
                function fallback(reason: LmRelayV7Reason, ev?: CloseEvent): void {
                    if (!live()) return;
                    var w = window as LmStandbyWindow;
                    if (!w._lmRelayV7Off) {
                        w._lmRelayV7Off = reason;
                        console.log('[Relay] /delta7 fallback to /ws: ' + LM_RELAY_V7_REASONS[reason] + diag(ev));
                        try {
                            if (typeof toastr !== 'undefined' && toastr && typeof lmT === 'function') {
                                var why = reason === 'captcha' ? lmT('game1.relay.v7Reason.captcha') : reason === 'disconnect' ? lmT('game1.relay.v7Reason.disconnect') :
                                    reason === 'timeout' ? lmT('game1.relay.v7Reason.timeout') : lmT('game1.relay.v7Reason.closed');
                                toastr.warning(lmT('game1.relay.v7Fallback', { reason: why }));
                            }
                        } catch (e) { }
                    }
                    stop();
                    so.onopen = so.onmessage = so.onclose = so.onerror = null;
                    so.queue.length = 0;
                    so.playerID = 0;
                    if (so.readyState < 2) {
                        try { so.close(); } catch (e) { }
                    }
                    socketCloseListener();
                }
                function onOpen(): void {
                    st.openedAt = Date.now() || 1;
                    out(C.v7Handshake());
                }
                /* true: handled (the fallback); else the usual reconnect, again to /delta7 */
                function onClose(ev?: CloseEvent): boolean {
                    if (!st.pid) {
                        fallback('closed', ev);
                        return true;
                    }
                    stop();
                    return false;
                }
                function peer(pid: number, conn: number): void {
                    if (!(pid in peers)) {
                        if (peerCount >= 256) {
                            peers = {};
                            peerCount = 0;
                        }
                        peerCount++;
                    }
                    peers[pid] = conn;
                }
                /* LM's chat line (opcode 100): [100][type][u32 sender][u32 target][UTF-16 "nick: text"] */
                function lmChat(type: number, sender: number, target: number, line: string): ArrayBuffer {
                    var v = new DataView(new ArrayBuffer(10 + 2 * line.length));
                    v.setUint8(0, 100);
                    v.setUint8(1, type);
                    v.setUint32(2, sender >>> 0, true);
                    v.setUint32(6, target >>> 0, true);
                    for (var k = 0; k < line.length; k++) v.setUint16(10 + 2 * k, line.charCodeAt(k), true);
                    return v.buffer;
                }
                /* our 16 record: what changed since the last one (all of it after the registration) */
                function players(full: boolean): void {
                    if (!st.pid || st.conn < 0 || !live()) return;
                    /* quadrant: always -1 (unknown), as Delta when it cannot tell. Delta's quadrant is its own
                     * orientation vote (4 slots); LM computes none of that kind and never votes in it */
                    var q = -1;
                    var rec: LmV7Out = { playerID: st.pid, clientID: st.conn };
                    if (full || sent.nick !== st.nick) rec.nick = sent.nick = st.nick;
                    if (full || sent.skin !== st.skin) rec.customSkin = sent.skin = st.skin;
                    if (st.cColor !== null && (full || sent.cColor !== st.cColor)) rec.customColor = sent.cColor = st.cColor;
                    if (st.pColor !== null && (full || sent.pColor !== st.pColor)) rec.pColor = sent.pColor = st.pColor;
                    if (st.x !== null && st.y !== null && (full || sent.x !== st.x || sent.y !== st.y || sent.mass !== st.mass)) {
                        rec.x = sent.x = st.x;
                        rec.y = sent.y = st.y;
                        rec.mass = sent.mass = st.mass;
                    }
                    if (full || sent.alive !== st.alive) rec.alive = sent.alive = st.alive;
                    if (full || sent.quad !== q) rec.quadrant = sent.quad = q;
                    var b = C.v7Players(rec);
                    if (b) out(b);
                }
                /* the room once the connection is established, at most once per turn (LM sends its parts
                 * one by one: 11, 15, 16, then 9) and only when it changed, unless forced */
                function sendRoom(force: boolean): void {
                    if (!live() || st.conn < 0) return;
                    var r = st.room, key = r.join('\n');
                    if (!force && key === st.roomSent) return;
                    st.roomSent = key;
                    out(C.v7Room(r[0], r[1], r[2], r[3], r[4]));
                }
                function queueRoom(): void {
                    if (st.roomTimer !== null) return;
                    st.roomTimer = setTimeout(function () {
                        st.roomTimer = null;
                        sendRoom(false);
                    }, 0);
                }
                /* UTF-16 units from byte at to the end (strToBuff, no end mark), at most 1024 */
                function units(v: DataView, at: number): string {
                    var s = '';
                    for (var o = at; o + 1 < v.byteLength && s.length < 1024; o += 2) s += String.fromCharCode(v.getUint16(o, true));
                    return s;
                }
                function color(s: string): number | null {
                    return /^#[0-9a-fA-F]{6}$/.test(s) ? parseInt(s.slice(1), 16) : null;
                }
                function fromApp(data: ArrayBuffer): void {
                    if (!live() || !data || !data.byteLength) return;
                    try {
                        var v = new DataView(data), op = v.getUint8(0);
                        switch (op) {
                            case 1: /* spawn */
                            case 2: /* death */
                                st.alive = op === 1;
                                players(false);
                                return;
                            case 10: st.nick = units(v, 1); players(false); return;
                            case 12: st.skin = units(v, 1); players(false); return;
                            case 13: st.cColor = color(units(v, 1)); players(false); return;
                            case 14: st.pColor = color(units(v, 1)); players(false); return;
                            case 11: st.room[1] = units(v, 1).substring(0, 255); queueRoom(); return;
                            case 15: st.room[4] = units(v, 1).substring(0, 255); queueRoom(); return;
                            case 16: /* the server token as Delta's token (base64 where Delta's is) */
                                st.room[0] = units(v, 1).substring(0, 255);
                                st.token16 = true;
                                queueRoom();
                                return;
                            case 17: st.room[2] = units(v, 1).substring(0, 255); queueRoom(); return;
                            case 18: st.room[3] = units(v, 1).substring(0, 255); queueRoom(); return;
                            case 9: { /* LM's room: 5 x (u8 length, UTF-16): token, tag, region, raw mode, party */
                                var f: string[] = [], o = 1;
                                for (var n = 0; n < 5; n++) {
                                    if (o >= v.byteLength) return;
                                    var len = v.getUint8(o++), s = '';
                                    if (o + len * 2 > v.byteLength) return;
                                    for (var k = 0; k < len; k++, o += 2) s += String.fromCharCode(v.getUint16(o, true));
                                    f.push(s);
                                }
                                if (!st.token16) st.room[0] = f[0]!;
                                st.room[1] = f[1]!;
                                if (f[2]) st.room[2] = f[2];
                                st.room[3] = C.modeLabel(f[3]!);
                                st.room[4] = f[4]!;
                                queueRoom();
                                return;
                            }
                            case 20: {
                                var d = C.read20(v);
                                if (!d) return;
                                st.nick = d.nick;
                                st.skin = d.skinURL;
                                st.cColor = color(d.customColor);
                                st.pColor = color(d.defaultColor);
                                players(false);
                                return;
                            }
                            case 30: /* only plain 17-byte positions belong to /delta7; 0x4C multibox goes only via Agile */
                                if (v.byteLength !== 17) return;
                                st.x = v.getInt32(5, true);
                                st.y = v.getInt32(9, true);
                                st.mass = v.getUint32(13, true);
                                players(false);
                                return;
                            case 100: {
                                if (v.byteLength < 10) return;
                                var type = v.getUint8(1), target = v.getUint32(6, true), line = units(v, 10);
                                if (target !== 0) {
                                    lmRelayV7Once('target', 'has no targeted chat: the line was not sent');
                                    return;
                                }
                                if (type !== 101) {
                                    /* LM's team commands (102) have no /delta7 form: shown here only */
                                    lmRelayV7Once('cmd', 'has no Legend Mod team commands: shown here only');
                                    deliver(lmChat(type, so.playerID, 0, line));
                                    return;
                                }
                                if (!st.pid || st.conn < 0) return;
                                /* Delta shows no line whose nick is empty or over 15 characters */
                                var sep = line.indexOf(': ');
                                var nick = Array.from(sep >= 0 ? line.slice(0, sep) : '').slice(0, 15).join('') || 'Unnamed';
                                out(C.v7Chat(1, st.conn, st.pid, 0, nick, sep >= 0 ? line.slice(sep + 2) : line));
                                return;
                            }
                            case 45:
                                sendWave(data);
                                return;
                        }
                        /* 0 and 5 (LM's handshake), 3 (join), 41 and 42 (LM's sector request and answer, not
                         * Delta's orientation vote): no /delta7 form */
                    } catch (e) { }
                }
                function sendWave(_data: ArrayBuffer): boolean {
                    return false;
                }
                function onData(buf: ArrayBuffer): void {
                    if (!live()) return;
                    try {
                        var v = new DataView(buf), op = v.getUint8(0);
                        if (st.firstOp < 0) st.firstOp = op;
                        switch (op) {
                            case 0: /* established: our connection id */
                                if (v.byteLength < 3 || st.conn >= 0) return;
                                st.conn = v.getUint16(1, true);
                                console.log('[Relay] /delta7 connected id=' + st.conn);
                                out(C.v7RegisterTab(st.tab));
                                sendRoom(true);
                                return;
                            case 1: { /* a tab registered: our player id */
                                if (v.byteLength < 7) return;
                                var cb = v.getUint32(1, true), pid = v.getUint16(5, true);
                                if (cb !== st.tab || st.pid || !pid) {
                                    if (pid && pid !== st.pid) out(C.v7RemoveTab(pid));
                                    return;
                                }
                                st.pid = pid;
                                so.playerID = pid;
                                if (st.timer !== null) clearTimeout(st.timer);
                                st.timer = null;
                                var id = new DataView(new ArrayBuffer(5));
                                id.setUint8(0, 0);
                                id.setUint32(1, pid, true);
                                deliver(id.buffer);
                                players(true);
                                /* the application answers LM's 1 with its player data (20) */
                                deliver(new Uint8Array([1]).buffer);
                                return;
                            }
                            case 12:
                                deliver(buf);
                                return;
                            case 16: {
                                var kept = C.v7Without16(v, st.pid, function (rec) {
                                    if (rec.clientID !== undefined) peer(rec.playerID, rec.clientID);
                                });
                                if (kept) deliver(kept === v ? buf : kept.buffer as ArrayBuffer);
                                return;
                            }
                            case 25: {
                                var c = C.v7ReadChat(v);
                                if (c) deliver(lmChat(c.type === 2 ? 102 : 101, c.playerID, c.targetID, c.nick + ': ' + c.text));
                                return;
                            }
                            /* 41 (someone asks for our quadrant): not answered, LM has no Delta quadrant */
                            case 42: { /* a connection's quadrant: to its players as a 16 quadrant record (read16
                                        * takes flag 8 as the teammate's orientation, lbgpi) */
                                if (v.byteLength < 6) return;
                                var from = v.getUint16(1, true), quad = v.getUint8(5);
                                if (quad > 3) return;
                                for (var key in peers) {
                                    if (peers[key] !== from) continue;
                                    var b = C.v7Players({ playerID: +key, clientID: 0, quadrant: quad });
                                    if (b) deliver(b);
                                }
                                return;
                            }
                            case 45: { /* our echo carries our player id twice, as LM's own waves do (lmWaveSeen); receive-only legacy 4..8 */
                                if (v.byteLength < 14 || v.getUint8(5) < 4 || v.getUint8(5) >= 9) return;
                                var w = buf.slice(0);
                                var wv = new DataView(w);
                                if (st.pid && wv.getUint16(1, true) === st.conn && wv.getUint16(3, true) === st.pid) wv.setUint16(1, st.pid, true);
                                if (typeof self.settedOnmsg === 'function' && live()) {
                                    try { self.settedOnmsg({ data: w, lmRoute: 'primary', lmAltColorPid: 0, lmWaveRoomSeq: roomSeq, lmWaveRelayGen: so._lmConnGen || relayGen } as LmWaveMessageEvent); } catch (e) { }
                                }
                                return;
                            }
                            case 246:
                                if (v.byteLength >= 5) out(C.v7Pong(v.getUint32(1, true)));
                                return;
                            case 15:
                                fallback('captcha');
                                return;
                            case 254:
                                fallback('disconnect');
                                return;
                            case 248:
                            case 252:
                                lmRelayV7Once('code', 'ignored server-sent code (opcode ' + op + ')');
                                return;
                            case 253:
                                lmRelayV7Once('freeze', 'ignored the freeze opcode 253');
                                return;
                        }
                        /* 249 (smap), 251 (region), 255 and anything else: nothing to do */
                    } catch (e) { }
                }
            }
            socketCloseListener();
        };

        var query = '';
        try {
            var r = '0';
            var m = '0';
            if (document.body.innerText.indexOf('cdn.ogario.ovh/v4/beta/ogario.v4.js') > -1) {
                m = '1';
            } else if (document.body.innerText.indexOf('legendmod.ml') > -1) {
                m = '2';
            } else if (document.body.innerText.indexOf('deltav4.glitch.me') > -1) {
                m = '3';
            } else if (document.body.innerHTML.indexOf('index.js') > -1) {
                m = '4';
            }
            var s = !!(window as LmStandbyWindow).scver ? '1' : '0';
            query = '?' + r + m + s;
        } catch (e) {}

        //this.sockets.push(this.url)
        var masterid = this.sockets.push(('wss://snez.dev:8080/ws' + query).replace('snez.dev:8080', 'chat.delt.io'));
        //this.sockets.push('')
        //this.sockets.push("wss://map-srv.fly.dev/ws"+query);

        (window as LmStandbyWindow).ogarioWS = this;
        /* Restore the native constructor only if this wrapper still owns the global.
         * application remembers this constructor for later team relay replacements. */
        if (window.WebSocket === (ws as unknown as typeof WebSocket)) window.WebSocket = this.WebSocket;
        /* runtime-globals.js's bot guard wraps this hook: it forwards to the native constructor from now on
         * (else every later socket, Expanding Land's too, got the fingerprint subprotocol and failed) */
        else {
            var guard = window.WebSocket as unknown as LmRelayWsGuard;
            if (guard && typeof guard._lmBotGuardRestore === 'function') guard._lmBotGuardRestore(ws, this.WebSocket);
        }
        masterid--;
        socketsEach(socketInit);

        return this;
    };

    if (!((window.WebSocket as unknown as LmRelayWsCtor).prototype.WebSocket) || !(window as LmStandbyWindow).wsinjected) {
        (window as LmStandbyWindow).wsinjected = true;
        (ws as unknown as LmRelayWsCtor).prototype.WebSocket = WebSocket;
        /* keep WebSocket.OPEN etc. working while the wrapper is installed */
        (ws as unknown as LmRelayWsCtor).CONNECTING = 0;
        (ws as unknown as LmRelayWsCtor).OPEN = 1;
        (ws as unknown as LmRelayWsCtor).CLOSING = 2;
        (ws as unknown as LmRelayWsCtor).CLOSED = 3;
        window.WebSocket = ws as unknown as typeof WebSocket;

        /* (dead Universal Analytics tag UA-145106226-2 removed: UA shut down 2023-07-01) */
    }

}

interface LmStandbyGlBuffer extends WebGLBuffer {
    itemSize?: number;
    numItems?: number;
}
interface LmStandbyGlProgram extends WebGLProgram {
    vertexPosAttrib?: number;
    offsetUniform?: WebGLUniformLocation | null;
    vertexPosArray?: number;
}
interface LmStandbyOffscreenCanvas {
    width: number;
    height: number;
    getContext(contextId: string): WebGLRenderingContext | null;
}
interface LmInnerSocket {
    url: string;
    master: boolean;
    playerID: number;
    binaryType: BinaryType;
    queue: ArrayBuffer[];
    readyState: number;
    OPEN: number;
    onopen: (() => void) | null;
    onmessage: ((event: MessageEvent<ArrayBuffer>) => void) | null;
    onclose: ((ev?: CloseEvent) => void) | null;
    onerror: (() => void) | null;
    isOpened(): boolean;
    imAliveTimer: ReturnType<typeof setTimeout> | null;
    _lmRetryTimer: ReturnType<typeof setTimeout> | null;
    _lmProtoTimer?: ReturnType<typeof setTimeout> | null;
    _lmEchoTimer?: ReturnType<typeof setTimeout> | null;
    _lmPongTimer?: ReturnType<typeof setTimeout> | null;
    _lmDrainTimer?: ReturnType<typeof setTimeout> | null;
    _lmOpened?: boolean;
    _lmProtoReady?: boolean;
    _lmAliasSentPid?: number;
    _lmSpfxNickSent?: boolean;
    _lmConnGen?: number;
    bufferedAmount?: number;
    imAlive(): void;
    send(data: ArrayBuffer | number): void;
    close(): void;
    /* the /delta7 transport (relayDeltaV7), null on /ws */
    _lmV7?: LmRelayV7 | null;
}
type LmRelayV7Reason = 'captcha' | 'disconnect' | 'timeout' | 'closed';
/* one /delta7 socket's state (v7Transport): ids, what LM's packets said, the room */
interface LmRelayV7 {
    conn: number;
    tab: number;
    pid: number;
    nick: string;
    skin: string;
    cColor: number | null;
    pColor: number | null;
    x: number | null;
    y: number | null;
    mass: number;
    alive: boolean;
    /* server token, clan tag, region, mode label, party token */
    room: [string, string, string, string, string];
    token16: boolean;
    roomSent: string;
    timer: ReturnType<typeof setTimeout> | null;
    roomTimer: ReturnType<typeof setTimeout> | null;
    /* for the fallback's console line: Date.now() at the open (0: never opened), the first server opcode (-1: none) */
    openedAt: number;
    firstOp: number;
    stop(): void;
    onOpen(): void;
    onClose(ev?: CloseEvent): boolean;
    onData(buf: ArrayBuffer): void;
    fromApp(data: ArrayBuffer): void;
    sendWave(data: ArrayBuffer): boolean;
}
interface LmWaveMessageEvent extends MessageEvent<ArrayBuffer> {
    lmRoute?: LmWaveRouteName;
    lmAltColorPid?: number;
    lmAltExtrasOnly?: boolean;
    lmWaveRoomSeq?: number;
    lmWaveRelayGen?: number;
    lmExtPosOnly?: boolean;
}
/* the values of our last 16 record */
interface LmRelayV7Sent {
    nick?: string;
    skin?: string;
    cColor?: number;
    pColor?: number;
    x?: number;
    y?: number;
    mass?: number;
    alive?: boolean;
    quad?: number;
}
interface LmRelayWsCtor {
    new (url: string, protocol?: string | string[]): WebSocket;
    CONNECTING: number;
    OPEN: number;
    CLOSING: number;
    CLOSED: number;
    prototype: { WebSocket?: typeof WebSocket };
}
/* runtime-globals.js's external bot relay guard (window.WebSocket after it loads) */
interface LmRelayWsGuard {
    _lmBotGuardRestore?: (from: unknown, to: unknown) => boolean;
}
interface LmRelayWrapper {
    isFake: boolean;
    WebSocket: typeof WebSocket;
    url: string;
    readyState: number;
    OPEN: number;
    sockets: (string | LmInnerSocket)[];
    cached: Record<number, DataView>;
    _lmClosed: boolean;
    _lmAltFullMode?: boolean;
    /* set by the application: its onopen sends all of the open-time state, no cache replay after it */
    _lmOpenOwner?: boolean;
    settedOnmsg?: ((event: MessageEvent<ArrayBuffer>) => void) | null | undefined;
    onmessage?: ((event: MessageEvent<ArrayBuffer>) => void) | null | undefined;
    onopen?: (() => void) | null;
    close(): void;
    newOnmsg(this: LmInnerSocket, event: MessageEvent<ArrayBuffer>): void;
    send(data: ArrayBuffer): void;
    sendWaveNow(data: ArrayBuffer): LmWaveSubmission | null;
    sendExtPos30Now(data: ArrayBuffer): boolean;
    sendSpfxNow(data: ArrayBuffer): boolean;
    sendAll(): void;
}
interface LmStandbyWindow extends Window {
    recovery?: boolean;
    ogarioWS?: LmRelayWrapper | null;
    wsinjected?: boolean;
    /* why this page's /delta7 relay fell back to /ws (lmRelayV7Wanted is false then) */
    _lmRelayV7Off?: LmRelayV7Reason;
    /* optional override URL for the agile alternative relay socket */
    _lmAltRelayUrl?: string;
}
declare var FingerprintJS: {
    sources: Record<string, () => unknown>;
    load(options: Record<string, never>): Promise<{ get(): Promise<{ visitorId?: string }> }>;
};
