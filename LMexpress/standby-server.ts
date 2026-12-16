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
        ctx!.enableVertexAttribArray(j.vertexPosAttrib);
        ctx!.vertexAttribPointer(j.vertexPosAttrib, _buffer.itemSize, ctx!.FLOAT, !1, 0, 0);
        ctx!.uniform2f(j.offsetUniform, 1, 1);
        ctx!.drawArrays(ctx!.TRIANGLE_STRIP, 0, _buffer.numItems);
        var n = new Uint8Array(width * height * 4);
        ctx!.readPixels(0, 0, width, height, ctx!.RGBA, ctx!.UNSIGNED_BYTE, n);
        return n;
    } catch (e) {}

    return new Uint8Array(0);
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
    /* the id is the subprotocol of the relay and other non-official sockets: a stored value that is not a
     * subprotocol token (damaged or hand edited) made each of their constructors throw at every boot, so it
     * is computed again and stored over */
    if (stored && /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(stored)) {
        weirdoitem = stored;
    } else if (typeof FingerprintJS !== 'undefined') {
        var fpLib = FingerprintJS;
        lmStandbyAfterBoot(function () {
            Object.assign(fpLib.sources, {
                hash1: function () {
                    try {
                        return webgl();
                    } catch (e) {}
                    return false;
                }
            });
            fpLib.load({})
                .then(function (fp) {
                    return fp.get();
                })
                .then(function (r) {
                    if (r.visitorId) {
                        weirdoitem = r.visitorId;
                        try { localStorage['fnp2'] = r.visitorId; } catch (e) { }
                    }
                });
        });
    }
})();
/* #256 startup: the id is computed (a few hundred ms of canvas, WebGL and audio work on the main thread, the
 * first visit or blocked storage only) once the boot screen is gone (its user timing mark lm:boot-screen-hidden),
 * not while the engine, renderer and menu are built. It already ended after that on a first visit (offline
 * measurement: id at about 3.8 s, Play at about 2.4 s), so the team relay opened at boot never waited for it and
 * its sockets take it when it is there, as before. A page whose boot screen never hides runs it 10 s after its
 * load event; a browser without PerformanceObserver or load events (and a page already loaded) runs it at once.
 * run is called once */
function lmStandbyAfterBoot(run: () => void): void {
    var done = false, po: PerformanceObserver | null = null;
    var go = function (): void {
        if (done) return;
        done = true;
        if (po) { try { po.disconnect(); } catch (e) { } po = null; }
        run();
    };
    try {
        if (typeof PerformanceObserver !== 'function' || typeof window.addEventListener !== 'function' ||
            document.readyState === 'complete' || performance.getEntriesByName('lm:boot-screen-hidden').length) { go(); return; }
        po = new PerformanceObserver(function (list) {
            if (list.getEntriesByName('lm:boot-screen-hidden').length) go();
        });
        po.observe({ type: 'mark' });
        window.addEventListener('load', function () { setTimeout(go, 10000); }, { once: true });
    } catch (e) { go(); }
}

var LM_RELAY_PRIMARY_DEFAULT = 'wss://chat.delt.io/ws';
var LM_RELAY_ALT_DEFAULT = 'wss://api.legendmod.ml/team-ws';
var _lmRelayWrapperSeq = 0;
var _lmRelaySockSeq = 0;
/* #230 DR-01: the last relay socket closes of this page (getRelayCloseLog), at most 20: who closed it (Legend Mod's
 * own check, by), the browser's close code, how long it was open and ready, the retry delay and how long the role
 * took to be ready again. Only numbers and fixed words: no reason text, address, id or chat; never sent anywhere */
var _lmRelayCloseLog: LmRelayCloseRecord[] = [];
function isLmTeamRelayUrl(raw: unknown): boolean {
    var s = String(raw || '').toLowerCase();
    return s.indexOf('ogario') >= 0 ||
        s === LM_RELAY_PRIMARY_DEFAULT ||
        s.indexOf(LM_RELAY_PRIMARY_DEFAULT + '?') === 0 ||
        s.indexOf(LM_RELAY_PRIMARY_DEFAULT + '/') === 0;
}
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

        if (!isLmTeamRelayUrl(url)) {
            return new this.WebSocket(url, protocol) as unknown as LmRelayWrapper;
        }

        this.url = url;
        this.readyState = this.OPEN = 1;
        this.sockets = [];
        this.cached = {};

        var socketsEach = function (this: LmRelayWrapper, fn: (sock: string | LmInnerSocket, idx: number) => void): void {
            for (var i = 0; this.sockets.length > i; i++) fn(this.sockets[i], i);
        }.bind(this);
        var _lmClosed = false;
        /* A native constructor can fail before there is a socket to own onclose. */
        var constructorRetries = new Map<number, ReturnType<typeof setTimeout>>();
        this._lmClosed = false;
        var relayGen = ++_lmRelayWrapperSeq;
        var maxInnerGen = relayGen;
        var altUrl = lmRelayAltUrl();
        var altIdx = -1;
        var altRoomBufs: Record<number, ArrayBuffer> = {};
        var altStateBufs: Record<number, ArrayBuffer> = {};
        var altSpfxBuf: ArrayBuffer | null = null;
        var altSpfxDirty = false;
        var altSpfxTimer: ReturnType<typeof setTimeout> | null = null;
        var altSpfxRetries = 0;
        var lmTabId = ((Math.random() * 0xFFFF) | 0) || 1;
        var altPingSeq = 0;
        /* #225 3E: the clock of the keepalive's round trip (a page without performance: Date.now, the same at both ends) */
        var relayNow = function (): number { return typeof performance !== 'undefined' && performance ? performance.now() : Date.now(); };
        var masterPeers: Record<number, true> = {};
        var altPeers: Record<number, true> = {};
        /* an Agile teammate seen while Delta carries the team. #228 Option 2 (owner 2026-12-13): one with no Delta
         * alias (noAlias: its 16 has none; posSeen: its positions, a room snapshot holds one before its 16) is on
         * Agile only and is shown by its Agile id (agileOnly); one with an alias is heard over Delta and stays hidden */
        /* the positions kept (#255 R25, R26): pos / pos2 a version 1 / 2 block as it came (its 17 bytes are its own send's,
         * never another's), plain the last plain record (17 bytes; pos too for an older peer without blocks), each with when
         * it came (posAt, pos2At, plainAt): a replay gives what is under 3 s old, the team list's bound, and the newest
         * record last */
        var altBufferedPeers: Record<number, { meta?: ArrayBuffer; pos?: ArrayBuffer; pos2?: ArrayBuffer; plain?: ArrayBuffer; posAt?: number; pos2At?: number; plainAt?: number; quad?: ArrayBuffer; deltaAlias?: number; noAlias?: boolean; posSeen?: number; agileOnly?: boolean }> = {};
        /* a peer's kept positions, as a replay gives them (oldest send first: the blocks, then the plain record), only those
         * under 3 s old (#255 R26: a replay renewed a teammate's place and mass long after his positions stopped) */
        function emitPeerPositions(e: { pos?: ArrayBuffer; pos2?: ArrayBuffer; plain?: ArrayBuffer; posAt?: number; pos2At?: number; plainAt?: number }): void {
            var now = Date.now();
            var fresh = function (at: number | undefined): boolean { return typeof at === 'number' && now >= at && now - at < 3000; };
            if (e.pos && fresh(e.posAt)) emitSynthetic(e.pos);
            if (e.pos2 && fresh(e.pos2At)) emitSynthetic(e.pos2);
            if (e.plain && fresh(e.plainAt)) emitSynthetic(e.plain);
        }
        var altBufferedCount = 0;
        /* the version of self.cached[20]; the extras mode mirrors each version once to Agile (mirrorAltMeta) */
        var metaSeq = 0;
        var roomSeq = 0;
        /* changes only when the room itself changes (server token, clan tag or party token, as the
         * relay keys it: voiceRoomKeyChanged); getRelayState().roomRev, read by the minimap drawings */
        var roomRev = 0;
        var altRoomReadySeq = -1;
        var pendingMasterExtras: Record<number, ArrayBuffer> = {};
        var pendingMasterExtrasCount = 0;
        var _lmAltToastShown = false;
        var _lmAppOpenFired = false;
        var stateSeq = 0;
        var masterSentSeq = -1;
        /* #230 (owner 2026-12-13): one send of the application goes to Agile only, never to Delta's socket (sendAgileOnly) */
        var agileOnlySend = false;
        /* #230: primary attempts in a row that closed before their ID (refused, or never opened); from 5 on the
         * primary retries every 5 min until a connection gets its ID (Agile carries the team meanwhile) */
        var primaryRefusedRun = 0;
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
        function clearAltSpfxTimer(): void {
            if (altSpfxTimer === null) return;
            clearTimeout(altSpfxTimer);
            altSpfxTimer = null;
        }
        function emitSpfxReset(gen?: number): void {
            if (_lmClosed || self._lmClosed || typeof self.settedOnmsg !== 'function') return;
            var resetBuf = new ArrayBuffer(11);
            var rv = new DataView(resetBuf);
            rv.setUint8(0, 46);
            try {
                self.settedOnmsg({
                    data: resetBuf,
                    lmRoute: 'agile',
                    lmSpfxReset: true,
                    lmWaveRoomSeq: roomSeq,
                    lmWaveRelayGen: gen || relayGen
                } as LmWaveMessageEvent);
            } catch (e) { }
        }
        function emitSpfxDemote(gen?: number): void {
            if (_lmClosed || self._lmClosed || typeof self.settedOnmsg !== 'function') return;
            var demoteBuf = new ArrayBuffer(11);
            var rv = new DataView(demoteBuf);
            rv.setUint8(0, 46);
            try {
                self.settedOnmsg({
                    data: demoteBuf,
                    lmRoute: 'agile',
                    lmSpfxDemote: true,
                    lmWaveRoomSeq: roomSeq,
                    lmWaveRelayGen: gen || relayGen
                } as LmWaveMessageEvent);
            } catch (e) { }
        }
        /* #230 DR-01: Legend Mod closes a relay socket itself; its close record names the check */
        function closeByLm(so: LmInnerSocket, by: LmRelayCloseBy): void {
            if (so.readyState >= 2) return;
            so._lmCloseBy = by;
            try { so.close(); } catch (e) { }
        }
        /* #230 DR-01: one close record (_lmRelayCloseLog, at most 20); Legend Mod's own close is also one console line */
        function noteRelayClose(so: LmInnerSocket, isAlt: boolean, ev: CloseEvent | undefined, openMs: number, ready: boolean, retryMs: number, capped: boolean, skipDiagOp?: boolean): void {
            var by: LmRelayCloseBy = so._lmCloseBy || '';
            so._lmCloseBy = '';
            var code = ev && typeof ev.code === 'number' ? ev.code : 0;
            var clean = !!(ev && ev.wasClean);
            var kind: LmRelayCloseRecord['kind'] = by ? 'local' : (code === 1008 ? 'policy' : (code === 1006 || !clean ? 'abnormal' : 'remote'));
            var rec: LmRelayCloseRecord = {
                role: isAlt ? 'agile' : 'primary', wrapper: relayGen, gen: so._lmConnGen || 0, at: Math.round(relayNow()), kind: kind, by: by,
                code: code, clean: clean, openMs: openMs, ready: ready, retryMs: retryMs, capped: capped, recoveredMs: -1
            };
            pushRelayClose(rec);
            if (!skipDiagOp && window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.op === 'function') {
                window.lmDiag.op('standby-server', rec.role + '-' + (ready ? 'ready' : 'unready'), 'failed', undefined, so._lmDiagEp || undefined);
            }
            if (by) console.log('[Relay] ' + rec.role + ' socket closed by Legend Mod (' + by + ') after ' + Math.round(openMs / 1000) + ' s, retry in ' + Math.round(retryMs / 1000) + ' s');
        }
        function pushRelayClose(rec: LmRelayCloseRecord): void {
            _lmRelayCloseLog.push(rec);
            if (_lmRelayCloseLog.length > 20) _lmRelayCloseLog.shift();
        }
        /* a planned close (the wrapper's close, an Agile socket retired after the primary's recovery): its handlers
         * are removed first, so no close event, retry or recovery follows; recorded here, once */
        function notePlannedClose(so: LmInnerSocket, isAlt: boolean, by: LmRelayCloseBy): void {
            if (so.readyState >= 2) return;
            pushRelayClose({
                role: isAlt ? 'agile' : 'primary', wrapper: relayGen, gen: so._lmConnGen || 0, at: Math.round(relayNow()), kind: 'planned', by: by,
                code: 0, clean: true, openMs: so._lmOpenedAt ? Math.round(relayNow() - so._lmOpenedAt) : -1, ready: !!so._lmProtoReady, retryMs: -1, capped: false, recoveredMs: -1
            });
        }
        /* the role's socket of this wrapper has its ID again: the time since that wrapper's last unplanned close of the role */
        function noteRelayReady(isAlt: boolean, ep?: number): void {
            var role = isAlt ? 'agile' : 'primary';
            for (var k = _lmRelayCloseLog.length - 1; k >= 0; k--) {
                var rec = _lmRelayCloseLog[k]!;
                if (rec.role !== role || rec.wrapper !== relayGen || rec.kind === 'planned') continue;
                if (rec.recoveredMs < 0) rec.recoveredMs = Math.max(0, Math.round(relayNow()) - rec.at);
                if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.op === 'function') {
                    window.lmDiag.op('standby-server', role, 'completed', undefined, ep || undefined);
                }
                return;
            }
        }
        /* #230 (owner 2026-12-13): Delta's socket is closed by Delta or the network only, as on 2026-11-23
         * (acdaf5eff): Legend Mod's own stall, echo, ID and send checks closed it and reconnected it (a new
         * connection and registration each time). Agile takes over when it closes (onclose) */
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
        /* Legend Mod's multibox players block behind a position (app-ppv7.js _lmTeamUnitsOut): version 1
         * (at most 5 players, what every build reads) or #240 version 2 (the further players, at most
         * 53, in a packet of its own that older builds drop here whole) */
        function isValidExtendedPos30(view: DataView): boolean {
            if (view.byteLength < 20 || view.getUint8(0) !== 30) return false;
            var ver = view.getUint8(18);
            if (view.getUint8(17) !== 0x4C || (ver !== 1 && ver !== 2)) return false;
            var count = view.getUint8(19);
            if (count > (ver === 1 ? 5 : 53)) return false;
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
        function isValidAgileCmd47(view: DataView): boolean {
            if (view.byteLength < 3 || view.getUint8(0) !== 47) return false;
            var cmdType = view.getUint8(1);
            var plen = view.getUint8(2);
            /* 15: a team minimap drawing (application.lmMdSend), ASCII, up to 255 bytes; 16: a Clan Warfare
             * trophy report (challenges/core/clan-ffa.js, #221), ASCII, up to 64 bytes; 17: Music FX samples
             * (modules/musicfx.js, #243), ASCII, up to 64 bytes */
            var maxPlen = (cmdType >= 6 && cmdType <= 7) || (cmdType >= 9 && cmdType <= 13) || cmdType === 15 ? 255 : 64;
            return cmdType >= 1 && cmdType <= 17 && plen <= maxPlen && view.byteLength === 3 + plen;
        }
        /* #237: the extras mode (Delta carries the team) also sends our chat line to Agile once this Agile connection
         * carries our Delta alias (altMirrorPid, as our 20 and 30 of #228 Option 2), so teammates on Agile only (their
         * Delta down, or none) read it; a teammate on both relays knows the alias and shows Delta's copy only.
         * Delta's socket gets the same frames as before.
         * #237 review 7686345660 R237-01: a line counts as sent only when every relay its readers need takes it: in
         * the extras mode Delta's socket (its teammates, the combined ones, which drop the Agile copy of an aliased
         * sender, and our own echo read Delta's copy) and, while a teammate heard over Agile only is shown
         * (agileOnlyAudience), the Agile connection carrying our alias; in the full mode the Agile connection. One of
         * those backed up: deliverable gives none, so no relay gets the line (sendChatNow false: the text stays and
         * the player is told), never a line some teammates read and others never get. Before, a backed-up Delta was
         * skipped and the line reported sent while combined teammates and we ourselves never saw it. Without
         * deliverable (canSendChat, which the application's relay-open check _lmRelayOpen also asks for waves and
         * its player info): the relays that can take a frame now, so a backed-up Delta does not hold back what
         * goes to Agile (LM-R01) */
        function chatRouteSockets(deliverable: boolean): LmInnerSocket[] {
            if (_lmClosed || self._lmClosed) return [];
            var head = self.sockets[0];
            var masterCanRoute = typeof head === 'object' && head !== null && head.isOpened() && !self._lmAltFullMode;
            var altFull = self._lmAltFullMode || !(typeof head === 'object' && head !== null && head.isOpened());
            var out: LmInnerSocket[] = [];
            var blocked = false;
            socketsEach(function (entry, idx) {
                if (typeof entry === 'string' || !entry) return;
                var isAltSock = altIdx >= 0 && idx === altIdx;
                if (!isAltSock && self._lmAltFullMode && !masterCanRoute) return;
                if (isAltSock && (altFull ? !entry._lmProtoReady : !altMirrorPid(entry))) return;
                if (entry.readyState !== 1 || !entry.isOpened()) return;
                if (entry.queue.length >= 512 || (entry.bufferedAmount || 0) > 262144) {
                    if (deliverable && (!isAltSock || altFull || agileOnlyAudience(entry))) blocked = true;
                    return;
                }
                out.push(entry);
            });
            return blocked ? [] : out;
        }
        /* #237 review 7686345660: a teammate shown now whose chat lines come over Agile only (agileOnlyChatSender), so
         * it reads ours only there. O(room) on a chat send, not per packet */
        function agileOnlyAudience(alt: LmInnerSocket): boolean {
            var own = alt.playerID ? (alt.playerID >>> 0) : 0;
            for (var k in altBufferedPeers) {
                if (Object.prototype.hasOwnProperty.call(altBufferedPeers, k) && agileOnlyChatSender(Number(k), own)) return true;
            }
            return false;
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
        /* #228 Option 2: an Agile teammate with no Delta alias is shown by its Agile id, with its stored metadata,
         * quadrant and position (as deliverAltBufferedPeers in the full mode). Not one whose id a Delta teammate
         * or we use (the two relays count ids apart), nor one with no metadata yet. true: shown now */
        function promoteAgileOnly(pid: number): boolean {
            var e = altBufferedPeers[pid];
            if (!e || e.agileOnly || !e.meta || e.deltaAlias || !(e.noAlias || (e.posSeen || 0) >= 2)) return false;
            var head = self.sockets[0];
            var ownPid = typeof head === 'object' && head !== null && head.playerID ? (head.playerID >>> 0) : 0;
            /* nor our own Agile id (owner report 2026-12-14: never a teammate of ourselves) */
            var altSo = altIdx >= 0 ? self.sockets[altIdx] : undefined;
            var ownAgilePid = typeof altSo === 'object' && altSo !== null && altSo.playerID ? (altSo.playerID >>> 0) : 0;
            if (!pid || pid > 0xFFFF || masterPeers[pid] || pid === ownPid || pid === ownAgilePid) return false;
            e.agileOnly = true;
            emitSynthetic(e.meta);
            if (e.quad) emitSynthetic(e.quad);
            emitPeerPositions(e);
            return true;
        }
        /* it leaves the team list: it left Agile, got a Delta alias, its id came to a Delta teammate, the room changed */
        function retireAgileOnly(pid: number): void {
            var e = altBufferedPeers[pid];
            if (!e || !e.agileOnly) return;
            e.agileOnly = false;
            emitSynthetic(buildPidFrame(12, pid, 5));
        }
        /* #237: the sender of an Agile 45/46/47 while Delta carries the team, in the team list's id space: its verified
         * Delta alias (heard over Delta), else its Agile id when it is shown as an Agile-only teammate (promoteAgileOnly:
         * no clash with a Delta teammate or us), as in the full mode; else 0 (unverified) */
        function agileSenderTeamPid(pid: number): number {
            var e = pid ? altBufferedPeers[pid] : undefined;
            if (!e) return 0;
            if (e.deltaAlias) return masterPeers[e.deltaAlias] ? (e.deltaAlias >>> 0) : 0;
            return e.agileOnly ? pid : 0;
        }
        /* #237: an Agile chat line (100) while Delta carries the team is shown only from a sender heard over Agile only:
         * shown as an Agile-only teammate, or its 16 has no Delta alias and its id is neither ours nor a Delta
         * teammate's. A sender with an alias (or not known yet) is heard over Delta, whose copy is shown: one line */
        function agileOnlyChatSender(pid: number, ownAgilePid: number): boolean {
            var e = pid ? altBufferedPeers[pid] : undefined;
            if (!e || e.deltaAlias || pid === ownAgilePid) return false;
            if (e.agileOnly) return true;
            var head = self.sockets[0];
            var ownPid = typeof head === 'object' && head !== null && head.playerID ? (head.playerID >>> 0) : 0;
            return !!e.noAlias && !masterPeers[pid] && pid !== ownPid;
        }
        function retireAllAgileOnly(): void {
            for (var k in altBufferedPeers) {
                if (Object.prototype.hasOwnProperty.call(altBufferedPeers, k)) retireAgileOnly(Number(k));
            }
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
        /* our Delta id (the alias of 43/44) on this Agile connection, once per id. It went only inside a
         * stored 43 or 44: after the life state dropped the 43 (dead, spectating) and with no 44, a new Agile
         * connection or a Delta that came back from the full mode left Agile without it (the full mode's
         * 43/44 cleared it) until the next spawn, and teammates saw this player unverified. Extras mode,
         * the room registration sent on this connection, the Delta id known; the stored 44 when there is one
         * (an empty pSkin would clear it), else the alias packet sendAltExtPos30 sends */
        function announceAltAlias(alt: LmInnerSocket | string | undefined): void {
            if (_lmClosed || self._lmClosed || self._lmAltFullMode || altIdx < 0 || typeof alt !== 'object' || alt === null ||
                alt !== self.sockets[altIdx] || alt.readyState !== 1 || !alt._lmOpened || roomSeq <= 0 || altRoomReadySeq !== roomSeq) return;
            var head = self.sockets[0];
            var deltaPid = typeof head === 'object' && head !== null && head.isOpened() && head._lmProtoReady && head.playerID ? (head.playerID >>> 0) : 0;
            if (!deltaPid || alt._lmAliasSentPid === deltaPid) return;
            var pkt = altRoomBufs[44] ? altOp44Packet(altRoomBufs[44]) : buildAltAliasPacket(deltaPid);
            try {
                alt.send(pkt);
                markAltAliasSent(alt, pkt);
            } catch (e) { }
        }
        /* #228 Option 2 (owner 2026-12-13): in the extras mode our metadata 20 and plain position 30 also go to
         * Agile, so that teammates on Agile only see us. Only once this Agile connection carries our Delta id (the
         * alias of 43/44, sent before on the same connection): a teammate on both relays then knows we are heard
         * over Delta and keeps the Agile copy hidden, so nobody sees us twice. Delta gets nothing new. Our Delta
         * id while mirroring, else 0 */
        function altMirrorPid(alt: LmInnerSocket | string | undefined): number {
            if (_lmClosed || self._lmClosed || self._lmAltFullMode || !isCurrentReadyAlt(alt)) return 0;
            var head = self.sockets[0];
            var deltaPid = typeof head === 'object' && head !== null && head.isOpened() && head._lmProtoReady && head.playerID ? (head.playerID >>> 0) : 0;
            /* the relay's 16 carries an alias of up to 16 bits only */
            return deltaPid && deltaPid <= 0xFFFF && alt._lmAliasSentPid === deltaPid ? deltaPid : 0;
        }
        /* each version of our metadata once per Agile connection, before the positions that follow it */
        function mirrorAltMeta(alt: LmInnerSocket | string | undefined): void {
            if (!altMirrorPid(alt) || typeof alt !== 'object' || alt === null || !self.cached[20] || alt._lmMetaMirrorSeq === metaSeq) return;
            if ((alt.bufferedAmount || 0) > 262144) return;
            var out = packetForSocket(self.cached[20].buffer, alt);
            if (!out) return;
            try {
                alt.send(out);
                alt._lmMetaMirrorSeq = metaSeq;
            } catch (e) {
                closeByLm(alt, 'send-error');
            }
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
                closeByLm(alt, 'send-error');
                return false;
            }
        }
        function scheduleAltSpfxRetry(): void {
            if (_lmClosed || self._lmClosed || !altSpfxDirty || !altSpfxBuf || altIdx < 0 || altSpfxTimer !== null || altSpfxRetries >= 25) return;
            altSpfxRetries++;
            altSpfxTimer = setTimeout(function () {
                altSpfxTimer = null;
                if (_lmClosed || self._lmClosed || !altSpfxDirty || !altSpfxBuf || altIdx < 0) return;
                var cur = self.sockets[altIdx];
                if (typeof cur === 'object' && cur !== null) {
                    flushAltSpfx(cur);
                }
            }, 200);
        }
        function flushAltSpfx(alt?: LmInnerSocket | null): boolean {
            if (_lmClosed || self._lmClosed || !altSpfxBuf) {
                altSpfxDirty = false;
                altSpfxRetries = 0;
                clearAltSpfxTimer();
                return false;
            }
            var target = alt || (altIdx >= 0 && typeof self.sockets[altIdx] === 'object' ? self.sockets[altIdx] as LmInnerSocket : null);
            if (!target || !isCurrentReadyAlt(target) || (target.bufferedAmount || 0) > 262144) {
                scheduleAltSpfxRetry();
                return false;
            }
            try {
                if (!self._lmAltFullMode && self.cached && self.cached[10] && !target._lmSpfxNickSent) {
                    target.send(self.cached[10].buffer);
                    target._lmSpfxNickSent = true;
                }
                target.send(altSpfxBuf);
                altSpfxDirty = false;
                altSpfxRetries = 0;
                clearAltSpfxTimer();
                return true;
            } catch (e) {
                closeByLm(target, 'send-error');
                scheduleAltSpfxRetry();
                return false;
            }
        }
        function sendAltSpfx(data: ArrayBuffer): boolean {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return false;
            var view = new DataView(data);
            if (!isValidSpfxPacket(view)) return false;
            altSpfxBuf = data.slice(0);
            altSpfxDirty = true;
            altSpfxRetries = 0;
            clearAltSpfxTimer();
            var alt = altUrl ? ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras') : null;
            return flushAltSpfx(alt);
        }
        function sendAltCmd47(data: ArrayBuffer): boolean {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return false;
            var view = new DataView(data);
            if (!isValidAgileCmd47(view)) return false;
            var alt = altUrl ? ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras') : null;
            if (!alt || !isCurrentReadyAlt(alt)) return false;
            if ((alt.bufferedAmount || 0) > 262144) return false;
            try {
                if (!self._lmAltFullMode && self.cached && self.cached[10] && !alt._lmSpfxNickSent) {
                    alt.send(self.cached[10].buffer);
                    alt._lmSpfxNickSent = true;
                }
                alt.send(data);
                return true;
            } catch (e) {
                closeByLm(alt, 'send-error');
                return false;
            }
        }
        var voiceReadySocket: LmInnerSocket | null = null;
        var voiceReadySeq = -1;
        // Last registered voice-room key fields (server token, clan tag, party token); null is unknown.
        var voiceKeyServer: string | null = null;
        var voiceKeyClan: string | null = null;
        var voiceKeyParty: string | null = null;
        var ROOM_KEY_TEAM = 1, ROOM_KEY_VOICE = 2;
        function utf16Field(m: DataView, start: number, end: number): string {
            var s = '';
            for (var i = start; i + 1 < end; i += 2) s += String.fromCharCode(m.getUint16(i, true));
            return s;
        }
        // Mirrors the relay: a registration changes the voice room only when the server token, clan
        // tag or party token changes (relay.rs opcode 9 and 11/15/16). Resending identical values keeps
        // the server's voice membership, so the client must keep its voice session too. A payload
        // that cannot be read counts as a change, which keeps the previous, conservative reset.
        // Returns ROOM_KEY_TEAM when the team room itself changed (server token or clan tag: relay.rs
        // switch_room keys the room by these two and does nothing, and sends no new roster, for the same
        // room) and ROOM_KEY_VOICE when the voice room changed (those or the party token).
        function voiceRoomKeyChanged(opcode: number, m: DataView): number {
            var server: string | null = voiceKeyServer;
            var clan: string | null = voiceKeyClan;
            var party: string | null = voiceKeyParty;
            var len = m.byteLength;
            if (opcode === 9) {
                var fields: string[] = [];
                var off = 1;
                for (var f = 0; f < 5; f++) {
                    if (off >= len) break;
                    var units = m.getUint8(off);
                    off++;
                    if (off + units * 2 > len) break;
                    fields.push(utf16Field(m, off, off + units * 2));
                    off += units * 2;
                }
                if (fields.length !== 5 || off !== len) {
                    voiceKeyServer = voiceKeyClan = voiceKeyParty = null;
                    return ROOM_KEY_TEAM | ROOM_KEY_VOICE;
                }
                server = fields[0]!;
                clan = fields[1]!;
                party = fields[4]!;
            } else {
                if (len < 1 || (len - 1) % 2 !== 0) {
                    voiceKeyServer = voiceKeyClan = voiceKeyParty = null;
                    return ROOM_KEY_TEAM | ROOM_KEY_VOICE;
                }
                var end = len >= 3 && m.getUint16(len - 2, true) === 0 ? len - 2 : len;
                var value = utf16Field(m, 1, end);
                if (opcode === 11) clan = value;
                else if (opcode === 15) party = value;
                else server = value;
            }
            var team = server === null || clan === null || server !== voiceKeyServer || clan !== voiceKeyClan;
            var changed = team || party === null || party !== voiceKeyParty;
            voiceKeyServer = server;
            voiceKeyClan = clan;
            voiceKeyParty = party;
            return (team ? ROOM_KEY_TEAM : 0) | (changed ? ROOM_KEY_VOICE : 0);
        }
        function emitVoiceReset(kind: 'transport' | 'room', connGen?: number): void {
            voiceReadySocket = null;
            voiceReadySeq = -1;
            var v = (window as { LM?: { voice?: { onTransportReset?: (kind: 'transport' | 'room', connGen?: number) => void } } }).LM?.voice;
            if (v && typeof v.onTransportReset === 'function') {
                try { v.onTransportReset(kind, connGen); } catch (e) { }
            }
        }
        // Voice preferences are restored only after the current Agile room registration is ready.
        function emitVoiceReady(so: LmInnerSocket): void {
            if (!isCurrentReadyAlt(so) || (voiceReadySocket === so && voiceReadySeq === roomSeq)) return;
            if (!self._lmAltFullMode && self.cached && self.cached[10] && !so._lmSpfxNickSent) {
                try {
                    so.send(self.cached[10].buffer);
                    so._lmSpfxNickSent = true;
                } catch (e) { }
            }
            var v = window.LM && window.LM.voice;
            if (v && v.onRoomReady) {
                voiceReadySocket = so;
                voiceReadySeq = roomSeq;
                try { v.onRoomReady(); } catch (_) { }
            }
        }
        function sendAltVoice48(data: ArrayBuffer): boolean {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return false;
            if (data.byteLength < 2 || data.byteLength > 16384) return false;
            var view = new DataView(data);
            if (view.getUint8(0) !== 48) return false;
            var alt = altUrl ? ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras') : null;
            if (!alt || !isCurrentReadyAlt(alt)) return false;
            if ((alt.bufferedAmount || 0) > 262144) return false;
            try {
                alt.send(data);
                return true;
            } catch (e) {
                closeByLm(alt, 'send-error');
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
                announceAltAlias(so);
                if (altSpfxBuf) flushAltSpfx(so);
                emitVoiceReady(so);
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
                flushAltSpfx(so);
            }
            try { so.send(new Uint8Array([4]).buffer); } catch (e) { }
            emitVoiceReady(so);
        }
        /* Delta's socket reopened while Agile carries the team (the application's sends skip it until its ID): the
         * open burst of the application's onopen (app-ppv7.js connect), from the last frame of each: handshake 0/5,
         * the server (token 16, join 3, region 17, mode 18), the party data (clan tag 11, skin 12, colour 13, party
         * 15, nick 10), the room 9 and a living player's spawn 1. At its ID (atId), only when that state changed after
         * the open (a server change while Agile carried the team), the same without the handshake: as the 2026-11-23
         * wrapper, whose queue gave Delta the sends made while it was down once it was open again. Nothing else
         * (#230: no player info 20 after the ID; Delta asks for 20 with its 1) */
        function replayMasterRecovery(so: LmInnerSocket, atId?: boolean): void {
            if (_lmClosed || so.readyState !== 1) return;
            masterSentSeq = stateSeq;
            var last = function (op: number): ArrayBuffer | null {
                if (op === 9) return altRoomBufs[9] || null;
                return altStateBufs[op] || altRoomBufs[op] || (self.cached[op] ? self.cached[op]!.buffer : null);
            };
            var order = atId ? [] : [0, 5];
            if (last(16)) order.push(16, -3, 17, 18);
            order.push(11, 12, 13, 15, 10, 9);
            for (var k = 0; k < order.length; k++) {
                var op = order[k]!;
                var buf = op === -3 ? new Uint8Array([3]).buffer : last(op);
                /* a fresh socket holds no party: an empty party token 15 is not sent at the open, as the
                 * application's onopen skips it (sendPlayerData) */
                if (buf && op === 15 && !atId && buf.byteLength <= 1) continue;
                if (buf) try { so.send(buf); } catch (e) { return; }
            }
            var life = self.cached[3];
            if (life && life.byteLength === 1 && life.getUint8(0) === 1) try { so.send(life.buffer.slice(0)); } catch (e) { }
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
                // Preserve rich extras before a newer position restores life.
                if (entry.quad) emitSynthetic(entry.quad);
                emitPeerPositions(entry);
            }
            altBufferedCount = 0;
        }
        function armAltProtoTimer(so: LmInnerSocket): void {
            if (_lmClosed || so._lmProtoReady || (so._lmProtoTimer !== null && so._lmProtoTimer !== undefined)) return;
            so._lmProtoTimer = setTimeout(function () {
                so._lmProtoTimer = null;
                if (_lmClosed || !self._lmAltFullMode || !so._lmAltFullActive || so.readyState !== 1 || so._lmProtoReady) return;
                if (altIdx < 0 || self.sockets[altIdx] !== so) return;
                closeByLm(so, 'no-id');
            }, 8000);
        }
        function activateAltFull(so: LmInnerSocket): void {
            if (_lmClosed || so.readyState !== 1 || !self._lmAltFullMode || so._lmAltFullActive) return;
            so._lmAltFullActive = true;
            flushTrackedPeers(masterPeers);
            if (so._lmProtoReady && so.playerID) {
                if (!_lmAltToastShown) {
                    _lmAltToastShown = true;
                    lmNotifyAltRelayOpen();
                }
            } else {
                armAltProtoTimer(so);
            }
            if (!_lmAppOpenFired && typeof self.onopen === 'function') {
                _lmAppOpenFired = true;
                self.onopen();
                if (self._lmOpenOwner !== true) {
                    replayAltFull(so);
                } else {
                    if (altRoomBufs[43]) try { so.send(altOp43Packet(altRoomBufs[43])); } catch (e) { }
                    if (altRoomBufs[44]) try { so.send(altOp44Packet(altRoomBufs[44])); } catch (e) { }
                    if (altSpfxBuf) flushAltSpfx(so);
                    if (so.playerID) {
                        emitPlayerIdOrCached20(so);
                        if (altRoomReadySeq === roomSeq) {
                            try { so.send(new Uint8Array([4]).buffer); } catch (e) { }
                        }
                    }
                    deliverAltBufferedPeers();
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
                        if (!cur._lmAltFullActive) activateAltFull(cur);
                        return cur;
                    } else if (mode === 'full' && cur.readyState === 3 && cur._lmRetryTimer === null && !constructorRetries.has(altIdx)) {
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
            constructorRetries.forEach(function (timer) { clearTimeout(timer); });
            constructorRetries.clear();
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
                notePlannedClose(s, altIdx >= 0 && s === self.sockets[altIdx], 'teardown');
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
            clearAltSpfxTimer();
            altSpfxBuf = null;
            altSpfxDirty = false;
            altSpfxRetries = 0;
            if ((window as LmStandbyWindow).ogarioWS === self) (window as LmStandbyWindow).ogarioWS = null;
            emitVoiceReset('transport', maxInnerGen);
        };
        this.newOnmsg = function (this: LmInnerSocket, event: MessageEvent<ArrayBuffer>): void {
            if (_lmClosed || !this || self.sockets.indexOf(this) < 0) return;
            var t = 11808;
            var p = 40;
            if (!event || Object.prototype.toString.call(event.data) !== '[object ArrayBuffer]' || event.data.byteLength < 1) return;
            var message = new DataView(event.data);
            var opcode = message.getUint8(0);
            var isAltSock = altIdx >= 0 && this === self.sockets[altIdx];
            /* #225 3E: a relay message for Legend Mod's role timing (0 Delta's primary relay, 1 Agile; off or absent: this check) */
            var _lmCP = window.clientProfiler;
            if (_lmCP && _lmCP.netOn) { try { _lmCP.net.relay(isAltSock ? 1 : 0, event.data.byteLength); } catch (eP) { } }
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
                        if (isAltSock || this === self.sockets[0]) noteRelayReady(isAltSock, this._lmDiagEp);
                        if (!isAltSock && this === self.sockets[0]) primaryRefusedRun = 0;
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
                                if (masterSentSeq !== stateSeq) replayMasterRecovery(this, true);
                            }
                            if (altIdx >= 0) {
                                var altSock = self.sockets[altIdx];
                                if (typeof altSock === 'object' && altSock !== null) {
                                    if (wasAltFull) {
                                        altSock._lmAltFullActive = false;
                                        altSock._lmAliasSentPid = 0;
                                    }
                                    if (altSock.readyState === 1) {
                                        if (altRoomBufs[43] || altRoomBufs[44] || altSpfxBuf || voiceReadySocket === altSock) {
                                            if (wasAltFull) emitSpfxDemote(altSock._lmConnGen || relayGen);
                                            if (altRoomBufs[43]) try { var o43 = altOp43Packet(altRoomBufs[43]); altSock.send(o43); markAltAliasSent(altSock, o43); } catch (e) { }
                                            if (altRoomBufs[44]) try { var o44 = altOp44Packet(altRoomBufs[44]); altSock.send(o44); markAltAliasSent(altSock, o44); } catch (e) { }
                                            if (altSpfxBuf) flushAltSpfx(altSock);
                                        } else if (wasAltFull && altIdx === self.sockets.length - 1) {
                                            emitSpfxReset(altSock._lmConnGen || relayGen);
                                            emitVoiceReset('transport', altSock._lmConnGen || relayGen);
                                            try {
                                                if (altSock._lmRetryTimer !== null) clearTimeout(altSock._lmRetryTimer);
                                                altSock._lmRetryTimer = null;
                                                if (altSock.imAliveTimer !== null) clearTimeout(altSock.imAliveTimer);
                                                altSock.imAliveTimer = null;
                                                notePlannedClose(altSock, true, 'agile-retire');
                                                altSock.onopen = altSock.onmessage = altSock.onclose = altSock.onerror = null;
                                                altSock.queue.length = 0;
                                                altSock.close();
                                            } catch (e) { }
                                            self.sockets.pop();
                                            altIdx = -1;
                                        }
                                    }
                                }
                                /* the Agile socket stays in its room: Agile sends no new room snapshot, and the
                                 * Delta ids of its teammates (their 16 pairs) were dropped above and came in full
                                 * mode without one. Without them their waves, effects, commands and extra units
                                 * stayed unverified and every invite and picture also went over Delta until each
                                 * teammate's next 43/44. One snapshot request (4, as at the full activation) */
                                if (altIdx >= 0) {
                                    var keptAlt = self.sockets[altIdx];
                                    announceAltAlias(keptAlt);
                                    mirrorAltMeta(keptAlt);
                                    if (wasAltFull && isCurrentReadyAlt(keptAlt)) try { keptAlt.send(new Uint8Array([4]).buffer); } catch (e) { }
                                }
                            }
                            if (typeof self.settedOnmsg === 'function') {
                                self.settedOnmsg(event);
                            }
                            return;
                        }
                        if (isAltSock && self._lmAltFullMode && this._lmAltFullActive && !_lmAltToastShown) {
                            _lmAltToastShown = true;
                            lmNotifyAltRelayOpen();
                        }
                        if (typeof self.settedOnmsg === 'function' && !masterOpen) {
                            self.settedOnmsg(event);
                        }
                        // A new full Agile connection did not have a PID during replay.
                        // Restore the complete current owner record now that its PID exists.
                        if (isAltSock && self._lmAltFullMode && this._lmAltFullActive && self.cached[20]) {
                            var restoreAlt20 = packetForSocket(self.cached[20].buffer, this);
                            if (restoreAlt20) try { this.send(restoreAlt20); } catch (e) { }
                        }
                        if (isAltSock && altSpfxDirty && altSpfxBuf && isCurrentReadyAlt(this)) {
                            flushAltSpfx(this);
                        }
                        if (isAltSock) emitVoiceReady(this);
                        return;
                    case 1:
                        if (isAltSock && masterOpen) return;
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        break;
                    //todo: hello server toast
                    case 100:
                        if (isAltSock && masterOpen && message.byteLength >= p + 2 && message.getInt16(p) == t) {
                            try {
                                display(p + 6, message);
                            } catch (e) {
                                //console.error(typeof toastr/*,Failed display toast*/)
                            }
                            return;
                        }
                        if (isAltSock && masterOpen) {
                            /* #237: a line of a teammate heard over Agile only (Delta does not carry it) */
                            if (message.byteLength >= 10 && agileOnlyChatSender(message.getUint32(2, true), this.playerID >>> 0) &&
                                typeof self.settedOnmsg === 'function') self.settedOnmsg(event);
                            return;
                        }
                        if (!isAltSock && !this._lmProtoReady && self._lmAltFullMode) return;
                        break;
                    case 12:
                        for (var leaveOff = 1; leaveOff + 1 < message.byteLength; leaveOff += 2) {
                            var pid12 = message.getUint16(leaveOff, true);
                            if (!pid12) break;
                            if (isAltSock) {
                                delete altPeers[pid12];
                                var left = altBufferedPeers[pid12];
                                if (left) {
                                    if (masterOpen) retireAgileOnly(pid12);
                                    var alias = left.deltaAlias;
                                    if (alias && pendingMasterExtras[alias]) {
                                        delete pendingMasterExtras[alias];
                                        pendingMasterExtrasCount--;
                                    }
                                    delete altBufferedPeers[pid12];
                                    if (altBufferedCount > 0) altBufferedCount--;
                                }
                            } else {
                                delete masterPeers[pid12];
                                if (pendingMasterExtras[pid12]) {
                                    delete pendingMasterExtras[pid12];
                                    pendingMasterExtrasCount--;
                                }
                                for (var aid in altBufferedPeers) {
                                    var aEntry = altBufferedPeers[aid];
                                    /* its positions count again from 0: a teammate that only reconnects to Delta
                                     * sends its new alias first (announceAltAlias at its new id). Its Agile copy
                                     * was shown at the next Agile position and a second row stood beside its new
                                     * Delta one until that alias came (team list, owner 2026-12-14) */
                                    if (aEntry && aEntry.deltaAlias === pid12) {
                                        delete aEntry.deltaAlias;
                                        aEntry.posSeen = 0;
                                    }
                                }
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
                                            var buffered = altBufferedPeers[pid32]!;
                                            if (opcode === 20) buffered.meta = event.data.slice(0);
                                            else {
                                                /* #240: a version 2 block (the players beyond the first five) is kept beside the position.
                                                 * #255 R25: each block as it came; a newer plain record is kept apart (plain) and no longer
                                                 * written over a block's 17 bytes: that made an old block look like a newer record's and a
                                                 * replay added the new record's mass to the old block's players (800, not 1,000) */
                                                var bufNow = Date.now();
                                                if (validExtPos30 && message.getUint8(18) === 2) { buffered.pos2 = event.data.slice(0); buffered.pos2At = bufNow; }
                                                else if (validExtPos30) { buffered.pos = event.data.slice(0); buffered.posAt = bufNow; delete buffered.plain; delete buffered.plainAt; }
                                                else if (buffered.pos && buffered.pos.byteLength > 17) { buffered.plain = event.data.slice(0, 17); buffered.plainAt = bufNow; }
                                                else { buffered.pos = event.data.slice(0, 17); buffered.posAt = bufNow; }
                                            }
                                        }
                                    } else {
                                        altPeers[pid32] = true;
                                    }
                                } else {
                                    if (!masterPeers[pid32]) newlySeenMasterPid = pid32;
                                    retireAgileOnly(pid32);
                                    masterPeers[pid32] = true;
                                }
                            }
                        }
                        if (isAltSock && masterOpen) {
                            /* #228 Option 2: a teammate on Agile only, shown by its Agile id */
                            var agilePid = message.byteLength >= 5 ? message.getUint32(1, true) : 0;
                            var agileEntry = agilePid && masterActive ? altBufferedPeers[agilePid] : undefined;
                            if (agileEntry) {
                                if (agileEntry.agileOnly) {
                                    if (typeof self.settedOnmsg === 'function') self.settedOnmsg(event);
                                    return;
                                }
                                /* #255 R27: plain records only: one send is its record and its blocks (three packets), so the
                                 * blocks made one send count as two positions before an alias could come */
                                if (opcode === 30 && message.byteLength === 17) agileEntry.posSeen = Math.min(2, (agileEntry.posSeen || 0) + 1);
                                if (promoteAgileOnly(agilePid)) return;
                            }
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
                                        if (recId) { retireAgileOnly(recId); masterPeers[recId] = true; }
                                    }
                                }
                            } else if (message.byteLength >= 3) {
                                var mp16 = message.getUint16(1, true);
                                if (mp16) { retireAgileOnly(mp16); masterPeers[mp16] = true; }
                            }
                        } else if (!masterOpen && self._lmAltFullMode) {
                            if (typeof lmPpv7Codec !== 'undefined') {
                                // Agile batches carry canonical PID first; the second record is a
                                // Delta alias, not a second Agile teammate.
                                var canonical: ArrayBuffer | null = null;
                                var canonicalPid = 0;
                                var fullBatch = lmPpv7Codec.walk16(message, function (rec, start, end) {
                                    if (!canonical) {
                                        canonical = buildSingleRecord16(event.data, start, end);
                                        canonicalPid = rec.playerID;
                                    }
                                });
                                if (!fullBatch || fullBatch.malformed || !canonical || !canonicalPid) return;
                                altPeers[canonicalPid] = true;
                                emitSynthetic(canonical);
                                return;
                            }
                            return;
                        } else {
                            /* the extras mode, whatever Delta's state. An Agile 16 and its Delta alias were only kept
                             * once Delta had our id: Agile's room snapshot (20, 30, 16 [Agile id, Delta id]) came first
                             * when Agile got its id before Delta, and no teammate sends its 16 again while its quadrant
                             * and skin stay. Its Agile copy then counted as Agile only (two positions, no alias) and
                             * the team list, its total and the minimap showed that teammate twice (owner 2026-12-14) */
                            if (typeof lmPpv7Codec !== 'undefined' && typeof lmPpv7Codec.walk16 === 'function') {
                                var walked: Array<{ rec: LmPpv7Record; single: ArrayBuffer }> = [];
                                var batch = lmPpv7Codec.walk16(message, function (rec, start, end) {
                                    if (rec.playerID) walked.push({ rec: rec, single: buildSingleRecord16(event.data, start, end) });
                                });
                                if (!batch || batch.malformed || !walked.length) return;
                                var canon = walked[0]!;
                                var canonicalId = canon.rec.playerID;
                                if (!altBufferedPeers[canonicalId] && altBufferedCount < 250) {
                                    altBufferedPeers[canonicalId] = {};
                                    altBufferedCount++;
                                }
                                var entry = altBufferedPeers[canonicalId];
                                if (entry) {
                                    entry.quad = canon.single;
                                    if (canon.rec.alive === false) {
                                        delete entry.pos;
                                        delete entry.pos2;
                                    }
                                    var nextAlias = walked.length === 2 ? walked[1]!.rec.playerID : 0;
                                    var oldAlias = entry.deltaAlias || 0;
                                    if (oldAlias && oldAlias !== nextAlias && pendingMasterExtras[oldAlias]) {
                                        delete pendingMasterExtras[oldAlias];
                                        pendingMasterExtrasCount--;
                                    }
                                    if (nextAlias) entry.deltaAlias = nextAlias;
                                    else delete entry.deltaAlias;
                                    /* #228 Option 2: an alias means heard over Delta (its Agile copy leaves); none, Agile only */
                                    entry.noAlias = !nextAlias;
                                }
                                /* Delta closed before the full mode: the application reads the record as before (the
                                 * Agile 20 and 30 reach it too); the alias stays for Delta's return */
                                if (!masterOpen) break;
                                if (entry) {
                                    if (entry.deltaAlias) retireAgileOnly(canonicalId);
                                    else if (entry.agileOnly) {
                                        emitSynthetic(canon.single);
                                        return;
                                    } else if (masterActive && promoteAgileOnly(canonicalId)) return;
                                }
                                if (walked.length === 2) {
                                    var cand = walked[1]!;
                                    if (cand.rec.playerID && masterPeers[cand.rec.playerID]) {
                                        emitSynthetic(cand.single);
                                        return;
                                    }
                                    /* Dual alias pair [rustPid, deltaPid] received before Delta 20/30: buffer Delta alias only
                                     * so app.teamPlayers never gets a ghost rustPid entry or corrupts a coinciding Delta peer. */
                                    if (cand.rec.playerID && (pendingMasterExtras[cand.rec.playerID] || pendingMasterExtrasCount < 64)) {
                                        if (!pendingMasterExtras[cand.rec.playerID]) pendingMasterExtrasCount++;
                                        pendingMasterExtras[cand.rec.playerID] = cand.single;
                                    }
                                    return;
                                }
                                // No proven Delta alias: keep canonical state for promotion only.
                                return;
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
                            if (masterOpen) dispPid = agileSenderTeamPid(message.getUint16(1, true));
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
                        var spfxPid = message.getUint32(1, true);
                        var spfxVerifiedPid = masterOpen ? agileSenderTeamPid(spfxPid) : 0;
                        if (typeof self.settedOnmsg === 'function') {
                            self.settedOnmsg({ data: event.data, lmRoute: 'agile', lmAltColorPid: spfxVerifiedPid, lmAltExtrasOnly: !!masterOpen, lmWaveRoomSeq: roomSeq, lmWaveRelayGen: this._lmConnGen || relayGen } as LmWaveMessageEvent);
                        }
                        return;
                    case 47:
                        if (!isAltSock) return;
                        if (!this._lmProtoReady && self._lmAltFullMode) return;
                        if (message.byteLength < 12) return;
                        var cmdPid = message.getUint32(1, true);
                        var cmdVerifiedPid = masterOpen ? agileSenderTeamPid(cmdPid) : 0;
                        if (typeof self.settedOnmsg === 'function') {
                            self.settedOnmsg({ data: event.data, lmRoute: 'agile', lmAltColorPid: cmdVerifiedPid, lmAltExtrasOnly: !!masterOpen, lmWaveRoomSeq: roomSeq, lmWaveRelayGen: this._lmConnGen || relayGen } as LmWaveMessageEvent);
                        }
                        return;
                    case 48:
                        if (!isAltSock || _lmClosed || self._lmClosed) return;
                        var lv = (window as { LM?: { voice?: { onRelayPacket?: (buf: ArrayBuffer, connGen?: number) => void } } }).LM?.voice;
                        if (lv && typeof lv.onRelayPacket === 'function') {
                            try { lv.onRelayPacket(event.data, this._lmConnGen || relayGen); } catch (e) { }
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
                        if (isAltSock) {
                            clearPongTimer(this);
                            /* #225 3E: the keepalive's round trip when the pong names the ping that is waiting (no new ping) */
                            if (this._lmPingAt && message.byteLength >= 5 && message.getUint32(1, true) === this._lmPingSeq) {
                                var _lmRt = relayNow() - this._lmPingAt;
                                this._lmPingAt = 0;
                                if (_lmCP && _lmCP.netOn) { try { _lmCP.net.rtt(1, _lmRt); } catch (eP) { } }
                            }
                        }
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
                closeByLm(alt, 'send-error');
                return null;
            }
        }.bind(this);

        this.sendExtPos30Now = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            return sendAltExtPos30(data);
        }.bind(this);

        this.sendSpfxNow = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            return sendAltSpfx(data);
        }.bind(this);

        this.sendAltCmdNow = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            return sendAltCmd47(data);
        }.bind(this);

        this.sendVoiceNow = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            return sendAltVoice48(data);
        }.bind(this);

        this.canSendVoice = function (): boolean {
            return isCurrentReadyAlt(self.sockets[altIdx]);
        };

        /* #235 ORI-R235-12: an Agile-only frame (opcode 43) sent now reaches the current, ready Agile connection with room
         * in its queue (send routes it there only); false: send only caches it */
        this.canSendAgile = function (): boolean {
            var alt = self.sockets[altIdx];
            return isCurrentReadyAlt(alt) && alt.queue.length < 512;
        };

        this.ensureVoiceSocket = function (this: LmRelayWrapper): boolean {
            if (_lmClosed || self._lmClosed || !altUrl) return false;
            if (altIdx >= 0 && isCurrentReadyAlt(self.sockets[altIdx])) return true;
            if (!hasRoomRegBuf()) return false;
            var alt = ensureAltSocket(self._lmAltFullMode ? 'full' : 'extras');
            return !!(alt && (alt.readyState === 0 || alt.readyState === 1));
        }.bind(this);

        this.canSendChat = function (this: LmRelayWrapper): boolean {
            return chatRouteSockets(false).length > 0;
        }.bind(this);

        this.getRelayState = function (this: LmRelayWrapper): LmRelayReadiness {
            var head = typeof self.sockets[0] === 'object' ? self.sockets[0] as LmInnerSocket : null;
            var altSock = altIdx >= 0 && typeof self.sockets[altIdx] === 'object' ? self.sockets[altIdx] as LmInnerSocket : null;
            var usingAlt = !!self._lmAltFullMode;
            var active = usingAlt ? altSock : head;
            var mode: 'primary' | 'alt' | 'none' = _lmClosed || self._lmClosed ? 'none' : (usingAlt ? 'alt' : (head ? 'primary' : 'none'));
            var transportOpen = !!(active && active.readyState === 1 && active._lmOpened);
            var protoReady = !!(active && transportOpen && active._lmProtoReady && active.playerID);
            var roomRegistered = !!(protoReady && roomSeq > 0 && hasRoomRegBuf() && (!usingAlt || altRoomReadySeq === roomSeq));
            var peerCount = usingAlt ? Object.keys(altPeers).length : Object.keys(masterPeers).length;
            /* #228 Option 2: and the Agile-only teammates shown in the extras mode */
            if (!usingAlt) for (var pk in altBufferedPeers) if (altBufferedPeers[Number(pk)]!.agileOnly) peerCount++;
            var agileReady = !!altSock && isCurrentReadyAlt(altSock);
            return {
                mode: mode,
                transportOpen: transportOpen,
                protoReady: protoReady,
                roomRegistered: roomRegistered,
                teammateSynced: peerCount > 0,
                peerCount: peerCount,
                playerID: active && active.playerID ? (active.playerID >>> 0) : 0,
                roomRev: roomRev,
                agileGen: agileReady && altSock ? ((altSock._lmConnGen || relayGen) >>> 0) : 0,
                agileRoomSeq: agileReady ? roomSeq : 0,
                deltaID: head && head._lmProtoReady && head.playerID ? (head.playerID >>> 0) : 0,
                agileID: altSock && altSock._lmProtoReady && altSock.playerID ? (altSock.playerID >>> 0) : 0
            };
        }.bind(this);

        /* #255 R30 (mixed roster): the team list row of a player by his Agile id while Delta carries the list: his verified
         * Delta alias, or his Agile id while he is shown as an Agile-only teammate (agileSenderTeamPid); 0 when neither
         * is verified, and in the full mode (the list's ids are Agile's there) */
        this.agileTeamPid = function (pid: number): number {
            if (_lmClosed || self._lmClosed || self._lmAltFullMode || !(pid > 0)) return 0;
            return agileSenderTeamPid(pid >>> 0);
        };

        /* #230 DR-01: copies of the page's last relay socket closes (oldest first), for a developer in the console */
        this.getRelayCloseLog = function (): LmRelayCloseRecord[] {
            return _lmRelayCloseLog.map(function (r) { return Object.assign({}, r); });
        };

        /* #237 R237-05: the last sendChatNow sent the line to some of the relays its readers need, not all (below) */
        var chatPartial = false;
        this.sendChatNow = function (this: LmRelayWrapper, data: ArrayBuffer): boolean {
            chatPartial = false;
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return false;
            var view = new DataView(data);
            if (view.byteLength < 10 || view.getUint8(0) !== 100) return false;
            var targets = chatRouteSockets(true);
            /* #237: a line to one player (target id at 6) names an id of one relay; it is not mirrored to the other */
            var chatHead = self.sockets[0];
            if (view.getUint32(6, true) !== 0 && !self._lmAltFullMode && typeof chatHead === 'object' && chatHead !== null && chatHead.isOpened()) {
                targets = targets.filter(function (s) { return !(altIdx >= 0 && s === self.sockets[altIdx]); });
            }
            if (!targets.length) return false;
            for (var qi = 0; qi < targets.length; qi++) {
                if (targets[qi]!.queue.length > 0) {
                    this.sendAll();
                    break;
                }
            }
            /* #237 review 7686345660 R237-01: all or nothing. Each relay a reader needs (chatRouteSockets) must still take
             * the line after the queue flush, else none gets it; a needed send that throws stops the rest (Delta's
             * socket goes first): not sent when it was the first copy, else sent and partial (R237-05 below). The
             * Agile copy with no Agile-only reader is optional */
            var chatHeadC = self.sockets[0];
            var chatFullC = self._lmAltFullMode || !(typeof chatHeadC === 'object' && chatHeadC !== null && chatHeadC.isOpened());
            var pkts: (ArrayBuffer | null)[] = [], needed: boolean[] = [];
            for (var pi = 0; pi < targets.length; pi++) {
                var ps = targets[pi]!;
                var need = !(altIdx >= 0 && ps === self.sockets[altIdx] && !chatFullC && !agileOnlyAudience(ps));
                var pp = ps.readyState === 1 && ps.isOpened() && ps.queue.length === 0 && (ps.bufferedAmount || 0) <= 262144 ? packetForSocket(data, ps) : null;
                if (!pp && need) return false;
                pkts.push(pp);
                needed.push(need);
            }
            /* #237 review 7696426429 R237-05: the preflight cannot make separate sockets atomic. A needed send that fails
             * once a copy went out cannot take that copy back: the line then counts as sent (true: the application keeps
             * no text a retry would send twice, and resends nothing itself) and chatSendPartial() says some teammates may
             * miss it, so the player is told. Refused before any copy went out: false, not partial. Sent means handed
             * to the sockets, not shown by every reader */
            var sentCount = 0;
            for (var ti = 0; ti < targets.length; ti++) {
                var s = targets[ti]!, pkt = pkts[ti];
                if (!pkt) continue;
                try {
                    s.send(pkt);
                    sentCount++;
                } catch (e) {
                    /* Delta's socket: never closed by Legend Mod (#230) */
                    if (self.sockets.indexOf(s) !== masterid) closeByLm(s, (s.bufferedAmount || 0) > 262144 ? 'backpressure' : 'send-error');
                    if (needed[ti]) {
                        chatPartial = sentCount > 0;
                        return sentCount > 0;
                    }
                }
            }
            return sentCount > 0;
        }.bind(this);

        this.chatSendPartial = function (): boolean {
            return chatPartial;
        };

        this.hasLegacyDeltaPeers = function (this: LmRelayWrapper): boolean {
            if (_lmClosed || self._lmClosed || self._lmAltFullMode) return false;
            var head = self.sockets[0];
            if (typeof head !== 'object' || head === null || !head.isOpened()) return false;
            var ownPid = head.playerID ? (head.playerID >>> 0) : 0;
            var agileAliases: Record<number, true> = {};
            var aliasKeys = Object.keys(altBufferedPeers);
            for (var ak = 0; ak < aliasKeys.length; ak++) {
                var rec = altBufferedPeers[Number(aliasKeys[ak])];
                if (rec && rec.deltaAlias) agileAliases[rec.deltaAlias >>> 0] = true;
            }
            var mKeys = Object.keys(masterPeers);
            for (var mk = 0; mk < mKeys.length; mk++) {
                var mpid = Number(mKeys[mk]) >>> 0;
                if (mpid && mpid !== ownPid && !agileAliases[mpid]) return true;
            }
            return false;
        }.bind(this);

        /* #228: the application emptied its team list while the team room stays (a new party on the same
         * server: app-server-session.ts createServerToken). The relay keys the room by server token and clan tag
         * and sends no new roster for the same room, so the Agile-only teammates still shown here are given to
         * the application again: their stored metadata, quadrant and position, as at their promotion. Nothing is
         * sent to either relay. Returns how many (at most the 250 Agile peers). */
        this.replayAgileOnlyPeers = function (this: LmRelayWrapper): number {
            if (_lmClosed || self._lmClosed || self._lmAltFullMode) return 0;
            var shown = 0;
            var keys = Object.keys(altBufferedPeers);
            for (var ri = 0; ri < keys.length; ri++) {
                var e = altBufferedPeers[Number(keys[ri])];
                if (!e || !e.agileOnly || !e.meta) continue;
                emitSynthetic(e.meta);
                if (e.quad) emitSynthetic(e.quad);
                emitPeerPositions(e);
                shown++;
            }
            return shown;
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
            if (opcode === 47) {
                sendAltCmd47(data);
                return;
            }
            if (opcode === 30 && message.byteLength !== 17) {
                if (isValidExtendedPos30(message)) sendAltExtPos30(data);
                return;
            }
            if (opcode !== 43 && opcode !== 44 && !isLegacyPrimaryPacket(message)) return;
            if (opcode === 3) delete altRoomBufs[43];
            // Individual metadata updates must also amend an existing complete replay
            // record, or promotion would overwrite the new fields with the old opcode 20.
            if ((opcode === 10 || opcode === 12 || opcode === 13 || opcode === 14) &&
                self.cached[20] && (message.byteLength - 1) % 2 === 0 &&
                typeof lmPpv7Codec !== 'undefined') {
                var completeMeta = lmPpv7Codec.read20(self.cached[20]);
                if (completeMeta) {
                    var value = display(1, message);
                    if (opcode === 10) completeMeta.nick = value;
                    else if (opcode === 12) completeMeta.skinURL = value;
                    else if (opcode === 13) completeMeta.customColor = value;
                    else completeMeta.defaultColor = value;
                    self.cached[20] = lmPpv7Codec.write20(completeMeta.id, completeMeta.nick,
                        completeMeta.skinURL, completeMeta.customColor, completeMeta.defaultColor);
                    metaSeq++;
                }
            }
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
                        delete altRoomBufs[43];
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
                    if (opcode !== 20) stateSeq++;
                    else metaSeq++;
                    break;
            }
            if (opcode === 9 || opcode === 13) {
                stateSeq++;
            }
            if (opcode === 9 || opcode === 11 || opcode === 15 || opcode === 16 || opcode === 17 || opcode === 18) {
                roomSeq++;
                var roomKeyChange = (opcode === 9 || opcode === 11 || opcode === 15 || opcode === 16) ? voiceRoomKeyChanged(opcode, message) : 0;
                /* #228 TT-R09: the Agile peers (Agile-only teammates shown, their metadata and the Delta aliases) belong
                 * to the team room; only a real change of it (server token or clan tag) clears them. The relay sends
                 * no new roster for the same room (relay.rs switch_room), so a Play, Spectate or re-registration of
                 * the same room (the party token, region and mode do not key it) keeps them and the target. A new
                 * Agile connection or Delta's recovery clears them at the transport (onclose, opcode 0) */
                if (roomKeyChange & ROOM_KEY_TEAM) {
                    retireAllAgileOnly();
                    altBufferedPeers = {};
                    altBufferedCount = 0;
                    pendingMasterExtras = {};
                    pendingMasterExtrasCount = 0;
                }
                if (roomKeyChange & ROOM_KEY_VOICE) {
                    roomRev++;
                    emitVoiceReset('room', relayGen);
                }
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
                if (!isAltSock && (opcode === 43 || opcode === 44 || agileOnlySend)) return;
                if (!isAltSock && self._lmAltFullMode && !masterCanRoute) return;
                if (isAltSock && !altFull) {
                    /* #228 Option 2: our plain position also goes to Agile once mirroring is on, after our metadata */
                    var mirrorPos = opcode === 30 && !!altMirrorPid(s);
                    if (mirrorPos) mirrorAltMeta(s);
                    if (opcode !== 2 && opcode !== 3 && opcode !== 9 && opcode !== 11 && opcode !== 15 && opcode !== 16 && opcode !== 17 && opcode !== 18 && opcode !== 43 && opcode !== 44 && !mirrorPos && !(opcode === 10 && (altSpfxBuf !== null || voiceReadySocket !== null))) return;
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

        /* #230 (owner 2026-12-13): a send the application added after 2026-11-23 (the room 9 at a server change, the
         * player info 20 that Delta did not ask for): cached and routed as send() does, for Agile only; Delta's socket
         * gets only what it got on 2026-11-23 (acdaf5eff). Agile down: it is only cached */
        this.sendAgileOnly = function (this: LmRelayWrapper, data: ArrayBuffer): void {
            if (_lmClosed || self._lmClosed || Object.prototype.toString.call(data) !== '[object ArrayBuffer]') return;
            agileOnlySend = true;
            try { self.send(data); } finally { agileOnlySend = false; }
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
                            s.send(out);
                            if (altIdx >= 0 && s === self.sockets[altIdx]) {
                                var sentAltOp = new DataView(out).getUint8(0);
                                if ((sentAltOp === 9 || sentAltOp === 11 || sentAltOp === 15 || sentAltOp === 16 || sentAltOp === 17 || sentAltOp === 18) && hasRoomRegBuf()) {
                                    altRoomReadySeq = roomSeq;
                                }
                            }
                        } catch (e) {
                            /* Delta's socket: never closed by Legend Mod (#230) */
                            if (self.sockets.indexOf(s) !== masterid) closeByLm(s, (s.bufferedAmount || 0) > 262144 ? 'backpressure' : 'send-error');
                            break;
                        }
                    }
                    if (altIdx >= 0 && s === self.sockets[altIdx] && altSpfxDirty && altSpfxBuf && isCurrentReadyAlt(s)) {
                        flushAltSpfx(s);
                    }
                    if (altIdx >= 0 && s === self.sockets[altIdx]) {
                        announceAltAlias(s);
                        mirrorAltMeta(s);
                        emitVoiceReady(s);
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
            /* Initial primary failure may create the alternative while socketsEach
             * is walking the array. Do not initialize that slot a second time. */
            if (typeof s !== 'string' || constructorRetries.has(i)) return;
            var relayUrl = s;
            var _lmRetryDelay = 0; /* per relay socket, survives reconnects */
            var constructorFailed = false;
            var isAlt = altIdx >= 0 && i === altIdx;
            var socketCloseListener = function (): void {
                if (_lmClosed) return;
                var previous = self.sockets[i];
                var so: LmInnerSocket;
                try {
                    so = new self.WebSocket(relayUrl, weirdoitem ? weirdoitem : undefined) as unknown as LmInnerSocket;
                } catch (e) {
                    /* DCE-25-A6-08: no native socket exists to deliver onclose.
                     * Keep this slot's ownership and reuse the per-role backoff.
                     * A local constructor exception is not a server refusal. */
                    if (_lmClosed || self.sockets[i] !== previous || (isAlt && altIdx !== i)) return;
                    _lmRetryDelay = Math.min(60000, (_lmRetryDelay || 2500) * 2);
                    var delay = !isAlt && primaryRefusedRun >= 5 ? Math.max(_lmRetryDelay, 300000) : _lmRetryDelay;
                    var retry = setTimeout(function () {
                        if (constructorRetries.get(i) !== retry) return;
                        constructorRetries.delete(i);
                        if (_lmClosed || self.sockets[i] !== previous || (isAlt && altIdx !== i)) return;
                        socketCloseListener();
                    }, delay);
                    constructorRetries.set(i, retry);
                    /* One local warning per failed creation episode; no address,
                     * subprotocol, exception message or per-retry logging. */
                    if (!constructorFailed) {
                        constructorFailed = true;
                        try { console.warn('[LM relay] ' + (isAlt ? 'alternative' : 'primary') + ' socket creation failed; retry scheduled'); } catch (_) { }
                    }
                    if (!isAlt && i === masterid && altUrl && !self._lmAltFullMode) triggerPrimaryFailover();
                    return;
                }
                constructorFailed = false;
                self.sockets[i] = so;
                so._lmOpened = false;
                so._lmAltFullActive = false;
                so._lmProtoReady = false;
                so._lmAliasSentPid = 0;
                so._lmMetaMirrorSeq = -1;
                so._lmSpfxNickSent = false;
                so._lmConnGen = ++_lmRelaySockSeq;
                so._lmDiagEp = window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                if (so._lmConnGen > maxInnerGen) maxInnerGen = so._lmConnGen;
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
                            so.send(1);
                            if (isAlt) {
                                var p246 = new DataView(new ArrayBuffer(5));
                                p246.setUint8(0, 246);
                                p246.setUint32(1, (++altPingSeq) >>> 0, true);
                                clearPongTimer(so);
                                so.send(p246.buffer);
                                /* #225 3E: which ping waits, and since when (its pong's round trip) */
                                so._lmPingSeq = altPingSeq >>> 0;
                                so._lmPingAt = relayNow();
                                so._lmPongTimer = setTimeout(function () {
                                    so._lmPongTimer = null;
                                    if (_lmClosed || self.sockets[i] !== so || so.readyState !== 1) return;
                                    closeByLm(so, 'pong');
                                }, 6000);
                            }
                            so.imAlive();
                        } catch (e) {
                            /* Delta's socket: never closed by Legend Mod, its keepalive goes on (#230, as on 2026-11-23) */
                            if (isAlt) closeByLm(so, (so.bufferedAmount || 0) > 262144 ? 'backpressure' : 'send-error');
                            else so.imAlive();
                        }
                    }, 25 * 1000);
                };

                var openedAt = 0;
                so.onopen = function (): void {
                    if (_lmClosed || self.sockets[i] !== so) return;
                    openedAt = Date.now();
                    so._lmOpenedAt = relayNow();
                    /* #225 3E: the relay socket's recovery (its close to this open) for Legend Mod's role timing */
                    var _lmCPo = window.clientProfiler;
                    if (_lmCPo && _lmCPo.netOn) { try { _lmCPo.net.relayOpen(isAlt ? 1 : 0); } catch (eP) { } }
                    so._lmOpened = true;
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
                    /* Delta's socket has no ID watchdog (#230: it closed a socket whose opcode 0 came late and
                     * connected again); Agile takes over when Delta's socket closes */
                    if (self._lmAltFullMode) {
                        /* Primary reopened while Rust is active: prove readiness (opcode 0) before switching back */
                        replayMasterRecovery(so);
                        self.sendAll();
                        if (!_lmClosed && self.sockets[i] === so && so.readyState === 1) so.imAlive();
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
                        var op = Number(opcode);
                        if (op === 20) continue; /* metadata waits for opcode 0 ID assignment */
                        if (!isLegacyPrimaryPacket(new DataView(self.cached[opcode].buffer))) continue;
                        var out = packetForSocket(self.cached[opcode].buffer, so);
                        if (out && !_lmClosed && self.sockets[i] === so && so.readyState === 1) {
                            try { so.send(out); } catch (e) { break; }
                        }
                    }
                    self.sendAll();
                    if (!_lmClosed && self.sockets[i] === so && so.readyState === 1) so.imAlive();
                };
                so.onclose = function (ev?: CloseEvent): void {
                    if (_lmClosed || self.sockets[i] !== so) return;
                    //console.log('[Router]: disconnected', s);
                    var _lmCPc = window.clientProfiler;
                    if (_lmCPc && _lmCPc.netOn) { try { _lmCPc.net.relayClose(isAlt ? 1 : 0); } catch (eP) { } }
                    var wasReady = !!so._lmProtoReady;
                    so._lmPingAt = 0;
                    clearProtoTimer(so);
                    clearEchoTimer(so);
                    clearPongTimer(so);
                    clearDrainTimer(so);
                    so._lmOpened = false;
                    so._lmAltFullActive = false;
                    so._lmProtoReady = false;
                    so._lmAliasSentPid = 0;
                    so._lmMetaMirrorSeq = -1;
                    so._lmSpfxNickSent = false;
                    so.playerID = 0;
                    if (isAlt) {
                        clearAltSpfxTimer();
                        if (altSpfxBuf) altSpfxDirty = true;
                        altSpfxRetries = 0;
                        altRoomReadySeq = -1;
                        // Recovery cannot keep the full Agile roster from a
                        // disconnected generation. Extras mode must not flush Delta.
                        if (self._lmAltFullMode) flushTrackedPeers(altPeers);
                        else {
                            altPeers = {};
                            retireAllAgileOnly();
                        }
                        altBufferedPeers = {};
                        altBufferedCount = 0;
                        pendingMasterExtras = {};
                        pendingMasterExtrasCount = 0;
                        if (altIdx >= 0 && typeof self.sockets[altIdx] === 'object' && self.sockets[altIdx]) {
                            (self.sockets[altIdx] as LmInnerSocket)._lmAliasSentPid = 0;
                        }
                        emitSpfxReset(so._lmConnGen || relayGen);
                        emitVoiceReset('transport', so._lmConnGen || relayGen);
                    }
                    if (so.imAliveTimer !== null) clearTimeout(so.imAliveTimer);
                    so.imAliveTimer = null;
                    if (!isAlt && i === masterid && altUrl) {
                        triggerPrimaryFailover();
                    }
                    /* Reset backoff only after a stable connection, not a TCP open: an Agile socket may
                     * open and then be rejected during room replay (25 s), a primary relay that accepts and
                     * closes at once was retried every 5 s for good (60 s, as the Spect units) */
                    if (openedAt && Date.now() - openedAt >= (isAlt ? 25000 : 60000)) _lmRetryDelay = 0;
                    var _lmDelay = Math.min(60000, (_lmRetryDelay || 2500) * 2);
                    _lmRetryDelay = _lmDelay;
                    /* #230: never a shorter retry than the backoff; 5 primary attempts in a row without an ID: 5 min */
                    if (!isAlt && !wasReady) primaryRefusedRun++;
                    var capped = !isAlt && primaryRefusedRun >= 5;
                    if (capped) _lmDelay = Math.max(_lmDelay, 300000);
                    /* #254 / #264 DCE-14: relay close diagnostics captured BEFORE noteRelayClose clears so._lmCloseBy */
                    var _lmDiagBy = so._lmCloseBy || '';
                    var _lmDiagEmittedOp = false;
                    if (typeof window.lmDiagCode === 'function' && ((!isAlt && primaryRefusedRun === 5) || (isAlt && !wasReady))) {
                        var _lmRCode = ev && typeof ev.code === 'number' ? ev.code : -1;
                        var _lmRClose = _lmRCode < 0 ? 'unknown' : _lmRCode === 1000 ? 'normal' : _lmRCode === 1001 ? 'away' : _lmRCode === 1006 ? 'abnormal' : _lmRCode === 1008 ? 'policy'
                            : _lmRCode === 1009 ? 'too-big' : _lmRCode === 1011 ? 'server-error' : _lmRCode === 1012 ? 'restart' : _lmRCode === 1013 ? 'try-later'
                            : _lmRCode >= 4000 && _lmRCode <= 4999 ? 'app' : 'other';
                        var _lmRClean = ev && typeof ev.wasClean === 'boolean' ? (ev.wasClean ? 'yes' : 'no') : 'unknown';
                        var _lmROrigin = _lmDiagBy ? 'local' : (_lmRCode === 1008 ? 'policy' : (_lmRCode === 1006 || _lmRClean === 'no' ? 'abnormal' : _lmRCode > 0 ? 'remote' : 'unknown'));
                        var _lmROpenS = openedAt ? Math.max(0, Math.min(86400, Math.round((Date.now() - openedAt) / 1000))) : 0;
                        var _lmRRetryS = Math.max(0, Math.min(3600, Math.round(_lmDelay / 1000)));
                        var _lmRVis = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible';
                        var _lmRNet = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
                        var _lmDiagWhy = 'code-' + ((ev && typeof ev.code === 'number' && ev.code >= 0 && ev.code < 10000) ? ev.code : 0);
                        var _lmByTok = _lmDiagBy && /^(stall|echo|id|send|retired|close)$/.test(_lmDiagBy) ? _lmDiagBy : (_lmDiagBy ? 'other' : 'none');
                        var _lmREv: Record<string, string | number> = {
                            role: isAlt ? 'agile' : 'primary', close: _lmRClose, clean: _lmRClean, origin: _lmROrigin,
                            by: _lmByTok, ready: wasReady ? 'yes' : 'no',
                            server: typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.serverFamily === 'function' ? window.lmDiag.serverFamily(window.legendmod) : 'other',
                            tries: Math.max(0, Math.min(99, !isAlt ? primaryRefusedRun : 1)),
                            openS: _lmROpenS, retryS: _lmRRetryS, net: _lmRNet, vis: _lmRVis,
                            next: (!isAlt && primaryRefusedRun === 5) ? (altUrl ? 'agile-failover' : 'retry-5min') : 'retry-backoff'
                        };
                        if (_lmRCode >= 0 && _lmRCode <= 9999) _lmREv['closeCode'] = Math.floor(_lmRCode);
                        var _lmRelayEp = so._lmDiagEp || (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0);
                        so._lmDiagEp = _lmRelayEp;
                        if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.op === 'function') {
                            window.lmDiag.op('standby-server', (isAlt ? 'agile' : 'primary') + '-' + (wasReady ? 'ready' : 'unready'), 'failed', undefined, _lmRelayEp || undefined);
                            _lmDiagEmittedOp = true;
                        }
                        var _lmROwner: LmDiagOwnerState = { subject: 'relay', sockState: so.readyState === 0 ? 'connecting' : so.readyState === 1 ? 'open' : so.readyState === 2 ? 'closing' : 'closed' };
                        if (!isAlt && primaryRefusedRun === 5) window.lmDiagCode('relay.primary-refused', _lmDiagWhy, { 'try': String(primaryRefusedRun), next: altUrl ? 'agile-failover' : 'retry-5min' }, _lmREv, _lmRelayEp || undefined, _lmROwner);
                        else if (isAlt && !wasReady) window.lmDiagCode('relay.agile-unready', _lmDiagWhy, { next: 'retry-' + Math.round(_lmDelay / 1000) + 's' }, _lmREv, _lmRelayEp || undefined, _lmROwner);
                    }
                    noteRelayClose(so, isAlt, ev, so._lmOpenedAt ? Math.round(relayNow() - so._lmOpenedAt) : -1, wasReady, _lmDelay, capped, _lmDiagEmittedOp);
                    if (so._lmRetryTimer !== null) clearTimeout(so._lmRetryTimer);
                    so._lmRetryTimer = setTimeout(function () {
                        so._lmRetryTimer = null;
                        if (_lmClosed || self.sockets[i] !== so) return;
                        socketCloseListener();
                    }, _lmDelay);
                };
            };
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

        var masterid = this.sockets.push(LM_RELAY_PRIMARY_DEFAULT + query);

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
        (window as LmStandbyWindow)._lmRelayWrapperCtor = ws as unknown as typeof WebSocket;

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
    /* #225 3E: the Agile keepalive waiting for its pong: its id and send time (0: none) */
    _lmPingSeq?: number;
    _lmPingAt?: number;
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
    /* #230: bytes sent on the primary since the drain check's snapshot */
    _lmDrainSent?: number;
    /* #230 DR-01: the check of Legend Mod that closed this socket ('': not closed by Legend Mod) */
    _lmCloseBy?: LmRelayCloseBy;
    /* the monotonic time of its open (relayNow; 0: not opened) */
    _lmOpenedAt?: number;
    _lmOpened?: boolean;
    _lmDiagEp?: number;
    _lmAltFullActive?: boolean;
    _lmProtoReady?: boolean;
    _lmAliasSentPid?: number;
    /* #228: the metadata version (metaSeq) this Agile connection last got as a mirror of the extras mode */
    _lmMetaMirrorSeq?: number;
    _lmSpfxNickSent?: boolean;
    _lmConnGen?: number;
    bufferedAmount?: number;
    imAlive(): void;
    send(data: ArrayBuffer | number): void;
    close(): void;
}
interface LmWaveMessageEvent extends MessageEvent<ArrayBuffer> {
    lmRoute?: LmWaveRouteName;
    lmAltColorPid?: number;
    lmAltExtrasOnly?: boolean;
    lmSpfxReset?: boolean;
    lmSpfxDemote?: boolean;
    lmWaveRoomSeq?: number;
    lmWaveRelayGen?: number;
    lmExtPosOnly?: boolean;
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
interface LmRelayReadiness {
    mode: 'primary' | 'alt' | 'none';
    transportOpen: boolean;
    protoReady: boolean;
    roomRegistered: boolean;
    teammateSynced: boolean;
    peerCount: number;
    playerID: number;
    roomRev: number;
    /* the ready Agile connection (0 and 0: none): the relay generation and room registration its messages are
     * stamped with (lmWaveRelayGen, lmWaveRoomSeq), so a reader sees a reconnect or a new registration before
     * the next message (the Clan Warfare source, #221) */
    agileGen: number;
    agileRoomSeq: number;
    /* our id on each relay (0: none yet): Delta's socket and Agile's, whichever route the team list uses. AgarTool
     * sends both in its ogIds, so a teammate keyed by either one finds our AgarTool copy (owner report 2026-12-14) */
    deltaID: number;
    agileID: number;
}
/* #230 DR-01: what closed a relay socket. Legend Mod itself: 'local' (by: the check that closed it) or 'planned' (by:
 * teardown, the wrapper's close; agile-retire, Agile retired after the primary's recovery; no retry or recovery). Or
 * not: 'abnormal' a close without a clean close handshake (1006: network, proxy, server gone or a refused upgrade;
 * cause unknown), 'policy' the server's own policy close (1008), 'remote' any other close the server sent. A code
 * alone proves no ban */
type LmRelayCloseBy = '' | 'no-id' | 'echo' | 'drain' | 'backpressure' | 'send-error' | 'pong' | 'teardown' | 'agile-retire';
interface LmRelayCloseRecord {
    role: 'primary' | 'agile';
    gen: number;
    at: number;
    kind: 'local' | 'planned' | 'abnormal' | 'policy' | 'remote';
    /* the relay wrapper (application connection) the socket belonged to: a recovery counts only within it */
    wrapper: number;
    by: LmRelayCloseBy;
    code: number;
    clean: boolean;
    openMs: number;
    ready: boolean;
    retryMs: number;
    /* the primary's retry stretched to 5 min after 5 attempts in a row without an ID (#230) */
    capped: boolean;
    /* ms from this close until the role's next socket had its ID (opcode 0); -1: not yet */
    recoveredMs: number;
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
    sendAltCmdNow(data: ArrayBuffer): boolean;
    sendVoiceNow(data: ArrayBuffer): boolean;
    canSendVoice(): boolean;
    canSendAgile(): boolean;
    ensureVoiceSocket?(): boolean;
    canSendChat(): boolean;
    getRelayState(): LmRelayReadiness;
    agileTeamPid(pid: number): number;
    getRelayCloseLog(): LmRelayCloseRecord[];
    sendChatNow(data: ArrayBuffer): boolean;
    chatSendPartial(): boolean;
    sendAgileOnly(data: ArrayBuffer): void;
    hasLegacyDeltaPeers(): boolean;
    replayAgileOnlyPeers(): number;
    sendAll(): void;
}
interface LmStandbyWindow extends Window {
    recovery?: boolean;
    ogarioWS?: LmRelayWrapper | null;
    _lmRelayWrapperCtor?: typeof WebSocket;
    wsinjected?: boolean;
    /* optional override URL for the agile alternative relay socket */
    _lmAltRelayUrl?: string;
}
declare var FingerprintJS: {
    sources: Record<string, () => unknown>;
    load(options: Record<string, never>): Promise<{ get(): Promise<{ visitorId?: string }> }>;
};
