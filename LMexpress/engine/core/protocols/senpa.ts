// @ts-check
/* senpa.js — the Senpa protocol adapter (#80 A6, registry.js). Moved whole out of the Senpa branches of
 * LM.onOpen (ws-client.js: no client hello, the server's Init comes first; the 5 s ping, opcode 30) and
 * LM.onMessage (ws-receive.js: its own little-endian reader over opcodes 0 Init, 1 Map resize,
 * 7 Captcha, 8 Handshake done, 10 Clients, 11 Players, 20 World update through _lmSenpaWorldWalk,
 * 21 Leaderboard, 22 Minimap, 23 Spectate point, 30 Pong, 5 Time left; 40-43 skipped). Senpa games
 * are not recorded: their messages never reach handleMessage (LmUnrecordedServerType). A message cut
 * short is counted by _lmBadPacket. The WASM socket is made by connect() (ws-client.js); the client,
 * player and auth state stays on the connection (_senpaClients, _senpaPlayers, _senpaAuthSent).
 */
(function () {
    var application = window.application;
    var ogario = window.ogario;
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);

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
                    self.socket.send(pw);
                    self.pingTime = Date.now();
                }
            }, 5000);
            console.log('%c[Senpa]%c Connected, waiting for server init', 'color:#fa3', 'color:inherit');
        },
        onMessage(conn, message) {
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
            var self = conn;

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
                        rU8(); /* the reserved-name byte */
                        rUTF16Len(); /* senpa.io client 2026: clan tag after the reserved-name byte */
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
                        if (hasColor) rU8(); /* the reserved-name byte */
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
