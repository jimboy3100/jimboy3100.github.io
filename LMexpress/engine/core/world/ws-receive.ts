// @ts-check
/* ws-receive.js — Socket receive (onMessage) and the Senpa world update walk.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-client.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /** @param {LmSocketMessage | DataView} message the socket's message; reused below for the DataView of its bytes */
        onMessage(message: LmSocketMessage | DataView) {
            /* when the page handled the last message (the play gate, lmPlayBlockReason) */
            var _lmNd = this._lmND;
            if (_lmNd) _lmNd.msgAt = performance.now();
            /* the first server data ends the connection watchdog (_lmConnWatch) */
            if (this._lmConnWatchTimer) { clearTimeout(this._lmConnWatchTimer); this._lmConnWatchTimer = null; }
            if (this._lmConnState === 'handshaking') this._lmConnRx();

            //console.log(message.data)

            // ===== Sigmally Protocol Handling =====
            if (this.serverType === 'sigmally') {
                var raw = new Uint8Array(/** @type {LmSocketMessage} */ ((message) as LmSocketMessage).data);
                if (!this.sigHandshakeDone) {
                    // First message: hello echo + 256-byte opcode mapping table
                    // Read zero-terminated hello string
                    var helloEnd = 0;
                    while (helloEnd < raw.length && raw[helloEnd] !== 0) helloEnd++;
                    var textDec = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder('utf-8'));
                    var helloStr = textDec.decode(raw.subarray(0, helloEnd));
                    if (helloStr !== 'SIG 0.0.1') {
                        console.warn('%c[Sigmally]%c Invalid hello response: "' + helloStr + '", disconnecting', 'color:#3af', 'color:inherit');
                        /** @type {WebSocket} */ ((this.socket) as WebSocket).close(); /* the socket the message came from */
                        return;
                    }
                    // Next 256 bytes are the opcode mapping table (qe)
                    var mapStart = helloEnd + 1; // skip null terminator
                    if (raw.length < mapStart + 256) {
                        console.warn('%c[Sigmally]%c Hello response too short for opcode map', 'color:#3af', 'color:inherit');
                        /** @type {WebSocket} */ ((this.socket) as WebSocket).close(); /* the socket the message came from */
                        return;
                    }
                    this.sigOpcodeMap = new Uint8Array(256); // qe: outgoing encode
                    this.sigOpcodeMapInverse = new Uint8Array(256); // Re: incoming decode
                    for (var mi = 0; mi < 256; mi++) {
                        this.sigOpcodeMap[mi] = raw[mapStart + mi];
                    }
                    for (var ri = 0; ri < 256; ri++) {
                        this.sigOpcodeMapInverse[this.sigOpcodeMap[ri]] = ri;
                    }
                    this.sigHandshakeDone = true;
                    console.log('%c[Sigmally]%c Handshake complete — opcode map received', 'color:#3af', 'color:inherit');
                    if (window.application && typeof window.application._lmQuickWake === 'function') window.application._lmQuickWake(this);
                    return;
                }

                // Subsequent messages: decode opcode byte 0 through inverse map
                // Modify in-place before creating DataView
                if (raw.length === 0) return; // empty frame: getUint8(0) would throw
                raw[0] = /** @type {Uint8Array} */ ((this.sigOpcodeMapInverse) as Uint8Array)[raw[0]]; /* set with sigHandshakeDone */
                var data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
                var opcode = data.getUint8(0);

                /* the parsers ran outside handleMessage's guard: a cut packet threw out of onmessage */
                try {
                switch (opcode) {
                    case 16:
                        // Sigmally cell update (different format from agar.io)
                        if (this._lmND) this._lmWuRx();
                        this._handleSigmallyCellUpdate(data);
                        break;
                    case 17: {
                        // Viewport: same as agar.io — Float32 x, y, scale
                        if (data.byteLength < 13) break;
                        var vx = data.getFloat32(1, true);
                        var vy = data.getFloat32(5, true);
                        var vs = data.getFloat32(9, true);
                        /* as agar.io's opcode 17: only a multibox frame keeps the camera */
                        if (!this._lmMbFramed) {
                            this.viewX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(vx) : vx;
                            this.viewY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(vy) : vy;
                        }
                        this.viewXTrue = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(vx) : vx;
                        this.viewYTrue = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(vy) : vy;
                        this.scale = vs;
                        break;
                    }
                    case 32: {
                        // Own cell ID
                        if (data.byteLength < 5) break;
                        var cellId = data.getUint32(1, true);
                        this.playerCellIDs.push(cellId);
                        if (this._playerCellIDSet) this._playerCellIDSet.add(cellId);
                        if (!this.play) {
                            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
                            this._lmLife = (this._lmLife || 0) + 1; /* a new life (lifeGeneration) */
                            this.play = true;
                            this._lmSpawnEndsSpectate();
                            application.hideMenu();
                            this.playerColor = null;
                            if (application._lmQuickNotifySpawn) application._lmQuickNotifySpawn(this);
                            application.onPlayerSpawn();
                            window.userBots.isAlive = true;
                            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                        }
                        break;
                    }
                    case 49: {
                        // Sigmally leaderboard: [count:u32] then per-entry [id:u32][nick:utf8\0][u32][u32]
                        this._handleSigmallyLeaderboard(data);
                        break;
                    }
                    case 64: {
                        // Map bounds: 4x Float64
                        if (data.byteLength < 33) break;
                        var minX = data.getFloat64(1, true);
                        var minY = data.getFloat64(9, true);
                        var maxX = data.getFloat64(17, true);
                        var maxY = data.getFloat64(25, true);
                        /* the one border path of every server (map-bounds.js): the connection's
                         * border snapshot (_lmServerBorder), setMapOffset's private-server map (bounds,
                         * mapOffsetX = -(min + max) / 2, mapSize / mapOffset) and LMEvents connectionReady.
                         * An invalid border changes nothing. */
                        if (!this._lmOnServerBorder(minX, minY, maxX, maxY, 'sigmally')) break;
                        this.mapSizeW = maxX - minX;
                        this.mapSizeH = maxY - minY;
                        console.log('%c[Sigmally]%c Map bounds: ' + minX + ',' + minY + ' → ' + maxX + ',' + maxY, 'color:#3af', 'color:inherit');
                        break;
                    }
                    case 18:
                        // ClearAll: the whole world goes
                        this.flushCellsData(false);
                        break;
                    case 20:
                        // ClearOwned: only which cells are ours (as agar.io's 20)
                        this._lmClearOwned();
                        break;
                    case 254: {
                        // Pong response
                        if (this.pingTime) {
                            this.ping = Date.now() - this.pingTime;
                        }
                        break;
                    }
                    default:
                        // For any other opcodes, pass through to normal handler
                        // (opcode already decoded, DataView is ready)
                        break;
                }
                } catch (eSg) {
                    this._lmBadPacket('Sigmally', opcode, raw.length, eSg);
                }
                return;
            }

            // ===== Senpa Protocol Handling =====
            if (this.serverType === 'senpa') {
                var raw = new Uint8Array(/** @type {LmSocketMessage} */ ((message) as LmSocketMessage).data);
                if (raw.length < 1) return;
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
                var self = this;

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
                        self._senpaMyClientID = clientID;

                        /* map bounds 0..worldSize through the one border path (_lmOnServerBorder: the
                         * border snapshot, setMapOffset's private-server map, LMEvents connectionReady) */
                        if (self._lmOnServerBorder(0, 0, worldSize, worldSize, 'senpa')) self.mapSizeW = self.mapSizeH = worldSize;

                        // Read player IDs
                        for (var pi = 0; pi < count; pi++) {
                            rU16(); // playerID — unused for now
                        }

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
                        if (window.application && typeof window.application._lmQuickWake === 'function') {
                            window.application._lmQuickWake(self);
                        }

                        console.log('%c[Senpa]%c Init: worldSize=' + worldSize + ' clientID=' + clientID + ' count=' + count, 'color:#fa3', 'color:inherit');
                        break;
                    }
                    case 1: { // Map resize
                        var worldSize = rU32();
                        /* as Init: through the one border path */
                        if (self._lmOnServerBorder(0, 0, worldSize, worldSize, 'senpa')) self.mapSizeW = self.mapSizeH = worldSize;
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
                        if (window.application && typeof window.application._lmQuickWake === 'function') {
                            window.application._lmQuickWake(self);
                        }
                        console.log('%c[Senpa]%c Handshake done, auth sent', 'color:#fa3', 'color:inherit');
                        break;
                    }
                    case 10: { // Clients update
                        var added = rU8();
                        while (added-- > 0) {
                            var cid = rU16();
                            var isBot = rU8();
                            /** @type {string | null} */
                            var nick: string | null = rUTF16Len();
                            /** @type {string | null} */
                            var team: string | null = rUTF16Len();
                            var color = rU24();
                            var hasReserved = rU8();
                            var clanTag = rUTF16Len(); /* senpa.io client 2026: clan tag after the reserved-name byte */
                            self._senpaClients[cid] = { name: nick, color: color, team: team, isBot: !!isBot };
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
                            var hasReserved = hasColor ? rU8() : 0;
                            if (flags & 8) rUTF16Len(); /* clan tag */
                            var c = self._senpaClients[cid];
                            if (c) {
                                if (hasNick) c.name = nick;
                                if (hasTeam) c.team = team;
                                if (hasColor) c.color = color;
                            }
                        }
                        var removed = rU8();
                        while (removed-- > 0) {
                            var cid = rU16();
                            delete self._senpaClients[cid];
                        }
                        break;
                    }
                    case 11: { // Players update
                        var added = rU8();
                        while (added-- > 0) {
                            var pid = rU16();
                            var cid = rU16();
                            var color = rU24();
                            /** @type {string | null} */
                            var skin: string | null = rZTStringLen();
                            rU32(); /* senpa.io client 2026: hat id after the skin */
                            self._senpaPlayers[pid] = { clientID: cid, color: color, skin: skin };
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
                            var p = self._senpaPlayers[pid];
                            if (p) {
                                if (hasColor) p.color = color;
                                if (hasSkin) p.skin = skin;
                            }
                        }
                        var removed = rU8();
                        while (removed-- > 0) {
                            var pid = rU16();
                            delete self._senpaPlayers[pid];
                        }
                        break;
                    }
                    case 20: { // World updates (cells)
                        /* Cells are built like garixUpdateCells/updateCells: indexedCells +
                         * ogarbasicassembly, removed through removeCell(). Positions get the
                         * map rotation (Delta receiveX/receiveY). */
                        if (self._lmND) self._lmWuRx();
                        /* All or nothing, as updateCells: the whole packet is walked first
                         * (_lmSenpaWorldWalk, its layout) and only then applied, by the same walk
                         * handing over each part, so a packet cut short or malformed in any section
                         * changes nothing (no eat, cell, move, removal, anti-cheat array or own
                         * death) and is not counted in packets/s; the RangeError is counted once by
                         * _lmBadPacket (invalidPackets). */
                        if (self._lmSenpaWorldWalk(raw, null) < 0) throw new RangeError('world update cut short');
                        self.megaFFAscore();
                        self.time = Date.now();
                        self.removePlayerCell = false;
                        var senpaFlipX = !!window.legendmod.vector[window.legendmod.vnr][0];
                        var senpaFlipY = !!window.legendmod.vector[window.legendmod.vnr][1];
                        var senpaHex = /** @param {number} c */ function (c: number) { return '#' + ('00000' + (c >>> 0).toString(16)).slice(-6); };
                        var senpaPop = false; /* an own cell ate a virus (MergeTimerController: a pop, not a split) */
                        self._lmSenpaWorldWalk(raw, {
                            // Eat events
                            eat: function (eaterID, victimID) {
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
                                }
                            },
                            // Added cells
                            add: function (r) {
                                var cellID = r.id;
                                var cx = r.x;
                                var cy = r.y;
                                if (senpaFlipX) cx = self.translateX(cx);
                                if (senpaFlipY) cy = self.translateY(cy);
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
                                        if (!self.play) {
                                            self._lmSpawnRetrySeq = (self._lmSpawnRetrySeq || 0) + 1;
                                            self._lmLife = (self._lmLife || 0) + 1; /* a new life (lifeGeneration) */
                                            self.play = true;
                                            self._lmSpawnEndsSpectate();
                                            application.hideMenu();
                                            self.playerColor = null;
                                            if (application._lmQuickNotifySpawn) application._lmQuickNotifySpawn(self);
                                            application.onPlayerSpawn();
                                            window.userBots.isAlive = true;
                                            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                                        }
                                    }
                                }

                                // Create/update cell
                                var cell = self.indexedCells[cellID];
                                if (!cell) {
                                    cell = new (ogarbasicassembly as LmCellConstructor)(/** @type {CellId} */ ((cellID) as CellId), cx, cy, cSize, cellColor, isFood ? 1 : 0, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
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
                                if (senpaFlipX) cx = self.translateX(cx);
                                if (senpaFlipY) cy = self.translateY(cy);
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
                                var cell = self.indexedCells[cellID];
                                if (cell) cell.removeCell();
                                // Remove from own cells
                                var idx = self.playerCellIDs.indexOf(cellID);
                                if (idx !== -1) {
                                    self.playerCellIDs.splice(idx, 1);
                                    if (self._playerCellIDSet) self._playerCellIDSet.delete(cellID);
                                }
                            }
                        });
                        /* merge timing (LMexpress/engine/mergetimer.js): the whole packet is applied, an accepted update */
                        if (window.MergeTimerController && typeof window.MergeTimerController.onWorldCommit === 'function') window.MergeTimerController.onWorldCommit(self, self.playerCells, senpaPop);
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
                        // Death check (as the Sigmally parser)
                        if (self.removePlayerCell && !self.playerCells.length) {
                            self.play = false;
                            application.onPlayerDeath();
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
                        if (!self.play) {
                            /* Delta subtracts maxX/2 because it shifts its cells into centred
                             * space; LM keeps Senpa cells at raw coords (+ rotation mirror). */
                            var sx = rI32();
                            var sy = rI32();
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
                        console.log('%c[Senpa]%c Unknown opcode: ' + opcode, 'color:#fa3', 'color:inherit');
                        break;
                }
                } catch (eSp) {
                    this._lmBadPacket('Senpa', opcode, raw.length, eSp);
                }
                return;
            }

            message = new DataView(/** @type {LmSocketMessage} */ ((message) as LmSocketMessage).data);
            if (this.protocolKey) {
                message = this.shiftMessage(message, this.protocolKey ^ (this.serverType === 'deltio' ? this._deltioClientVersion : this.clientVersion));
            }
            this.handleMessage(message);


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
