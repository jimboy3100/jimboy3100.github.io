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
        function packetForSocket(buffer: ArrayBuffer, socket: LmInnerSocket | undefined): ArrayBuffer | null {
            if (Object.prototype.toString.call(buffer) !== '[object ArrayBuffer]' || !buffer.byteLength) return null;
            var view = new DataView(buffer);
            var op = view.getUint8(0);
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
                var so = (self.sockets[i] = new self.WebSocket(relayUrl, weirdoitem ? weirdoitem : undefined) as unknown as LmInnerSocket);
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
                    if (so.master && typeof self.onopen === 'function') self.onopen();
                    for (var opcode in self.cached) {
                        var op = Number(opcode);
                        if (op === 20) continue; /* metadata waits for opcode 0 ID assignment */
                        var out = packetForSocket(self.cached[opcode].buffer, so);
                        if (out && !_lmClosed && self.sockets[i] === so && so.readyState === 1) {
                            try { so.send(out); } catch (e) { break; }
                        }
                    }
                    self.sendAll();
                    if (!_lmClosed && self.sockets[i] === so && so.readyState === 1) so.imAlive();
                };
                so.onclose = function (): void {
                    if (_lmClosed || self.sockets[i] !== so) return;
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
    onclose: (() => void) | null;
    onerror: (() => void) | null;
    isOpened(): boolean;
    imAliveTimer: ReturnType<typeof setTimeout> | null;
    _lmRetryTimer: ReturnType<typeof setTimeout> | null;
    imAlive(): void;
    send(data: ArrayBuffer | number): void;
    close(): void;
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
}
declare var FingerprintJS: {
    sources: Record<string, () => unknown>;
    load(options: Record<string, never>): Promise<{ get(): Promise<{ visitorId?: string }> }>;
};
