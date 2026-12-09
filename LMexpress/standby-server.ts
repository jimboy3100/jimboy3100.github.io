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
function lmRelayV7Url(legacyUrl?: string, customUrl?: string): string {
    try {
        var custom = (window as LmStandbyWindow)._lmRelayV7Url;
        if (typeof custom === 'string' && /^wss?:\/\/[^\s/]+/.test(custom)) return custom;
    } catch (e) { }
    if (typeof customUrl === 'string' && /\/delta7\b/i.test(customUrl)) return customUrl;
    var m = typeof legacyUrl === 'string' ? /^(wss?:\/\/[^/?#]+)/i.exec(legacyUrl) : null;
    return m ? m[1] + '/delta7?protocol=v1' : LM_RELAY_V7_URL;
}
var lmRelayV7Said: Record<string, boolean> = {};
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

        var isOgario = !!~url.indexOf('ogario');
        var wRelay = window as LmStandbyWindow;
        var isCustomRelay = !isOgario && typeof wRelay._lmNextRelay === 'string' && wRelay._lmNextRelay === url;
        if (isCustomRelay) { try { delete wRelay._lmNextRelay; } catch (e) { } }
        if (isOgario || isCustomRelay) {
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
                if (s.imAliveTimer !== null) clearTimeout(s.imAliveTimer);
                s.imAliveTimer = null;
                if (s._lmV7) s._lmV7.stop();
                s.onopen = s.onmessage = s.onclose = s.onerror = null;
                s.queue.length = 0;
                if (s.readyState < 2) {
                    try { s.close(); } catch (e) { }
                }
            });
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
            var head = self.sockets[0];
            var masterOpen = typeof head === 'object' && head !== null && head.isOpened();
            try {
                switch (opcode) {
                    case 0:
                        if (message.byteLength < 5) return;
                        this.playerID = message.getUint32(1, true);
                        if (typeof self.settedOnmsg === 'function' && (this.master || !masterOpen)) {
                            self.settedOnmsg(event);
                        }
                        return;
                    //todo: hello server toast
                    case 100:
                        if (!this.master && masterOpen && message.byteLength >= p + 2 && message.getInt16(p) == t)
                            try {
                                display(p + 6, message);
                            } catch (e) {
                                //console.error(typeof toastr/*,Failed display toast*/)
                            }
                        if (!this.master && masterOpen) return;
                        break;
                    case 20:
                    case 30:
                        if (!this.master && masterOpen) return;
                        break;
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

        this.send = function (this: LmRelayWrapper, data: ArrayBuffer): void {
            var message = new DataView(data);
            if (self._lmClosed || !message.byteLength) return;
            var opcode = message.getUint8(0);
            switch (opcode) {
                /* the life state: spawn 1, death 2 and join 3 share one entry, so a reopen tells the
                 * last of them (it cached the join only: a living player was told as joined, not alive) */
                case 1:
                case 2:
                    if (message.byteLength === 1) self.cached[3] = new DataView(message.buffer.slice(0));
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
                    break;
            }

            socketsEach(function (entry) {
                if (typeof entry === 'string') return;
                var s = entry;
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
                        var out = packetForSocket(data, s);
                        if (!out) continue;
                        try {
                            s.send(out);
                        } catch (e) {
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
            var socketCloseListener = function (): void {
                if (_lmClosed) return;
                var useV7 = i === masterid && lmRelayV7Wanted();
                /* /delta7 gets no subprotocol: Delta's is its own transformed fingerprint, never imitated */
                var so = (self.sockets[i] = (useV7 ? new self.WebSocket(lmRelayV7Url(relayUrl, isCustomRelay ? url : undefined)) : new self.WebSocket(relayUrl, weirdoitem ? weirdoitem : undefined)) as unknown as LmInnerSocket);
                so._lmV7 = useV7 ? v7Transport(so) : null;
                so.master = (self.sockets.length === 1) || (masterid == i); //(s.indexOf('ogario.eu') > -1)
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
                    /* /delta7: Delta's handshake first; the party data below only fills its state */
                    if (so._lmV7) so._lmV7.onOpen();
                    var appOpen = false;
                    if (so.master && typeof self.onopen === 'function') {
                        appOpen = true;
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
                    so.playerID = 0;
                    if (so.imAliveTimer !== null) clearTimeout(so.imAliveTimer);
                    so.imAliveTimer = null;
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
            var v7NextGen = 0;
            function v7Transport(so: LmInnerSocket): LmRelayV7 {
                var C = lmPpv7Codec;
                var gen = ++v7NextGen;
                var peers: Record<number, number> = {}, peerCount = 0;
                var units: Record<number, LmV7Unit> = {};
                var pendingTabs: Record<number, { slot: number; roomGen: number }> = {};
                var ownPids: Record<number, number> = {};
                var tabSeq = 1;
                var tabBase = Math.floor(Math.random() * 2000000000) + 1;
                function allocTab(): number {
                    var t = ((tabBase + (tabSeq++)) % 2147483646) + 1;
                    while (t in pendingTabs) t = ((tabBase + (tabSeq++)) % 2147483646) + 1;
                    return t;
                }
                var chatRecent: { u: number; p: number; t: number; n: string; m: string; at: number }[] = [];
                var st: LmRelayV7 = {
                    gen: gen, roomGen: 1, activeSlot: 1, appJoined: false, appPid: 0,
                    conn: -1, tab: allocTab(), pid: 0,
                    nick: '', skin: '', cColor: null, pColor: null, x: null, y: null, mass: 0, alive: false,
                    room: ['', '', '', 'FFA', ''], token16: false, seen16Since9: false, lastRawToken9: '', roomSent: '',
                    timer: null, roomTimer: null, openedAt: 0, firstOp: -1,
                    stop: stop, onOpen: onOpen, onClose: onClose, onData: onData, fromApp: fromApp,
                    updateUnit: updateUnit, removeUnit: retireUnit, setActiveSlot: setActiveSlot
                };
                function ensureUnit(slot: number, seedMain?: boolean): LmV7Unit {
                    if (slot < 1 || slot > 6) slot = 1;
                    if (units[slot]) return units[slot]!;
                    var isFirst = slot === 1 && seedMain !== false && !units[1];
                    var u: LmV7Unit = {
                        slot: slot,
                        tab: isFirst ? st.tab : allocTab(),
                        pid: 0,
                        roomGen: st.roomGen,
                        pending: false,
                        retired: false,
                        fromBlock: false,
                        nick: slot === 1 ? st.nick : '',
                        skin: slot === 1 ? st.skin : '',
                        cColor: slot === 1 ? st.cColor : null,
                        pColor: slot === 1 ? st.pColor : null,
                        x: slot === 1 ? st.x : null,
                        y: slot === 1 ? st.y : null,
                        mass: slot === 1 ? st.mass : 0,
                        alive: slot === 1 ? st.alive : false,
                        sent: {}
                    };
                    units[slot] = u;
                    return u;
                }
                ensureUnit(1, true);
                /* no handshake and registration within 8 s: fall back */
                st.timer = setTimeout(function () {
                    st.timer = null;
                    if (live() && !st.pid) fallback('timeout');
                }, 8000);
                return st;

                function live(): boolean {
                    return !_lmClosed && self.sockets[i] === so && so._lmV7 === st && st.gen === gen;
                }
                function stop(): void {
                    if (st.timer !== null) clearTimeout(st.timer);
                    if (st.roomTimer !== null) clearTimeout(st.roomTimer);
                    st.timer = st.roomTimer = null;
                }
                function currentActiveSlot(): number {
                    try {
                        var reg = (window as LmStandbyWindow).lmMbPlayers;
                        if (reg && typeof reg.activeSlot === 'number' && reg.activeSlot >= 1 && reg.activeSlot <= 6) {
                            st.activeSlot = reg.activeSlot;
                        }
                    } catch (e) { }
                    return st.activeSlot;
                }
                function hasRegistered(): boolean {
                    for (var k in ownPids) if (ownPids[k]) return true;
                    return false;
                }
                function syncPrimaryPid(): void {
                    var act = units[currentActiveSlot()];
                    if (act && act.pid) {
                        st.pid = act.pid;
                        so.playerID = act.pid;
                        return;
                    }
                    for (var s = 1; s <= 6; s++) {
                        if (units[s] && units[s]!.pid) {
                            st.pid = units[s]!.pid;
                            so.playerID = st.pid;
                            return;
                        }
                    }
                    st.pid = 0;
                    so.playerID = 0;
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
                function clearPeers(notify: boolean): void {
                    var ids: number[] = [];
                    for (var k in peers) {
                        var id = +k;
                        if (id > 0) ids.push(id);
                    }
                    peers = {};
                    peerCount = 0;
                    if (notify && ids.length) {
                        var rm = C.v7RemoveList(ids);
                        if (rm) deliver(rm);
                    }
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
                    clearPeers(true);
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
                    pendingTabs = {};
                    ownPids = {};
                    units = {};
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
                    if (!hasRegistered()) {
                        fallback('closed', ev);
                        return true;
                    }
                    stop();
                    pendingTabs = {};
                    return false;
                }
                function peer(pid: number, conn: number): void {
                    if (ownPids[pid]) return;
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
                function requestUnitReg(u: LmV7Unit): void {
                    if (!live() || st.conn < 0 || u.retired || u.pid || u.pending) return;
                    u.pending = true;
                    u.roomGen = st.roomGen;
                    pendingTabs[u.tab] = { slot: u.slot, roomGen: st.roomGen };
                    out(C.v7RegisterTab(u.tab));
                }
                function retireUnit(slot: number): void {
                    var u = units[slot];
                    if (!u) return;
                    u.retired = true;
                    delete pendingTabs[u.tab];
                    u.pending = false;
                    delete units[slot];
                    if (u.pid) {
                        var oldPid = u.pid;
                        delete ownPids[oldPid];
                        out(C.v7RemoveTab(oldPid));
                        if (st.pid === oldPid) syncPrimaryPid();
                    }
                }
                function buildUnitOut(u: LmV7Unit, full: boolean): LmV7Out | null {
                    if (!u || u.retired || !u.pid || st.conn < 0 || !live()) return null;
                    /* quadrant: always -1 (unknown), as Delta when it cannot tell. Delta's quadrant is its own
                     * orientation vote (4 slots); LM computes none of that kind and never votes in it */
                    var q = -1, s = u.sent;
                    var rec: LmV7Out = { playerID: u.pid, clientID: st.conn };
                    if (full || s.nick !== u.nick) rec.nick = s.nick = u.nick;
                    if (full || s.skin !== u.skin) rec.customSkin = s.skin = u.skin;
                    if (u.cColor !== null && (full || s.cColor !== u.cColor)) rec.customColor = s.cColor = u.cColor;
                    if (u.pColor !== null && (full || s.pColor !== u.pColor)) rec.pColor = s.pColor = u.pColor;
                    if (u.x !== null && u.y !== null && (full || s.x !== u.x || s.y !== u.y || s.mass !== u.mass)) {
                        rec.x = s.x = u.x;
                        rec.y = s.y = u.y;
                        rec.mass = s.mass = u.mass;
                    }
                    if (full || s.alive !== u.alive) rec.alive = s.alive = u.alive;
                    if (full || s.quad !== q) rec.quadrant = s.quad = q;
                    if (u.slot === currentActiveSlot()) {
                        st.nick = u.nick; st.skin = u.skin; st.cColor = u.cColor; st.pColor = u.pColor;
                        st.x = u.x; st.y = u.y; st.mass = u.mass; st.alive = u.alive;
                    }
                    return rec;
                }
                /* our 16 record(s): what changed since the last one (all of it after the registration) */
                function players(full: boolean, targetUnit?: LmV7Unit): void {
                    var u = targetUnit || ensureUnit(currentActiveSlot());
                    var rec = buildUnitOut(u, full);
                    if (!rec) return;
                    var b = C.v7PlayersBatch([rec]);
                    if (b) out(b);
                }
                function publishUnitsBatch(list: LmV7Unit[], full: boolean): void {
                    if (!live() || st.conn < 0 || !list.length) return;
                    var recs: LmV7Out[] = [];
                    for (var idx = 0; idx < list.length; idx++) {
                        var rec = buildUnitOut(list[idx]!, full);
                        if (rec) recs.push(rec);
                    }
                    var b = C.v7PlayersBatch(recs);
                    if (b) out(b);
                }
                function setActiveSlot(slot: number): void {
                    if (!(slot >= 1 && slot <= 6) || !live()) return;
                    st.activeSlot = slot;
                    var u = ensureUnit(slot);
                    if (st.conn >= 0) {
                        if (u.pid) syncPrimaryPid();
                        else if (!u.pending) requestUnitReg(u);
                    }
                }
                function updateUnit(slot: number, patch: LmV7UnitPatch): void {
                    if (!(slot >= 1 && slot <= 6) || !live()) return;
                    var u = ensureUnit(slot);
                    if (patch.nick !== undefined) u.nick = patch.nick;
                    if (patch.skin !== undefined) u.skin = patch.skin;
                    if (patch.cColor !== undefined) u.cColor = patch.cColor;
                    if (patch.pColor !== undefined) u.pColor = patch.pColor;
                    if (patch.x !== undefined) u.x = patch.x;
                    if (patch.y !== undefined) u.y = patch.y;
                    if (patch.mass !== undefined) u.mass = patch.mass;
                    if (patch.alive !== undefined) u.alive = patch.alive;
                    if (st.conn >= 0) {
                        if (u.pid) players(false, u);
                        else if (!u.pending) requestUnitReg(u);
                    }
                }
                function onRoomFieldChange(prevKey: string): void {
                    var nextKey = st.room.join('\n');
                    if (nextKey === prevKey) return;
                    /* A room change after an in-flight tab registration or previous room advances roomGen
                     * so stale pre-change opcode 1 callbacks cannot resurrect/bind to the new room. */
                    if (st.roomSent !== '' || Object.keys(pendingTabs).length > 0) {
                        st.roomGen++;
                        for (var s = 1; s <= 6; s++) {
                            var u = units[s];
                            if (u && u.pending) {
                                u.pending = false;
                                u.tab = allocTab();
                            }
                        }
                    }
                }
                /* the room once the connection is established, at most once per turn (LM sends its parts
                 * one by one: 11, 15, 16, then 9) and only when it changed, unless forced */
                function sendRoom(force: boolean): void {
                    if (!live() || st.conn < 0) return;
                    var r = st.room, key = r.join('\n');
                    if (!force && key === st.roomSent) return;
                    var changedRoom = st.roomSent !== '' && key !== st.roomSent;
                    st.roomSent = key;
                    if (changedRoom) clearPeers(true);
                    out(C.v7Room(r[0], r[1], r[2], r[3], r[4]));
                    if (changedRoom) {
                        for (var s = 1; s <= 6; s++) {
                            var u = units[s];
                            if (u && !u.retired && !u.pid && !u.pending) requestUnitReg(u);
                        }
                    }
                }
                function queueRoom(): void {
                    if (st.roomTimer !== null) return;
                    st.roomTimer = setTimeout(function () {
                        st.roomTimer = null;
                        sendRoom(false);
                    }, 0);
                }
                /* UTF-16 units from byte at to the end (strToBuff, no end mark), at most 1024 */
                function unitsText(v: DataView, at: number): string {
                    var s = '';
                    for (var o = at; o + 1 < v.byteLength && s.length < 1024; o += 2) s += String.fromCharCode(v.getUint16(o, true));
                    return s;
                }
                function color(s: string): number | null {
                    return /^#[0-9a-fA-F]{6}$/.test(s) ? parseInt(s.slice(1), 16) : null;
                }
                function mbSlotActive(slot: number): boolean {
                    try {
                        var list = (window as LmStandbyWindow).lmMbUnits && (window as LmStandbyWindow).lmMbUnits!();
                        if (!Array.isArray(list)) return false;
                        for (var k = 0; k < list.length; k++) {
                            var item = list[k] as { slotId?: number } | null;
                            if (item && (item.slotId || 2) === slot) return true;
                        }
                    } catch (e) { }
                    return false;
                }
                function fromApp(data: ArrayBuffer): void {
                    if (!live() || !data || !data.byteLength) return;
                    try {
                        var v = new DataView(data), op = v.getUint8(0);
                        var act = ensureUnit(currentActiveSlot());
                        switch (op) {
                            case 1: /* spawn */
                            case 2: /* death */
                                act.alive = op === 1;
                                st.alive = act.alive;
                                players(false, act);
                                return;
                            case 10: act.nick = unitsText(v, 1); st.nick = act.nick; players(false, act); return;
                            case 12: act.skin = unitsText(v, 1); st.skin = act.skin; players(false, act); return;
                            case 13: act.cColor = color(unitsText(v, 1)); st.cColor = act.cColor; players(false, act); return;
                            case 14: act.pColor = color(unitsText(v, 1)); st.pColor = act.pColor; players(false, act); return;
                            case 11: {
                                var pk11 = st.room.join('\n');
                                st.room[1] = unitsText(v, 1).substring(0, 255);
                                onRoomFieldChange(pk11);
                                queueRoom();
                                return;
                            }
                            case 15: {
                                var pk15 = st.room.join('\n');
                                st.room[4] = unitsText(v, 1).substring(0, 255);
                                onRoomFieldChange(pk15);
                                queueRoom();
                                return;
                            }
                            case 16: { /* the server token as Delta's token (base64 where Delta's is) */
                                var pk16 = st.room.join('\n');
                                st.room[0] = unitsText(v, 1).substring(0, 255);
                                st.token16 = true;
                                st.seen16Since9 = true;
                                onRoomFieldChange(pk16);
                                queueRoom();
                                return;
                            }
                            case 17: {
                                var pk17 = st.room.join('\n');
                                st.room[2] = unitsText(v, 1).substring(0, 255);
                                onRoomFieldChange(pk17);
                                queueRoom();
                                return;
                            }
                            case 18: {
                                var pk18 = st.room.join('\n');
                                st.room[3] = unitsText(v, 1).substring(0, 255);
                                onRoomFieldChange(pk18);
                                queueRoom();
                                return;
                            }
                            case 9: { /* LM's room: 5 x (u8 length, UTF-16): token, tag, region, raw mode, party */
                                var f: string[] = [], o = 1;
                                for (var n = 0; n < 5; n++) {
                                    if (o >= v.byteLength) return;
                                    var len = v.getUint8(o++), s = '';
                                    if (o + len * 2 > v.byteLength) return;
                                    for (var k = 0; k < len; k++, o += 2) s += String.fromCharCode(v.getUint16(o, true));
                                    f.push(s);
                                }
                                var pk9 = st.room.join('\n');
                                if (!st.seen16Since9 && f[0] !== st.lastRawToken9) st.token16 = false;
                                st.lastRawToken9 = f[0]!;
                                st.seen16Since9 = false;
                                if (!st.token16) st.room[0] = f[0]!;
                                st.room[1] = f[1]!;
                                if (f[2]) st.room[2] = f[2];
                                st.room[3] = C.modeLabel(f[3]!);
                                st.room[4] = f[4]!;
                                onRoomFieldChange(pk9);
                                queueRoom();
                                return;
                            }
                            case 20: {
                                var d = C.read20(v);
                                if (!d) return;
                                act.nick = d.nick;
                                act.skin = d.skinURL;
                                act.cColor = color(d.customColor);
                                act.pColor = color(d.defaultColor);
                                st.nick = act.nick; st.skin = act.skin; st.cColor = act.cColor; st.pColor = act.pColor;
                                players(false, act);
                                return;
                            }
                            case 30: { /* active player's 17 bytes + optional 0x4C Multibox units block */
                                if (v.byteLength < 17) return;
                                var dirty: LmV7Unit[] = [];
                                var actSlot = act.slot;
                                act.x = v.getInt32(5, true);
                                act.y = v.getInt32(9, true);
                                act.mass = v.getUint32(13, true);
                                st.x = act.x; st.y = act.y; st.mass = act.mass;
                                dirty.push(act);
                                if (v.byteLength >= 20 && v.getUint8(17) === 0x4C && v.getUint8(18) === 1) {
                                    var cnt = v.getUint8(19), off = 20, bi = 0;
                                    if (cnt <= 5) {
                                        var blockOk = true;
                                        var parsed: { slot: number; x: number; y: number; mass: number; nick: string }[] = [];
                                        for (bi = 0; bi < cnt; bi++) {
                                            if (off + 14 > v.byteLength) { blockOk = false; break; }
                                            var bLen = v.getUint8(off + 13);
                                            if (bLen > 15 || off + 14 + bLen * 2 > v.byteLength) { blockOk = false; break; }
                                            var bNick = '';
                                            for (var ci = 0; ci < bLen; ci++) bNick += String.fromCharCode(v.getUint16(off + 14 + ci * 2, true));
                                            parsed.push({
                                                slot: v.getUint8(off),
                                                x: v.getInt32(off + 1, true),
                                                y: v.getInt32(off + 5, true),
                                                mass: v.getUint32(off + 9, true),
                                                nick: bNick
                                            });
                                            off += 14 + bLen * 2;
                                        }
                                        if (blockOk && off === v.byteLength) {
                                            var seenSlots: Record<number, boolean> = {};
                                            for (bi = 0; bi < parsed.length; bi++) {
                                                var pr = parsed[bi]!;
                                                if (!(pr.slot >= 1 && pr.slot <= 6) || pr.slot === actSlot || seenSlots[pr.slot]) continue;
                                                seenSlots[pr.slot] = true;
                                                var mu = ensureUnit(pr.slot, false);
                                                mu.fromBlock = true;
                                                mu.x = pr.x;
                                                mu.y = pr.y;
                                                mu.mass = pr.mass;
                                                mu.alive = true;
                                                mu.nick = pr.nick;
                                                if (st.conn >= 0 && !mu.pid && !mu.pending) requestUnitReg(mu);
                                                dirty.push(mu);
                                            }
                                            for (var slotNum = 1; slotNum <= 6; slotNum++) {
                                                if (slotNum === actSlot || seenSlots[slotNum]) continue;
                                                var rem = units[slotNum];
                                                if (!rem || !rem.fromBlock) continue;
                                                if (mbSlotActive(slotNum)) {
                                                    rem.alive = false;
                                                    dirty.push(rem);
                                                } else {
                                                    retireUnit(slotNum);
                                                }
                                            }
                                        }
                                    }
                                }
                                publishUnitsBatch(dirty, false);
                                return;
                            }
                            case 100: {
                                if (v.byteLength < 10) return;
                                var type = v.getUint8(1), target = v.getUint32(6, true), line = unitsText(v, 10);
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
                                var senderPid = act.pid || st.pid;
                                if (!senderPid || st.conn < 0) return;
                                /* Delta shows no line whose nick is empty or over 15 characters */
                                var sep = line.indexOf(': ');
                                var nick = Array.from(sep >= 0 ? line.slice(0, sep) : '').slice(0, 15).join('') || 'Unnamed';
                                out(C.v7Chat(1, st.conn, senderPid, 0, nick, sep >= 0 ? line.slice(sep + 2) : line));
                                return;
                            }
                            case 45: {
                                var wavePid = act.pid || st.pid;
                                if (v.byteLength < 14 || !wavePid || st.conn < 0) return;
                                out(C.v7Wave(st.conn, wavePid, v.getUint8(5), v.getInt32(6, true), v.getInt32(10, true)));
                                return;
                            }
                        }
                        /* 0 and 5 (LM's handshake), 3 (join), 41 and 42 (LM's sector request and answer, not
                         * Delta's orientation vote): no /delta7 form */
                    } catch (e) { }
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
                                for (var s = 1; s <= 6; s++) {
                                    var reqU = units[s];
                                    if (reqU && !reqU.retired && !reqU.pid) requestUnitReg(reqU);
                                }
                                sendRoom(true);
                                return;
                            case 1: { /* a tab registered: our player id */
                                if (v.byteLength < 7) return;
                                var cb = v.getUint32(1, true), pid = v.getUint16(5, true);
                                var pend = pendingTabs[cb];
                                if (pend) delete pendingTabs[cb];
                                var regU = pend ? units[pend.slot] : undefined;
                                if (!pend || !regU || regU.retired || regU.tab !== cb || pend.roomGen !== st.roomGen || regU.pid || !pid || ownPids[pid]) {
                                    if (pid && !ownPids[pid]) out(C.v7RemoveTab(pid));
                                    return;
                                }
                                regU.pending = false;
                                regU.pid = pid;
                                ownPids[pid] = regU.slot;
                                if (!st.pid || regU.slot === currentActiveSlot()) {
                                    st.pid = pid;
                                    so.playerID = pid;
                                }
                                if (st.timer !== null) clearTimeout(st.timer);
                                st.timer = null;
                                if (!st.appJoined) {
                                    st.appJoined = true;
                                    st.appPid = pid;
                                    var id = new DataView(new ArrayBuffer(5));
                                    id.setUint8(0, 0);
                                    id.setUint32(1, pid, true);
                                    deliver(id.buffer);
                                    /* the application answers LM's 1 with its player data (20) */
                                    deliver(new Uint8Array([1]).buffer);
                                }
                                players(true, regU);
                                return;
                            }
                            case 12: {
                                if (v.byteLength < 3) return;
                                var rmIds: number[] = [], rOff = 1;
                                while (rOff + 1 < v.byteLength && rmIds.length < 512) {
                                    var rp = v.getUint16(rOff, true);
                                    rOff += 2;
                                    if (!rp) break;
                                    if (rp in peers) { delete peers[rp]; if (peerCount > 0) peerCount--; }
                                    if (!ownPids[rp]) rmIds.push(rp);
                                }
                                var rmOut = C.v7RemoveList(rmIds);
                                if (rmOut) deliver(rmOut);
                                return;
                            }
                            case 16: {
                                var kept = C.v7Without16(v, ownPids, function (rec) {
                                    if (rec.clientID !== undefined) peer(rec.playerID, rec.clientID);
                                });
                                if (kept) deliver(kept === v ? buf : kept.buffer as ArrayBuffer);
                                return;
                            }
                            case 25: {
                                var c = C.v7ReadChat(v);
                                if (!c) return;
                                var nowC = Date.now();
                                for (var ci = 0; ci < chatRecent.length; ci++) {
                                    var cr = chatRecent[ci]!;
                                    if (nowC - cr.at < 400 && cr.u === c.userID && cr.p === c.playerID && cr.t === c.type && cr.n === c.nick && cr.m === c.text) return;
                                }
                                if (chatRecent.length >= 8) chatRecent.shift();
                                chatRecent.push({ u: c.userID, p: c.playerID, t: c.type, n: c.nick, m: c.text, at: nowC });
                                var chatPid = ownPids[c.playerID] ? (st.appPid || st.pid || c.playerID) : c.playerID;
                                deliver(lmChat(c.type === 2 ? 102 : 101, chatPid, c.targetID, c.nick + ': ' + c.text));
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
                            case 45: { /* our echo carries our player id twice, as LM's own waves do (lmWaveSeen) */
                                if (v.byteLength < 14) return;
                                var w = buf.slice(0);
                                var wv = new DataView(w);
                                var wConn = wv.getUint16(1, true), wPid = wv.getUint16(3, true);
                                if (wConn === st.conn && ownPids[wPid]) {
                                    var echoPid = st.appPid || st.pid || wPid;
                                    wv.setUint16(1, echoPid, true);
                                    wv.setUint16(3, echoPid, true);
                                }
                                deliver(w);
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

        var defaultWsUrl = ('wss://snez.dev:8080/ws' + query).replace('snez.dev:8080', 'chat.delt.io');
        try {
            var overrideWs = wRelay._lmRelayWsUrl;
            if (typeof overrideWs === 'string' && /^wss?:\/\/[^\s/]+/.test(overrideWs)) defaultWsUrl = overrideWs;
            else if (isCustomRelay && /^wss?:\/\/[^\s/]+/i.test(url)) {
                defaultWsUrl = /\/delta7(?:[?#].*)?$/i.test(url) ? url.replace(/\/delta7(?:[?#].*)?$/i, '/ws' + query) : url;
            }
        } catch (e) { }
        //this.sockets.push(this.url)
        var masterid = this.sockets.push(defaultWsUrl);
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
    imAlive(): void;
    send(data: ArrayBuffer | number): void;
    close(): void;
    /* the /delta7 transport (relayDeltaV7), null on /ws */
    _lmV7?: LmRelayV7 | null;
}
type LmRelayV7Reason = 'captcha' | 'disconnect' | 'timeout' | 'closed';
interface LmV7UnitPatch {
    nick?: string;
    skin?: string;
    cColor?: number | null;
    pColor?: number | null;
    x?: number | null;
    y?: number | null;
    mass?: number;
    alive?: boolean;
}
interface LmV7Unit {
    slot: number;
    tab: number;
    pid: number;
    roomGen: number;
    pending: boolean;
    retired: boolean;
    fromBlock: boolean;
    nick: string;
    skin: string;
    cColor: number | null;
    pColor: number | null;
    x: number | null;
    y: number | null;
    mass: number;
    alive: boolean;
    sent: LmRelayV7Sent;
}
/* one /delta7 socket's state (v7Transport): generation, per-unit ownership, what LM's packets said, the room */
interface LmRelayV7 {
    gen: number;
    roomGen: number;
    activeSlot: number;
    appJoined: boolean;
    appPid: number;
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
    seen16Since9: boolean;
    lastRawToken9: string;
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
    updateUnit(slot: number, patch: LmV7UnitPatch): void;
    removeUnit(slot: number): void;
    setActiveSlot(slot: number): void;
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
    /* set by the application: its onopen sends all of the open-time state, no cache replay after it */
    _lmOpenOwner?: boolean;
    settedOnmsg?: ((event: MessageEvent<ArrayBuffer>) => void) | null | undefined;
    onmessage?: ((event: MessageEvent<ArrayBuffer>) => void) | null | undefined;
    onopen?: (() => void) | null;
    close(): void;
    newOnmsg(this: LmInnerSocket, event: MessageEvent<ArrayBuffer>): void;
    send(data: ArrayBuffer): void;
    sendAll(): void;
}
interface LmStandbyWindow extends Window {
    recovery?: boolean;
    ogarioWS?: LmRelayWrapper | null;
    wsinjected?: boolean;
    lmMbUnits?: () => unknown[];
    _lmRelayV7Url?: string;
    _lmRelayWsUrl?: string;
    _lmNextRelay?: string;
    /* why this page's /delta7 relay fell back to /ws (lmRelayV7Wanted is false then) */
    _lmRelayV7Off?: LmRelayV7Reason;
}
declare var FingerprintJS: {
    sources: Record<string, () => unknown>;
    load(options: Record<string, never>): Promise<{ get(): Promise<{ visitorId?: string }> }>;
};
