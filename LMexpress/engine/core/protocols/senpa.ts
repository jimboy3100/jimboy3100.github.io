// @ts-check
/* senpa.js — the Senpa protocol adapter (#80 A6, registry.js). Moved whole out of the Senpa branches of
 * LM.onOpen (ws-client.js: no client hello, the server's Init comes first; the 5 s ping, opcode 30) and
 * LM.onMessage (ws-receive.js: its own little-endian reader over opcodes 0 Init, 1 Map resize,
 * 7 Captcha, 8 Handshake done, 10 Clients, 11 Players, 20 World update through _lmSenpaWorldWalk,
 * 21 Leaderboard, 22 Minimap, 23 Spectate point, 30 Pong, 5 Time left; 40-43 skipped). Senpa games
 * are not recorded: their messages never reach handleMessage (LmUnrecordedServerType). A message cut
 * short is counted by _lmBadPacket. Its connect step (LM.connect, ws-client.js) loads the WASM module and opens its socket; the client,
 * player and auth state stays on the connection (_senpaClients, _senpaPlayers, _senpaAuthSent).
 */
(function () {
    var application = window.application;
    var ogario = window.ogario;
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

    /* The Senpa WASM module (a third-party file, developers/audit/vendor.json) through the feature
     * loader (a plain URL, no version query): resolved once _SenpaModule.create exists (the
     * module initialises after its script ran: 100 ms polls, 10 s at most). A failed load or init
     * rejects and clears window._senpaModuleLoad, so the next connect() tries again (the loader loads
     * a failed script again). null without the loader: no script is injected by hand. */
    /** @returns {Promise<void> | null} */
    function lmSenpaModuleLoad(): Promise<void> | null {
        var loader = window._lmLoader;
        if (!loader || typeof loader.load !== 'function') return null;
        console.log('%c[Senpa]%c Loading WASM module...', 'color:#fa3', 'color:inherit');
        var p = loader.load('senpaModule', 'https://www.legendmod.ml/LMexpress/engine/senpa_module.js').then(function () {
            return new Promise<void>(function (resolve, reject) {
                // WASM module needs time to initialize (onRuntimeInitialized)
                var _waitStart = Date.now();
                var _waitForInit = setInterval(function() {
                    if (window._SenpaModule && window._SenpaModule.create) {
                        clearInterval(_waitForInit);
                        console.log('%c[Senpa]%c WASM module ready', 'color:#fa3', 'color:inherit');
                        resolve();
                    } else if (Date.now() - _waitStart > 10000) {
                        clearInterval(_waitForInit);
                        reject(new Error(lmT('game1.senpa.noInit')));
                    }
                }, 100);
            });
        }, function () {
            throw new Error(lmT('game1.senpa.noLoad'));
        });
        /* A failed load may be retried by the next connect(). */
        p.catch(function () {
            window._senpaModuleLoad = null;
        });
        return p;
    }

    adapters.senpa = {
        name: 'senpa',
        /* no hello: the server sends Init first (onMessage); the ping starts now */
        onOpen(conn) {
            conn.connectionOpened = true;
            // Start Senpa ping interval (every 5 seconds)
            var self = conn;
            if (conn._senpaPingInterval) clearInterval(conn._senpaPingInterval);
            conn._senpaPingInterval = setInterval(function () {
                if (self.isSocketOpen()) {
                    var pw = new ArrayBuffer(1);
                    var pv = new DataView(pw);
                    pv.setUint8(0, 30); // Senpa ping opcode
                    /* #125 NET-03: the round trip starts only for a ping that was queued */
                    if (lmSendViewBytes(self.socket, pv)) self.pingTime = Date.now();
                }
            }, 5000);
            console.log('%c[Senpa]%c Connected, waiting for server init', 'color:#fa3', 'color:inherit');
        },
        /* the socket of connect(): Senpa requires its WASM module (senpa_module.js, the anti-cheat
         * protocol), loaded once through the feature loader; its socket is the module's create() */
        connect(conn, url, seq) {
            // Delta rewrites mi.com → senpa.io (mi.com is an alias)
            url = url.replace('mi.com', 'senpa.io');
            conn.ws = url;
            var self = conn;
            /* the client and player stores and the auth flag (_senpaClients: clientID -> {name, color, team,
             * isBot}, _senpaPlayers: playerID -> {clientID, color, skin}) were reset by connect() right before
             * this step (ws-client.ts _lmConnResetServer, #266 FX-WORLD-19: once) */

            /* The WASM load is async: a later connect() (another server, or another
             * Senpa room) must win, and an old socket's callbacks must not reach app. */
            function _senpaLive() {
                return self._connectSeq === seq && self.serverType === 'senpa';
            }
            /* the WASM module did not load (toast: the first try only, the uiNotice hook) or has no
             * create(): this connect never opens a socket, so it fails as one that never opened
             * (connecting > closing > reconnect-wait, the usual retries; it stayed connecting for good) */
            /** @param {string} msg @param {boolean} toast */
            function _senpaFail(msg: string, toast: boolean) {
                console.error('%c[Senpa]%c ' + msg, 'color:#fa3', 'color:inherit');
                if (!_senpaLive()) return;
                if (toast && !self._reconnAttempts && typeof self._lmUiNotice === 'function') self._lmUiNotice('error', msg);
                if (self._lmConnState === 'connecting') self.onClose({ code: 1006, reason: msg });
            }
            function _senpaDoConnect() {
                if (!_senpaLive()) return;
                var SenpaModule = window._SenpaModule;
                if (!SenpaModule || !SenpaModule.create) {
                    _senpaFail('WASM module not loaded or missing create()', false);
                    return;
                }
                /* Query as Delta / the official client: po = page host, tid = 32-hex id made once per session. */
                if (!window._senpaTid) {
                    var tidBytes = crypto.getRandomValues(new Uint8Array(16));
                    window._senpaTid = Array.from(tidBytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
                }
                var senpaPo = location.host || 'unknown';
                if (location.pathname.startsWith('/web/mobile') && !senpaPo.startsWith('mobile.')) senpaPo += '/mobile';
                var senpaUrl = url + '?' + new URLSearchParams({ po: senpaPo, tid: window._senpaTid }).toString();
                // Module.create() wraps WebSocket with anti-cheat WASM layer
                /** @type {WebSocket | null} the WASM socket (a WebSocket-like object of senpa_module.js) */
                var senpaSock: WebSocket | null = null;
                /* not ours either once the connection watchdog closed it (_lmConnWatchClosed): it stays
                 * app.socket, as after any close, but onClose already ran for it */
                var _senpaOurs = function () {
                    return _senpaLive() && (senpaSock === null || (self.socket === senpaSock && self._lmConnWatchClosed !== senpaSock));
                };
                senpaSock = SenpaModule.create(
                    senpaUrl,
                    /** @param {unknown} _a */
                    function onOpen(_a: unknown) {
                        // Defer to microtask so socket is fully initialized
                        queueMicrotask(function() { if (_senpaOurs()) self.onOpen(); });
                    },
                    /** @param {LmSocketClose} a */
                    function onClose(a: LmSocketClose) {
                        if (_senpaOurs()) self.onClose(a);
                    },
                    /** @param {ArrayBuffer} a the frame's bytes */
                    function onMessage(a: ArrayBuffer) {
                        if (!_senpaOurs()) return;
                        // WASM passes raw data, wrap in MessageEvent
                        var msg = { data: a };
                        self.onMessage(msg);
                    },
                    /** @param {unknown} a */
                    function onError(a: unknown) {
                        if (_senpaOurs()) self.onError(a);
                    }
                );
                /* #232 ARCH-R08: a newer connect() made in its socketOpened owns the connection and its watchdog */
                if (!self._lmConnAdopt(senpaSock, seq)) {
                    if (self.socket !== senpaSock) { try { senpaSock.close(); } catch (e) { } }
                    return;
                }
                /* a socket that never opens is closed after 10 s, as on the other servers (_lmConnWatch:
                 * the state decides when the WASM socket has no readyState); not when create() already
                 * reported a close (onClose ran) */
                if (self._lmConnState === 'connecting') self._lmConnWatch(senpaSock, 'open');
                // Wrap send to go through WASM socket
                var _origSenpaSend = self.socket && self.socket.send ? self.socket.send.bind(self.socket) : null;
                if (_origSenpaSend) {
                    self._senpaSend = _origSenpaSend;
                }
            }

            // Lazy-load the WASM module if not already loaded
            if (window._SenpaModule && window._SenpaModule.create) {
                _senpaDoConnect();
            } else {
                /* Load the script once (shared promise); every connect() waits on it. */
                if (!window._senpaModuleLoad) window._senpaModuleLoad = lmSenpaModuleLoad();
                if (window._senpaModuleLoad) {
                    window._senpaModuleLoad.then(_senpaDoConnect, /** @param {Error} err */ function (err: Error) {
                        _senpaFail(err.message, true);
                    });
                } else {
                    _senpaFail(lmT('game1.senpa.noLoad'), true);
                }
            }

            /* #232 ARCH-R08: a newer connect() made in this socket's socketOpened set its own up */
            if (_senpaLive()) self._lmConnAfterSocket(true);
        },
        onMessage(conn, message) {
            var rawData: unknown = message ? message.data : null;
            if (Object.prototype.toString.call(rawData) !== '[object ArrayBuffer]') {
                if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                return;
            }
            var raw = new Uint8Array(/** @type {ArrayBuffer} */ ((rawData) as ArrayBuffer));
            if (raw.length < 1) {
                if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                return;
            }
            // Simple Reader for sequential binary parsing
            var _off = { v: 0 };
            var dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
            function rU8() { var v = dv.getUint8(_off.v); _off.v += 1; return v; }
            function rU16() { var v = dv.getUint16(_off.v, true); _off.v += 2; return v; }
            function rI32() { var v = dv.getInt32(_off.v, true); _off.v += 4; return v; }
            function rU32() { var v = dv.getUint32(_off.v, true); _off.v += 4; return v; }
            function rU24() { var b0 = dv.getUint8(_off.v); var b1 = dv.getUint8(_off.v+1); var b2 = dv.getUint8(_off.v+2); _off.v += 3; return (b0 << 16) | (b1 << 8) | b2; }
            /* Senpa string lengths are u8 (Delta readUTF16StringLength /
             * readUTF8StringLength); all len units are always consumed. */
            function rUTF16Len() {
                var len = rU8();
                var s = '';
                for (var i = 0; i < len; i++) s += String.fromCharCode(rU16());
                return s;
            }
            function rZTStringLen() {
                var len = rU8();
                var s = '';
                for (var i = 0; i < len; i++) s += String.fromCharCode(rU8());
                return s;
            }

            var opcode = rU8();
            var self = conn;
            var _rxSock = conn.socket, _rxSeq = conn._connectSeq || 0;

            /* A packet cut short makes a reader throw a RangeError: caught below, so it does
             * not escape into the WASM module that calls this (the main handleMessage does
             * the same). Each record is read whole before it is applied. */
            try {
            switch (opcode) {
                case 0: { // Init
                    /* worldSize u32, clientID u16, count u8, count x u16: all there before the
                     * map changes or the auth is sent */
                    if (raw.length < 8 || raw.length < 8 + raw[7] * 2) throw new RangeError('init cut short');
                    var worldSize = rU32();
                    var clientID = rU16();
                    var count = rU8();
                    // Read player IDs before border validation so layout is verified before state mutation
                    for (var pi = 0; pi < count; pi++) {
                        rU16(); // playerID — unused for now
                    }
                    /* map bounds 0..worldSize through the one border path (_lmOnServerBorder: the
                     * border snapshot, setMapOffset's private-server map, LMEvents connectionReady) */
                    if (!self._lmOnServerBorder(0, 0, worldSize, worldSize, 'senpa')) {
                        if (self._lmRejectPkt) self._lmRejectPkt();
                        break;
                    }
                    self._senpaMyClientID = clientID;
                    self.mapSizeW = self.mapSizeH = worldSize;

                    // Send auth after init
                    if (!self._senpaAuthSent) {
                        // Send opcode 13: auth token
                        var authToken = 'null';
                        var authBuf = new ArrayBuffer(1 + 2 + authToken.length * 2);
                        var authDV = new DataView(authBuf);
                        var ao = 0;
                        authDV.setUint8(ao, 13); ao += 1;
                        authDV.setUint16(ao, authToken.length, true); ao += 2;
                        for (var ai = 0; ai < authToken.length; ai++) {
                            authDV.setUint16(ao, authToken.charCodeAt(ai), true);
                            ao += 2;
                        }
                        /** @type {WebSocket} */ ((self.socket) as WebSocket).send(authBuf); /* the socket the message came from */
                        self._senpaAuthSent = true;
                    }
                    if (window._lmHooks) window._lmHooks.emit('connectionKeyed', { conn: self });

                    console.log('%c[Senpa]%c Init: worldSize=' + worldSize + ' clientID=' + clientID + ' count=' + count, 'color:#fa3', 'color:inherit');
                    break;
                }
                case 1: { // Map resize
                    var worldSize = rU32();
                    /* as Init: through the one border path */
                    if (!self._lmOnServerBorder(0, 0, worldSize, worldSize, 'senpa')) {
                        if (self._lmRejectPkt) self._lmRejectPkt();
                        break;
                    }
                    self.mapSizeW = self.mapSizeH = worldSize;
                    break;
                }
                case 7: { // Captcha request
                    var loggedUsersOnly = rU8();
                    var captchaVersion = rU8();
                    console.warn('%c[Senpa]%c Captcha requested (version=' + captchaVersion + ', loggedOnly=' + loggedUsersOnly + ') — not implemented', 'color:#fa3', 'color:inherit');
                    /* Delta solves it (Turnstile / reCAPTCHA v2 / v3) and answers opcode 14
                     * before spawning; LM cannot, so say why spawns may be refused. */
                    if (captchaVersion >= 1 && captchaVersion <= 3 && window.toastr) {
                        toastr.warning(lmT('game1.senpa.captcha'));
                    }
                    break;
                }
                case 8: { // Handshake done → send auth
                    if (!self._senpaAuthSent) {
                        var authToken = 'null';
                        var authBuf = new ArrayBuffer(1 + 2 + authToken.length * 2);
                        var authDV = new DataView(authBuf);
                        var ao = 0;
                        authDV.setUint8(ao, 13); ao += 1;
                        authDV.setUint16(ao, authToken.length, true); ao += 2;
                        for (var ai = 0; ai < authToken.length; ai++) {
                            authDV.setUint16(ao, authToken.charCodeAt(ai), true);
                            ao += 2;
                        }
                        /** @type {WebSocket} */ ((self.socket) as WebSocket).send(authBuf); /* the socket the message came from */
                        self._senpaAuthSent = true;
                    }
                    if (window._lmHooks) window._lmHooks.emit('connectionKeyed', { conn: self });
                    console.log('%c[Senpa]%c Handshake done, auth sent', 'color:#fa3', 'color:inherit');
                    break;
                }
                case 10: { // Clients update (two-pass validate-before-commit so truncated payloads mutate nothing)
                    var parseCase10 = function (apply: boolean) {
                        var added = rU8();
                        while (added-- > 0) {
                            var cid = rU16();
                            var isBot = rU8();
                            /** @type {string | null} */
                            var nick: string | null = rUTF16Len();
                            /** @type {string | null} */
                            var team: string | null = rUTF16Len();
                            var color = rU24();
                            rU8(); /* the reserved-name byte */
                            rUTF16Len(); /* senpa.io client 2026: clan tag after the reserved-name byte */
                            if (apply) self._senpaClients[cid] = { name: nick, color: color, team: team, isBot: !!isBot };
                        }
                        var updated = rU8();
                        while (updated-- > 0) {
                            var cid = rU16();
                            var flags = rU8();
                            var hasNick = !!(flags & 1);
                            var hasTeam = !!(flags & 2);
                            var hasColor = !!(flags & 4);
                            var nick = hasNick ? rUTF16Len() : null;
                            var team = hasTeam ? rUTF16Len() : null;
                            var color = hasColor ? rU24() : 0;
                            if (hasColor) rU8(); /* the reserved-name byte */
                            if (flags & 8) rUTF16Len(); /* clan tag */
                            if (apply) {
                                var c = self._senpaClients[cid];
                                if (c) {
                                    if (hasNick) c.name = nick;
                                    if (hasTeam) c.team = team;
                                    if (hasColor) c.color = color;
                                }
                            }
                        }
                        var removed = rU8();
                        while (removed-- > 0) {
                            var cid = rU16();
                            if (apply) delete self._senpaClients[cid];
                        }
                    };
                    var start10 = _off.v;
                    parseCase10(false);
                    _off.v = start10;
                    parseCase10(true);
                    break;
                }
                case 11: { // Players update (two-pass validate-before-commit so truncated payloads mutate nothing)
                    var parseCase11 = function (apply: boolean) {
                        var added = rU8();
                        while (added-- > 0) {
                            var pid = rU16();
                            var cid = rU16();
                            var color = rU24();
                            /** @type {string | null} */
                            var skin: string | null = rZTStringLen();
                            rU32(); /* senpa.io client 2026: hat id after the skin */
                            if (apply) self._senpaPlayers[pid] = { clientID: cid, color: color, skin: skin };
                        }
                        var updated = rU8();
                        while (updated-- > 0) {
                            var pid = rU16();
                            var flags = rU8();
                            var hasColor = !!(flags & 1);
                            var hasSkin = !!(flags & 2);
                            var color = hasColor ? rU24() : 0;
                            var skin = hasSkin ? rZTStringLen() : null;
                            if (flags & 4) rU32(); /* hat id */
                            if (apply) {
                                var p = self._senpaPlayers[pid];
                                if (p) {
                                    if (hasColor) p.color = color;
                                    if (hasSkin) p.skin = skin;
                                }
                            }
                        }
                        var removed = rU8();
                        while (removed-- > 0) {
                            var pid = rU16();
                            if (apply) delete self._senpaPlayers[pid];
                        }
                    };
                    var start11 = _off.v;
                    parseCase11(false);
                    _off.v = start11;
                    parseCase11(true);
                    break;
                }
                case 20: { // World updates (cells)
                    /* Cells are built like garixUpdateCells/updateCells: indexedCells +
                     * ogarbasicassembly, removed through removeCell(). Positions get the
                     * map rotation (Delta receiveX/receiveY). The world traffic mark (_lmWuRx) follows
                     * the applied packet below (#146 LM-B38). */
                    /* All or nothing, as updateCells: the whole packet is walked first
                     * (_lmSenpaWorldWalk, its layout) and only then applied, by the same walk
                     * handing over each part, so a packet cut short or malformed in any section
                     * changes nothing (no eat, cell, move, removal, anti-cheat array or own
                     * death) and is not counted in packets/s; the RangeError is counted once by
                     * _lmBadPacket (invalidPackets). */
                    var senpaWorld = self.indexedCells, senpaRetired = false;
                    if (self._lmSenpaWorldWalk(raw, null) < 0) throw new RangeError('world update cut short');
                    self.megaFFAscore();
                    if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) {
                        if (self._lmWuSame(_rxSock, _rxSeq) && self._lmAbortPkt) self._lmAbortPkt();
                        return;
                    }
                    self.time = Date.now();
                    self.removePlayerCell = self._lmConsumeFaultDeath ? self._lmConsumeFaultDeath() : false;
                    var senpaFlipX = !!window.legendmod.vector[window.legendmod.vnr][0];
                    var senpaFlipY = !!window.legendmod.vector[window.legendmod.vnr][1];
                    var senpaHex = /** @param {number} c */ function (c: number) { return '#' + ('00000' + (c >>> 0).toString(16)).slice(-6); };
                    var senpaPop = false; /* an own cell ate a virus (MergeTimerController: a pop, not a split) */
                    var senpaEatsDone = false;
                    try {
                    self._lmSenpaWorldWalk(raw, {
                        eatsDone: function () { senpaEatsDone = true; },
                        // Eat events
                        eat: function (eaterID, victimID) {
                            if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            var eater = self.indexedCells[eaterID];
                            var victim = self.indexedCells[victimID];
                            if (victim) {
                                if (victim.isVirus && eater && eater.isPlayerCell) senpaPop = true;
                                if (eater) {
                                    victim.targetX = eater.x;
                                    victim.targetY = eater.y;
                                    victim.targetSize = victim.size;
                                }
                                // moveCell() interpolates start -> target from updateTime.
                                victim.startX = victim.x;
                                victim.startY = victim.y;
                                victim.startSize = victim.size;
                                victim.time = victim.updateTime = self.time;
                                victim.removeCell(true);
                            } else if (self._lmOwnForgetId) {
                                self._lmOwnForgetId(/** @type {CellId} */ ((victimID) as CellId));
                            }
                        },
                        // Added cells
                        add: function (r) {
                            if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            var cellID = r.id;
                            var cx = r.x;
                            var cy = r.y;
                            if (senpaFlipX) cx = self.translateX(cx);
                            if (senpaFlipY) cy = self.translateY(cy);
                            if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            var cSize = r.size;
                            var cellType = r.type;
                            var isFood = (cellType === 3);
                            var isVirus = (cellType === 1);
                            var isEjected = (cellType === 2);
                            var cellColor = null;
                            var cellName = '';
                            var playerID = -1;

                            if (isFood) {
                                // Delta: HSL(|((id % 360) << 314159) % 360|, 100%, 51%)
                                var fh = Math.abs(((cellID % 360) << 314159) % 360) / 60;
                                var fc = (1 - Math.abs(2 * 0.51 - 1));
                                var fx = fc * (1 - Math.abs(fh % 2 - 1));
                                var fm = 0.51 - fc / 2;
                                var frgb = fh < 1 ? [fc, fx, 0] : fh < 2 ? [fx, fc, 0] : fh < 3 ? [0, fc, fx] : fh < 4 ? [0, fx, fc] : fh < 5 ? [fx, 0, fc] : [fc, 0, fx];
                                cellColor = self.rgb2Hex(Math.round((frgb[0] + fm) * 255), Math.round((frgb[1] + fm) * 255), Math.round((frgb[2] + fm) * 255));
                            } else if (isVirus) {
                                cellColor = '#33ff33'; // virus green
                            } else if (cellType === 0) {
                                // Player cell — read extra data
                                playerID = r.player;
                                cellColor = senpaHex(r.color);
                                // Resolve name from player → client
                                var pInfo = self._senpaPlayers[playerID];
                                if (pInfo) {
                                    var cInfo = self._senpaClients[pInfo.clientID];
                                    if (cInfo) cellName = cInfo.name || '';
                                }
                            } else if (cellType === 2) {
                                // Ejected mass
                                cellColor = senpaHex(r.color);
                            } else if (cellType === 5) {
                                // Anti-cheat challenge array: hand it to the WASM module (Delta senpaModuleAllocArray)
                                var acArr = r.ac;
                                try {
                                    if (window._SenpaModule && window._SenpaModule._alloc) window._SenpaModule._alloc(8, acArr);
                                } catch (eAc) {
                                    console.warn('%c[Senpa]%c Anti-cheat challenge failed:', 'color:#fa3', 'color:inherit', eAc);
                                }
                            }

                            if (cellID === 5024) return; // Senpa sentinel skip

                            // Track own cells (before the cell is built, as opcode 32 does)
                            if (cellType === 0) {
                                var ownInfo = self._senpaPlayers[playerID];
                                if (ownInfo && ownInfo.clientID === self._senpaMyClientID) {
                                    if (self.playerCellIDs.indexOf(cellID) === -1) {
                                        self.playerCellIDs.push(cellID);
                                        if (self._playerCellIDSet) self._playerCellIDSet.add(cellID);
                                    }
                                    /* P1's life starts, acknowledged (own-cell-lifecycle.ts) */
                                    if (!self.play) {
                                        self.playerColor = null;
                                        if (!self._lmLifeStart(true)) { senpaRetired = true; return; }
                                    }
                                }
                            }

                            if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            // Create/update cell
                            var cell = self.indexedCells[cellID];
                            if (!cell) {
                                cell = new (ogarbasicassembly as LmCellConstructor)(/** @type {CellId} */ ((cellID) as CellId), cx, cy, cSize, cellColor, isFood ? 1 : 0, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                                if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                                cell.time = self.time;
                                cell.spectator = false;
                                if (!isFood) {
                                    if (isVirus && defaultmapsettings.virusesRange) {
                                        indexedPush(self.viruses, cell, '_virusIdx');
                                    }
                                    indexedPush(self.cells, cell, '_cellsIdx');
                                    self._cellsDirty = true;
                                    if (!isEjected && self.playerCellIDs.indexOf(cellID) !== -1 && lmIdxOf(self.playerCells, cell, '_playerIdx') === -1) {
                                        cell.isPlayerCell = true;
                                        self.playerColor = cellColor;
                                        indexedPush(self.playerCells, cell, '_playerIdx');
                                        lmTimeAlive(self, self.playerCells.length); /* the first own cell starts the time alive */
                                        if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                                    }
                                } else {
                                    indexedPush(self.food, cell, '_foodIdx');
                                }
                                self.indexedCells[cellID] = cell;
                            } else if (cellColor) {
                                cell.color = cellColor;
                                if (cell.isFood && typeof _lmFoodBox !== 'undefined') _lmFoodBox.rev++;
                            }
                            if (cell.isPlayerCell) cellName = self.playerNick;
                            if (cellName) cell.targetNick = cellName;
                            cell.startX = cell.x;
                            cell.startY = cell.y;
                            cell.startSize = cell.size;
                            cell.targetX = cx;
                            cell.targetY = cy;
                            cell.targetSize = cSize;
                            cell.updateTime = self.time;
                        },
                        // Updated cells
                        move: function (cellID, cx, cy, cSize) {
                            if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            if (senpaFlipX) cx = self.translateX(cx);
                            if (senpaFlipY) cy = self.translateY(cy);
                            if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            var cell = self.indexedCells[cellID];
                            if (cell) {
                                cell.startX = cell.x;
                                cell.startY = cell.y;
                                cell.startSize = cell.size;
                                cell.targetX = cx;
                                cell.targetY = cy;
                                cell.targetSize = cSize;
                                cell.updateTime = self.time;
                            }
                        },
                        // Removed cells
                        rem: function (cellID) {
                            if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            var cell = self.indexedCells[cellID];
                            if (cell) cell.removeCell();
                            if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            if (self._lmOwnForgetId) {
                                self._lmOwnForgetId(/** @type {CellId} */ ((cellID) as CellId));
                            } else {
                                var idx = self.playerCellIDs.indexOf(cellID);
                                if (idx !== -1) {
                                    self.playerCellIDs.splice(idx, 1);
                                    if (self._playerCellIDSet) self._playerCellIDSet.delete(cellID);
                                }
                            }
                        }
                    });
                    } catch (senpaApplyErr) {
                        if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) throw senpaApplyErr;
                        /* Phase-aware fault recovery (#134 LM-B22): drop remaining eat victims (only before adds ran)
                         * and all removals independently so one throwing callback never leaves deletions stale. */
                        var senpaLeft = 0;
                        var _senpaDrop = function (did: number, eaten: boolean) {
                            if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                            var dc = self.indexedCells[did];
                            if (!dc) {
                                if (self._lmOwnForgetId) self._lmOwnForgetId(/** @type {CellId} */ ((did) as CellId));
                                return;
                            }
                            try {
                                dc.removeCell(eaten);
                                if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) return;
                                if (self._lmOwnForgetId) self._lmOwnForgetId(/** @type {CellId} */ ((did) as CellId));
                            } catch (eDrop) {
                                senpaLeft++;
                            }
                        };
                        self._lmSenpaWorldWalk(raw, {
                            eat: function (_eaterID, victimID) { if (!senpaEatsDone) _senpaDrop(victimID, true); },
                            add: function () { },
                            move: function () { },
                            rem: function (cellID) { _senpaDrop(cellID, false); }
                        });
                        if (!self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) throw senpaApplyErr;
                        if (self.removePlayerCell && self.playerCells && !self.playerCells.length && self.play) {
                            self._lmFaultDeathGen = self._connectSeq || 0;
                            self._lmFaultDeathLife = +(self._lmLife || 0);
                            self._lmPendingFaultDeath = true;
                        }
                        if (typeof lmFmFault === 'function') lmFmFault('delta-apply-fault', 0, self._connectSeq || 0, 0, senpaLeft);
                        throw senpaApplyErr;
                    }
                    if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) {
                        if (self._lmWuSame(_rxSock, _rxSeq) && self._lmAbortPkt) self._lmAbortPkt();
                        return;
                    }
                    /* Keep the same committed-world clock as the other main protocol owners. */
                    self._lmLastWorldUpdate = Date.now();
                    if (self._lmND) self._lmWuRx();
                    if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) {
                        if (self._lmWuSame(_rxSock, _rxSeq) && self._lmAbortPkt) self._lmAbortPkt();
                        return;
                    }
                    if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.commit(self); } catch (e) { } } /* an accepted world update in the role timing (profiler-net.js) */
                    if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) {
                        if (self._lmWuSame(_rxSock, _rxSeq) && self._lmAbortPkt) self._lmAbortPkt();
                        return;
                    }
                    /* the whole packet is applied, an accepted update: the merge timing follows it (mergetimer.js) */
                    if (window._lmHooks && window._lmHooks.has('worldCommitted')) window._lmHooks.emit('worldCommitted', { conn: self, cells: self.playerCells, pop: senpaPop });
                    if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) {
                        if (self._lmWuSame(_rxSock, _rxSeq) && self._lmAbortPkt) self._lmAbortPkt();
                        return;
                    }
                    if (senpaPop && window._lmMobileBrowserFeedback) window._lmMobileBrowserFeedback('virus');
                    // Anti-cheat answer the module stashes on CanvasCaptureMediaStreamTrack (Delta senpaModuleAlloc)
                    try {
                        var ccmst = /** @type {LmSenpaAcStash | undefined} */ ((window.CanvasCaptureMediaStreamTrack) as LmSenpaAcStash | undefined);
                        if (ccmst && ccmst.contextBufferFactory && window._SenpaModule && window._SenpaModule._alloc) {
                            window._SenpaModule._alloc(9, ccmst.contextBufferFactory);
                            ccmst.contextBufferFactory = null;
                        }
                    } catch (eAc9) {
                        console.warn('%c[Senpa]%c Anti-cheat answer failed:', 'color:#fa3', 'color:inherit', eAc9);
                    }
                    if (senpaRetired || !self._lmWuSame(_rxSock, _rxSeq, senpaWorld)) {
                        if (self._lmWuSame(_rxSock, _rxSeq) && self._lmAbortPkt) self._lmAbortPkt();
                        return;
                    }
                    // Death check (as the Sigmally parser)
                    if (self.removePlayerCell && !self.playerCells.length) {
                        self.play = false;
                        application.onPlayerDeath();
                        if (!self._lmWuSame(_rxSock, _rxSeq)) return;
                        /* the menu only when nothing of ours lives (lmMbDeathMenuDue) */
                        if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) application.showMenu(300);
                        window.userBots.isAlive = false;
                        if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                    }
                    self.countPps();
                    break;
                }
                case 21: { // Leaderboard
                    /* rows as the 49/53 boards give them (own row id 'isPlayer', others their client id,
                     * which case 22's records carry as cid); a cut packet throws in a read before the
                     * board changes, so only a whole board replaces the old one */
                    var lbCount = rU8();
                    var leaderboard = [], lbPos = 0;
                    for (var li = 0; li < lbCount; li++) {
                        var lbClientID = rU16();
                        rU32(); // total mass (not shown)
                        var ci = self._senpaClients[lbClientID];
                        var lbMe = lbClientID === self._senpaMyClientID;
                        if (lbMe) lbPos = li + 1;
                        leaderboard.push({
                            nick: lbMe && self.playerNick ? self.playerNick : (ci ? (ci.name || '') : ''),
                            id: lbMe ? 'isPlayer' : lbClientID,
                            isFriend: false,
                            isBot: ci ? !!ci.isBot : false
                        });
                    }
                    self.leaderboard = leaderboard;
                    self.playerPosition = lbPos;
                    /* a whole board, as opcodes 49 / 53: its time (server list) and connection (Full Map count) */
                    self._lmLbAt = Date.now();
                    self._lmLbSeq = self._connectSeq || 0;
                    lmGhostRowsBoard(self);
                    self.handleLeaderboard();
                    break;
                }
                case 22: { // Minimap
                    var mapCount = rU8();
                    var ghostCells = [];
                    /* Same space as the case 20 cells: raw server coords, mirrored with the map rotation. */
                    var ghostFlipX = !!window.legendmod.vector[window.legendmod.vnr][0];
                    var ghostFlipY = !!window.legendmod.vector[window.legendmod.vnr][1];
                    for (var mi = 0; mi < mapCount; mi++) {
                        var playerID = rU16();
                        var mx = rI32();
                        var my = rI32();
                        if (ghostFlipX) mx = self.translateX(mx);
                        if (ghostFlipY) my = self.translateY(my);
                        var mSize = rU16();
                        var pInfo = self._senpaPlayers[playerID];
                        var pName = '';
                        if (pInfo) {
                            var cInfo = self._senpaClients[pInfo.clientID];
                            if (cInfo) pName = cInfo.name || '';
                        }
                        ghostCells.push({
                            x: mx, y: my,
                            rx: mx, ry: my,
                            name: pName,
                            /* his client: the id of his leaderboard row (case 21), the record's own identity (lmGhostIsRow) */
                            cid: pInfo ? pInfo.clientID : null,
                            size: mSize,
                            mass: 0,
                            inView: false
                        });
                    }
                    if (typeof ogario !== 'undefined') {
                        ogario.ghostCells = ghostCells;
                    }
                    break;
                }
                case 23: { // Spectate point
                    var sx = rI32();
                    var sy = rI32();
                    if (!self.play) {
                        /* Delta subtracts maxX/2 because it shifts its cells into centred
                         * space; LM keeps Senpa cells at raw coords (+ rotation mirror). */
                        if (window.legendmod.vector[window.legendmod.vnr][0]) sx = self.translateX(sx);
                        if (window.legendmod.vector[window.legendmod.vnr][1]) sy = self.translateY(sy);
                        self.viewX = sx;
                        self.viewY = sy;
                        self.viewXTrue = sx;
                        self.viewYTrue = sy;
                    }
                    break;
                }
                case 30: { // Pong
                    if (self.pingTime) {
                        self.ping = Date.now() - self.pingTime;
                    }
                    break;
                }
                case 5: { // Time left
                    rU32(); // timeLeft / 1000
                    break;
                }
                case 40:
                case 41:
                case 42:
                case 43:
                    // Chat, server messages, server info/config — skip for now
                    break;
                default:
                    if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                    console.log('%c[Senpa]%c Unknown opcode: ' + opcode, 'color:#fa3', 'color:inherit');
                    break;
            }
            } catch (eSp) {
                if (conn.socket !== _rxSock || (conn._connectSeq || 0) !== _rxSeq) {
                    if (!(eSp instanceof RangeError)) throw eSp;
                    return;
                }
                conn._lmBadPacket('Senpa', opcode, raw.length, eSp);
            }
        },
        /* the 5 s ping of onOpen */
        onClose(conn) {
            if (conn._senpaPingInterval) { clearInterval(conn._senpaPingInterval); conn._senpaPingInterval = null; }
        }
    };
    window._lmCore_protocol_senpa = true;
})();
