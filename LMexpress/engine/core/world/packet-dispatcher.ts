// @ts-check
/* packet-dispatcher.js — Protocol packet parser & message dispatcher (_lmHandlePacket / unpackageMessage).
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (_lmHandlePacket..updateProducts).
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
        /* ClearOwned (opcode 20 of agar.io and the Ogar servers, Sigmally's too): forget which cells
         * are ours; the world itself stays (ClearAll is 18). */
        _lmClearOwned() {
            if (this.playerCells) {
                for (var _lmCo = 0; _lmCo < this.playerCells.length; _lmCo++) {
                    var ownCell = this.playerCells[_lmCo];
                    if (!ownCell) continue;
                    if (!ownCell.removed && typeof lmMbReleaseOwnLook === 'function') lmMbReleaseOwnLook(ownCell);
                    ownCell.isPlayerCell = false;
                }
            }
            this.playerCells = lmIdxClear(this.playerCells, '_playerIdx');
            this.playerCellIDs = [];
            if (this._playerCellIDSet) this._playerCellIDSet.clear();
            /* no own cell left: no merge countdown either (the units keep theirs) */
            if (window.MergeTimerController && typeof window.MergeTimerController.reset === 'function') window.MergeTimerController.reset();
            lmTimeAlive(this, 0); /* no own cell left: the time alive stops */
        },
        /* Opcode 178 (Battle Royale state) read into a new object; null when the packet is cut
         * inside a part its flags announce. Extra bytes at the end are allowed. */
        _lmParseBr178(data) {
            var n = data.byteLength, s = 1;
            if (n < 3) return null;
            /** @type {LmBr178} */
            var v: LmBr178 = { players: data.getUint16(s, true), flags: 0 };
            s += 2;
            /* AP-14: the flags field is either absent (3-byte packet: players only) or whole;
             * a cut flags field ([178,30,0,2]) read as flags 0 and cleared valid BR state */
            if (n === s) return v;
            if (n < s + 2) return null;
            v.flags = data.getUint16(s, true);
            s += 2;
            if (v.flags & 3) {
                if (n < s + 17) return null;
                v.state = data.getUint8(s++);
                v.x = data.getInt32(s, true); s += 4;
                v.y = data.getInt32(s, true); s += 4;
                v.radius = data.getUint32(s, true); s += 4;
                v.shrinkTime = 1000 * data.getUint32(s, true); s += 4;
            }
            if (v.flags & 2) {
                if (n < s + 12) return null;
                v.targetX = data.getInt32(s, true); s += 4;
                v.targetY = data.getInt32(s, true); s += 4;
                v.targetRadius = data.getUint32(s, true);
            }
            return v;
        },
        _lmHandlePacket(data) {
            //this.pingTimer();
            /* Removed: every packet was copied and posted to the worker, which only
             * handles 'CULL' messages and ignored NETWORK_PACKET (1-3 MB/s of garbage). */
            /* Cap one recording at ~1 hour of packets so long sessions cannot exhaust memory. */
            /* every game is recorded; it stops at 100 MB (busy servers send big packets) and when
             * the memory budget is used up (lmRecRoom, _lmRecFull); the connected server, not text
             * still typed into the Join box, says what is recorded */
            if (window._lmRecLive && lmRecRoom(window.catholicCalculator, window._lmRecSlotBytes, window._lmRecFull) && window.RecordedProtocol[window.temporaryRecordedProtocol]) {
                var _lmRecArr = window.RecordedProtocol[window.temporaryRecordedProtocol];
                _lmRecArr[window.catholicCalculator] = data
                /* its time for Replay Studio (accurate playback speed and seeking) */
                if (_lmRecArr._lm) _lmRecArr._lm.t[window.catholicCalculator] = Date.now() - _lmRecArr._lm.t0;
                var _lmRecPb = lmRecPacketBytes(data);
                window._lmRecSlotBytes = (window._lmRecSlotBytes || 0) + _lmRecPb
                /* the recording's size (lmRecArrBytes) kept up as it grows: the budget check at the
                 * next game's first packet walked this whole recording (up to 90000 packets) once */
                if (window.catholicCalculator === 0) { _lmRecArr._lmBytes = 0; _lmRecArr._lmBytesN = 0; }
                if (_lmRecArr._lmBytesN === window.catholicCalculator) { _lmRecArr._lmBytes += _lmRecPb + LM_REC_PKT_OVERHEAD; _lmRecArr._lmBytesN++; }

                //window.RecordedProtocolArenas[legendmod.ws][]
                //window.RecordedProtocolArenas[window.specificRecordedProtocol[legendmod.ws]] = window.RecordedProtocol[window.catholicCalculator] 
                window.catholicCalculator++
                /* past the 10 packets a replay needs to be listed: this recording is a game now,
                 * so only it stays in memory (the playing and the saving one stay too) */
                if (window.catholicCalculator === 11) window._lmRecKeepLatest();
                /* all kept recordings within the memory budget, checked once per MiB */
                if (!(window._lmRecSlotBytes < window._lmRecChkAt)) {
                    window._lmRecChkAt = window._lmRecSlotBytes + 1048576;
                    window._lmRecBudgetCheck();
                }
            }
            /*
            for (window.playrecord=0;window.playrecord<window.RecordedProtocol.length-1;window.playrecord++){
                setTimeout(function() {	
                    legendmod.handleMessage(window.RecordedProtocol[window.playrecord])
                    console.log(window.playrecord)
                }, 40*window.playrecord);
            }			
*/
            var textDecoder = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder("utf-8"));
            var encode = function () {
                var start = s;
                while (s < data.byteLength && data.getUint8(s) !== 0) s++;
                var slice = new Uint8Array(data.buffer, data.byteOffset + start, s - start);
                if (s < data.byteLength) s++;
                else _lmStrCut = true;
                return textDecoder.decode(slice);
            };
            /* true once a string ran to the end of the packet without its terminator */
            var _lmStrCut = false;
            var s = 0;
            var opcode = data.getUint8(s++);
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'raw', opcode, data.byteLength);

            switch (54 === opcode && (opcode = 53), opcode) {

                case 5: //Yahnych
                    window.testobjectsOpcode5 = data;
                    {
                        /** @type {LmFbOnlineUser[]} */
                        var _fbParsed: LmFbOnlineUser[] = [];
                        var _fbBad = false;
                        /* {u32 id, fbId\0} records: stage into _fbParsed so truncated packets keep prior fbOnline */
                        while (s + 4 <= data.byteLength) {
                            var _fbRecId = data.getUint32(s, true);
                            s += 4;
                            var _fbRecStr = encode();
                            if (_lmStrCut || !_fbRecStr) {
                                _fbBad = true;
                                break;
                            }
                            let user = /** @type {LmFbOnlineUser} */ (({ id: _fbRecId, fbId: _fbRecStr }) as LmFbOnlineUser);
                            _fbParsed.push(user);
                        }
                        if (_fbBad || s !== data.byteLength) {
                            console.warn('[Protocol] Ignoring truncated opcode 5 packet:', data.byteLength);
                            break;
                        }
                        var _fbPrev = Array.isArray(this.fbOnline) ? this.fbOnline : [];
                        /** @type {Record<string, number>} */
                        var _lbNickCounts: Record<string, number> = Object.create(null);
                        /** @type {Record<string, string>} */
                        var _lbIdToNick: Record<string, string> = Object.create(null);
                        for (i = 0; i < this.leaderboard.length; i++) {
                            var _lbEntry = this.leaderboard[i];
                            if (_lbEntry && typeof _lbEntry.nick === 'string' && _lbEntry.nick !== '') {
                                _lbNickCounts[_lbEntry.nick] = (_lbNickCounts[_lbEntry.nick] || 0) + 1;
                                if (_lbEntry.id !== undefined) _lbIdToNick[String(_lbEntry.id)] = _lbEntry.nick;
                            }
                        }
                        /** @type {Record<string, boolean>} */
                        var _fbKeepNicks: Record<string, boolean> = Object.create(null);
                        for (i = 0; i < _fbParsed.length; i++) {
                            var _fbU = _fbParsed[i];
                            var _resolvedNick = _lbIdToNick[String(_fbU.id)];
                            if (typeof _resolvedNick === 'string' && _resolvedNick !== '') {
                                _fbU.nick = _resolvedNick;
                                _fbKeepNicks[_resolvedNick] = true;
                            }
                        }
                        for (i = 0; i < _fbPrev.length; i++) {
                            var _oldU = _fbPrev[i];
                            if (_oldU && typeof _oldU.nick === 'string' && _oldU.nick !== '' && !_fbKeepNicks[_oldU.nick]) {
                                delete application.customSkinsMap[_oldU.nick + "facebookskin"];
                            }
                        }
                        for (i = 0; i < _fbParsed.length; i++) {
                            var _fbDone = _fbParsed[i];
                            if (typeof _fbDone.nick === 'string' && _fbDone.nick !== '') {
                                var _fbSkinKey = _fbDone.nick + "facebookskin";
                                if (_lbNickCounts[_fbDone.nick] === 1) {
                                    var _fbPicUrl = `https://graph.facebook.com/${_fbDone.fbId}/picture?type=square&width=720&height=720`;
                                    if (application.customSkinsMap[_fbSkinKey] !== _fbPicUrl) {
                                        application.customSkinsMap[_fbSkinKey] = _fbPicUrl;
                                        application.loadSkin(application.customSkinsCache, _fbPicUrl, "fbSkin");
                                    }
                                } else {
                                    delete application.customSkinsMap[_fbSkinKey];
                                }
                            }
                        }
                        this.fbOnline = _fbParsed;
                    }
                    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
                    break;
                case 17:
                    if (data.byteLength < 13) {
                        console.warn('[Protocol] Ignoring truncated opcode 17 packet:', data.byteLength);
                        break;
                    }
                    var x = data.getFloat32(s, true);
                    var y = data.getFloat32(s + 4, true);
                    var _camScale = data.getFloat32(s + 8, true);
                    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(_camScale) || _camScale <= 0) {
                        console.warn('[Protocol] Ignoring invalid opcode 17 camera values:', x, y, _camScale);
                        break;
                    }
                    window.testobjectsOpcode17 = data;
                    /* The view centre is left to the multibox camera only while it has a frame
                     * (drawRender.setView, _lmMbFramed). With no unit cells (dead, connecting,
                     * respawning) it has none, and skipping on the multibox settings or a focused
                     * unit froze the camera, e.g. spectating with both players dead. */
                    var _lmMbCam = !!this._lmMbFramed;

                    if (!_lmMbCam) {
                        this.viewX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(x) : x;
                    }
                    this.viewXTrue = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(x) : x;

                    s += 4;

                    if (!_lmMbCam) {
                        this.viewY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(y) : y;
                    }
                    this.viewYTrue = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(y) : y;
                    s += 4;
                    this.scale = data.getFloat32(s, true);
                    break;
                case 18:
                    window.testobjectsOpcode18 = data;
                    // No protocol-key rotation here: current agar.io keeps decrypting with
                    // protocolKey ^ clientVersion for the whole connection (Delta's legacy
                    // protocol has the rotation on 18 disabled too). Rotating made every later
                    // packet garbage until reconnect.
                    /*
                     * ClearAll clears ENTITY state, not Expanding Land's authoritative
                     * dynamic map geometry.  During tab-resync we remain on the same
                     * Expanding Land connection, so preserve the current border.
                     */
                    /* Expanding Land sends ClearAll on a live connection only for a resync (opcode
                     * 206: the tab return, the spawn gate timer) and adds the same cells again with
                     * the same ids; it sends opcode 32 only at a spawn or split, so the own cell ids
                     * of a living player stay (dropped, the re-added own cell became a stranger's:
                     * no own look, mass or camera, and its death never ended the life). The camera
                     * stays where it is too: reset to 0, it glided again from the map centre. */
                    var _lmEl18 = LM.isLegendWorld === true;
                    var _lmOwn18 = _lmEl18 && this.play && this.playerCellIDs ? this.playerCellIDs.slice() : null;
                    var _lmDr18 = _lmEl18 ? window.drawRender : null;
                    var _lmCam18 = _lmDr18 ? [_lmDr18.camX, _lmDr18.camY] : null;
                    this.flushCellsData(_lmEl18);
                    if (_lmOwn18 && _lmOwn18.length) {
                        this.playerCellIDs = _lmOwn18;
                        if (this._playerCellIDSet) for (var _lmO18 = 0; _lmO18 < _lmOwn18.length; _lmO18++) this._playerCellIDSet.add(_lmOwn18[_lmO18]);
                    }
                    if (_lmDr18 && _lmCam18) {
                        _lmDr18.camX = _lmCam18[0];
                        _lmDr18.camY = _lmCam18[1];
                    }
                    /* the server forgets what it sent us too: every cell is added again */
                    if (this._lmCellIdentity) this._lmCellIdentity.clear();
                    break;
                case 20:
                    this._lmClearOwned();
                    break;
                case 32:
                    if (data.byteLength < 5) {
                        console.warn('[Protocol] Ignoring truncated opcode 32 packet:', data.byteLength);
                        break;
                    }
                    window.testobjectsOpcode32 = data;
                    /* Grey-cell fix: when spawn confirmation arrives, flush
                     * ALL remaining stale cells and open the gate so the
                     * next opcode-16 (force_full_diff from server) populates
                     * a clean world with proper color/skin/name ADDs. */
                    if (this._spawnTransitGate) {
                        /* Multibox/spectator unit cells (spectator > 0) belong to other sockets: keep them. */
                        this.cells = lmIdxFilter(this.cells, '_cellsIdx', function (c) { return c && c.spectator > 0; });
                        /** @type {Record<string, LmCell>} */
                        var _lmKept32: Record<string, LmCell> = {};
                        for (var _lmK32 in this.indexedCells) {
                            if (this.indexedCells[_lmK32] && this.indexedCells[_lmK32].spectator > 0) _lmKept32[_lmK32] = this.indexedCells[_lmK32];
                        }
                        this.indexedCells = _lmKept32;
                        this.removedCells = [];
                        this.food = lmIdxClear(this.food, '_foodIdx');
                        if (typeof lmFoodRebuild === 'function') lmFoodRebuild();
                        /* the units' viruses stay listed (spect.js lists a virus once, when it is added) */
                        this.viruses = lmIdxFilter(this.viruses, '_virusIdx', function (c) { return c && c.spectator > 0; });
                        this.playerCells = lmIdxClear(this.playerCells, '_playerIdx');
                        if (this._cellsDirty !== undefined) this._cellsDirty = true;
                        this._spawnTransitGate = false;
                        if (this._spawnGateTimer) {
                            clearTimeout(this._spawnGateTimer);
                            this._spawnGateTimer = null;
                        }
                    }
                    /* the id the server gave the cell (cell.id, world-cell-updates.js) */
                    var _lmOwnId = /** @type {CellId} */ ((data.getUint32(s, true)) as CellId), _lmOwnC = this.indexedCells[_lmOwnId];
                    /* listed once: removeCell takes one copy out, a second one stayed as a stale own id */
                    if (this.playerCellIDs.indexOf(_lmOwnId) === -1) this.playerCellIDs.push(_lmOwnId);
                    if (this._playerCellIDSet) this._playerCellIDSet.add(_lmOwnId);
                    /* the cell's record came before its id: ownership was only decided when the
                     * cell was created, so it stayed a stranger's cell for its whole life */
                    if (_lmOwnC && !_lmOwnC.removed && !_lmOwnC.isFood && !_lmOwnC.isVirus && !_lmOwnC.isEjected && !(_lmOwnC.spectator > 0)) {
                        this._lmOwnCellAdopt(_lmOwnC, _lmOwnC.color, _lmOwnC._lmRawColor || null);
                    }
                    if (!this.play) {
                        /* Spawned: cancel a pending 1.8 s spawn retry (sendNick), so dying
                         * before it fires does not send an unrequested respawn. */
                        this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
                        /* a new life (lifeGeneration), counted once per spawn */
                        this._lmLife = (this._lmLife || 0) + 1;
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
                case 50:
                    window.testobjectsOpcode50 = data;
                    /* AP-16: the whole packet is checked before the previous pie is replaced: too
                     * short for the count or for count records keeps the old one. */
                    if (data.byteLength < s + 4) break; /* too short for the team count */
                    var a = data.getUint32(s, true);
                    s += 4; //5,12,19
                    /* agar.io sends float32 share + u8 R, u8 G, u8 B per team (7 bytes): its own
                     * client (agario.core.wasm, the opcode-50 handler) reads exactly that and fills
                     * the slice with "rgb(" + byte0 + "," + byte1 + "," + byte2 + ")". MultiOgar,
                     * Imsolo/Agar2 and Expanding Land (protocol 6) send float32 only (4 bytes): those
                     * keep the legacy red / green / blue. The layout comes from the protocol family,
                     * never from the length alone (a cut 7-byte packet passed as 4-byte records and
                     * replaced the pie): official agar.io live takes exactly count * 7 bytes; other
                     * servers and replays (an older official recording may hold 4-byte records) take
                     * exactly count * 7 or count * 4. Anything else (cut records, trailing bytes)
                     * keeps the previous pie and is counted as an invalid packet. */
                    var _pieLeft = data.byteLength - s, _pieStride = 0;
                    var _pieOfficial = this.serverType === 'agario' && !this.isLegendWorld && !LM.isLegendWorld &&
                        String(this.ws || '').indexOf('imsolo.pro.replay') === -1;
                    if (a === 0) _pieStride = _pieLeft === 0 ? 4 : 0;
                    else if (_pieLeft === a * 7) _pieStride = 7;
                    else if (!_pieOfficial && _pieLeft === a * 4) _pieStride = 4;
                    if (!_pieStride) {
                        window.lmCounters && window.lmCounters.inc('invalidPackets');
                        break;
                    }
                    var _pieNew = [];
                    /** @type {string[] | null} */
                    var _pieRgb: string[] | null = _pieStride === 7 ? [] : null;
                    for (var n = 0; n < a; n++) {
                        var _pieV = data.getFloat32(s, true);
                        /* a bad share counts as 0, so the following slices keep their place and colour */
                        _pieNew.push(isFinite(_pieV) && _pieV > 0 ? _pieV : 0);
                        if (_pieRgb) _pieRgb.push('rgb(' + data.getUint8(s + 4) + ',' + data.getUint8(s + 5) + ',' + data.getUint8(s + 6) + ')');
                        s += _pieStride;
                    }
                    this.pieChart = _pieNew;
                    /* the colours belong to this pie only (_lmPieRgbOf): a pie put back by Replay
                     * Studio (a copy) draws with the legacy colours */
                    this.pieChartRgb = _pieRgb;
                    this._lmPieRgbOf = _pieNew;
                    drawRender.drawPieChart();
                    if (_lmElTeamsActive(this)) _lmElTeamsBoard(this);
                    break;
                case 53:
                    window.lmCounters && window.lmCounters.inc('leaderboardUpdates');
                    window.testobjectsOpcode53 = data;
                    /* Read the whole board first and replace the old one only when it is complete:
                     * a record cut short (id flag without its 4 bytes) keeps the previous board
                     * instead of an empty or half one. */
                    var _lbPrev = { leaderboard: this.leaderboard, friends: this.friends, playerPosition: this.playerPosition };
                    this.leaderboard = [];
                    this.friends = this.fbOnline.length;

                    this.playerPosition = 0;
                    var _lbCut = false;
                    /* the raw 54 header (-1: a 53) and the friends before the flag-16 rows, for the inventory's research */
                    var _lb54H = -1, _lbFb0 = this.friends;
                    if (data.getUint8(0) === 54) {
                        if (s + 2 > data.byteLength) _lbCut = true;
                        else {
                            const pos = data.getUint16(s, true);
                            s += 2;
                            _lb54H = pos;
                            /* meaning not known (friends? position?): counted by the protocol inventory */
                            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.lb54(this, pos);
                        }
                    }
                    for (let position = 0; !_lbCut && s < data.byteLength;) {
                        var flags = data.getUint8(s++);
                        let nick = '';
                        /** @type {number | 'isPlayer'} */
                        let id: number | 'isPlayer' = 0;
                        /* the id as sent (flag 4), kept beside id, which the own row replaces with
                         * 'isPlayer': 0 is an id when sent; no flag 4, no wire id (hasWireId false) */
                        let wireId = 0, hasWireId = false;
                        let isFriend = false;
                        /* the friend's fbId (LmFbFriend: the server's value) or false */
                        /** @type {unknown} */
                        let isFBFriend: unknown = false;
                        position++;
                        if (flags & 2) {
                            var _lbS = s;
                            nick = encode();
                            /* every name ends with its 0 (agar.io, Delta writeZTStringZero): one that
                             * runs to the end of the packet without it is cut short */
                            if (s === _lbS || data.getUint8(s - 1) !== 0) { _lbCut = true; break; }
                        }
                        if (flags & 4) {
                            if (s + 4 > data.byteLength) { _lbCut = true; break; }
                            id = wireId = data.getUint32(s, true);
                            hasWireId = true;
                            s += 4;
                        }
                        /* delt.io (Delta ProtocolLegacy.writeLeaderboard) never sets flag 8:
                         * its id is the player id our own cells carry as account id. */
                        if (this.serverType === 'deltio' && (flags & 4) && !(flags & 8) && this.playerCellIDs && this.playerCellIDs.length) {
                            var _dlOwn = this.indexedCells[this.playerCellIDs[0]];
                            if (_dlOwn && _dlOwn.accID === id) flags |= 8;
                        }
                        if (flags & 8) {
                            nick = this.playerNick;
                            id = 'isPlayer';
                            this.playerPosition = position;
                        }
                        if (flags & 16) {
                            isFriend = true;
                            this.friends++;
                        }
                        let friend = LM.fbOnline.length ? _lmFbFriend(LM.fbOnline, id) : undefined;
                        friend != undefined ? isFBFriend = friend.fbId : isFBFriend = false;
                        this.leaderboard.push({
                            nick: nick,
                            id: id,
                            wireId: wireId,
                            hasWireId: hasWireId,
                            isFriend: isFriend,
                            isFBFriend: isFBFriend
                        });
                    }
                    if (_lbCut) {
                        this.leaderboard = _lbPrev.leaderboard;
                        this.friends = _lbPrev.friends;
                        this.playerPosition = _lbPrev.playerPosition;
                        console.warn('[Protocol] Ignoring truncated leaderboard packet:', data.byteLength);
                        lmGhostRowsBoardCut(this);
                        break;
                    }
                    if (LM.fbOnline && LM.fbOnline.length) {
                        /** @type {Record<string, number>} */
                        var _lbNickFreq: Record<string, number> = Object.create(null);
                        for (i = 0; i < this.leaderboard.length; i++) {
                            var _lr = this.leaderboard[i];
                            if (_lr && _lr.nick) _lbNickFreq[_lr.nick] = (_lbNickFreq[_lr.nick] || 0) + 1;
                        }
                        for (i = 0; i < this.leaderboard.length; i++) {
                            var _row = this.leaderboard[i];
                            if (_row && _row.nick) {
                                var _fk = _row.nick + "facebookskin";
                                if (_lbNickFreq[_row.nick] !== 1) {
                                    delete application.customSkinsMap[_fk];
                                } else if (_row.isFBFriend) {
                                    var _fUrl = `https://graph.facebook.com/${String(_row.isFBFriend)}/picture?type=square&width=720&height=720`;
                                    if (application.customSkinsMap[_fk] !== _fUrl) {
                                        application.customSkinsMap[_fk] = _fUrl;
                                        application.loadSkin(application.customSkinsCache, _fUrl, "fbSkin");
                                    }
                                }
                            }
                        }
                    }
                    /* a whole 54: its header beside the board's length, own row and friends (counts only) */
                    if (_lb54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit && window.lmProtocolAudit.lb54Board) window.lmProtocolAudit.lb54Board(this, _lb54H, this.leaderboard.length, this.playerPosition, this.friends - _lbFb0);
                    /* when the whole list last arrived: the server list counts players from it */
                    this._lmLbAt = Date.now();
                    /* and on which connection: a whole board with nobody in it is a count of 0 for
                     * Full Map (_lmFullMapCrowdCheck), an empty list before any board is no count */
                    this._lmLbSeq = this._connectSeq || 0;
                    /* the ghost list's rows (lmGhostRowLevel) */
                    lmGhostRowsBoard(this);
                    this.handleLeaderboard();
                    break;
                case 49: //leaderboard for specific private servers
                    window.testobjectsOpcode49 = data;
                    var _lb49Prev = this.leaderboard;
                    this.leaderboard = [];
                    /* Garix (Delta GarixProtocol case 49): {u16 pID until 0, name\0, color\0},
                     * then u16 count ghost cells {u16 pID, i32 x, i32 y, u32 mass, u8}.
                     * pID is the tab id for our own entry. */
                    if (this.serverType === 'garix') {
                        /* as the board below: the rows go to a list first and replace the board and
                         * rank only when they end with the 0 pID and no name or colour ran past the end */
                        var _lbGRows = [], _lbGPos = 0, _lbGEnd = false;
                        for (i = 0; s + 2 <= data.byteLength && !_lmStrCut; ++i) {
                            var gPlayerID = data.getUint16(s, true); s += 2;
                            if (gPlayerID === 0) { _lbGEnd = true; break; }
                            var gNick = encode(); // already UTF-8 decoded (TextDecoder): no second decode
                            var gColor = encode();
                            var gIsMe = !!gPlayerID && (gPlayerID === this.garixTabID1 || gPlayerID === this.garixTabID2);
                            if (gIsMe) _lbGPos = i + 1;
                            _lbGRows.push({
                                id: gIsMe ? 'isPlayer' : gPlayerID,
                                nick: gIsMe ? this.playerNick : (gNick || lmT('agario.page_unnamed_cell')),
                                color: gColor || null
                            });
                        }
                        if (!_lbGEnd || _lmStrCut) { this.leaderboard = _lb49Prev || []; lmGhostRowsBoardCut(this); break; }
                        this.leaderboard = _lbGRows;
                        this.playerPosition = _lbGPos;
                        /* Ghost cells section (u16 count) is read past but not shown yet. */
                        lmGhostRowsBoard(this);
                        this.handleLeaderboard();
                        break;
                    }
                    /* A board cut short (count, a row or a name terminator missing) or with more
                     * than 200 rows keeps the previous one: the rows are read into a list first,
                     * and the board, its bot skins and the leaderboard update come only when the
                     * whole list was there (the board was emptied above). */
                    this.leaderboard = _lb49Prev || [];
                    if (s + 4 > data.byteLength) { lmGhostRowsBoardCut(this); break; }
                    var count = data.getUint32(s, true);
                    s += 4;
                    if (count > 200) { lmGhostRowsBoardCut(this); break; }
                    var _lb49Rows = [];
                    for (i = 0; i < count && s + 4 <= data.byteLength && !_lmStrCut; ++i) {
                        _lb49Rows.push(!!data.getUint32(s, true));
                        s += 4;
                        _lb49Rows.push(encode());
                    }
                    if (i < count || _lmStrCut) { lmGhostRowsBoardCut(this); break; }
                    this.leaderboard = [];
                    /* LB-R15: our 1-based row on this board (0 = not on it), as the 53/54 and
                     * garix paths do; set only for a whole board, so a cut one keeps the old one */
                    this.playerPosition = 0;
                    {
                        for (i = 0; i < count; ++i) {
                            var isMe = _lb49Rows[2 * i];
                            if (isMe) {
                                isMe = 'isPlayer';
                                this.playerPosition = i + 1;
                            }
                            /* encode() already decoded UTF-8 via TextDecoder; do not double-decode. */
                            var nick = _lb49Rows[2 * i + 1];
                            /** @type {string | null} */
                            var temp: string | null = null;

                            if (nick.charAt(0) === '{' && nick.includes('}')) {
                                var _skinEnd = nick.indexOf('}');
                                temp = nick.slice(1, _skinEnd);
                                nick = nick.slice(_skinEnd + 1);
                            }
                            if (!application.customSkinsMap[nick] && temp) {
                                core.registerSkin(nick, null, "https://dkyriak.github.io/imsolo/" + temp + ".png", null);
                                application.customSkinsMap[nick + "\'s imsolo.pro bot"] = "https://dkyriak.github.io/imsolo/" + temp + ".png"
                                //core.registerSkin(nick, null, "https://imsolo.pro/web/skins/" + temp + ".png", null);
                            }

                            this.leaderboard.push({
                                id: isMe,
                                nick: nick
                            });
                        }
                    } // end non-garix
                    lmGhostRowsBoard(this);
                    this.handleLeaderboard();
                    break;
                /*    
                    if (this.leaderboard = [], this.playerPosition = 0, 54 === data.getUint8(0)) {
                        data.getUint16(s, true);
                        s += 2;
                    }
                    for (var r = 0; s < data.byteLength;) {
                        var le = '';
                        var h = 0;
                        var c = false;
                        r++;
                        if (2 & (y = data.getUint8(s++))) {
                            le = window.decodeURIComponent(escape(i()));
                        }
                        //console.log(y) 4 or 6
                    	
                        //if (16 & y) {
                            //c = true;
                            //console.log('16+y')
                            //var temp = data.getUint32(s, true);
                            //console.log(temp)
                        //}							
                        if (4 & y) {
                            h = data.getUint32(s, true);
                            s += 4;
                        }
                        if (8 & y) {
                            le = this.playerNick;
                            h = 'isPlayer';
                            this.playerPosition = r
                        	
                            // for bots
                            //if (typeof l === "object") { 
                            //console.log(l)
                            //l=legendmod.playerNick;
                            //} 
                            //
                        }

                        this.leaderboard.push({
                            'nick': le,
                            'id': h,
                            'isFriend': c
                        });
                    }
                    this.handleLeaderboard();*/
                case 54:
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
                    window.testobjectsOpcode54 = data;
                    break;
                case 69:
                    if (data.byteLength < 3) {
                        console.warn('[Protocol] Ignoring truncated opcode 69 packet:', data.byteLength);
                        break;
                    }

                    var u = data.getUint16(s, true);
                    var ghostRecordSize = 13;
                    var requiredGhostPacketLength = 3 + (u * ghostRecordSize);

                    if (requiredGhostPacketLength > data.byteLength) {
                        console.warn(
                            '[Protocol] Ignoring truncated opcode 69 packet:',
                            data.byteLength,
                            'expected at least',
                            requiredGhostPacketLength,
                            'for',
                            u,
                            'records'
                        );
                        break;
                    }

                    window.testobjectsOpcode65 = data;
                    s += 2;
                    this.ghostCells = [];

                    var max = 0; //Sonia3
                    var mmax = 0; //Sonia3
                    var rawFirstX = null, rawFirstY = null; // raw coords for bgpi (no rotation applied)

                    for (var n = 0; n < u; n++) {
                        var d = data.getInt32(s, true);
                        s += 4;

                        var f = data.getInt32(s, true);
                        s += 4;

                        var m = data.getUint32(s, true);
                        s += 5;

                        var g = ~~Math.sqrt(100 * m);

                        /* Capture raw server coordinates of the first ghost cell
                         * BEFORE rotation is applied, so calculatebgpi doesn't
                         * feed back into the rotation matrix (fixes shaking). */
                        if (n === 0) { rawFirstX = d; rawFirstY = f; }

                        var _ghostX = window.legendmod.vector[window.legendmod.vnr][0] ? this.translateX(d) : d; //Sonia3
                        var _ghostY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(f) : f; //Sonia3
                        this.ghostCells.push({
                            'x': _ghostX,
                            'y': _ghostY,
                            /* raw server coordinates: multibox units (spect.js) compare
                             * their own ghost list with these to find their orientation */
                            'rawX': d,
                            'rawY': f,
                            'size': g,
                            'mass': m,
                            /* isInView compares with the (translated) view, so use translated coords */
                            'inView': this.isInView(_ghostX, _ghostY, g)
                        });
                        /* the 13th byte of a record is not known: counted by the protocol inventory with
                         * the record's rank and its decoded ghost (the list's length was checked above) */
                        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit && s <= data.byteLength) window.lmProtocolAudit.ghostByte(this, data.getUint8(s - 1), n, this.ghostCells[n]);

                        if (m > mmax) { //Sonia3
                            mmax = m; //Sonia3
                            max = n; //Sonia3
                        } //Sonia3
                    }

                    /* Use RAW (untranslated) coordinates for bgpi calculation.
                     * Previously this used ghostCells[0].x/y which were already
                     * rotation-translated, creating a feedback loop that caused
                     * bgpi to oscillate → rotation to flip → map to shake. */
                    if (rawFirstX !== null) {
                        window.legendmod.bgpi = this.calculatebgpi(rawFirstX, rawFirstY);
                    } else {
                        window.legendmod.bgpi = 4;
                    }
                    this.ghostCellsTime = Date.now();
                    /* the board rows of this list (lmGhostRowLevel) */
                    lmGhostRowsList(this);
                    /* Refresh the leaderboard data column immediately so newly available
                     * ghost mass/sector data shows without waiting for the next opcode 53. */
                    if (this === window.legendmod) {
                        this._lmRefreshLbGhostData();
                    }
                    /* Bots on FFA/EXP find their own map orientation by comparing their ghost
                       cells with the player's (as multibox units do in spect.js): send the
                       player's ghost cells, centred like the mouse, about once a second. */
                    if (this === window.legendmod && window.userBots && window.userBots.startedBots && window.userBots.offsetFixed &&
                        this.ghostCells.length && !(this._lmBotGhostSentAt > this.ghostCellsTime - 1000)) {
                        this._lmBotGhostSentAt = this.ghostCellsTime;
                        window.connectionBots.send(window.buffers.ghostRef(this.ghostCells, window.userBots.offsetX, window.userBots.offsetY, window.userBots.scaleX, window.userBots.scaleY));
                    }
                    break;

                case 85:
                    window.testobjectsOpcode85 = data;
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Captcha requested');
                    //if (window.master && window.master.recaptchaRequested) {
                    if (window.smartbotslimited && legendmod5.autoResp) { //
                        core.connect(legendmod.ws);
                        setTimeout(function () {
                            application.autoResp();
                        }, 2000);
                    } else {
                        /* a Quick Respawn waiting for this connection's spawn is the captcha's now
                         * (auth-pending): the token (sendRecaptcha) or a captcha that cannot load
                         * answers it */
                        var _lmAuth85 = this === window.legendmod && window.application && typeof window.application._lmQuickAuthPending === 'function' ? window.application._lmQuickAuthPending(this) : null;
                        this._lmQuickAuthDone = _lmAuth85;
                        if (window.captchawidget && grecaptcha) {
                            grecaptcha.reset(window.captchawidget);
                            //window.captchawidget=null;
                        }
                        window.agarCaptcha.requestCaptcha(_lmAuth85 ? function () { if (_lmAuth85) _lmAuth85(false); } : undefined)
                        //window.master.recaptchaRequested();
                    }
                    //}
                    break;
                case 87:
                    //(function anonymous(t) {
                    console.log('case 87');
                    window.testobjectsOpcode87 = data;
                    var _lmCaptchaSelf = this;
                    /* the token answers this connection's request: one that comes back after a server
                     * change or reconnect is dropped (the new socket has its own client key), as the
                     * 102 inflation drops its stale reply */
                    var _lmCaptchaSeq = this._connectSeq || 0, _lmCaptchaSock = this.socket;
                    /* a pending Quick Respawn of this connection waits for the token (auth-pending) */
                    var _lmAuth87 = this === window.legendmod && window.application && typeof window.application._lmQuickAuthPending === 'function' ? window.application._lmQuickAuthPending(this) : null;
                    /* until it is answered it holds the request, as the 85 captcha does: the 1800 ms
                     * fallback sends no second spawn under it */
                    if (_lmAuth87) {
                        var _lmAuth87Req = _lmAuth87;
                        var _lmAuth87Done = function (ok: boolean) {
                            if (_lmCaptchaSelf._lmQuickAuthDone === _lmAuth87Done) _lmCaptchaSelf._lmQuickAuthDone = null;
                            _lmAuth87Req(ok);
                        };
                        _lmAuth87 = _lmAuth87Done;
                        this._lmQuickAuthDone = _lmAuth87Done;
                    }
                    window.agarCaptcha.requestCaptchaV3("play", /** @param {string} a the token */ function (a: string) {
                        if ((_lmCaptchaSelf._connectSeq || 0) !== _lmCaptchaSeq || _lmCaptchaSelf.socket !== _lmCaptchaSock) { window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto'); return; }
                        if (!a) {
                            if (_lmAuth87) _lmAuth87(false);
                            return;
                        }
                        var b = _lmCaptchaSelf.createView(2 + a.length);
                        b.setUint8(0, 88);
                        for (var c = 0; c < a.length; c++) b.setUint8(1 + c, a.charCodeAt(c));
                        b.setUint8(a.length + 1, 0);
                        var _lmSent88 = _lmCaptchaSelf.sendMessage(b);
                        if (_lmAuth87) _lmAuth87(_lmSent88 !== false);
                    }, 0, false, _lmAuth87 ? { alive: function () { return true; }, failed: function () { if (_lmAuth87) _lmAuth87(false); } } : undefined);
                    //})(window,this)		

                    //for(var a='bWaNbAGAR"APTCHAaNbREQUESTy	.6aSHBbPLAYaBLbFUNCTIONaHbAaIb[VARa@bBa^bTaNbCREATE6IEWaHRKbAaNbLENGTHaI[bBaNbSET5INTaXHPLXXI[bFORaHv	SbCa^P[bCa]z	H[bCaKKI}	KQKbCaLbAaNu 6bR"ODE TaHbCaI~ 	lz	WKQLPI[bTu	8ND-ESSAGEaHbBaIb^aI[*',b=93,c,d=1,e,f=-1,g,h={'	':0},i=[],j=String.fromCharCode;b;)h[j(b+(7<b)+(59<b)+31)]=b--;for(;-1<(e=h[a[b++]]);)if(83<e){if(92<e)for(;e+=g=h[a[b++]],92<g;);for(g=f-94*h[a[b++]]-h[a[b++]];81<e--;)i[++f]=i[g++]}else 63<e&&(c=(e<(d=66)?e-64:70>e?e+126:72<e?(d=0,e-73):e+950)<<6,e=h[a[b++]]),i[++f]=j(d?c|e:94*(c|e)+h[a[b++]]);new Function('w','t',i.join(''))(window,this)
                    break;

                // ===== Imsolo/Agar2 Multi-Protocol Opcodes (2026) =====
                case 21: // 0x15 — Death Notification (Imsolo/Agar2 only, protocol ≤10)
                    if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                        this.play = false;
                        this.playerCellIDs = [];
                        if (this._playerCellIDSet) this._playerCellIDSet.clear();
                        window.userBots.isAlive = false;
                        if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, 0]).buffer);
                        /* not while a player of ours still lives (the living multibox unit you
                         * control, or one playing on in the background): lmMbDeathMenuDue */
                        if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) application.showMenu();
                        console.log('%c[MultiProto]%c Death notification received', 'color:#f3a', 'color:inherit');
                    }
                    break;
                case 200: // 0xC8 — MapEvent (Expanding Land) or ShopResponse (Agar2/Imsolo)
                    /* Only Expanding Land sends MapEvent; Imsolo uses 0xC8 for ShopResponse
                     * like Agar2, and other private servers must not deform the map. */
                    if (!(this.serverType === 'agar2' || this.serverType === 'imsolo') &&
                        !(LM.isLegendWorld || this.isLegendWorld || this.serverType === 'expandingland')) {
                        break;
                    }
                    if (this.serverType === 'agar2' || this.serverType === 'imsolo') {
                        /*
                         * Agar2 ShopResponse fixed prefix:
                         * action(1) + success(1) + coins(4) + remaining(4)
                         * = 10 payload bytes, or 11 including opcode.
                         */
                        if (data.byteLength < 11) {
                            console.warn('[Protocol] Ignoring truncated Agar2 opcode 200 packet:', data.byteLength);
                            break;
                        }

                        // Parse shop response but don't act on it (no shop UI yet)
                        var shopAction = data.getUint8(s++);
                        var shopSuccess = data.getUint8(s++);
                        var shopCoins = data.getInt32(s, true);
                        s += 4;
                        var shopRemaining = data.getInt32(s, true);
                        s += 4;
                        var shopMsg = encode();

                        console.log(
                            '%c[MultiProto]%c ShopResponse:',
                            'color:#3af',
                            'color:inherit',
                            'action:',
                            shopAction,
                            'success:',
                            shopSuccess,
                            'coins:',
                            shopCoins
                        );
                    } else {
                        /*
                         * Expanding Land MapEvent payload:
                         * eventType(1)
                         * currentSize(8)
                         * targetSize(8)
                         * centerX(8)
                         * centerY(8)
                         * transitionDuration(4)
                         * warningDuration(4)
                         * tier(1)
                         *
                         * Payload = 42 bytes; packet including opcode = 43.
                         */
                        if (data.byteLength < 43) {
                            console.warn('[Protocol] Ignoring truncated Expanding Land opcode 200 packet:', data.byteLength);
                            break;
                        }

                        var meEventType = data.getUint8(s++);
                        var meCurrentSize = data.getFloat64(s, true);
                        s += 8;
                        var meTargetSize = data.getFloat64(s, true);
                        s += 8;
                        var meCenterX = data.getFloat64(s, true);
                        s += 8;
                        var meCenterY = data.getFloat64(s, true);
                        s += 8;
                        var meTransDur = data.getUint32(s, true);
                        s += 4;
                        var meWarnDur = data.getUint32(s, true);
                        s += 4;
                        var meTier = data.getUint8(s++);

                        this.handleMapEvent(
                            meEventType,
                            meCurrentSize,
                            meTargetSize,
                            meCenterX,
                            meCenterY,
                            meTransDur,
                            meWarnDur,
                            meTier
                        );

                        /* Feed the world-space deformation system */
                        if (window.drawRender && window.drawRender.onLegendWorldMapEvent) {
                            window.drawRender.onLegendWorldMapEvent(
                                meEventType, meCurrentSize, meTargetSize,
                                meCenterX, meCenterY
                            );
                        }
                    }
                    break;
                case 201: // 0xC9 — AuthSuccess (Agar2) / Pong (Garix)
                    if (this.serverType === 'agar2') {
                        this.imsoloAuthSuccess = true;
                        console.log('%c[MultiProto]%c Auth success', 'color:#3f3', 'color:inherit');
                    } else if (this.serverType === 'garix') {
                        // Garix pong: [0xC9][echo LE32]
                        if (s + 4 <= data.byteLength) {
                            var pongEcho = data.getUint32(s, true);
                            // Can calculate RTT if needed
                        }
                    }
                    break;

                case 203: // 0xCB — Expanding Land Unified Stats (shared + per-player decay)
                    if (!(LM.isLegendWorld || this.isLegendWorld || this.serverType === 'expandingland')) {
                        break;
                    }
                    try {
                        if (data.byteLength < 5) {
                            console.warn('[Protocol] Ignoring truncated opcode 203 packet:', data.byteLength);
                            break;
                        }

                        /* Section 1: Shared stats (old 0xCB + 0xC9) */
                        var elHumans = data.getUint16(s, true); s += 2;
                        var elBots = data.getUint16(s, true); s += 2;
                        ogario.elPlayerCount = elHumans;
                        ogario.elBotCount = elBots;
                        LM.elPlayerCount = elHumans;
                        LM.elBotCount = elBots;

                        if (s < data.byteLength) {
                            var _hz = data.getUint8(s++);
                            ogario.serverHz = _hz;
                            LM.serverHz = _hz;
                        }
                        if (s + 2 <= data.byteLength) {
                            var aliveTotal = data.getUint16(s, true); s += 2;
                            if (this.top5totalPlayers) {
                                this.top5totalPlayers.textContent = aliveTotal;
                            }
                        }

                        /* Section 2: Per-player decay info (old 0xCA) */
                        var _decayRem = data.byteLength - s;
                        if (_decayRem >= 31) {
                            var di = LM.decayInfo;
                            var _decayTail = _decayRem - 31;
                            if (_decayTail > 0 && _decayTail < 4) {
                                /* Incomplete 4-byte danger tail (32-34 byte Section 2): reject partial tail and clear stale danger fields */
                                console.warn('[EL Stats] Ignoring truncated opcode 203 danger tail:', _decayRem);
                                delete di.inDangerZone;
                                delete di.dangerPhaseSecs;
                                delete di.decayIntervalSecs;
                            } else {
                                di.totalScore = data.getUint16(s, true); s += 2;
                                di.threshold = data.getUint16(s, true); s += 2;
                                di.multiplier = data.getUint16(s, true); s += 2;
                                di.virusCount = data.getUint8(s++); di.virusScore = data.getUint16(s, true); s += 2; di.virusMaxSecs = data.getUint16(s, true); s += 2;
                                di.splitCount = data.getUint8(s++); di.splitScore = data.getUint16(s, true); s += 2; di.splitMaxSecs = data.getUint16(s, true); s += 2;
                                di.ejectCount = data.getUint8(s++); di.ejectScore = data.getUint16(s, true); s += 2; di.ejectMaxSecs = data.getUint16(s, true); s += 2;
                                di.dangerCount = data.getUint8(s++); di.dangerScore = data.getUint16(s, true); s += 2; di.dangerMaxSecs = data.getUint16(s, true); s += 2;
                                di.decayCount = data.getUint8(s++); di.decayScore = data.getUint16(s, true); s += 2; di.decayMaxSecs = data.getUint16(s, true); s += 2;
                                if (_decayTail >= 4) {
                                    di.inDangerZone = data.getUint8(s++) === 1;
                                    di.dangerPhaseSecs = data.getUint16(s, true); s += 2;
                                    di.decayIntervalSecs = data.getUint8(s++);
                                } else {
                                    /* Legacy 31-byte Section 2 without 4-byte tail: clear any prior danger/interval fields */
                                    delete di.inDangerZone;
                                    delete di.dangerPhaseSecs;
                                    delete di.decayIntervalSecs;
                                }
                                di.active = true;
                            }
                        }
                    } catch (e203) {
                        console.error('[EL Stats] opcode 203 parse error:', e203);
                    }
                    break;

                // ===== Garix Protocol Opcodes (2026) =====
                case 161: // 0xA1 — DualInfo (Garix)
                    if (this.serverType === 'garix') {
                        if (data.byteLength < 2) {
                            console.warn('[Protocol] Ignoring truncated Garix opcode 161 packet:', data.byteLength);
                            break;
                        }

                        /* Delta GarixProtocol case 161: [count u8] then count x u32 tab id. */
                        var gTabCount = data.getUint8(s++);
                        this.garixTabID1 = gTabCount >= 1 && s + 4 <= data.byteLength ? data.getUint32(s, true) : 0;
                        this.garixTabID2 = gTabCount >= 2 && s + 8 <= data.byteLength ? data.getUint32(s + 4, true) : 0;
                        console.log('%c[Garix]%c DualInfo: tabs=' + gTabCount + ' tabID1=' + this.garixTabID1 + ' tabID2=' + this.garixTabID2, 'color:#f8a', 'color:inherit');
                        // Garix ping keepalive is started in onOpen (server disconnects after 8s without opcode 200)
                        if (!this.garixPingInterval) this._startGarixPing();
                    } else {
                        /* agar.io: friend gone, hide the Facebook friend arrow (was a
                         * second, unreachable case 161 label). */
                        window.testobjectsOpcode161 = data;
                        if (this.arrowFB && this.arrowFB[0]) this.arrowFB[0].visible = false;
                    }
                    break;
                case 172: // 0xAC — Handshake Seed (Garix)
                    if (this.serverType === 'garix') {
                        if (data.byteLength < 5) {
                            console.warn('[Protocol] Ignoring truncated Garix opcode 172 packet:', data.byteLength);
                            break;
                        }

                        var garixSeed = data.getUint32(s, true); s += 4;
                        console.log('%c[Garix]%c Handshake step 2: received seed=' + garixSeed, 'color:#f8a', 'color:inherit');

                        // Step 3: Send opcode 205 (key)
                        var garixKey = ((this.garixProtocol ^ this.garixClientTime) ^ 0x6F67) & 0xFFFFFFFF;
                        var keyView = this.createView(5);
                        keyView.setUint8(0, 205); // 0xCD
                        keyView.setUint32(1, garixKey >>> 0, true);
                        this.sendBuffer(keyView);
                        console.log('%c[Garix]%c Handshake step 3: sent key=' + (garixKey >>> 0), 'color:#f8a', 'color:inherit');

                        // Step 4: Send opcode 187 (answer)
                        var garixAnswer = (garixSeed ^ this.garixProtocol) & 0xFFFFFFFF;
                        var ansView = this.createView(5);
                        ansView.setUint8(0, 187); // 0xBB
                        ansView.setUint32(1, garixAnswer >>> 0, true);
                        this.sendBuffer(ansView);
                        console.log('%c[Garix]%c Handshake step 4: sent answer=' + (garixAnswer >>> 0), 'color:#f8a', 'color:inherit');
                    }
                    break;
                case 220: // 0xDC — Handshake OK (Garix)
                    if (this.serverType === 'garix') {
                        console.log('%c[Garix]%c Handshake confirmed! Sending auth...', 'color:#3f3', 'color:inherit');
                        // Step 5: Send opcode 221 (auth — empty for guest)
                        var authView = this.createView(1);
                        authView.setUint8(0, 221); // 0xDD — just opcode, no payload = guest
                        this.sendBuffer(authView);
                        this.garixHandshakeDone = true;
                        if (window.application && typeof window.application._lmQuickWake === 'function') window.application._lmQuickWake(this);
                    }
                    break;
                case 222: // 0xDE — Auth Result (Garix)
                    if (this.serverType === 'garix') {
                        if (data.byteLength < 2) {
                            console.warn('[Protocol] Ignoring truncated Garix opcode 222 packet:', data.byteLength);
                            break;
                        }

                        var authSuccess = data.getUint8(s++);
                        var authReason = encode(); // UTF-8, zero-terminated
                        console.log('%c[Garix]%c Auth result: ' + (authSuccess ? 'SUCCESS' : 'FAIL') + (authReason ? ' reason=' + authReason : ''), authSuccess ? 'color:#3f3' : 'color:#f33', 'color:inherit');
                    }
                    break;
                case 249: // 0xF9 — BattleBorder Update (Imsolo/Agar2/private)
                    if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private' || this.protocolFamily === 'legacy-multiogar') {
                        if (s + 10 > data.byteLength) break; // need 2+2+2+4 bytes
                        var bbEnabled = data.getUint16(s, true); s += 2;
                        var bbCenterX = data.getUint16(s, true); s += 2;
                        var bbCenterY = data.getUint16(s, true); s += 2;
                        var bbRadius = data.getInt32(s, true); s += 4;
                        console.log('%c[MultiProto]%c BattleBorder:', 'color:#fa3', 'color:inherit',
                            'enabled:', bbEnabled, 'center:', bbCenterX, bbCenterY, 'radius:', bbRadius);
                    }
                    break;
                case 250: { // 0xFA — Admin Toast Warning Notice (Expanding Land) / PlayerID (Imsolo/Agar2/private)
                    var isKnownLegacyMultiOgar = (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.protocolFamily === 'legacy-multiogar');
                    var isPrivateLegacyPlayerID = (this.serverType === 'private' && data.byteLength === 3);

                    if (isKnownLegacyMultiOgar || isPrivateLegacyPlayerID) {
                        if (data.byteLength !== 3) {
                            console.warn('[Protocol] Ignoring malformed LegacyMultiOgar opcode 250 packet length:', data.byteLength);
                            break;
                        }
                        this.protocolFamily = 'legacy-multiogar';
                        this.imsoloPlayerID = data.getUint16(s, true);
                        console.log('%c[MultiProto]%c Assigned PlayerID:', 'color:#3f3', 'color:inherit', this.imsoloPlayerID);
                    } else if (this.serverType === 'expandingland') {
                        if (s < data.byteLength) {
                            var toastType = data.getUint8(s++);
                            /* The server writes UTF-8; toastr renders HTML, so escape it. */
                            var toastMsg = encode();
                            if (toastMsg) {
                                console.log('%c[ADMIN NOTICE]%c ' + toastMsg, 'color:#fa0;font-weight:bold;', 'color:inherit;');
                                if (window.toastr) {
                                    var toastMsgSafe = application.escapeHTML(toastMsg);
                                    if (toastType === 1) toastr.warning(toastMsgSafe, lmT('game2.adminNotice'));
                                    else if (toastType === 2) toastr.error(toastMsgSafe, lmT('game2.adminNotice'));
                                    else toastr.info(toastMsgSafe, lmT('game2.adminNotice'));
                                }
                            }
                        }
                    } else {
                        console.warn('[Protocol] Ignoring unsupported opcode 250 packet for server type:', this.serverType, 'length:', data.byteLength);
                    }
                    break;
                }
                case 251: // 0xFB — Admin Command Response (Expanding Land) / PartyFriend Update (Imsolo/Agar2)
                    if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private' || this.protocolFamily === 'legacy-multiogar') {
                        if (s + 1 > data.byteLength) break;
                        var _pfHas = data.getUint8(s++);
                        if (_pfHas) {
                            if (s + 8 > data.byteLength) break; // need 4+4 for x,y
                            var _pfX = data.getInt32(s, true); s += 4;
                            var _pfY = data.getInt32(s, true); s += 4;
                            /* nick\0 skin\0: a string without its 0 keeps the previous friend */
                            var _pfS = s;
                            var _pfNick = encode();
                            if (s === _pfS || data.getUint8(s - 1) !== 0) break;
                            _pfS = s;
                            var _pfSkin = encode();
                            if (s === _pfS || data.getUint8(s - 1) !== 0) break;
                            // Store for minimap rendering if needed
                            this.imsoloPartyFriend = { x: _pfX, y: _pfY, nick: _pfNick, skin: _pfSkin };
                        } else {
                            this.imsoloPartyFriend = null;
                        }
                    } else {
                        if (s < data.byteLength) {
                            var adminStatus = data.getUint8(s++);
                            /* The server writes UTF-8; toastr renders HTML, so escape it. */
                            var adminMsg = encode();
                            if (adminMsg) {
                                console.log('%c[ADMIN RESPONSE]%c ' + adminMsg, 'color:#0f0;font-weight:bold;', 'color:inherit;');
                                if (window.toastr) {
                                    var adminMsgSafe = application.escapeHTML(adminMsg);
                                    if (adminStatus === 0) toastr.success(adminMsgSafe, lmT('game2.adminCommand'));
                                    else toastr.error(adminMsgSafe, lmT('game2.adminCommand'));
                                }
                            }
                        }
                    }
                    break;
                case 252: // 0xFC — Minimap Ghost Cells (Imsolo/Agar2/private)
                    if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private' || this.protocolFamily === 'legacy-multiogar') {
                        if (s + 2 > data.byteLength) break;
                        /* u16 n x {u16 player, i32 x, i32 y, i32 mass, colour\0, name\0}. Built aside:
                         * the list (and the cell names below) change only when all n records are
                         * there with both strings ended by their 0; a cut packet keeps the previous
                         * list, so no cell is named from a cut name. */
                        var ghostCount = data.getUint16(s, true); s += 2;
                        var _gList = [], _gS;
                        for (var gi = 0; gi < ghostCount && s + 16 <= data.byteLength; gi++) {
                            var gPlayerID = data.getUint16(s, true); s += 2;
                            var gX = data.getInt32(s, true); s += 4;
                            var gY = data.getInt32(s, true); s += 4;
                            var gMass = data.getInt32(s, true); s += 4;
                            _gS = s;
                            var gColor = encode();
                            if (s === _gS || data.getUint8(s - 1) !== 0) break;
                            _gS = s;
                            var gName = encode();
                            if (s === _gS || data.getUint8(s - 1) !== 0) break;
                            _gList.push({ id: gPlayerID, x: gX, y: gY, mass: gMass, color: gColor, name: gName });
                        }
                        if (_gList.length !== ghostCount) throw new RangeError('ghost cells cut short');
                        this.imsoloGhostCells = _gList;
                        if (!this.imsoloPlayersByID) this.imsoloPlayersByID = new Map();
                        this.imsoloPlayersByID.clear();
                        for (gi = 0; gi < _gList.length; gi++) this.imsoloPlayersByID.set(_gList[gi].id, _gList[gi]);
                        // Backfill nicknames on existing active cells if ghost map arrives after cells
                        if (this.imsoloPlayersByID.size > 0 && this.cells && this.cells.length > 0) {
                            for (var ci = 0; ci < this.cells.length; ci++) {
                                var cell = this.cells[ci];
                                if (cell && cell.imsoloOwnerID > 0 && (!cell.name || cell.name === "")) {
                                    var owner = this.imsoloPlayersByID.get(cell.imsoloOwnerID);
                                    if (owner && owner.name) {
                                        cell.name = owner.name;
                                    }
                                }
                            }
                        }
                    }
                    break;

                case 253: // 0xFD — Server Stats (Imsolo/Agar2)
                    window.testobjectsOpcode253 = data;
                    break;
                case 254: // 0xFE — Heartbeat/Ping Reply / ServerStat (Imsolo/Agar2)
                    window.testobjectsOpcode254 = data;
                    break;

                case 99: //chat for specific private servers
                    if (data.byteLength < 5) {
                        console.warn('[Protocol] Ignoring truncated opcode 99 packet:', data.byteLength);
                        break;
                    }

                    var flag = data.getUint8(s++);
                    var color2 = this.rgb2Hex(
                        data.getUint8(s++),
                        data.getUint8(s++),
                        data.getUint8(s++)
                    );

                    // Garix: flag bit 2 (0x04) = prefix and nick have different colors
                    if (this.serverType === 'garix' && (flag & 0x04)) {
                        // Extra 3 bytes for nick color + 1 byte prefix length
                        if (s + 4 > data.byteLength) {
                            console.warn('[Protocol] Ignoring truncated Garix opcode 99 packet:', data.byteLength);
                            break;
                        }

                        var nickColorR = data.getUint8(s++);
                        var nickColorG = data.getUint8(s++);
                        var nickColorB = data.getUint8(s++);
                        var prefixLen = data.getUint8(s++);
                        // color2 = prefix color, nickColor = name color
                    }

                    var name = encode();
                    var message = _lmStrCut ? '' : encode();
                    if (_lmStrCut) {
                        console.warn('[Protocol] Ignoring truncated opcode 99 chat packet:', data.byteLength);
                        break;
                    }
                    window.testobjectsOpcode99 = data;
                    var server = !!(flag & 128),
                        admin = !!(flag & 64),
                        // Imsolo/Agar2 uses bit 2 (0x04) for moderator, Garix uses its own flags
                        mod = (this.serverType === 'imsolo' || this.serverType === 'agar2') ? !!(flag & 4) : !!(flag & 32);

                    /* Decide the style before renaming (the old name === "SERVER" check ran
                     * after the rename and never matched), and strip the {skin} tag before
                     * adding prefixes so they are not cut off. */
                    var caseof = server ? 102 : 101;
                    if (name.charAt(0) === '{' && name.includes('}')) {
                        name = name.slice(name.indexOf('}') + 1);
                    }
                    if (server && name !== "SERVER") name = "[SERVER] " + name;
                    if (name === "SERVER") name = "[SERVER]"
                    if (admin) name = "[ADMIN] " + name;
                    if (mod) name = "[MOD] " + name;
                    //var wait = Math.max(3000, 1000 + message.length * 150);
                    var time = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
                    /* Expanding Land: the echo of what this socket just sent is our own line (the packet has
                     * no sender id; the name alone could be anyone's): shown under our relay id */
                    var _lmOwnEcho = this.isLegendWorld && !(flag & 0xE0) && application._lmElOwnChatEcho(message, this.socket);
                    /* our own team line (202) came back: it was shown when it was sent */
                    var _lmOwnTeamEcho = _lmOwnEcho === 'team';
                    if (message.includes("E = split bots")) {
                        message = lmT('game2.botCommandsHint')
                    }
                    this.chatableServer = true;
                    /* Opcode 99 has no sender id (all of it used id 1000, so the mute button did nothing):
                     * each nick gets its own id, which the mute list checks. */
                    /* With a clan tag, public chat stays hidden (team only), but official
                     * [SERVER]/[ADMIN]/[MOD] messages (restart warnings, notices) are shown too. */
                    /* Expanding Land team chat (202) of a player without a nick: his client writes "Unnamed: "
                     * (sendChatMessage) while the server sends its own name for him (the account name, or
                     * the guest placeholder): the line goes under the server's name. Only that literal
                     * prefix is replaced, so no text can pass for another sender. */
                    if (this.isLegendWorld && !(flag & 0xE0) && name !== 'Unnamed' && message.indexOf('Unnamed: ') === 0 &&
                        (_lmElTeamsActive(this) || $("#clantag").val() !== "")) message = name + ': ' + message.slice(9);
                    /* Settings > Disable chat: no line in the chat, on the cells or in a notification, as for
                     * the relay and Delta chat (readChatMessage); the restart check below still runs */
                    var _lmChatOn = !defaultmapsettings.disableChat;
                    if (_lmChatOn && !_lmOwnTeamEcho && message != "WWW.IMSOLO.PRO " && message != "WWW.IMSOLO.PRO" && ($("#clantag").val() === "" || server || admin || mod)) {
                        /* playerID is null until the relay gives us an id: displayChatMessage then takes the line as
                         * our own (null == playerID), isChatUserMuted finds no null in the list */
                        var _lmSrvChatId = _lmOwnEcho ? application.playerID : application.serverChatUserId(name);
                        /* Expanding Land Teams without a tag: a team mate's team chat (202) comes back as plain
                         * 99 whose text already starts with "nick: " (shown like tagged team chat) */
                        var _lmTeamNoTag = this.isLegendWorld && !(flag & 0xE0) && _lmElTeamsActive(this) && message.indexOf(name + ': ') === 0;
                        /* a guest with no nick: labelled, never over a cell (_lmElChatSender) */
                        var _lmUnnamed = _lmElChatSender(name, server || admin || mod, this.isLegendWorld);
                        /* Expanding Land: the name comes from the packet (an account name can be over 15 characters) */
                        if (!application.isChatUserMuted(_lmSrvChatId)) application.displayChatMessage(time, caseof, _lmSrvChatId, _lmElChatRelabel(_lmTeamNoTag ? message : name + ": " + message, _lmUnnamed), _lmUnnamed, this.isLegendWorld && !_lmUnnamed ? name : null); //this.displayChatMessage(time, caseof, plId, msg);	
                    }
                    /* Expanding Land team chat (sent as opcode 202) comes back as a plain opcode 99 with
                     * no server/admin/mod flag, only to same-tag players; the text already has "nick: ". */
                    else if (_lmChatOn && !_lmOwnTeamEcho && this.isLegendWorld && $("#clantag").val() !== "" && !(flag & 0xE0)) {
                        /* the server's name when the text starts with it (it can hold ": " or be over 15 characters) */
                        var _lmTeamNick = message.indexOf(name + ': ') === 0 ? name : message.split(': ', 1)[0];
                        var _lmTeamChatId = application.serverChatUserId(_lmTeamNick);
                        var _lmUnnamedT = _lmElChatSender(_lmTeamNick, false, true);
                        if (!application.isChatUserMuted(_lmTeamChatId)) application.displayChatMessage(time, 101, _lmTeamChatId, _lmElChatRelabel(message, _lmUnnamedT), _lmUnnamedT, _lmTeamNick === name && !_lmUnnamedT ? name : null, true);
                    }
                    /* ── Auto-reconnect on server restart chat ── */
                    if (server && message.toLowerCase().includes('restarting') && !(window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws)) && !window._lmReplayQuiet) {
                        var reconnWs = this.ws;
                        console.log(consoleMsgLM + ' Server restart detected, reconnecting in 5s to ' + reconnWs);
                        this._reconnAttempts = 0;
                        /* One pending timer only (countdown messages repeat "restarting"),
                         * and reconnect only if still on that server and the socket really
                         * went down without onClose's own auto-reconnect pending. */
                        if (this._restartReconnTimer) clearTimeout(this._restartReconnTimer);
                        var restartSelf = this;
                        this._restartReconnTimer = setTimeout(function () {
                            restartSelf._restartReconnTimer = null;
                            if (restartSelf.ws !== reconnWs) return;
                            if (restartSelf._reconnTimer) return;
                            if (restartSelf.socket && restartSelf.socket.readyState <= 1) return;
                            if (window.core && window.core.connect) {
                                window.core.connect(reconnWs);
                            }
                        }, 5000);
                    }
                    break;

                case 102:
                    if (data.byteLength < 2) {
                        break;
                    }
                    //console.log('[LW 102 DBG] case 102 ENTERED, byteLength:', data.byteLength, 'buffer.byteLength:', data.buffer.byteLength);
                    var msg = new Uint8Array(data.buffer, data.byteOffset + 1, data.byteLength - 1);
                    try {
                        this.onMobileData(msg);
                    } catch (e102) {
                        console.error('[LW 102 DBG] onMobileData error:', e102);
                    }
                    if (data.byteLength < 20) {
                        //this["loggedIn"] = ![];
                        //if (window["logout"]) {
                        //window["logout"]();
                        //}
                    }
                    /*
                     * The raw-text UID/level/picture parse below is only valid for the
                     * login response (protobuf type 11) inside an uncompressed Data envelope.
                     * Parse envelope bounds strictly (max 5-byte uint32 varint, 5th <= 15,
                     * nested uncompressedData slice bounded within payload).
                     */
                    var _lm102Type = -1;
                    try {
                        var _b = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
                        var _p = 1;
                        /** @param {number} end @returns {number} */
                        var _readU32Varint = function (end: number): number {
                            var v = 0, shift = 0, n = 0;
                            while (_p < end) {
                                var byte = _b[_p++];
                                if (n === 4) {
                                    if ((byte & 128) || byte > 15) return -1;
                                }
                                v += (byte & 127) * Math.pow(2, shift);
                                if (!(byte & 128)) return v;
                                shift += 7;
                                n++;
                            }
                            return -1;
                        };
                        /** @param {number} wire @param {number} end @returns {boolean} */
                        var _skipPbField = function (wire: number, end: number): boolean {
                            if (wire === 0) return _readU32Varint(end) >= 0;
                            if (wire === 1) { _p += 8; return _p <= end; }
                            if (wire === 2) {
                                var _fl = _readU32Varint(end);
                                if (_fl < 0 || _p + _fl > end) return false;
                                _p += _fl;
                                return true;
                            }
                            if (wire === 5) { _p += 4; return _p <= end; }
                            return false;
                        };
                        var _envCt = 1, _envType = -1;
                        while (_p < _b.length) {
                            var _oTag = _readU32Varint(_b.length);
                            if (_oTag <= 0) { _envType = -1; break; }
                            var _oField = _oTag >>> 3, _oWire = _oTag & 7;
                            if (_oField === 0) { _envType = -1; break; }
                            if (_oField === 1 && _oWire === 0) {
                                var _ctVal = _readU32Varint(_b.length);
                                if (_ctVal < 0) { _envType = -1; break; }
                                _envCt = _ctVal;
                            } else if (_oField === 2 && _oWire === 2) {
                                var _nLen = _readU32Varint(_b.length);
                                var _nEnd = _p + _nLen;
                                if (_nLen < 0 || _nEnd > _b.length) { _envType = -1; break; }
                                var _nFound = -1, _nBad = false;
                                while (_p < _nEnd) {
                                    var _iTag = _readU32Varint(_nEnd);
                                    if (_iTag <= 0) { _nBad = true; break; }
                                    var _iField = _iTag >>> 3, _iWire = _iTag & 7;
                                    if (_iField === 0) { _nBad = true; break; }
                                    if (_iField === 1 && _iWire === 0) {
                                        var _iVal = _readU32Varint(_nEnd);
                                        if (_iVal < 0) { _nBad = true; break; }
                                        _nFound = _iVal;
                                    } else if (!_skipPbField(_iWire, _nEnd)) {
                                        _nBad = true;
                                        break;
                                    }
                                }
                                if (_nBad) { _envType = -1; break; }
                                _envType = _nFound;
                            } else if (!_skipPbField(_oWire, _b.length)) {
                                _envType = -1;
                                break;
                            }
                        }
                        if (_envCt === 1) _lm102Type = _envType;
                    } catch (e102) { _lm102Type = -1; }

                    if (data.byteLength > 1000 && _lm102Type === 11) {
                        //
                        /* Expanding Land: the decoded login (unpackageMessage case 11) already set level,
                         * UID, social ID and skin. This agar.io byte-pattern parse read them from the
                         * wrong fields there (level 48-57 = a digit's char code, UID/ID with control
                         * bytes, skin name glued to the next strings) and ran after the decoded path. */
                        var _lmRawAgario = !(LM.isLegendWorld || this.serverType === 'expandingland');
                        window.testobjects = data;
                        var sampleBytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
                        var enc = new TextDecoder();
                        window.testobjects2 = enc.decode(sampleBytes);
                        try {
                            /** @type {string | null} */
                            var temp: string | null = !_lmRawAgario ? '' : window.testobjects2.split('').pop().split('R')[0].replace('', "");
                            if (temp && temp.includes("Uskin_custom")) {
                                //window.UserVanillaSkin = EnvConfig.custom_skins_url + temp.substring(1).charAt(0).toUpperCase() + temp.substring(1).slice(1) + '.png'
                                //window.UserVanillaSkin = EnvConfig.custom_skins_url + temp.substring(1) + '.png'; // OLD — may point to wrong domain
                                window.UserVanillaSkin = window.LM_CUSTOM_SKINS_CDN + "/" + temp.substring(1) + '.png?';
                                try { _lmVanillaPreviewSync(); } catch (e) { }
                            } else if (temp) {
                                temp = temp.replace('skin_', "").replace(/\W+/g, "")
                                window.UserVanillaSkin = temp;
                                try { _lmVanillaPreviewSync(); } catch (e) { }
                                //window.UserVanillaSkin = "https://configs-web.agario.miniclippt.com/live/" + window.agarversion + temp.charAt(0).toUpperCase() + temp.slice(1) + '.png'
                            }
                            /* Account UID is owned by the decoded type-11 response. */
                            if (
                                typeof window.syncProfileTabUI ===
                                'function'
                            ) {
                                window.syncProfileTabUI();
                            }
                            if (_lmRawAgario) window.agarioID = window.testobjects2.split('$')[1].split('')[1].split('')[0].replace(/\s/g, "");
                            if (_lmRawAgario) window.agarioLEVEL = window.testobjects2.split('$')[1].split("(")[0].slice(-1).charCodeAt();
                            if (_lmRawAgario) setLevelProgressBar();
                            application.findOwnedVanillaSkin();
                            if (!window.callEveryFullHourCoinDig) {
                                window.callEveryFullHourCoinDig = true;
                                callEveryFullHourCoinDigger();
                            }
                        } catch (error) {
                            if (window.expandingLand || window.legendModFromWebsite) {
                                console.warn('[LW 102 DBG] Agar.io-style parse error:', /** @type {Error} */ ((error) as Error).message); /* a thrown value, read like an Error */
                            }
                        }
                        /* LW: Fallback extraction for our server's protobuf format.
                         * Server sends userId="provider$UID" in userInfo field.
                         * Only runs on our domains — doesn't affect agar.io parsing. */
                        if (window.expandingLand || window.legendModFromWebsite) {
                            console.log('[LW 102 DBG] Response size:', data.byteLength,
                                'agarioUID:', window.agarioUID, 'agarioID:', window.agarioID);
                            var rawText = window.testobjects2;
                            if (
                                (
                                    LM.isLegendWorld ||
                                    this.serverType === 'expandingland'
                                ) &&
                                !window.expandingLandUID &&
                                rawText.includes('$')
                            ) {
                                try {
                                    var uidMatch = rawText.match(/(?:google|discord|facebook)\$([0-9a-f-]{8,})/i); // literal "$" separator
                                    if (uidMatch) {
                                        window.expandingLandUID =
                                            uidMatch[1].substr(0, 36);
                                        $("#UserProfileUUID1").val(
                                            window.expandingLandUID
                                        );
                                        console.log(
                                            '[LW 102 DBG] Fallback extracted Expanding Land UID:',
                                            window.expandingLandUID
                                        );
                                    }
                                } catch (lwErr) {
                                    console.warn('[LW 102 DBG] LW fallback parse error:', lwErr);
                                }
                            }
                        }
                        if (_lmRawAgario && window.testobjects2.indexOf('https') !== -1) {
                            window.googlePic = "https" + window.testobjects2.split('https')[1].split('H')[0] + "H";
                        }

                        /*if (defaultmapsettings.massBooster && master.context) {				
                            massx31hour();
                            if (!window.massBoosterMsg){
                                toastr.warning("<b>[" + Premadeletter123 + "]:</b> Mass *2 booster -> *3 booster is enabled, this upgrades your boost to *3 for FREE if you have enabled Mass boost *2 on agar.io.<br><font color='blue'>Otherwise disable it, cause it will consume your boosts.</font>").css("width", "350px");
                                window.massBoosterMsg=true;
                            }
                        }*/

                        try {
                            localStorage.removeItem("agarioUID");
                            localStorage.removeItem("agarioEncodedUID");
                        } catch (e) { }

                        if (_lmRawAgario && window.agarioUID && window.agarioUID !== "0" && window.agarioUID.length >= 8) {
                            $("#UserProfileUUID1").val(window.agarioUID);
                        }
                        if (window.agarioUID && UIDcontroller && !window.checkOneTheUID) {
                            window.checkOneTheUID = true;
                            UIDfunction();
                        }
                        /* Xsolla token is owned by the decoded type-11 response. */

                    }



                    try {
                    const node = new window._lmPbNode(data, s);

                    var key_or_value = node.readFlag();
                    if (key_or_value === 1) {
                        node.setContentType();
                    }
                    key_or_value = node.readFlag();
                    if (key_or_value === 2) {
                        node.setUncompressedSize();
                    }
                    key_or_value = node.readFlag();
                    if (key_or_value === 1) {
                        var option = node.readUint32();
                        var response = node.readFlag();
                        var response_2 = node.readUint32();
                        //if (defaultmapsettings.showDevConsole) console.log(option, response, response_2); //see dis
                        switch (option) {
                            case 1:
                                window.testobjects1021 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Type", option, response);
                                break;
                            case 10:
                                window.testobjects10210 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Login Request", option, response);
                                break;
                            case 11:
                                window.testobjects10211 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Login Response", node.contentType, node.uncompressedSize, option, response, response_2);
                                break;
                            case 12:
                                window.testobjects10212 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Realm Upgrade Request", option, response);
                                break;
                            case 13:
                                window.testobjects10213 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Realm Upgrade Response", option, response);
                                break;
                            case 14:
                                window.testobjects10214 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Connect Request", option, response);
                                break;
                            case 15:
                                window.testobjects10215 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Connect Response", option, response);
                                break;
                            case 16:
                                window.testobjects10216 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Device Token Update", option, response);
                                break;
                            case 20:
                                window.testobjects10220 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Disconnect", option, response);
                                if (response === 20) {
                                    //toastr.error('<b>[SERVER]:</b> You have been disconnected because your User ID logged in from another place');
                                }
                                break;
                            case 21:
                                window.testobjects10221 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Reconnect", option, response);
                                break;
                            case 22:
                                window.testobjects10222 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 No Proper Response", option, response);
                                break;
                            case 30:
                                window.testobjects10230 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Ping", option, response);
                                break;
                            case 31:
                                window.testobjects10231 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Pong", option, response);
                                break;
                            case 32:
                                window.testobjects10232 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Udp Handshake", option, response);
                                break;
                            case 33:
                                window.testobjects10233 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Configuration Change", option, response);
                                break;
                            case 34:
                                window.testobjects10234 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Server Going Offline", option, response);
                                break;
                            case 40:
                                window.testobjects10240 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Enter Request", option, response);
                                break;
                            case 41:
                                window.testobjects10241 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Enter Response", option, response);
                                break;
                            case 42:
                                window.testobjects10242 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Joined", option, response);
                                break;
                            case 44:
                                window.testobjects10244 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Lobby Enter Request", option, response);
                                break;
                            case 45:
                                window.testobjects10245 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Lobby Enter Response", option, response);
                                break;
                            case 47:
                                window.testobjects10247 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Lobby Queue Update", option, response);
                                break;
                            case 50:
                                window.testobjects10250 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Direction Vector", option, response);
                                break;
                            case 54:
                                window.testobjects10254 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Continue Update Request", option, response);
                                break;
                            case 55:
                                window.testobjects10255 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Continue Update Response", option, response);
                                break;
                            case 60:
                                window.testobjects10260 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Leaderboard", option, response);
                                break;
                            case 61:
                                window.testobjects10261 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena State", option, response);
                                break;
                            case 62:
                                window.testobjects10262 =
                                    node;

                                /*
                                 * ========================================================
                                 * GAME OVER
                                 * ========================================================
                                 *
                                 * IMPORTANT FOR EXPANDING LAND:
                                 *
                                 * Expanding Land death finalization is owned by the normal
                                 * opcode-16 updateCells() path.
                                 *
                                 * updateCells() is responsible for:
                                 *
                                 *      1. starting the cinematic
                                 *      2. retaining the dying cell
                                 *      3. waiting 600 ms
                                 *      4. calling application.onPlayerDeath() ONCE
                                 *      5. showing the death UI ONCE
                                 *
                                 * Calling onPlayerDeath() from opcode 102 / option 62 as
                                 * well creates TWO independent death lifecycles:
                                 *
                                 *      option 62
                                 *          -> onPlayerDeath()
                                 *
                                 *      updateCells delayed callback
                                 *          -> onPlayerDeath()
                                 *
                                 * which causes:
                                 *
                                 *      stats show
                                 *      stats hide
                                 *      stats show again
                                 *      helloContainer timing mismatch
                                 *
                                 * Therefore option 62 is notification-only for
                                 * Expanding Land.
                                 */
                                LegendModDeath();

                                if (
                                    window.application
                                ) {
                                    if (
                                        typeof legendmod !==
                                            'undefined' &&
                                        legendmod &&
                                        _isExpandingLandClient(
                                            legendmod
                                        )
                                    ) {
                                        /*
                                         * Game Over can arrive before opcode 16.
                                         *
                                         * Do not wait for the final remove packet
                                         * to start the visible effect.
                                         */
                                        _rememberExpandingLandPlayerVisual(
                                            legendmod
                                        );


                                        _startExpandingLandDeathVisual(
                                            legendmod,
                                            'protobuf option 62'
                                        );


                                        window._elGameOverPacketAt =
                                            Date.now();


                                        console.log(
                                            '[EL DEATH] Game-over packet received; UI finalization belongs to updateCells()'
                                        );
                                    }
                                    else {
                                        /*
                                         * All other server types preserve the old
                                         * behavior exactly.
                                         */
                                        application.onPlayerDeath();
                                    }
                                }

                                break;
                            case 63:
                                window.testobjects10263 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Party Cell Updates", option, response);
                                break;
                            case 64:
                                window.testobjects10264 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Party Leaderboard Entries Updates", option, response);
                                break;
                            case 65:
                                window.testobjects10265 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Even", option, response);
                                break;
                            case 66:
                                window.testobjects10266 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Current Safe Area", option, response);
                                break;
                            case 67:
                                window.testobjects10267 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Continue Info", option, response);
                                break;
                            case 68:
                                window.testobjects10268 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Battle Royale Arena Phase", option, response);
                                break;
                            case 69:
                                window.testobjects10269 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Session Highest Mass", option, response);
                                break;
                            case 70:
                                window.testobjects10270 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Soft Purchase Request", option, response);
                                break;
                            case 71:
                                window.testobjects10271 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Soft Purchase Response", option, response);
                                break;
                            case 72:
                                window.testobjects10272 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Apple Inapp Purchase Request", option, response);
                                break;
                            case 73:
                                window.testobjects10273 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Google Inapp Purchase Request", option, response);
                                break;
                            case 74:
                                window.testobjects10274 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Inapp Purchase Response", option, response);
                                break;
                            case 75:
                                window.testobjects10275 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Wallet Updates", option, response);
                                break;
                            case 76:
                                window.testobjects10276 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Purchase Wallet Updates", option, response);
                                break;
                            case 77:
                                window.testobjects10277 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Offer Bundle Request", option, response);
                                break;
                            case 78:
                                window.testobjects10278 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Offer Bundle Response", option, response);
                                break;
                            case 79:
                                window.testobjects10279 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Subscription Wallet Updates", option, response);
                                break;
                            case 80:
                                window.testobjects10280 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Update User Settings Request", option, response);
                                break;
                            case 81:
                                window.testobjects10281 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Update User Settings Response", option, response);
                                break;
                            case 82:
                                window.testobjects10282 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Stats Request", option, response);
                                break;
                            case 83:
                                window.testobjects10283 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Stats Response", option, response);
                                break;
                            case 90:
                                window.testobjects10290 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Server To Server Game Over Wrapper", option, response);
                                break;
                            case 100:
                                window.testobjects102100 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Claim Gifts Request", option, response);
                                break;
                            case 101:
                                window.testobjects102101 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Claim Gifts Response", option, response);
                                break;
                            case 102:
                                window.testobjects102102 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Send Gifts", option, response);
                                break;
                            case 103:
                                window.testobjects102103 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate consume Requests", option, response);
                                break;
                            case 104:
                                window.testobjects102104 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Request Gifts", option, response);
                                break;
                            case 105:
                                window.testobjects102105 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Facebook Invitation Reward Updates", option, response);
                                break;
                            case 110:
                                window.testobjects102110 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Timed event Request", option, response); //hourly bonus
                                break;
                            case 111:
                                window.testobjects102111 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Timed event Response", option, response); //hourly bonus
                                break;
                            case 112:
                                window.testobjects102112 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Boost Request", option, response);
                                break;
                            case 113:
                                window.testobjects102113 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Boost Response", option, response);
                                //mass 2x1h yes [8, 1, 18, 67, 8, 113, 138, 7, 62, 10, 21, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104, 16, 144, 28, 18, 37, 8, 5, 18, 22, 8, 2, 18, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104, 24, 1, 24, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1]
                                //mass 2x1h no  [8, 1, 18, 58, 8, 113, 138, 7, 53, 10, 21, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104, 16, 149, 25, 18, 28, 8, 5, 18, 22, 8, 2, 18, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104, 24, 1, 24, 0]

                                //mass 3x1h no [8, 1, 18, 58, 8, 113, 138, 7, 53, 10, 21, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 51, 120, 95, 49, 104, 16, 200, 23, 18, 28, 8, 5, 18, 22, 8, 2, 18, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 51, 120, 95, 49, 104, 24, 2, 24, 0]

                                break;
                            case 114:
                                window.testobjects102114 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Quest Request", option, response);
                                break;
                            case 115:
                                window.testobjects102115 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Quest Response", option, response);
                                break;
                            case 116:
                                window.testobjects102116 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Timed Event Updates", option, response);
                                break;
                            case 117:
                                window.testobjects102117 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate User Rewards Request", option, response);
                                break;
                            case 118:
                                window.testobjects102118 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate User Rewards Response", option, response);
                                break;
                            case 120:
                                window.testobjects102120 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Open Potion For Product Request", option, response);
                                break;
                            case 121:
                                window.testobjects102121 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Open Potion For Product Response", option, response);
                                /* potionSkipBrew is activated after a brew starts and before a
                                 * skip purchase (official PotionsController), not on product opens. */
                                break;
                            case 122:
                                window.testobjects102122 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Brew Potion For Slot Request", option, response);
                                break;
                            case 123:
                                window.testobjects102123 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Brew Potion For Slot Response", option, response);
                                break;
                            case 124:
                                window.testobjects102124 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Open Potion For Product Request", option, response);
                                break;
                            case 125:
                                window.testobjects102125 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Open Potion For Product Response", option, response);
                                break;
                            case 130:
                                window.testobjects102130 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Leagues Info Request", option, response);
                                break;
                            case 131:
                                /*
                                 * Do not parse this protobuf packet with TextDecoder/string splitting.
                                 * The complete response is decoded later by the official
                                 * userLeaguesInfoResponseField protobuf handler.
                                 */
                                break;
                            case 132:
                                window.testobjects102132 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Leagues Pass Update", option, response);
                                break;
                            case 141:
                                window.testobjects102141 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Party Create Response", option, response);
                                break;
                            case 142:
                                window.testobjects102142 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Party Join Request", option, response);
                                break;
                            case 143:
                                window.testobjects102143 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Party Join Response", option, response);
                                break;
                            case 145:
                                window.testobjects102145 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User User Party Membership Update", option, response);
                                break;
                            case 146:
                                window.testobjects102146 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Party Facebook Invite", option, response);
                                break;
                            case 147:
                                window.testobjects102147 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Friend List Update", option, response);
                                break;
                            case 150:
                                window.testobjects102150 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Skins Create Request", option, response);
                                break;
                            case 151:
                                window.testobjects102151 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Skins Create Response", option, response);
                                break;
                            case 152:
                                window.testobjects102152 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Skins Delete", option, response);
                                break;
                            case 160:
                                window.testobjects102160 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Automation Request Update", option, response);
                                break;
                            case 170:
                                window.testobjects102170 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Action Counters Update", option, response);
                                break;
                            case 171:
                                window.testobjects102171 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Ab Test Groups Update", option, response);
                                break;
                            case 180:
                                window.testobjects102180 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Rewards Token Request", option, response);
                                break;
                            case 181:
                                window.testobjects102181 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Rewards Token Response", option, response);
                                break;
                            case 182:
                                window.testobjects102182 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 User Rewards Updates", option, response);
                                break;
                            case 183:
                                window.testobjects102183 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Reward Link Request", option, response);
                                break;
                            case 184:
                                window.testobjects102184 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Activate Reward Link Response", option, response);
                                break;
                            case 185:
                                window.testobjects102185 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Generic Video Ad Reward Token Request", option, response);
                                break;
                            case 186:
                                window.testobjects102186 = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Generic Video Ad Reward Token Response", option, response);
                                break;
                            default:
                                window.testobjects102default = node;
                                //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Unknown", option, response);
                                break;
                        }
                    }
                    } catch (e102Node) {
                    }

                    break;
                case 103:
                    window.testobjectsOpcode103 = data;
                    //LM["accessTokenSent"] = !![];
                    this.accessTokenSent = true;
                    if (window.master && window.master.context === 'facebook') { //Yahnych
                        this.sendFBIDS(window.master.fbUsers);
                    }
                    break;
                case 104:
                    /*
                     * Do NOT log out here. Delta ignores opcode 104 too. Calling
                     * logout() signed the user out of Google/Facebook and dropped
                     * the session ("Logout forced" -> "logout called, not
                     * reconnecting" -> socket close -> guest). The social token is
                     * kept fresh by master.refreshSocialToken() instead.
                     */
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Logout forced (ignored)');
                    window.testobjectsOpcode104 = data;
                    break;
                case 112:
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
                    window.testobjectsOpcode112 = data;
                    break;
                case 114:
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
                    window.testobjectsOpcode114 = data;
                    break;
                case 160: //Yahnych
                    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
                    window.testobjectsOpcode160 = data;
                    //this.arrowFB = [];
                    /* Layout (Delta's notes, no live capture yet): repeated int16 x, int16 y,
                     * optional UTF-8 nick. AP-17: still one arrow (the last record, as before: the
                     * multi-friend layout is not confirmed). The whole packet is read into locals
                     * first; 1-3 bytes left for a record is a cut packet and keeps the previous
                     * arrow, and so does a nick without its terminator. A record without a nick clears
                     * the old nick (it was reused for a new position). AP-23: the packet's bytes are
                     * never logged (a friend's position); the protocol audit only counts the opcode. */
                    var friendX = 0, friendY = 0, friendNick = '', friendOk = false, friendCut = false;
                    for (; s < data.byteLength;) {
                        if (s + 4 > data.byteLength) { friendCut = true; break; }
                        /* Signed 16-bit server coordinates (Delta: readInt16); the old
                         * "-65500" shifted negative values by 36. */
                        var friendRx = data.getInt16(s, true);
                        s += 2;
                        var friendRy = data.getInt16(s, true);
                        s += 2;
                        var friendRn = s < data.byteLength ? encode() : '';
                        if (_lmStrCut) { friendCut = true; break; }
                        friendX = friendRx;
                        friendY = friendRy;
                        friendNick = friendRn;
                        friendOk = true;
                    }
                    if (friendCut || !friendOk) {
                        if (friendCut) window.lmCounters && window.lmCounters.inc('invalidPackets');
                        break;
                    }
                    /* Mirror like other cells. */
                    var fbVec = window.legendmod && window.legendmod.vector && window.legendmod.vector[window.legendmod.vnr];
                    if (fbVec && fbVec[0]) friendX = this.translateX(friendX);
                    if (fbVec && fbVec[1]) friendY = this.translateY(friendY);
                    if (!isFinite(friendX) || !isFinite(friendY)) break;
                    if (!this.arrowFB || !this.arrowFB[0]) this.arrowFB = [{}];
                    var fbArrow = this.arrowFB[0];
                    fbArrow.visible = true;
                    fbArrow.x = friendX;
                    fbArrow.y = friendY;
                    /* the minimap draws '🔹' + nick + '🔹': never undefined; '' for a record without one */
                    fbArrow.nick = friendNick ? String(friendNick) : '';
                    /* when and on which connection it was seen (the packet has no time of its own) */
                    fbArrow.seenAt = performance.now();
                    fbArrow.seq = this._connectSeq || 0;
                    break;
                /* case 161 (friend arrow hide) is merged into the Garix DualInfo case above. */
                case 101:
                    window.testobjectsOpcode101 = data;
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Opcode 101 (Claim Gifts Response)');
                    if (typeof window.syncProfileTabUI === 'function') window.syncProfileTabUI();
                    break;
                case 118:
                    window.testobjectsOpcode118 = data;
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Opcode 118 (Activate Rewards Response)');
                    if (typeof window.syncProfileTabUI === 'function') window.syncProfileTabUI();
                    break;
                case 131:
                    window.testobjectsOpcode131 = data;
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Opcode 131 (User Leagues Info)');
                    // Raw handler dispatches basic event; real data comes from proto handler (case 131 below)
                    break;
                case 128:
                    /* AP-18: the server rejected this client version. Remembered on the connection
                     * (_lmClientOutdated = its _connectSeq) and shown once per connection with the
                     * disconnect reasons' "Incompatible client" text; no automatic reconnect. */
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' client outdated');
                    if (this._lmClientOutdated !== (this._connectSeq || 0)) {
                        this._lmClientOutdated = this._connectSeq || 0;
                        if (this === window.legendmod && !window._lmReplayQuiet && window.toastr) {
                            toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disc.incompatible'));
                        }
                    }
                    break;
                case 176:
                    /* Battle starting countdown (server time in seconds): the server has enough players.
                     * agar.io never sends the required count, so remember the fewest players a
                     * countdown started with; Fill lobby (bots panel) uses it as the lobby size. */
                    window.testobjectsOpcode176 = data;
                    if (data.byteLength < 5) break;
                    this.battleRoyale.startTime = data.getUint32(s, true);
                    if (!this.battleRoyale.countdown && !this.battleRoyale.started && this === window.legendmod && this.battleRoyale.players >= 2) {
                        try {
                            /* nothing stored (null) parses as NaN: not learned below */
                            var _lmBrLearned = parseInt(/** @type {string} */ ((localStorage.getItem('lmBrStartPlayers')) as string), 10);
                            if (!(_lmBrLearned >= 2) || this.battleRoyale.players < _lmBrLearned) localStorage.setItem('lmBrStartPlayers', String(this.battleRoyale.players));
                        } catch (e) { }
                    }
                    this.battleRoyale.countdown = true;
                    /* the Battle Royale HUD follows the lobby (no timer) */
                    if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
                    break;
                case 177:
                    /* The battle has begun (the payload is a timestamp, not "joined"). */
                    window.testobjectsOpcode177 = data;
                    this.battleRoyale.joined = true;
                    this.battleRoyale.started = true;
                    if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
                    break;
                case 178:
                    /* Battle Royale state: u16 players [u16 flags [flags&3: u8 state, i32 x, i32 y,
                     * u32 radius, u32 shrink time (s)] [flags&2: i32 target x, i32 y, u32 radius]].
                     * The packet may end after the player count (lobby). Read all of it first: a
                     * packet cut inside the ring left half of the old and half of the new ring. */
                    window.testobjectsOpcode178 = data;
                    var br178 = this._lmParseBr178(data);
                    if (!br178) break;
                    var brSt = this.battleRoyale;
                    brSt.players = br178.players;
                    if (!br178.flags) { brSt.state = 0; brSt.joined = false; }
                    if (br178.flags & 3) {
                        brSt.state = br178.state;
                        brSt.x = br178.x;
                        brSt.y = br178.y;
                        brSt.radius = br178.radius;
                        brSt.shrinkTime = br178.shrinkTime;
                        if (brSt.shrinkTime) {
                            /* AP-04: the monotonic server clock when this connection has one */
                            var _lmBrNow = typeof lmNativeServerNow === 'function' ? lmNativeServerNow(this, performance.now()) : null;
                            if (_lmBrNow === null) _lmBrNow = Date.now() - (this.serverTimeDiff || 0);
                            brSt.timeLeft = ~~((brSt.shrinkTime - _lmBrNow) / 1000);
                            if (brSt.timeLeft < 0) brSt.timeLeft = 0;
                        }
                    }
                    if (br178.flags & 2) {
                        brSt.targetX = br178.targetX;
                        brSt.targetY = br178.targetY;
                        brSt.targetRadius = br178.targetRadius;
                    }
                    if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
                    this.handleLeaderboard();
                    break;
                case 179:
                    /* Battle Royale event (a byte, then one or two names). Nothing uses it yet.
                     * The old reader started the name at that byte and decoded the already
                     * decoded text again (a URIError, uncaught, for every non-ASCII name). */
                    window.testobjectsOpcode179 = data;
                    break;
                case 180:
                    /* Battle Royale results: u32 own rank, 4 unknown bytes, u16 count, then count
                     * {name , u32 place}. Names are UTF-8 already (encode()); decoding them again
                     * threw a URIError for non-ASCII names and the toast never came. */
                    window.testobjectsOpcode180 = data;
                    /* AP-14: own rank, count and every row are read into locals first; a packet cut
                     * anywhere keeps the previous complete results and the current battle state
                     * (it used to reset joined/started/countdown/rank first and keep half a table) */
                    var brOwnRank = 0;
                    var brRanks = null;
                    if (data.byteLength >= 11) {
                        brOwnRank = data.getUint32(s, true);
                        s += 8;
                        var profiles = data.getUint16(s, true);
                        s += 2;
                        brRanks = [];
                        for (n = 0; n < profiles; n++) {
                            var brName = encode();
                            if (_lmStrCut || s + 4 > data.byteLength) { brRanks = null; break; }
                            var v = data.getUint32(s, true);
                            s += 4;
                            brRanks.push({ 'place': v, 'name': brName });
                        }
                    }
                    if (!brRanks) {
                        window.lmCounters && window.lmCounters.inc('invalidPackets');
                        break;
                    }
                    this.battleRoyale.joined = false;
                    this.battleRoyale.started = false;
                    this.battleRoyale.countdown = false;
                    this.battleRoyale.playerRank = brOwnRank;
                    this.battleRoyale.rank = brRanks;
                    /** @type {string | null} */
                    var temp: string | null = '<b>[' + Premadeletter123 + ']:</b> <b class="main-color">' + lmT('game2.brRanks') + '</b>';
                    for (var i = 0; i < legendmod.battleRoyale.rank.length; i++) {
                        temp += '<br>' + legendmod.battleRoyale.rank[i].place + ". " + application.escapeHTML(String(legendmod.battleRoyale.rank[i].name || ''));
                    }
                    temp += '<br>' + lmT('game2.brYourRank') + ' <b class="main-color">' + legendmod.battleRoyale.playerRank + '</b>';
                    toastr.info(temp);
                    if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
                    break;
                case 226: //227
                    if (data.byteLength < 3) {
                        console.warn('[Protocol] Ignoring truncated opcode 226 packet:', data.byteLength);
                        break;
                    }
                    //console.log("pong")
                    window.testobjectsOpcode226 = data;
                    var extraOptions = data.getUint16(1, !![]);
                    /*var extraOptions2 = data.getUint8(1, !![]);
                    var extraOptions3 = data.getUint16(s);
                    console.log(extraOptions,1);
                    console.log(extraOptions2,2);
                    console.log(extraOptions3,3);*/
                    data = this.createView(3);
                    data.setUint8(0, 227);
                    data.setUint16(1, extraOptions, true);
                    this.sendMessage(data);
                    break;
                case 241:
                    if (data.byteLength < 5) {
                        console.warn('[Protocol] Ignoring truncated opcode 241 packet:', data.byteLength);
                        break;
                    }
                    var _d241 = this._lmND;
                    var _seq241 = this._connectSeq || 0;
                    if (_d241 && _d241.live && (!_d241.seq || _d241.seq === _seq241)) {
                        _d241.rx241 = true;
                    }
                    window.testobjectsOpcode241 = data;
                    this.protocolKey = data.getUint32(s, true);

                    //window.testobjectsOpcode241.getUint32(1, true);
                    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Received protocol key:', this.protocolKey);
                    window.generatedProtocolKey = this.protocolKey;
                    s += 4;
                    var key = new Uint8Array(data.buffer, data.byteOffset + s, data.byteLength - s);
                    /* delt.io (Delta ProtocolLegacy.writeCipherKey): the server version is
                     * zero-terminated and the server hashes host + version without the 0. */
                    if (this.serverType === 'deltio') {
                        var _dlKeyEnd = key.length;
                        while (_dlKeyEnd > 0 && key[_dlKeyEnd - 1] === 0) _dlKeyEnd--;
                        key = key.subarray(0, _dlKeyEnd);
                    }
                    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Received Server version:', key);
                    /* sendMessage drops every packet until the client key exists: if the key
                     * cannot be made, the socket would sit silent until the server times it
                     * out. Close it so the normal unexpected-disconnect reconnect runs. */
                    var _lmKeyFailed = false;
                    try {
                        this.clientKey = this.generateClientKey(this.ws, key);
                    } catch (eKey) {
                        _lmKeyFailed = true;
                        this.clientKey = null;
                        console.error('[Protocol] Client key generation failed, closing the connection:', eKey);
                    }
                    if (_d241 && _d241.live && (!_d241.seq || _d241.seq === _seq241)) {
                        _d241.keyFailed = _lmKeyFailed;
                        _d241.keyReady = !_lmKeyFailed && this.clientKey != null;
                    }
                    //legendmod.generateClientKey("wss://live-arena-19y1u3v.agar.io:443",new Uint8Array(window.testobjectsOpcode241['buffer'], 5))
                    if (_lmKeyFailed && this.connectionIntegrity && this.socket) {
                        try { this.socket.close(); } catch (eClose) { }
                        break;
                    }
                    if (!_lmKeyFailed && this.clientKey && window.application && typeof window.application._lmQuickWake === 'function') {
                        window.application._lmQuickWake(this);
                    }
                    /* A login exception must not escape into the socket handler. */
                    try {
                        if (window.master && window.master.login) {
                            window.master.login();
                        }
                    } catch (eLogin) {
                        console.error('[Protocol] master.login after opcode 241 failed:', eLogin);
                    }
                    break;
                case 242:
                    if (data.byteLength < 5) {
                        console.warn('[Protocol] Ignoring truncated opcode 242 packet:', data.byteLength);
                        break;
                    }
                    window.testobjectsOpcode242 = data;
                    this.serverTime = 1000 * data.getUint32(s, true);
                    this.serverTimeDiff = Date.now() - this.serverTime;
                    /* AP-04: a monotonic anchor too (lmNativeServerNow): a jump of the wall clock
                     * after this packet does not move server-time countdowns. One object per instance. */
                    var _lmClk = this._lmServerClock || (this._lmServerClock = { generation: 0, serverMs: 0, receivedMono: 0 });
                    _lmClk.generation = this._connectSeq || 0;
                    _lmClk.serverMs = this.serverTime;
                    _lmClk.receivedMono = performance.now();
                    /* in a replay: the recording's time of this packet (lmReplayClockMs), so a
                     * countdown follows the playback (seek, speed, pause), not the real time */
                    _lmClk.replayMs = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(this) : null;
                    break;
                case 255:
                    window.testobjectsOpcode255 = data;
                    this.handleSubmessage(data);
                    break;


                case 16: //2020 jimboy3100 specific private servers
                    // Skip main client's cell updates when dead and multibox spect is active
                    var _lmMbHeld = !!(window.mainPlayerDeadMbActive && this._lmKeepMainSuppressed());
                    if (this._lmND) this._lmWuRx();
                    if (_lmMbHeld || this._spawnTransitGate) {
                        /* the cells it adds must not come back nameless and grey later */
                        if (this._lmCellIdentity) this._lmCellIdentityScan(new window.buffer.Buffer(data.buffer, data.byteOffset, data.byteLength), s);
                        break;
                    }
                    /* Grey-cell fix: while the spawn transit gate is active,
                     * drop ALL cell updates so stale spectate-viewport cells
                     * can't leak back in before the authoritative snapshot
                     * (above; the identities they carry are kept). */
                    try {
                        // Garix: use dedicated parser for protocol 6-10 format
                        if (this.serverType === 'garix') {
                            this.garixUpdateCells(data, s);
                        } else {
                            //this.updateCells(new LMbuffer(data['buffer']), s);
                            this.updateCells(new window.buffer.Buffer(data.buffer, data.byteOffset, data.byteLength), s);
                        }
                    } catch (e) {
                        if (e instanceof RangeError) {
                            /* cut short or malformed: skip the rest of this packet, but count it and say so
                             * (rate-limited) like the Garix / Sigmally parsers do */
                            this._lmWuIncomplete(this.serverType === 'garix' ? 'Garix' : 'opcode 16');
                        } else {
                            throw e;
                        }
                    }
                    this.countPps();
                    break;
                case 64: //2020 jimboy3100 specific private servers
                    if (data.byteLength < 33) {
                        console.warn('[Protocol] Ignoring truncated opcode 64 packet:', data.byteLength);
                        break;
                    }
                    /* read into locals: the border is stored only after it is checked (_lmOnServerBorder) */
                    var _lmBMinX = data.getFloat64(s, true), _lmBMinY = data.getFloat64(s + 8, true);
                    var _lmBMaxX = data.getFloat64(s + 16, true), _lmBMaxY = data.getFloat64(s + 24, true);

                    /* Expanding Land gameType (see _lmElTeamsActive); other servers are not affected */
                    var _lmElWasTeams = _lmElTeamsActive(this);
                    /* Only a SetBorder that states the game type (0 FFA, 1 Teams; the handshake one) changes
                     * it: after Play the server sends gameType 0xFFFFFFFF, and the tab-return resync and
                     * map tier changes send no game type at all, which used to switch Teams off. */
                    if (data.byteLength >= 37) {
                        var _lmElGt = data.getUint32(33, true);
                        if (_lmElGt === 0 || _lmElGt === 1) this._lmElTeamsSocket = _lmElGt === 1 ? this.socket : null;
                    }
                    if (_lmElTeamsActive(this)) this.gameMode = ':teams';
                    else if (_lmElWasTeams) this.gameMode = ':expandingland';

                    this._lmOnServerBorder(_lmBMinX, _lmBMinY, _lmBMaxX, _lmBMaxY, 'packet');
                    break;
                //2020 jimboy3100

                default:
                    // Garix: unknown opcodes silently ignored
                    if (this.serverType === 'garix') {
                        /* 230 = captcha request [providerLen u8][provider][siteKey]. Delta
                         * answers it with opcode 232; LM has no captcha widget for
                         * third-party site keys, so at least tell the user why spawns fail. */
                        if (data.getUint8(0) === 230 && !this._garixCaptchaWarned) {
                            this._garixCaptchaWarned = true;
                            var gcLen = data.byteLength > 1 ? data.getUint8(1) : 0;
                            var gcProvider = '';
                            for (var gci = 0; gci < gcLen && 2 + gci < data.byteLength; gci++) gcProvider += String.fromCharCode(data.getUint8(2 + gci));
                            console.warn('%c[Garix]%c Captcha requested (provider=' + gcProvider + '), not supported', 'color:#f8a', 'color:inherit');
                            /* The provider string comes from the server: escape it, toastr renders HTML. */
                            if (window.toastr) toastr.warning(lmT('game2.garixCaptcha', [application.escapeHTML(gcProvider)]));
                        }
                        break;
                    }
                    /* ── Expanding Land opcodes handled in default: so they never
                     * interfere with the switch on non-LW servers ── */
                    var _lwOp = data.getUint8(0);
                    /* Fallback: if opcode 102 reaches default: (e.g. on expanding.land),
                     * handle the protobuf login/game-over response here too. */
                    if (_lwOp === 102 && data.byteLength > 10) {
                        console.log('[LW 102 FALLBACK] opcode 102 in default: handler, len=' + data.byteLength);
                        var msg102 = new Uint8Array(data.buffer, data.byteOffset + 1, data.byteLength - 1);
                        try {
                            this.onMobileData(msg102);
                        } catch (e102f) {
                            console.error('[LW 102 FALLBACK] onMobileData error:', e102f);
                        }
                    } else if (_lwOp === 240 && data.byteLength >= 3 && data.getUint8(1) === 0x4C && data.getUint8(2) === 0x57) {
                        /*
                         * =====================================================
                         * AUTHORITATIVE EXPANDING LAND SERVER IDENTIFICATION
                         * =====================================================
                         *
                         * Do NOT rely only on the websocket hostname.
                         *
                         * connect() initially guesses serverType from the URL.
                         * A proxy/direct websocket can therefore be classified
                         * as "private".
                         *
                         * THIS LW beacon is authoritative.
                         */
                        LM.isLegendWorld = true;
                        this.isLegendWorld = true;

                        this.serverType =
                            'expandingland';

                        LM.serverType =
                            'expandingland';
                        /* the recording of this connection is an Expanding Land one too (a proxied
                         * address started it as 'private'); never set from a replay */
                        var _lmRecA = window._lmRecLive && window.RecordedProtocol ? window.RecordedProtocol[window.temporaryRecordedProtocol] : null;
                        if (_lmRecA && _lmRecA._lm) _lmRecA._lm.p = 'expandingland';

                        this.gameMode =
                            ':expandingland';
                        if (_lmElTeamsActive(this)) this.gameMode = ':teams';

                        /* Capability reply [240,'L','M',caps], once per connection and never from a
                         * replay: bit 0 = understands the killer info (lmKiller) in the game over,
                         * bit 2 (0x04) = understands the scheduled events (102 type 196, countdown banner),
                         * bit 1 = understands the daily challenges (102 type 220),
                         * bit 3 = may ask for its account's server match history (102 type 1080). */
                        if (this.socket && this._lmCapsSocket !== this.socket && String($('#server-token').val() || '').indexOf('replay') === -1) {
                            this._lmCapsSocket = this.socket;
                            var _lmCapsView = this.createView(4);
                            _lmCapsView.setUint8(0, 240);
                            _lmCapsView.setUint8(1, 0x4C);
                            _lmCapsView.setUint8(2, 0x4D);
                            _lmCapsView.setUint8(3, 1 | 2 | 0x04 | 0x08);
                            this.sendMessage(_lmCapsView);
                        }

                        /*
                         * The server currently queues SetBorder before this LW
                         * beacon. Reapply the already received border now that
                         * setMapOffset() knows to use centered Expanding Land
                         * coordinates instead of generic private-server offsets.
                         * Only this connection's own border packet: a beacon before
                         * any border (or after a reconnect) must not re-apply the
                         * previous server's one.
                         */
                        this._lmReapplyServerBorder('beacon', true);

                        /* [Expanding Land] Connected (silent) */
                        /* New connection = no clan tag on the server yet. */
                        if (window.application && typeof window.application.sendElClanTag === 'function') {
                            window.application.sendElClanTag(true);
                        }
                        /* State-based login: trigger AFTER beacon confirms server is ready.
                         * This replaces the old 200ms blind timeout in onOpen(). */
                        /* Discord never sets master.context, so master.login() sends nothing for it;
                         * the server keeps no login across sockets, so re-send it here. */
                        /* No login on a host that is not Expanding Land's: any server can send this beacon. */
                        if (this._lmElTokenHost !== true) {
                            console.log('[LW Auth] Expanding Land beacon from a non Expanding Land host: no login sent');
                        } else if (window._lwAuth && window._lwAuth.provider === 'discord' &&
                            (window._lwAuth.state === 'logged_in' || window._lwAuth.state === 'waiting_server') &&
                            typeof window.gplusRelogin === 'function') {
                            window.gplusRelogin();
                        } else if (window.master && window.master.login) {
                            //console.log('[LW Auth] Triggering master.login() after LW beacon');
                            window.master.login();
                        }


                        /*
                         * =================================================
                         * EXPANDING LAND — ORIGINAL SERVER-JOIN ENTRANCE
                         * =================================================
                         *
                         * THIS IS THE WORKING MORNING-FILE TRIGGER.
                         *
                         * The authoritative LW beacon means:
                         *
                         *      "we have joined Expanding Land"
                         *
                         * Start the visual immediately.
                         *
                         * DO NOT WAIT FOR:
                         *
                         *      application.onPlayerSpawn()
                         *      opcode 200
                         *      map movement
                         *      food/cell packets
                         *
                         * This is exactly why the old implementation worked
                         * reliably on server join.
                         */
                        if (
                            !LM._elWorldEntrance ||
                            !LM._elWorldEntrance.active
                        ) {
                            LM._elWorldEntrance = {
                                active: true,
                                startTime: Date.now()
                            };
                        }


                        /*
                         * ================================================
                         * EXPANDING LAND: PHYSICAL MAP MATERIALIZATION
                         * ================================================
                         *
                         * KEEP the newer deformation system too.
                         *
                         * It is useful for the real map material and
                         * expansion/contraction behavior.
                         */
                        if (
                            window.drawRender &&
                            typeof window.drawRender
                                .onLegendWorldConnected ===
                                'function'
                        ) {
                            window.drawRender
                                .onLegendWorldConnected(
                                    LM.mapEvent ||
                                        null
                                );
                        }

                    } else if (LM.isLegendWorld && _lwOp === 200 && data.byteLength >= 42) {
                        /* Map Event (needs 42 bytes: 1 opcode + 1 type + 4×8 f64 + 2×4 u32) */
                        var s2 = 1;
                        var eventType = data.getUint8(s2++);
                        var buf2 = data.buffer || data;
                        var dv2 = new DataView(buf2);
                        var baseOffset2 = s2 + (data.byteOffset || 0);
                        var currentSize = dv2.getFloat64(baseOffset2, true); s2 += 8;
                        var targetSize = dv2.getFloat64(baseOffset2 + 8, true); s2 += 8;
                        var centerX = dv2.getFloat64(baseOffset2 + 16, true); s2 += 8;
                        var centerY = dv2.getFloat64(baseOffset2 + 24, true); s2 += 8;
                        var transitionDur = data.getUint32(s2, true); s2 += 4;
                        var warningDur = data.getUint32(s2, true); s2 += 4;
                        var currentTier = (s2 < data.byteLength) ? data.getUint8(s2++) : -1;
                        this.handleMapEvent(eventType, currentSize, targetSize, centerX, centerY, transitionDur, warningDur, currentTier);

                        /* Feed the world-space deformation system */
                        if (window.drawRender && window.drawRender.onLegendWorldMapEvent) {
                            window.drawRender.onLegendWorldMapEvent(
                                eventType, currentSize, targetSize,
                                centerX, centerY
                            );
                        }
                    } else {

                    }
            }
        },
        countPps() {
            const Time = Date.now();
            if (!this.ppsLastRequest) {
                this.ppsLastRequest = Time;
            }
            if (Time - this.ppsLastRequest >= 1000) {
                this.pps = this.totalPackets;
                this.totalPackets = 0;
                this.ppsLastRequest = Time;
            }
            this.totalPackets++;
        },
        onMobileData: function (msg) {
            if (msg == null) {
                return
            }
            /* DEBUG: hex dump before decode to catch broken packets */
            var response;
            try {
                response = window.decodeMobileData(msg);
            } catch (decodeErr) {
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                if (LM.isLegendWorld) {
                    var hex = Array.from(new Uint8Array(msg)).map(function (b) { return b.toString(16).padStart(2, '0') }).join(' ');
                    console.error('[LW 102 DECODE FAIL] len=' + msg.byteLength + ' hex=' + hex, decodeErr);
                }
                return;
            }
            /* Compressed envelope: inflate first, then handle it like an uncompressed one. */
            if (response && !response.uncompressedData && response.compressedData && response.compressedData.length) {
                var selfLM = this;
                /* Inflation is asynchronous: remember which connection the message
                 * belongs to, so a reply of an old socket never changes the new one.
                 * AP-01: nor one started before a replay world reset (lmReplayResetWorld). */
                var inflateSeq = this._connectSeq || 0;
                var inflateSock = this.socket;
                var inflateEpoch = this._lmProtoEpoch || 0;
                var accountStillCurrent = this._lmAccountResponseContext();
                /* the protocol inventory's session when the inflation began (undefined: off) */
                var inflateAudit = window._lmProtocolAuditEnabled && window.lmProtocolAudit ? window.lmProtocolAudit.epoch : undefined;
                window.decodeCompressedMobileData(response.compressedData).then(/** @param {LmProtoMessage | null | undefined} req the inflated message */ function (req: LmProtoMessage | null | undefined) {
                    if (!selfLM._lmProtoStillCurrent || !selfLM._lmProtoStillCurrent(inflateSeq, inflateSock, inflateEpoch)) return;
                    if (!req) return;
                    /* Mixed gameplay packets (e.g. game over) still belong to the
                     * live connection. Only the account-only responses below are
                     * invalidated by an account transition on the same socket. */
                    if (!accountStillCurrent() && [11, 22, 71, 74, 75, 76, 78, 81, 83,
                        101, 103, 104, 105, 111, 113, 115, 116, 118, 121, 123, 125,
                        131, 132, 147, 151, 152, 170, 184, 186, 220, 1081].includes(req.type)) {
                        window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                        return;
                    }
                    selfLM.unpackageMessage({ contentType: 1, uncompressedData: req, _lmAuditEpoch: inflateAudit });
                }).catch(/** @param {unknown} inflateErr */ function (inflateErr: unknown) {
                    if (!selfLM._lmProtoStillCurrent || !selfLM._lmProtoStillCurrent(inflateSeq, inflateSock, inflateEpoch)) return;
                    console.warn('[LM] Could not inflate compressed 102 message:', inflateErr);
                });
                return;
            }
            if (!response || !response.uncompressedData) return;
            if (LM.isLegendWorld) console.log('[LW 102 TRACE] onMobileData decoded, type=' + response.uncompressedData.type);
            this.unpackageMessage(response);
        },
        unpackageMessage: function (r) {
            //var returnMessage = r;
            if (!r || !r.uncompressedData || !Number.isInteger(r.uncompressedData.type)) return;
            var type = r.uncompressedData.type;
            /* AP-23: counts and the per-type field presence mask, one check when the inventory is off */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { window.lmProtocolAudit.add(this, 'proto', type, 0, r._lmAuditEpoch); window.lmProtocolAudit.protoFields(this, type, r.uncompressedData, r._lmAuditEpoch); }
            if (LM.isLegendWorld) console.log('[LW 102 TRACE] unpackageMessage type=' + type);
            if (defaultmapsettings.showDevConsole) console.log(r);
            switch (type) {
                case 11:
                    /* Without the sub-message nothing below can run: do not mark the
                     * connection logged in (account requests would be ungated). */
                    if (!r.uncompressedData.loginResponseField) {
                        console.warn('[LM] Login response (type 11) without loginResponseField, ignored');
                        break;
                    }
                    if (LM.isLegendWorld) {
                        window._lw_protobuf102Received = true; /* debug marker */
                        /* Transition: login confirmed by server */
                        if (window._lwAuth && (window._lwAuth.state === 'waiting_server' || window._lwAuth.state === 'processing_oauth')) {
                            window._lwAuth.state = 'logged_in';
                            window._lwAuth.done = true;
                            /* Keep the pending Discord profile (opcode 204): it is meant to follow the login. */
                            window._lwCancelAuthAsync(['discord:204']);
                            console.log('[LW AUTH] Login confirmed by server, provider=' + window._lwAuth.provider);
                        }
                        console.log('[LW 102] Protobuf type-11 login response received — fallback disabled');
                    } else {
                        window._wasLoggedInOfficial = true;
                    }
                    window.loggedIn = true;
                    /* The server accepted the login: never resend the token on this socket. */
                    LM.accessTokenSent = true;
                    LM.loginConfirmed = true;
                    /* Lets the auto-login retry tell a fresh login from stale flags. */
                    window._lmLoginResponseAt = Date.now();
                    if (window.master) {
                        window.master._reason3Retried = false;
                        if (typeof window.master._lmResetRealmRecovery === 'function') window.master._lmResetRealmRecovery(true);
                    }
                    var u = r.uncompressedData.loginResponseField;
                    /* Field 19: the official client enables Leagues only when the login carries it. */
                    window._lmLoginHasLeaguesInfo = !!(u && u.userLeaguesInfo);
                    try { window._lmNoteLeaguesReset(u && u.userLeaguesInfo); } catch (e) { }
                    /* Preserve previous coins/dna/trophy across re-login to prevent
                     * the UI from flashing to 0 between reset and updateWalletInfo */
                    /* Only carry values over for the SAME account; after an account
                     * switch the previous account's skins/trophy/level stayed visible. */
                    var _newUserId = u && u.userInfo && u.userInfo.userId;
                    var _prevUser = (this.user && (!this.user.userId || !_newUserId || this.user.userId === _newUserId)) ? this.user : null;
                    var prevCoins = (_prevUser && _prevUser.coins) || 0;
                    var prevDna = (_prevUser && _prevUser.dna) || 0;
                    var prevTrophy = (_prevUser && _prevUser.trophy) || 0;
                    var prevSkins = (_prevUser && _prevUser.skins) || {};
                    var prevLevel = (_prevUser && _prevUser.level) || (u && u.userInfo && u.userInfo.level) || window.agarioLEVEL || 1;
                    var prevXp = (_prevUser && _prevUser.xp) || 0;
                    var prevNextXp = (_prevUser && _prevUser.nextLevelXp) || 0;
                    this.user = {
                        coins: prevCoins,
                        dna: prevDna,
                        trophy: prevTrophy,
                        level: prevLevel,
                        xp: prevXp,
                        nextLevelXp: prevNextXp,
                        boosts: {},
                        rushBoosts: {},
                        skins: prevSkins,
                        skinPieces: {},
                        potions: {},
                        potionsStatus: {},
                        skipBrew: {},
                        sessionId: u.userSessionId,
                        tokens: u.tokens,
                        info: u.userInfo,
                        hasVIPSubscription: false
                    };

                    /* Extract VIP subscription state from protobuf field 20.
                     * Official agario.js (line ~19314): checks if enum value 1
                     * is in data.get_userSubscriptions().get_active() */
                    try {
                        var subs = u.userSubscriptions;
                        if (subs && subs.active && Array.isArray(subs.active)) {
                            this.user.hasVIPSubscription = subs.active.indexOf(1) !== -1;
                        } else if (subs && typeof subs.get_active === 'function') {
                            var activeList = subs.get_active();
                            if (activeList) this.user.hasVIPSubscription = activeList.indexOf(1) !== -1;
                        }
                    } catch (vipErr) {
                        console.warn('[LM VIP] Error parsing userSubscriptions:', vipErr);
                    }
                    window._lmHasVIPSubscription = this.user.hasVIPSubscription;

                    if (window.coinsTimer) clearTimeout(window.coinsTimer);
                    window.coinsTimer = setTimeout(() => {
                        window.autocoins()
                    }, 3000);

                    /* Update agarversion with fresh configId from server and rebuild skin map.
                     * Only an official agar.io login carries a real config id: Expanding Land
                     * sends 1, which made agarversion "v15/1/" (saved for the next page load). */
                    if (u.latestConfiguration && this.serverType === 'agario' && !LM.isLegendWorld) {
                        var freshVersion = "v" + (window.getLatestconfigVersion || "15") + "/" + u.latestConfiguration + "/";
                        window.agarversion = freshVersion;
                        window.localStorage.setItem("getLatestID", u.latestConfiguration);
                    window.localStorage.setItem("EnvConfig.configVersion", window.getLatestconfigVersion || "15");
                        if (typeof window._lmAddAgarVersion === 'function') window._lmAddAgarVersion(freshVersion);
                        /* the login brings the current configuration id: build the skin map again */
                        _lmBuildVanillaSkinUrlMap();
                    }

                    /* Every server change re-sends the login, which lists a held quest item again:
                     * activate it there only when no quest runs (official QuestsController INIT). */
                    this._lmLoginQuestActive = Array.isArray(u.userActiveQuests) && u.userActiveQuests.length > 0;
                    try { this.updateWalletInfo(u.userWallet); } catch (e) { console.error('[LW 102] updateWalletInfo error:', e); }
                    this._lmLoginQuestActive = false;

                    try { this.displayActiveBoosts(u.userBoosts); } catch (e) { console.error('[LW 102] displayActiveBoosts error:', e); }

                    this.user.stats = u.userStats;
                    try { this.displayStats(u.userStats); } catch (e) { console.error('[LW 102] displayStats error:', e); }

                    /* The login list is the whole timed-event state (the official client replaces
                     * it): drop the previous session's entries. Official createFirstTimeEvent: a
                     * hourlyBonus missing from the list is available now. */
                    window._lmTimedEventState = Object.create(null);
                    try { this.updateEvents(u.userTimedEvents); } catch (e) { console.error('[LW 102] updateEvents error:', e); }
                    if (!window._lmTimedEventState.hourlyBonus) {
                        var _hbNow = Date.now();
                        window._lmTimedEventState.hourlyBonus = { eventId: 'hourlyBonus', nextAvailableInSeconds: 0, receivedAt: _hbNow, readyAt: _hbNow, raw: null };
                        window.hourlyBonusFinalTimer = _hbNow;
                    }

                    try { this.displayActiveQuests(u.userActiveQuests); } catch (e) { console.error('[LW 102] displayActiveQuests error:', e); }

                    window._lmUserGifts = u.userGifts || null;

                    /*
                     * Daily quest start, as the official QuestsController INIT state:
                     * no active quest and no "dailyQuest" timed event -> activate the
                     * timed event (110); its reply credits quest_activation_24h and the
                     * wallet update sends the quest activation (114). A listed event is
                     * handled by the timer in updateEvents, a held activation item by
                     * updateWalletInfo. New users get no quests.
                     */
                    try {
                        var _hasActiveQuest = Array.isArray(u.userActiveQuests) && u.userActiveQuests.length > 0;
                        var _hasDailyEvent = Array.isArray(u.userTimedEvents) && u.userTimedEvents.some(/** @param {LmProtoFields | null | undefined} te */ function (te: LmProtoFields | null | undefined) { return te && te.eventId === 'dailyQuest'; });
                        var _isNewUser = !!(u.userInfo && u.userInfo.isNewUser);
                        if (!_hasActiveQuest && !_hasDailyEvent && !_isNewUser && typeof window.questActivationReq === 'function') {
                            window.questActivationReq();
                        }
                    } catch (e) { console.error('[LW 102] daily quest start error:', e); }

                    try { this.createSkinsHTML(); } catch (e) { console.error('[LW 102] createSkinsHTML error:', e); }

                    try { this.updateUserSettings(u.userSettings); } catch (e) { console.error('[LW 102] updateUserSettings error:', e); }

                    try {
                        if (LM.isLegendWorld && u.userInfo) console.log('[LW 102 TRACE] userInfo.userId=' + (u.userInfo.userId || 'EMPTY') + ' realmInfo=' + JSON.stringify(u.userInfo.realmInfo || {}));
                        this.updateUserInfo(u.userInfo);
                    } catch (e) { console.error('[LW 102] updateUserInfo error:', e); }

                    /* The decoded response owns UID and Xsolla token, not raw packet text. */
                    try {
                        if (this.serverType === 'agario' && !LM.isLegendWorld && u) {
                            var _uid = window._lmNormalizeOfficialUID(u.userInfo && u.userInfo.userId);
                            var _xsolla = _uid && u.tokens && u.tokens.xsolla
                                ? encodeURIComponent(String(u.tokens.xsolla)) : '';
                            window.agarioUID = _uid;
                            window.agarioEncodedUID = _xsolla;
                            $("#UserProfileUUID1").val(_uid);
                        }
                    } catch (e) {
                        window.agarioUID = '';
                        window.agarioEncodedUID = '';
                        console.error('[LM 102] agar.io UID from login error:', e);
                    }
                    /* Expanding Land: tokens.auth is "el$<numeric uid>" (LegendWorld proto102.c); the
                     * raw-text parse that used to read it is skipped there. */
                    try {
                        if ((LM.isLegendWorld || this.serverType === 'expandingland') && u && u.tokens && u.tokens.auth) {
                            var _elAuth = String(u.tokens.auth).split('$');
                            if (_elAuth.length >= 2 && /^\d+$/.test(_elAuth[1])) window.agarioUID = _elAuth[1].substr(0, 36);
                        }
                    } catch (e) { console.error('[LW 102] UID from login error:', e); }

                    try { this.updatePotions(u.userPotions); } catch (e) { console.error('[LW 102] updatePotions error:', e); }

                    if (u.userUnapprovedSkinsIds && u.userUnapprovedSkinsIds.length) {
                        this.user.unapprovedSkins = u.userUnapprovedSkinsIds;

                    }

                    /* Refresh after both identifiers and profile data have been set. */
                    if (typeof window._lmRefreshIdentityUI === 'function') window._lmRefreshIdentityUI();
                    else if (typeof window.syncProfileTabUI === 'function') window.syncProfileTabUI();

                    /* LW: Show agar.io-style login notification after confirmed
                     * server login (protobuf type-11). Uses server-confirmed data. */
                    if (window.expandingLand || window.legendModFromWebsite) {
                        try {
                            var _provider = lmT('game2.unknown');
                            if (u.userInfo && u.userInfo.userId) {
                                var _prov = u.userInfo.userId.split('$')[0];
                                if (_prov === 'google') _provider = 'Google';
                                else if (_prov === 'facebook') _provider = 'Facebook';
                                else if (_prov === 'discord') _provider = 'Discord';
                            }
                            var _name = (u.userInfo && u.userInfo.displayName) || lmT('game2.player');
                            window._lw_showLoginSuccess(_provider, _name);
                        } catch (e) { console.error('[LW 102] loginSuccess notification error:', e); }
                    }
                    break;
                case 20:
                    this._lmProtoDisconnect(r.uncompressedData.disconnectField);
                    break;
                case 22:
                    this._lmProtoNoProperResponse(r.uncompressedData.noProperResponseField);
                    break;
                case 31:
                    this._lmProtoPong(r.uncompressedData.pongField);
                    break;
                //ping 30 pong 31
                case 33:
                    this._lmProtoConfigChange(r.uncompressedData.configurationChangeField);
                    break;
                case 62:
                    /*
                     * GAME OVER authoritative source for stats, level,
                     * challenges and Expanding Land death notification.
                     */
                    var u =
                        r.uncompressedData
                            .gameOverField;


                    if (!u) {
                        console.warn(
                            '[LM GAMEOVER] Opcode 62 contained no gameOverField.'
                        );

                        break;
                    }

                    /* Expanding Land killer info (lmKiller, sent only after our opcode 240 caps):
                     * the server's "Eaten by" for the Game Over card. Skipped when my own multibox
                     * unit ate my cell just before (the server sees that unit as another player). */
                    if (u.lmKiller && !(Date.now() - (this._lmKillerMultiAt || 0) < 3000)) {
                        this._lmKiller = { nick: String(u.lmKiller.nick || ''), mass: Number(u.lmKiller.mass) || 0, virus: !!u.lmKiller.virus, bot: !!u.lmKiller.bot, server: true, at: Date.now() };
                        /* field 5 (newer servers): the eating cell's id, for "Watch killer" */
                        if (u.lmKiller.cellId) this._lmKiller.cellId = Number(u.lmKiller.cellId) >>> 0;
                    }


                    /*
                     * EXPANDING LAND START FX IMMEDIATELY
                     *
                     * Game Over may beat the final opcode-16 remove packet.
                     *
                     * Start from the last live snapshot now.
                     *
                     * The post-remove trigger may call the same function
                     * later, but duplicate calls are ignored.
                     */
                    if (
                        _isExpandingLandClient(
                            this
                        )
                    ) {
                        _rememberExpandingLandPlayerVisual(
                            this
                        );


                        _startExpandingLandDeathVisual(
                            this,
                            'gameOverField case 62'
                        );
                    }


                    /* Only a game over that carries userStats replaces them (official setUserStats);
                     * an empty one used to reset the stats panel to zeros. */
                    if (u.userStats) {
                        if (this.user) this.user.stats = u.userStats;
                        this.displayStats(
                            u.userStats
                        );
                    }

                    var challengeFinalLevel = null;

                    /* Extract finalLevel from gameSessionStats if available */
                    if (u.gameSessionStats && u.gameSessionStats.finalLevel !== undefined && u.gameSessionStats.finalLevel !== null) {
                        var sessionFinalLevel = Number(u.gameSessionStats.finalLevel);
                        if (Number.isFinite(sessionFinalLevel)) challengeFinalLevel = sessionFinalLevel;
                    }

                    if (u.xpLevelUpdates && u.xpLevelUpdates.length) {
                        /* The official client applies every update and keeps the last one. */
                        var iXp = u.xpLevelUpdates[u.xpLevelUpdates.length - 1];
                        var gLevel = Number(iXp.finalLevel) || 1;
                        var gXp = Number(iXp.finalXpForLevel) || 0;
                        challengeFinalLevel = gLevel;

                        var gcEntry = window.getAgarXpEntry ? window.getAgarXpEntry(gLevel) : null;
                        var gNextXp = (gcEntry && gcEntry.xpToNextLevel > 0)
                            ? gcEntry.xpToNextLevel : this.agarExp(gLevel);
                        var exp = gLevel >= 150 ? 100 : ~~(gXp * 100 / gNextXp);

                        if (this.user) {
                            this.user.level = gLevel;
                            this.user.xp = gXp;
                            this.user.nextLevelXp = gNextXp;
                        }
                        window.agarioLEVEL = gLevel;
                        /* updateOfficialXpPanel reads these; without them the XP text kept the pre-game values. */
                        window.agarioXP = gXp;
                        window.agarioNextXP = gNextXp;
                        window.updateOfficialXpPanel(gLevel, exp);
                    }

                    /* ═══ CHALLENGES ═══ */
                    /* Cache for lazy modal evaluation */
                    window._lmLastGameOverField = u;
                    try {
                        if (typeof window.evaluateAgarChallenges === 'function') {
                            window.evaluateAgarChallenges(
                                u.gameSessionStats || {},
                                { gameEnded: true, finalLevel: challengeFinalLevel }
                            );
                        }
                    } catch (challengeEvaluationError) {
                        console.error('[LM CHALLENGES] Game-over evaluation failed:', challengeEvaluationError);
                    }

                    this.updateProducts(u.productUpdates);
                    if (u.potionInfo && u.potionInfo.newUserPotion) {
                        this.newPotion(u.potionInfo.newUserPotion);
                    }

                    /*
                     * ========================================================
                     * GAME-OVER SESSION STATS
                     * ========================================================
                     *
                     * Normal servers:
                     *      show immediately, exactly as before.
                     *
                     * Expanding Land:
                     *      if the death cinematic is active, keep the
                     *      authoritative protobuf stats and show them
                     *      automatically when the cinematic lock expires.
                     *
                     * IMPORTANT:
                     *
                     * Do NOT depend on updateCells() reaching a second
                     * callback to display these stats.
                     *
                     * case 62 is the authoritative owner of
                     * gameSessionStats, therefore it also owns the
                     * guaranteed delayed presentation.
                     */
                    if (
                        (
                            defaultmapsettings
                                .gameOverStats ||
                            window
                                ._forceGameOverStats
                        ) &&
                        u.gameSessionStats
                    ) {
                        var _gameOverStatsData =
                            u.gameSessionStats;


                        var _gameOverStatsForced =
                            !!window
                                ._forceGameOverStats;
                        /* consumed here (the queued Expanding Land path keeps its own copy):
                         * a leftover flag showed the card on a later death with the setting off */
                        window._forceGameOverStats = false;


                        var _isElGameOver =
                            typeof legendmod !==
                                'undefined' &&
                            legendmod &&
                            _isExpandingLandClient(
                                legendmod
                            );


                        var _elStatsLockUntil =
                            Number(
                                window
                                    ._elDeathUiLockedUntil
                            ) || 0;


                        /*
                         * Normal servers or Expanding Land after the
                         * cinematic lock has already finished.
                         */
                        if (
                            !_isElGameOver ||
                            _elStatsLockUntil <=
                                Date.now()
                        ) {
                            this.showSessionStats(
                                _gameOverStatsData
                            );


                            window
                                ._forceGameOverStats =
                                false;


                            window
                                ._elPendingGameSessionStats =
                                null;


                            window
                                ._elPendingGameSessionStatsForced =
                                false;
                        }

                        /*
                         * Expanding Land cinematic still running.
                         */
                        else {
                            window
                                ._elPendingGameSessionStats =
                                _gameOverStatsData;


                            window
                                ._elPendingGameSessionStatsForced =
                                _gameOverStatsForced;


                            /*
                             * Only one delayed game-stats callback may
                             * exist for one death.
                             */
                            if (
                                window
                                    ._elGameOverStatsTimer
                            ) {
                                clearTimeout(
                                    window
                                        ._elGameOverStatsTimer
                                );


                                window
                                    ._elGameOverStatsTimer =
                                    null;
                            }


                            /*
                             * Wait until AFTER the death cinematic/UI
                             * lock expires.
                             *
                             * Add 40 ms so the ordinary death menu has
                             * one frame to finish its own DOM changes.
                             */
                            var _elStatsDelay =
                                Math.max(
                                    0,
                                    _elStatsLockUntil -
                                    Date.now()
                                ) +
                                40;


                            window
                                ._elGameOverStatsTimer =
                                setTimeout(
                                    function () {
                                        window
                                            ._elGameOverStatsTimer =
                                            null;


                                        var _pendingStats =
                                            window
                                                ._elPendingGameSessionStats;


                                        var _pendingForced =
                                            !!window
                                                ._elPendingGameSessionStatsForced;


                                        if (
                                            !_pendingStats
                                        ) {
                                            return;
                                        }


                                        /*
                                         * A new life invalidates the previous
                                         * death modal.
                                         */
                                        if (
                                            typeof legendmod !==
                                                'undefined' &&
                                            legendmod &&
                                            legendmod.play
                                        ) {
                                            window
                                                ._elPendingGameSessionStats =
                                                null;


                                            window
                                                ._elPendingGameSessionStatsForced =
                                                false;


                                            return;
                                        }


                                        /*
                                         * Respect the setting at DISPLAY
                                         * time too.
                                         */
                                        if (
                                            !defaultmapsettings
                                                .gameOverStats &&
                                            !_pendingForced
                                        ) {
                                            window
                                                ._elPendingGameSessionStats =
                                                null;


                                            window
                                                ._elPendingGameSessionStatsForced =
                                                false;


                                            window
                                                ._forceGameOverStats =
                                                false;


                                            return;
                                        }


                                        /*
                                         * Consume before showing so another
                                         * death-finalization path cannot show
                                         * the same stats twice.
                                         */
                                        window
                                            ._elPendingGameSessionStats =
                                            null;


                                        window
                                            ._elPendingGameSessionStatsForced =
                                            false;


                                        window
                                            ._forceGameOverStats =
                                            false;


                                        /*
                                         * The cinematic is finished.
                                         *
                                         * Make sure the normal menu parent is
                                         * visible before inserting the modal.
                                         */
                                        $('#overlays')
                                            .stop(
                                                true,
                                                true
                                            )
                                            .show();


                                        $('#main-panel')
                                            .stop(
                                                true,
                                                true
                                            )
                                            .show();


                                        legendmod
                                            .showSessionStats(
                                                _pendingStats
                                            );


                                        console.log(
                                            '[EL GAMEOVER] Session stats shown after death cinematic'
                                        );
                                    },
                                    _elStatsDelay
                                );


                            console.log(
                                '[EL GAMEOVER] Session stats queued for after death cinematic'
                            );
                        }
                    }
                    break;
                case 71:
                    // Soft purchase response (DNA/coin purchase)
                    try {
                        var sp =
                            r.uncompressedData
                                .softPurchaseResponseField;

                        if (!sp) {
                            console.warn(
                                "[LM] Opcode 71 contained no softPurchaseResponseField."
                            );

                            break;
                        }

                        /*
                         * Do not convert a missing result into zero.
                         *
                         * Result zero may be a legitimate protocol value,
                         * but an absent result is not a successful purchase.
                         */
                        /* protobufjs puts the proto3 default (0) on the prototype,
                         * so only an own property is a real result. */
                        var hasSoftPurchaseResult =
                            Object.prototype.hasOwnProperty.call(sp, 'result') &&
                            sp.result !==
                                undefined &&
                            sp.result !==
                                null;

                        var spResult =
                            hasSoftPurchaseResult
                                ? Number(
                                    sp.result
                                )
                                : NaN;

                        var spId =
                            String(
                                sp.purchaseId ||
                                ""
                            ).trim();

                        console.log(
                            "[LM] Soft Purchase Response:",
                            {
                                result:
                                    spResult,

                                purchaseId:
                                    spId,

                                productUpdates:
                                    sp.productUpdates ||
                                    []
                            }
                        );

                        if (
                            !Number.isFinite(
                                spResult
                            )
                        ) {
                            console.error(
                                "[LM] Soft-purchase response has no valid result code:",
                                sp
                            );

                            toastr.error(
                                _lmG2Tag('server') + lmT('game2.invalidPurchase')
                            );

                            break;
                        }

                        /*
                         * Resolve only the request with the matching
                         * purchaseId. An unrelated purchase response must
                         * not trigger a skin-token upload or auto-equip.
                         */
                        var pendingPurchase =
                            typeof window
                                ._lmTakeSoftPurchase ===
                                "function"
                                ? window
                                    ._lmTakeSoftPurchase(
                                        spId
                                    )
                                : null;

                        if (
                            sp.productUpdates &&
                            sp.productUpdates
                                .length
                        ) {
                            this.updateProducts(
                                sp.productUpdates
                            );
                        }

                        /* Official enum: success = 1, insufficient_funds = 2,
                         * preconditions_failed = 3; 0 is not a valid value. */
                        var purchaseSucceeded =
                            spResult === 1;

                        if (
                            purchaseSucceeded
                        ) {
                            var handledSuccess =
                                false;

                            if (
                                pendingPurchase &&
                                pendingPurchase
                                    .context &&
                                typeof pendingPurchase
                                    .context
                                    .onSuccess ===
                                    "function"
                            ) {
                                handledSuccess =
                                    true;

                                try {
                                    pendingPurchase
                                        .context
                                        .onSuccess(
                                            sp,
                                            pendingPurchase
                                        );
                                } catch (
                                    purchaseSuccessError
                                ) {
                                    console.error(
                                        "[LM] Soft-purchase success callback failed:",
                                        purchaseSuccessError
                                    );
                                }
                            }

                            if (
                                !handledSuccess
                            ) {
                                toastr.success(
                                    _lmG2Tag('server') + lmT('game2.purchaseOk') + ' &#x2714; ' +
                                    _lmG1e(spId.replace( /* server text: escaped */
                                        /^com\.miniclip\.agar\.io\./i,
                                        ""
                                    ))
                                );
                            }

                            try {
                                this
                                    .createSkinsHTML();
                            } catch (e) { }

                            if (
                                window
                                    .refreshSkinGrid
                            ) {
                                setTimeout(
                                    window
                                        .refreshSkinGrid,
                                    500
                                );
                            }

                            if (
                                window
                                    .refreshDealsTab
                            ) {
                                setTimeout(
                                    window
                                        .refreshDealsTab,
                                    500
                                );
                            }
                        } else {
                            var handledFailure =
                                false;

                            if (
                                pendingPurchase &&
                                pendingPurchase
                                    .context &&
                                typeof pendingPurchase
                                    .context
                                    .onFailure ===
                                    "function"
                            ) {
                                handledFailure =
                                    true;

                                try {
                                    pendingPurchase
                                        .context
                                        .onFailure(
                                            spResult,
                                            sp,
                                            pendingPurchase
                                        );
                                } catch (
                                    purchaseFailureError
                                ) {
                                    console.error(
                                        "[LM] Soft-purchase failure callback failed:",
                                        purchaseFailureError
                                    );
                                }
                            }

                            if (
                                !handledFailure
                            ) {
                                if (
                                    spResult === 2
                                ) {
                                    toastr.error(
                                        _lmG2Tag('server') + lmT('game2.purchaseNoFunds')
                                    );
                                } else if (
                                    spResult === 3
                                ) {
                                    toastr.error(
                                        _lmG2Tag('server') + lmT('game2.purchaseUnavailable')
                                    );
                                } else {
                                    toastr.warning(
                                        _lmG2Tag('server') + lmT('game2.purchaseCode') + ' ' +
                                        spResult
                                    );
                                }
                            }
                        }
                    } catch (spErr) {
                        console.warn(
                            "[LM] Error parsing soft purchase response:",
                            spErr
                        );
                    }

                    break;
                case 74:
                    this._lmProtoIapResponse && this._lmProtoIapResponse(r.uncompressedData.inappPurchaseResponseField);
                    break;
                case 75:
                    this._lmProtoWalletUpdate && this._lmProtoWalletUpdate(r.uncompressedData.walletUpdatesField);
                    break;
                case 76:
                    this._lmProtoPurchaseWallet && this._lmProtoPurchaseWallet(r.uncompressedData.purchaseWalletUpdatesField);
                    break;
                case 78:
                    this._lmProtoOfferBundle && this._lmProtoOfferBundle(r.uncompressedData.offerBundleResponseField);
                    break;
                case 81:
                    this._lmProtoUserSettings(r.uncompressedData.updateUserSettingsResponseField);
                    break;
                case 83:
                    this._lmProtoUserStats(r.uncompressedData.userStatsResponseField);
                    break;
                case 101:
                    // Claim gifts response
                    try {
                        var cg = r.uncompressedData.claimGiftsResponseField;
                        if (cg && cg.productUpdates) {
                            // productUpdates is singular in this response (not repeated)
                            var puArr = Array.isArray(cg.productUpdates) ? cg.productUpdates : [cg.productUpdates];
                            this.updateProducts(puArr);
                            toastr.success(_lmG2Tag('server') + lmT('game2.giftClaimed') + ' &#x2714;');
                        }
                    } catch (cgErr) { console.warn("[LM] Error parsing claim gifts response:", cgErr); }
                    break;
                case 103:
                    // Consume gift requests response (echo-back confirmation)
                    try {
                        var cgr = r.uncompressedData.consumeRequestsField;
                        console.log("[LM] Consume Gift Requests confirmed", cgr);
                        toastr.info(_lmG2Tag('server') + lmT('game2.giftConsumed'));
                    } catch (cgrErr) { console.warn("[LM] Error parsing consume requests:", cgrErr); }
                    break;
                case 104:
                    // Request gifts response (echo-back confirmation)
                    try {
                        var rgr = r.uncompressedData.requestGiftsField;
                        console.log("[LM] Request Gifts confirmed", rgr);
                        toastr.info(_lmG2Tag('server') + lmT('game2.giftSent'));
                    } catch (rgrErr) { console.warn("[LM] Error parsing request gifts:", rgrErr); }
                    break;
                case 105:
                    // Facebook invitation reward updates
                    try {
                        var fbr = r.uncompressedData.facebookInvitationRewardUpdatesField;
                        if (fbr) {
                            console.log("[LM] Facebook Invitation Reward Update received");
                            if (fbr.productUpdates) {
                                var puArr = Array.isArray(fbr.productUpdates) ? fbr.productUpdates : [fbr.productUpdates];
                                this.updateProducts(puArr);
                                toastr.success(_lmG2Tag('server') + lmT('game2.inviteReward') + ' &#x1F381;');
                            }
                        }
                    } catch (fbrErr) {
                        console.warn("[LM] Error parsing FB invitation reward:", fbrErr);
                    }
                    break;
                case 111:
                    // Timed event response (free coins, daily rewards)
                    try {
                        var te = r.uncompressedData.activateTimedEventResponseField;
                        if (te) {
                            if (te.productUpdates && te.productUpdates.length) {
                                this.updateProducts(te.productUpdates);
                            }
                            if (te.userTimedEvent) {
                                this.updateEvents([te.userTimedEvent]);
                                var nextIn = te.userTimedEvent.nextAvailableInSeconds || 0;
                                var mins = Math.floor(nextIn / 60);
                                console.log('[LM] Reward claimed! Next available in ' + mins + ' min');
                            } else {
                                console.log('[LM] Timed event reward claimed!');
                            }
                            /* the claim was silent for the player (console only) */
                            if (te.productUpdates && te.productUpdates.length && window.toastr) {
                                var _lmNext = te.userTimedEvent ? Math.floor((te.userTimedEvent.nextAvailableInSeconds || 0) / 60) : 0;
                                toastr.success(_lmG2Tag('reward') + _lmTH('rewardCollected', '') + (_lmNext > 0 ? ' ' + _lmTH('nextInMin', '').replace('{0}', _lmNext) : ''));
                            }
                            this._lmRefreshPurchaseUi(true);
                        }
                    } catch (teErr) {
                        console.warn("[LM] Error parsing timed event response:", teErr);
                    }
                    break;
                case 113:
                    // Boost activation response
                    try {
                        window._lmBoostPending = {}; /* reply arrived: USE may be pressed again */
                        var ba = r.uncompressedData.activateBoostResponseField;
                        if (ba) {
                            if (ba.productUpdates && ba.productUpdates.length) {
                                this.updateProducts(ba.productUpdates);
                            }
                            var newBoost = ba.userBoostItem;
                            var newBoostSecs = newBoost ? (Number(newBoost.expiresInSeconds) || 0) : 0;
                            if (!newBoost || !newBoost.productId || newBoostSecs <= 0) {
                                /* Official handleUserBoostUpdate: no product or no time left = useProductFailed. */
                                toastr.error(_lmG2Tag('server') + lmT('game2.boostFailed'));
                            } else {
                                /* Official client keeps the other active boosts and only replaces the one
                                 * of the same category; this used to clear every other active boost. */
                                var newBoostId = String(newBoost.productId);
                                var newBoostInfo = typeof window.getAgarBoostInfo === 'function' ? window.getAgarBoostInfo(newBoostId) : null;
                                var newBoostType = newBoostInfo && newBoostInfo.type ? String(newBoostInfo.type).toLowerCase() : '';
                                var prevBoosts = window._lmActiveBoosts || {};
                                var mergedBoosts = [];
                                var boostNow = Date.now();
                                for (var prevBoostId in prevBoosts) {
                                    var prevBoost = prevBoosts[prevBoostId];
                                    if (!prevBoost || prevBoostId === newBoostId) continue;
                                    if (newBoostType && prevBoost.type === newBoostType) continue;
                                    var prevBoostLeft = Math.ceil(((Number(prevBoost.expiresAt) || 0) - boostNow) / 1000);
                                    if (prevBoostLeft > 0) mergedBoosts.push({ productId: prevBoostId, expiresInSeconds: prevBoostLeft, _lmExpiresAt: Number(prevBoost.expiresAt) });
                                }
                                mergedBoosts.push(newBoost);
                                this.displayActiveBoosts(mergedBoosts);
                                var expMins = Math.floor(newBoostSecs / 60);
                                toastr.success(_lmG2Tag('server') + _lmTH('boostActivated', '') + ' &#x1F680; ' + _lmTH('expiresInMin', '').replace('{0}', expMins));
                            }
                            this._lmRefreshPurchaseUi(false);
                        }
                    } catch (baErr) {
                        console.warn("[LM] Error parsing boost response:", baErr);
                    }
                    break;
                case 115:
                    // Quest activation response
                    try {
                        var qa = r.uncompressedData.activateQuestResponseField;
                        if (qa) {
                            if (qa.productUpdates && qa.productUpdates.length) {
                                this.updateProducts(qa.productUpdates);
                            }
                            /* The activation item is used up; allow the next one. A refused activation
                             * (Expanding Land: goal 0) keeps the guard, or every re-sent login profile
                             * (after 204 / a potion) triggered the same refused request again. */
                            var _qaRefused = qa.userQuest && !(Number(qa.userQuest.goal) > 0);
                            if (!_qaRefused) this._questActivationSent = {};
                            /* No toasts: the activation runs on its own (also after a server change);
                             * the quest shows in the quests panel. */
                            if (_qaRefused) {
                                /* Expanding Land answers a refused activation (no activation item) with goal 0. */
                                console.warn('[LM] Quest activation refused');
                            } else if (qa.userQuest) {
                                this.displayActiveQuests([qa.userQuest]);
                            }
                            this._lmRefreshPurchaseUi(false);
                        }
                    } catch (qaErr) {
                        console.warn("[LM] Error parsing quest response:", qaErr);
                    }
                    break;
                case 116:
                    // Timed event updates (passive timer sync from server)
                    try {
                        var teu = r.uncompressedData.userTimedEventUpdatesField;
                        if (teu && teu.userTimedEvents && teu.userTimedEvents.length) {
                            this.updateEvents(teu.userTimedEvents);
                            console.log("[LM] Timed Event Updates — " + teu.userTimedEvents.length + " events synced");
                            // Update free coins timer display if visible
                            for (var tei = 0; tei < teu.userTimedEvents.length; tei++) {
                                var evt = teu.userTimedEvents[tei];
                                if (evt.eventId === 'hourlyBonus' && evt.nextAvailableInSeconds > 0) {
                                    var mins = Math.floor(evt.nextAvailableInSeconds / 60);
                                    var secs = evt.nextAvailableInSeconds % 60;
                                    console.log('[LM] Hourly bonus next in: ' + mins + 'm ' + secs + 's');
                                }
                            }
                        } else {
                            console.log("[LM] Timed Event Updates — no events in payload");
                        }
                    } catch (teuErr) {
                        console.warn("[LM] Error parsing timed event updates:", teuErr);
                    }
                    break;
                case 121:
                    // Open potion for product response
                    try {
                        var oppr = r.uncompressedData.openPotionForProductResponseField;
                        if (oppr) {
                            console.log("[LM] Open Potion (Product) Response");
                            if (oppr.productUpdates && oppr.productUpdates.length) {
                                this.updateProducts(oppr.productUpdates);
                            }
                            /* The schema (and the official proto) is result/productId/productUpdates:
                             * there is no userPotions/newUserPotion here, so report by result. */
                            var opprResult = Number(oppr.result) || 0;
                            if (opprResult === 1) {
                                /* Official getPotionRewards shows the rewards dialog with the
                                 * response's product updates: reuse the slot-open reveal. */
                                var opprRewards = [];
                                for (var opri = 0; opri < (oppr.productUpdates || []).length; opri++) {
                                    var opu = oppr.productUpdates[opri];
                                    if (opu && opu.userWalletItem && Number(opu.deltaAmount) > 0) {
                                        opprRewards.push({
                                            productId: opu.userWalletItem.productId || '',
                                            amount: Number(opu.deltaAmount) || 0,
                                            type: Number(opu.userWalletItem.type) || 0,
                                            origin: Number(opu.origin) || 0
                                        });
                                    }
                                }
                                if (opprRewards.length) {
                                    try {
                                        document.dispatchEvent(new CustomEvent('lm-potion-reward', {
                                            detail: { rewards: opprRewards }
                                        }));
                                    } catch (opprEvtErr) {
                                        toastr.success(_lmG2Tag('server') + _lmTH('potionOpened', '') + ' &#x1F9EA;');
                                    }
                                } else {
                                    toastr.success(_lmG2Tag('server') + _lmTH('potionOpened', '') + ' &#x1F9EA;');
                                }
                            } else if (opprResult === 2) {
                                toastr.error(_lmG2Tag('server') + lmT('game2.potionNoFunds'));
                            } else {
                                toastr.warning(_lmG2Tag('server') + lmT('game2.potionCode', [opprResult]));
                            }
                        }
                    } catch (opprErr) {
                        console.warn("[LM] Error parsing open potion (product) response:", opprErr);
                    }
                    break;
                case 123:
                    // Brew potion response
                    try {
                        var u = r.uncompressedData.brewPotionForSlotResponseField;
                        if (u) {
                            var brewResult = Number(u.result) || 0;
                            if (brewResult === 1 && u.userPotions && u.userPotions.length) {
                                /* Success */
                                this.updatePotions(u.userPotions);
                                if (typeof window._lmSyncOfficialPotionSlots === 'function') window._lmSyncOfficialPotionSlots(u.userPotions);
                                if (window.toastr) toastr.success(_lmG2Tag('potion') + _lmTH('brewingStarted', '') + ' \u2615');
                                /* Official onStartBrewing: activate the potionSkipBrew timed event
                                 * once the brew is running (skip-brew price timer). */
                                if (window.application && typeof window.application.activateTimedEvent === 'function') {
                                    window.application.activateTimedEvent('potionSkipBrew');
                                }
                            } else if (brewResult === 3) {
                                /* Already brewing another slot */
                                if (window.toastr) toastr.warning(_lmG2Tag('potion') + lmT('game2.potionBusy'));
                            } else if (brewResult === 2) {
                                /* Not collected / unavailable */
                                if (window.toastr) toastr.warning(_lmG2Tag('potion') + lmT('game2.potionNotBrewable'));
                            } else if (u.userPotions && u.userPotions.length) {
                                /* Unknown result but has potions — update anyway */
                                this.updatePotions(u.userPotions);
                            }
                        }
                    } catch (brewErr) {
                        console.warn("[LM] Error parsing brew potion response:", brewErr);
                    }
                    break;
                case 125:
                    // Open potion response
                    try {
                        var u = r.uncompressedData.openPotionForSlotResponseField;
                        if (u) {
                            if (u.productUpdates && u.productUpdates.length) {
                                this.updateProducts(u.productUpdates);
                            }
                            /* Official Result_enum: 1 success, 2 potion_not_ready. Only a
                             * successful open carries the slot list; a failed one must not
                             * be read as "every slot is empty". */
                            var openResult = Number(u.result) || 0;
                            if (openResult !== 1) {
                                window._userInitiatedPotionOpen = false;
                                if (window.toastr) {
                                    toastr.warning(openResult === 2
                                        ? _lmG2Tag('potion') + lmT('game2.potionNotReady')
                                        : _lmG2Tag('potion') + lmT('game2.potionCode', [openResult]));
                                }
                                /* An expired brew is promoted to 3 locally (the server sends no
                                 * status change); receive delay or rounding can leave it brewing on
                                 * the server. Put that slot back to brewing for a short, growing
                                 * delay so the brew timer offers/opens it again instead of keeping
                                 * a dead OPEN. */
                                try {
                                    var lastOpen = window._lmLastPotionOpen;
                                    var potStates = this.user && this.user.potionsStatus;
                                    var failedPot = lastOpen && potStates && potStates['potion' + lastOpen.slot];
                                    if (openResult === 2 && failedPot && Number(failedPot.status) === 3 &&
                                        Date.now() - lastOpen.at < 15000) {
                                        window._lmPotionNotReady = window._lmPotionNotReady || {};
                                        var notReadyCount = (window._lmPotionNotReady[lastOpen.slot] || 0) + 1;
                                        window._lmPotionNotReady[lastOpen.slot] = notReadyCount;
                                        var retrySecs = Math.min(60, 5 * Math.pow(2, notReadyCount - 1));
                                        var revertList = [];
                                        for (var rpn = 1; rpn <= 3; rpn++) {
                                            var rpv = potStates['potion' + rpn];
                                            if (!rpv) continue;
                                            var rpStatus = Number(rpv.status) || 0;
                                            var rpSecs = rpStatus === 2
                                                ? Math.max(0, Math.ceil((Number(rpv.readyAt) - Date.now()) / 1000)) : 0;
                                            if (rpn === lastOpen.slot) { rpStatus = 2; rpSecs = retrySecs; }
                                            revertList.push({ slot: rpn, status: rpStatus, secondsRemaining: rpSecs, productId: rpv.productId || rpv.type || '' });
                                        }
                                        this.updatePotions(revertList);
                                    }
                                } catch (notReadyErr) {
                                    console.warn('[LM] Potion not-ready revert failed:', notReadyErr);
                                }
                                try {
                                    document.dispatchEvent(new CustomEvent('lm-potions-updated', {
                                        detail: (this.user && this.user.potionsStatus) || {}
                                    }));
                                } catch (openFailEvtErr) { }
                                break;
                            }
                            /* The response carries the full slot list: an empty list means
                             * every slot is now empty (opening the last potion). */
                            window._lmPotionNotReady = {};
                            this.updatePotions(Array.from(u.userPotions || []));
                            if (typeof window._lmSyncOfficialPotionSlots === 'function') window._lmSyncOfficialPotionSlots(u.userPotions);
                            if (window._userInitiatedPotionOpen) {
                                window._userInitiatedPotionOpen = false;

                                /* Dispatch reward event for the UI modal */
                                try {
                                    var rewardItems = [];
                                    if (u.productUpdates && u.productUpdates.length) {
                                        /* Official getProductUpdatesForProductOrigin(updates, 14):
                                         * the rewards are the potion_opened (origin 14) updates with
                                         * a positive deltaAmount; userWalletItem.amount is the new
                                         * wallet balance, not what the potion gave. */
                                        for (var ri = 0; ri < u.productUpdates.length; ri++) {
                                            var pu = u.productUpdates[ri];
                                            if (pu && pu.userWalletItem &&
                                                Number(pu.origin) === 14 && Number(pu.deltaAmount) > 0) {
                                                rewardItems.push({
                                                    productId: pu.userWalletItem.productId || '',
                                                    amount: Number(pu.deltaAmount) || 0,
                                                    type: Number(pu.userWalletItem.type) || 0,
                                                    origin: Number(pu.origin) || 0
                                                });
                                            }
                                        }
                                    }
                                    document.dispatchEvent(
                                        new CustomEvent('lm-potion-reward', {
                                            detail: { rewards: rewardItems }
                                        })
                                    );
                                } catch (rewardEvtErr) {
                                    console.warn('[LM] Potion reward event error:', rewardEvtErr);
                                }
                            }
                            this._lmRefreshPurchaseUi(false);
                        }
                    } catch (openPErr) {
                        console.warn("[LM] Error parsing open potion response:", openPErr);
                    }
                    break;
                case 118:
                    // Bulk user rewards activation response
                    try {
                        var urr = r.uncompressedData.activateUserRewardsResponseField;
                        if (urr) {
                            if (urr.productUpdates && urr.productUpdates.length) {
                                this.updateProducts(urr.productUpdates);
                            }
                            if (urr.userTimedEvents && urr.userTimedEvents.length) {
                                this.updateEvents(urr.userTimedEvents);
                            }
                            try { document.dispatchEvent(new CustomEvent('userRewardsActivated', { detail: urr })); } catch (e) { }
                        }
                    } catch (urrErr) {
                        console.warn("[LM] Error parsing bulk user rewards response:", urrErr);
                    }
                    break;
                case 131:
                    // Leagues info response — classify and store the complete official response
                    try {
                        var lr = r.uncompressedData.userLeaguesInfoResponseField;
                        if (lr) {
                            var responseRequestType = Number(lr.leagueRequestType);
                            if (responseRequestType === 1 || responseRequestType === 2) {
                                window._lmTakePendingLeagueRequest(responseRequestType);
                            } else {
                                /* Missing in the reply (decodes as 0): this is the answer to the
                                 * oldest pending request. Dropping it left "Please wait..." forever. */
                                responseRequestType = window._lmTakePendingLeagueRequest();
                                if (!responseRequestType) break;
                                lr.leagueRequestType = responseRequestType;
                            }
                            try { window._lmNoteLeaguesReset(lr.userLeaguesInfo); } catch (e) { }
                            console.log("[LM] Leagues response for " + (responseRequestType === 2 ? "last week" : "this week") +
                                ": league " + ((lr.league || []).length) + ", country " + ((lr.country || []).length) +
                                ", world " + ((lr.world || []).length) + ", friends " + ((lr.friends || []).length) + " rows");
                            var isLastWeek = (responseRequestType === 2);
                            if (isLastWeek) {
                                window.lastWeekLeaguesResponse = lr;
                            } else {
                                window.lastLeaguesResponse = lr;
                            }
                            /* Field 8 is a realmInfo message; keep the flat avatarUrl/realm/realmId the UI reads. */
                            ['league', 'country', 'world', 'friends'].forEach(function (listName) {
                                (lr[listName] || []).forEach(/** @param {LmProtoFields} entry a decoded list entry */ function (entry: LmProtoFields) {
                                    var ri = entry && entry.realmInfo;
                                    if (!ri) return;
                                    if (entry.avatarUrl == null) entry.avatarUrl = ri.avatarUrl;
                                    if (entry.realm == null) entry.realm = ri.realm;
                                    if (entry.realmId == null) entry.realmId = ri.realmId;
                                });
                            });
                            // Preserve the existing UI event contract without synthesizing leagueEntries.
                            lr.isLastWeek = isLastWeek;
                            try { document.dispatchEvent(new CustomEvent('leaguesInfoUpdate', { detail: lr })); } catch (e) { }
                        }
                    } catch (lrErr) {
                        console.warn("[LM] Error parsing leagues info response:", lrErr);
                    }
                    break;
                case 132:
                    // Leagues pass update — someone passed you or you passed someone
                    try {
                        var lpu = r.uncompressedData.userLeaguesPassUpdateField;
                        if (lpu) {
                            console.log("[LM] Leagues Pass Update received");
                            window.lastLeaguesPassUpdate = lpu;
                            /* Official User_leagues_pass_update: leagueType, playerThatPassed,
                             * playerThatWasPassed (no position field). Either one can be this
                             * account: word the toast from our side. Names are escaped for toastr. */
                            var passedBy = lpu.playerThatPassed;
                            var passedWho = lpu.playerThatWasPassed;
                            /* Compare ids without a "provider$" prefix (login userId is "google$<id>"). */
                            /** @param {string | null | undefined} id a userId ("provider$<id>") */
                            var lpuId = function (id: string | null | undefined) { id = String(id || '').trim(); var k = id.lastIndexOf('$'); return k >= 0 ? id.slice(k + 1) : id; };
                            var myUserId = lpuId(this.user && this.user.userId);
                            /** @param {LmProtoFields | null | undefined} p */
                            var isMe = function (p: LmProtoFields | null | undefined) { return !!(p && myUserId && p.userId && lpuId(p.userId) === myUserId); };
                            /* Name the leaderboard like the official notifications (leagueType 1 world,
                             * 2 country, 3 league, 4 friends); other values keep the generic text. */
                            var lpuType = Number(lpu.leagueType);
                            if (!(lpuType >= 1 && lpuType <= 4)) lpuType = 0;
                            /** @param {string} key @param {string} en @param {string} name */
                            var lpuSay = function (key: string, en: string, name: string) { return _lmTH(key + lpuType, en).replace('{name}', function () { return name; }); };
                            if (isMe(passedBy) && passedWho && passedWho.displayName) {
                                if (lpuType) toastr.info(_lmG2Tag('league') + lpuSay('leaguePassMe', '', application.escapeHTML(String(passedWho.displayName))));
                                else
                                toastr.info(_lmG2Tag('league') + lmT('game2.leaguePassMe', [application.escapeHTML(String(passedWho.displayName))]));
                            } else if (passedBy && passedBy.displayName && !isMe(passedBy)) {
                                if (lpuType) toastr.info(_lmG2Tag('league') + lpuSay('leaguePassYou', '', application.escapeHTML(String(passedBy.displayName))));
                                else
                                toastr.info(_lmG2Tag('league') + lmT('game2.leaguePassYou', [application.escapeHTML(String(passedBy.displayName))]));
                            }
                            /* Our rank, when the server filled it in on our entry. */
                            var myEntry = isMe(passedBy) ? passedBy : (isMe(passedWho) ? passedWho : null);
                            if (myEntry && Number(myEntry.rank) > 0 && this.user) {
                                this.user.leaguePosition = Number(myEntry.rank);
                                console.log("[LM] New league position: " + this.user.leaguePosition);
                            }
                            try { document.dispatchEvent(new CustomEvent('leaguesPassUpdate', { detail: lpu })); } catch (e) { }
                        }
                    } catch (lpuErr) {
                        console.warn("[LM] Error parsing leagues pass update:", lpuErr);
                    }
                    break;
                case 145:
                    /* Party membership update (official enum: 1 joined, 2 left, 3 invited_you).
                     * The official web client registers no handler for it; an invite with a code
                     * offers to join through the normal party-code path. */
                    try {
                        var pmu = r.uncompressedData.userPartyMembershipUpdateField;
                        if (pmu) {
                            console.log("[LM] Party membership update:", pmu);
                            try { document.dispatchEvent(new CustomEvent('partyMembershipUpdate', { detail: pmu })); } catch (e) { }
                            var pmuCode = pmu.code ? String(pmu.code).trim() : '';
                            if (Number(pmu.updateType) === 3 && pmuCode && window.toastr &&
                                typeof window.joinAgarPartyToken === 'function') {
                                var pmuName = (pmu.member && pmu.member.displayName) ? String(pmu.member.displayName) : lmT('game2.aFriend');
                                /* another player's name: escape before toastr HTML */
                                toastr.info(_lmG2Tag('party') + lmT('game2.partyInvite', [application.escapeHTML(pmuName)]), '', {
                                    timeOut: 15000,
                                    extendedTimeOut: 5000,
                                    /* bind this invite's code: pmuCode is reused by the next 145 */
                                    onclick: (function (code) { return function () { window.joinAgarPartyToken(code); }; })(pmuCode)
                                });
                            }
                        }
                    } catch (pmuErr) {
                        console.warn("[LM] Error parsing party membership update:", pmuErr);
                    }
                    break;
                case 1081:
                    /* Expanding Land server match history (answer to our type 1080): this
                     * account's own last games, oldest first. Shown with textContent only. */
                    try {
                        var lmh = r.uncompressedData.lmMatchHistoryResponseField;
                        if (lmh && LM.isLegendWorld) _lmMatchHistoryServerReply(lmh);
                    } catch (lmhErr) {
                        console.warn("[LM] Error reading the server match history:", lmhErr);
                    }
                    break;
                case 220:
                    /* Expanding Land daily challenges (not official; only after our opcode 240 caps bit 1) */
                    try {
                        var dch = r.uncompressedData.lmDailyChallengesField;
                        if (dch && typeof window._lmApplyDailyChallenges === 'function') window._lmApplyDailyChallenges(dch);
                    } catch (dchErr) {
                        console.warn("[LM] Error parsing daily challenges:", dchErr);
                    }
                    break;
                case 196:
                    /* Expanding Land scheduled events (sent only after our opcode 240 caps bit 0x04) */
                    try {
                        var lmEv = r.uncompressedData.lmServerEventsField;
                        _lmEventBanner({ serverTime: lmEv ? lmEv.serverTime : 0, events: lmEv && Array.isArray(lmEv.events) ? lmEv.events : [], socket: this.socket || null });
                    } catch (lmEvErr) {
                        console.warn("[LM] Error parsing server events:", lmEvErr);
                    }
                    break;
                case 147:
                    // Friend list update response
                    try {
                        var flu = r.uncompressedData.userFriendListUpdateField;
                        if (flu) {
                            console.log("[LM] Friend List Update received:", flu);
                            var friendArr = flu.userFriends || flu.friends || [];
                            var totalOnline = flu.totalOnlineFriends || 0;
                            window._friendListData = { friends: friendArr, totalOnline: totalOnline };
                            /* this.user is created by the login response; do not let an early push skip the event */
                            if (this.user) this.user.friendList = friendArr;
                            try { document.dispatchEvent(new CustomEvent('friendListUpdate', { detail: { friends: friendArr, totalOnline: totalOnline } })); } catch (e) { }
                        }
                    } catch (fluErr) {
                        console.warn("[LM] Error parsing friend list update:", fluErr);
                    }
                    break;
                case 66:
                    /* Battle Royale current safe area. The original client's type is 66 (there is
                     * no type 24, so the old case never ran) and the circle is nested:
                     * area.center.x / .y and area.radius. Kept as data only: whether web servers
                     * send it and in which coordinates is not verified, so LM.safeAreaRing (the
                     * minimap ring) stays fed by nothing, as before; the BR ring of opcode 178 is
                     * the one drawn. */
                    try {
                        var saMsg = r.uncompressedData.gameArenaCurrentSafeAreaField;
                        var saArea = saMsg && saMsg.area, saCenter = saArea && saArea.center;
                        /* AP-13: protobufjs reads a field that is not on the wire from the prototype
                         * (0); a decoded one is an own property, a sent 0 too. The original client
                         * writes x, y and radius always (protohx writeToBuffer): a missing one is a
                         * broken message, not a centre or radius of 0. */
                        var saOwn = Object.prototype.hasOwnProperty;
                        if (saCenter && saOwn.call(saCenter, 'x') && saOwn.call(saCenter, 'y') && saOwn.call(saArea, 'radius') &&
                            Number.isFinite(saCenter.x) && Number.isFinite(saCenter.y) &&
                            Number.isFinite(saArea.radius) && saArea.radius >= 0) {
                            this._lmNativeSafeArea = { seq: this._connectSeq || 0, at: performance.now(),
                                x: saCenter.x, y: saCenter.y, radius: saArea.radius };
                        }
                    } catch (saErr) {
                        console.warn("[LM] Error parsing Battle Royale safe area:", saErr);
                    }
                    break;
                case 68:
                    // Battle Royale arena phase update
                    /* AP-13: phaseId is the original client's Phase_id_enum (agario/mc/agario.js):
                     * 1 waiting, 2 starting, 3 initial, 4 countdown, 5 shrink. The banner
                     * (visual-config.js) shows "shrinking" for 5 only; the main connection only. */
                    try {
                        var brp = r.uncompressedData.gameBattleRoyaleArenaPhaseField;
                        if (brp && this === window.legendmod) {
                            LM.battleRoyalePhase = brp;
                            console.log("[LM] Battle Royale Arena Phase updated:", brp);
                            try { document.dispatchEvent(new CustomEvent('battleRoyalePhaseUpdate', { detail: brp })); } catch (e) { }
                        }
                    } catch (brpErr) {
                        console.warn("[LM] Error parsing Battle Royale arena phase:", brpErr);
                    }
                    break;
                case 151:
                    // Skin create response
                    try {
                        var skinResp =
                            r.uncompressedData
                                .userSkinsCreateResponseField;

                        if (skinResp) {
                            var pendingUpload =
                                window
                                    ._lmSkinCreatePending;

                            if (
                                typeof window
                                    ._lmClearSkinCreatePending ===
                                    "function"
                            ) {
                                window
                                    ._lmClearSkinCreatePending();
                            } else {
                                window
                                    ._lmSkinCreatePending =
                                    null;
                            }

                            var skinResult =
                                Number(
                                    skinResp.result ||
                                    0
                                );

                            var skinProducts =
                                Array.isArray(
                                    skinResp
                                        .productUpdates
                                )
                                    ? skinResp
                                        .productUpdates
                                    : [];

                            var createdSkinId =
                                '';

                            for (
                                var skinProductIndex = 0;
                                skinProductIndex <
                                skinProducts.length;
                                skinProductIndex++
                            ) {
                                var skinProductUpdate =
                                    skinProducts[
                                    skinProductIndex
                                    ];

                                var skinWalletItem =
                                    skinProductUpdate &&
                                    (skinProductUpdate.userWalletItem || skinProductUpdate.walletItem);

                                var skinProductId =
                                    skinWalletItem &&
                                        (skinWalletItem.productId || skinWalletItem.id)
                                        ? String(
                                            skinWalletItem.productId || skinWalletItem.id
                                        )
                                        : '';

                                var delta = Number(skinProductUpdate && skinProductUpdate.deltaAmount) || 0;

                                if (
                                    delta > 0 &&
                                    skinProductId.indexOf('skin_custom_') === 0 &&
                                    skinProductId.indexOf(':result_info') === -1
                                ) {
                                    createdSkinId = skinProductId;
                                    break;
                                }
                            }

                            console.log(
                                '[LM] Skin Create Response:',
                                {
                                    result: skinResult,
                                    createdSkinId: createdSkinId,
                                    productUpdates: skinProducts
                                }
                            );

                            if (skinResult === 1) {
                                if (!createdSkinId) {
                                    console.error(
                                        '[LM SKIN] Result 1 contained no published positive skin_custom_ product:',
                                        skinResp
                                    );

                                    if (
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game2.skinNoId')
                                            );
                                    }

                                    toastr.error(
                                        _lmG2Tag('server') + lmT('game2.skinNotPublished')
                                    );

                                    break;
                                }

                                if (skinProducts.length && typeof this.updateProducts === 'function') {
                                    this.updateProducts(skinProducts);
                                }

                                var customSkinConfig =
                                    window
                                        .GameConfiguration &&
                                    window
                                        .GameConfiguration
                                        .gameConfig &&
                                    window
                                        .GameConfiguration
                                        .gameConfig[
                                    'Gameplay - Equippable Skins'
                                    ];

                                if (
                                    Array.isArray(
                                        customSkinConfig
                                    )
                                ) {
                                    var customSkinExists =
                                        customSkinConfig
                                            .some(
                                                function (
                                                    item
                                                ) {
                                                    return (
                                                        item &&
                                                        item
                                                            .productId ===
                                                        createdSkinId
                                                    );
                                                }
                                            );

                                    if (
                                        !customSkinExists
                                    ) {
                                        var customSkinBase =
                                            (
                                                window
                                                    .EnvConfig &&
                                                window
                                                    .EnvConfig
                                                    .custom_skins_url
                                            ) ||
                                            '';

                                        if (
                                            customSkinBase &&
                                            customSkinBase
                                                .slice(-1) !==
                                            '/'
                                        ) {
                                            customSkinBase +=
                                                '/';
                                        }

                                        customSkinConfig
                                            .unshift({
                                                productId:
                                                    createdSkinId,

                                                gameplayId:
                                                    createdSkinId,

                                                image:
                                                    customSkinBase +
                                                    createdSkinId +
                                                    '.png',

                                                cellColor:
                                                    '0x888888FF',

                                                type:
                                                    'CUSTOM'
                                            });
                                    }
                                }

                                if (
                                    typeof window
                                        ._lmFinishSkinUploadUi ===
                                        "function"
                                ) {
                                    window
                                        ._lmFinishSkinUploadUi(
                                            true,
                                            lmT('game2.skinCreated')
                                        );
                                }

                                toastr.success(
                                    _lmG2Tag('server') + lmT('game2.skinRegistered') + ' ' +
                                    createdSkinId
                                );

                                try {
                                    this.createSkinsHTML();
                                } catch (e) { }

                                if (
                                    window
                                        .refreshSkinGrid
                                ) {
                                    setTimeout(
                                        window
                                            .refreshSkinGrid,
                                        750
                                    );
                                }

                                $('#custom-skin-uploader')
                                    .fadeOut(200);
                            } else {
                                var uploadErrorMessage =
                                    lmT('game2.skinFailed');

                                if (
                                    skinResult === 2
                                ) {
                                    uploadErrorMessage =
                                        lmT('game2.insufficientFunds');

                                    toastr.error(
                                        _lmG2Tag('server') + lmT('game2.skinNoFunds')
                                    );
                                } else if (
                                    skinResult === 3
                                ) {
                                    uploadErrorMessage =
                                        lmT('game2.txError');

                                    toastr.error(
                                        _lmG2Tag('server') + lmT('game2.txErrorRetry')
                                    );
                                } else {
                                    uploadErrorMessage =
                                        lmT('game2.resultCode') + ' ' +
                                        skinResult +
                                        ".";

                                    toastr.warning(
                                        _lmG2Tag('server') + lmT('game2.skinCode') + ' ' +
                                        skinResult
                                    );
                                }

                                if (
                                    typeof window
                                        ._lmFinishSkinUploadUi ===
                                        "function"
                                ) {
                                    window
                                        ._lmFinishSkinUploadUi(
                                            false,
                                            uploadErrorMessage
                                        );
                                }
                            }
                        } else {
                            console.log(
                                'returnMessage = r.get_userSkinsCreateResponseField(); (no data)'
                            );
                        }
                    } catch (skinErr) {
                        if (
                            typeof window
                                ._lmClearSkinCreatePending ===
                                "function"
                        ) {
                            window
                                ._lmClearSkinCreatePending();
                        } else {
                            window
                                ._lmSkinCreatePending =
                                null;
                        }

                        if (
                            typeof window
                                ._lmFinishSkinUploadUi ===
                                "function"
                        ) {
                            window
                                ._lmFinishSkinUploadUi(
                                    false,
                                    lmT('game2.skinResponseFailed')
                                );
                        }

                        console.warn(
                            '[LM] Error parsing skin create response:',
                            skinErr
                        );
                    }
                    break;
                case 152:
                    // Skin delete response/notification
                    try {
                        var sdr = r.uncompressedData.userSkinsDeleteField;
                        if (sdr) {
                            var deletedId = sdr.skinId || '';
                            console.log("[LM] Skin Delete Response — skinId: " + deletedId);
                            // Remove from user.skins so isSkinOwned stops matching
                            if (deletedId && this.user && this.user.skins) {
                                delete this.user.skins[deletedId];
                                // Also try removing the getLink-mapped key
                                var skinLink = this.getLink(deletedId);
                                if (skinLink && skinLink[0]) delete this.user.skins[skinLink[0]];
                            }
                            // Unequip if this skin was currently equipped
                            if (localStorage.getItem('equippedSkinId') === deletedId) {
                                localStorage.removeItem('equippedSkinId');
                                localStorage.removeItem('equippedSkinImage');
                            }
                            toastr.info(_lmG2Tag('server') + lmT('game2.skinDeleted') + (deletedId ? ' (' + deletedId.substring(0, 20) + '...)' : ''));
                        } else {
                            console.log("[LM] Skin Delete — opcode 152 received (no response data)");
                            toastr.info(_lmG2Tag('server') + lmT('game2.skinDeleted'));
                        }
                        try { this.createSkinsHTML(); } catch (e) { }
                        this._lmRefreshPurchaseUi(true, false);
                        // Clear delete timeout
                        if (window._deleteTimeout) { clearTimeout(window._deleteTimeout); window._deleteTimeout = null; }
                    } catch (sdErr) {
                        console.warn("[LM] Error handling skin delete:", sdErr);
                    }
                    break;
                case 170:
                    // Action counters update (server push — potions, quests, skins)
                    try {
                        var u = r.uncompressedData.actionCountersUpdateField;
                        var prev = (this.user && this.user.actionCounters) || {};
                        if (u) {
                            if (u.potionsObtained > (prev.potionsObtained || 0)) toastr.info('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.newPotion'));
                            if (u.questsCompleted > (prev.questsCompleted || 0)) toastr.info('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.questCompleted'));
                            if (u.skinsCreated > (prev.skinsCreated || 0)) toastr.info('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.skinCreatedShort'));
                            this.user.actionCounters = u;
                            if (this.user.info) this.user.info.actionCounters = u;
                            this.renderUserInfoPanel(this.user.info || { actionCounters: u });
                        }
                    } catch (acErr) { console.warn("[LM] Error parsing action counters:", acErr); }
                    break;
                case 184:
                    // Reward link activation response
                    try {
                        var rlr = r.uncompressedData.activateRewardLinkResponseField;
                        if (rlr) {
                            /* result: 1 = success, 2 = already claimed, 3 = expired. */
                            var rlrResult = Number(rlr.result) || 0;
                            console.log("[LM] Reward Link Response received, result: " + rlrResult);
                            if (rlrResult === 2) {
                                toastr.error(_lmG2Tag('server') + lmT('game2.rewardLinkClaimed'));
                            } else if (rlrResult === 3) {
                                toastr.error(_lmG2Tag('server') + lmT('game2.rewardLinkExpired'));
                            } else if (rlrResult !== 1) {
                                toastr.warning(_lmG2Tag('server') + lmT('game2.rewardLinkCode', [rlrResult]));
                            } else if (rlr.productUpdates && rlr.productUpdates.length) {
                                this.updateProducts(rlr.productUpdates);
                                toastr.success(_lmG2Tag('server') + lmT('game2.rewardLinkOk', [rlr.productUpdates.length]));
                                try { this.createSkinsHTML(); } catch (e) { }
                                this._lmRefreshPurchaseUi(true);
                            } else {
                                toastr.info(_lmG2Tag('server') + lmT('game2.rewardLinkEmpty'));
                            }
                        }
                    } catch (rlrErr) {
                        console.warn("[LM] Error parsing reward link response:", rlrErr);
                    }
                    break;
                case 186:
                    // Video ad reward token response — store token for ad reward claims
                    try {
                        var vatr = r.uncompressedData.genericVideoAdRewardTokenResponseField;
                        if (vatr && vatr.token) {
                            window.videoAdRewardToken = vatr.token;
                            console.log("[LM] Video Ad Reward Token received: " + vatr.token.substring(0, 20) + "...");
                            toastr.success(_lmG2Tag('server') + lmT('game2.adTokenOk') + ' &#x1F4FA;');
                        } else {
                            console.log("[LM] Video Ad Token Response — no token in payload");
                            toastr.info(_lmG2Tag('server') + lmT('game2.adTokenEmpty'));
                        }
                        // Reset ad reward button UI
                        var arBtn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('adRewardBtn')) as HTMLButtonElement | null);
                        if (arBtn) { arBtn.disabled = false; arBtn.textContent = '📺 ' + lmT('game2.adReward'); arBtn.style.opacity = '1'; arBtn.style.pointerEvents = 'auto'; }
                        if (window._adRewardTimeout) { clearTimeout(window._adRewardTimeout); window._adRewardTimeout = null; }
                    } catch (vatrErr) {
                        console.warn("[LM] Error parsing video ad token response:", vatrErr);
                    }
                    break;

                default:
                    //null
                    console.log("unknown type", type)
            }
            //return returnMessage
        },
        disconnectMessage(type) {
            switch (type) {
                case 1:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.incompatible')]))
                    break;
                case 2:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.packet')]))
                    break;
                case 3:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.elsewhere')]))
                    break;
                case 4:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.offline')]))
                    break;
                case 5:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.banned')]))
                    break;
                case 6:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.ping')]))
                    break;
                case 7:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.gameType')]))
                    break;
                case 8:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.tooMany')]))
                    break;
                case 9:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.realm')]))
                    break;
                case 10:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.deleted')]))
                    break;
                case 11:
                    /* AUTH-R02: when master owns realm-11 recovery, let master._lmShowRealmStopToast
                     * emit the single deduplicated notification once recovery stops instead of
                     * flashing separate error toasts on every packet 20. */
                    var _realmMaster = window.master;
                    if (
                        _realmMaster &&
                        typeof _realmMaster._lmShowRealmStopToast === 'function' &&
                        !window.legendModFromWebsite &&
                        !_realmMaster.intentionalDisconnect &&
                        _realmMaster.region &&
                        _realmMaster.region !== 'Private' &&
                        (!LM.serverType || LM.serverType === 'agario')
                    ) {
                        break;
                    }
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.realmAuth')]))
                    break;
                case 12:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.badRequest')]))
                    break;
                case 13:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.reset')]))
                    break;
                case 14:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.invalidToken')]))
                    break;
                case 15:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.expiredToken')]))
                    break;
                case 16:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.stateTransfer')]))
                    break;
                default:
                    toastr.error('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.unknown', [type])]))
            }
        },
        updateProducts(prod) {
            /* a message without product updates (game over, 62) stopped the rest of its handling here */
            if (!prod || !prod.length) return;
            for (var i = 0; i < prod.length; i++) {
                if (prod[i] && prod[i].userWalletItem) this.updateWalletInfo([prod[i].userWalletItem])
            }
        },
        /* #80 C4: stale-connection/epoch guard shared by async compressed protobuf inflation */
        _lmProtoStillCurrent(seq, sock, epoch) {
            if ((this._connectSeq || 0) !== seq || this.socket !== sock || (this._lmProtoEpoch || 0) !== epoch) {
                window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                return false;
            }
            return true;
        },
        /* Account transitions can happen without a replacement game socket.
         * Capture at a request/async boundary, not in the world update loop.
         * Do not compare agarioUID: initial login legitimately fills it in. */
        _lmAccountResponseContext() {
            var owner = this, socket = this.socket, seq = this._connectSeq || 0;
            var resetEpoch = this._lmAccountResponseEpoch || 0;
            var main = window.legendmod, master = window.master, authGen = master && master.authGeneration;
            var attempt = window._lwAuth && window._lwAuth.attemptId;
            return function () {
                return window.legendmod === main && owner.socket === socket && (owner._connectSeq || 0) === seq &&
                    (owner._lmAccountResponseEpoch || 0) === resetEpoch &&
                    window.master === master && (!master || master.authGeneration === authGen) &&
                    (window._lwAuth && window._lwAuth.attemptId) === attempt;
            };
        },
        /* #80 C2: purchase / wallet UI refresh, with account ownership. */
        _lmRefreshPurchaseUi(withSkins, withDeals) {
            var skins = withSkins && window.refreshSkinGrid;
            var deals = withDeals !== false && window.refreshDealsTab;
            if (!skins && !deals) return;
            var current = this._lmAccountResponseContext();
            setTimeout(function () {
                if (!current()) return;
                try { if (skins) skins.call(window); }
                finally { if (deals && current()) deals.call(window); }
            }, 500);
        },
        _lmProtoIapResponse(iap) {
            try {
                if (iap) {
                    console.log("[LM] IAP Response — result: " + iap.result + ", txn: " + iap.transactionId);
                    if (iap.result === 1) {
                        toastr.success(_lmG2Tag('server') + lmT('game2.iapOk') + ' &#x2714;');
                        if (iap.productUpdates && iap.productUpdates.length) this.updateProducts(iap.productUpdates);
                        this._lmRefreshPurchaseUi(true);
                    } else {
                        toastr.error(_lmG2Tag('server') + lmT('game2.iapFailed', [iap.result]));
                    }
                }
            } catch (iapErr) {
                console.warn("[LM] Error parsing IAP response:", iapErr);
            }
        },
        _lmProtoWalletUpdate(wu) {
            try {
                if (wu && wu.productUpdates && wu.productUpdates.length) {
                    console.log("[LM] Wallet update — " + wu.productUpdates.length + " items changed");
                    this.updateProducts(wu.productUpdates);
                    try { this.createSkinsHTML(); } catch (e) { }
                    this._lmRefreshPurchaseUi(true);
                }
            } catch (wuErr) {
                console.warn("[LM] Error parsing wallet updates:", wuErr);
            }
        },
        _lmProtoPurchaseWallet(pwu) {
            try {
                if (pwu) {
                    console.log("[LM] Purchase wallet update — id: " + (pwu.purchaseId || 'unknown'));
                    if (pwu.walletUpdates && pwu.walletUpdates.productUpdates) this.updateProducts(pwu.walletUpdates.productUpdates);
                    this._lmRefreshPurchaseUi(false);
                }
            } catch (pwuErr) {
                console.warn("[LM] Error parsing purchase wallet updates:", pwuErr);
            }
        },
        _lmProtoOfferBundle(ob) {
            try {
                if (ob) {
                    var obResult = ob.result || 0;
                    console.log("[LM] Offer Bundle Response — result: " + obResult);
                    if (obResult === 1) {
                        toastr.success(_lmG2Tag('server') + lmT('game2.bundleOk') + ' &#x2714;');
                        if (ob.productUpdates && ob.productUpdates.length) this.updateProducts(ob.productUpdates);
                        try { this.createSkinsHTML(); } catch (e) { }
                        this._lmRefreshPurchaseUi(true);
                    } else if (obResult === 2) {
                        toastr.error(_lmG2Tag('server') + lmT('game2.bundleInactive'));
                    } else if (obResult === 3) {
                        toastr.error(_lmG2Tag('server') + lmT('game2.bundlePreconditions'));
                    } else {
                        toastr.warning(_lmG2Tag('server') + lmT('game2.bundleCode', [obResult]));
                    }
                } else {
                    console.log("returnMessage = r.get_offerBundleResponseField(); (no data)");
                }
            } catch (obErr) {
                console.warn("[LM] Error parsing offer bundle response:", obErr);
            }
        },
        /** @param {DataView | LmPacketBuffer} message */
        handleSubmessage(message: DataView | LmPacketBuffer) {
            var e = 0;

            try {
                message =
                    this.decompressMessage(/** @type {DataView} */ ((message) as DataView));
            } catch (error) {
                console.warn(
                    "[LM] Rejected invalid compressed packet:",
                    error
                );
                /* not a valid packet (lastValidPacket stays) */
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
            }

            if (!message || message.length < 1) {
                console.warn(
                    "[LM] Rejected empty decompressed packet"
                );
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
            }

            var innerOpcode = message.readUInt8(e++);
            /* AP-23: protocol inventory of the inner opcodes (off: this one check) */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length);
            switch (innerOpcode) {
                case 16:
                    /* Same as uncompressed opcode 16: agar.io sends most cell updates
                     * here, so the dead main client's viewport must be dropped too. */
                    var _lmMbHeldZ = !!(window.mainPlayerDeadMbActive && this._lmKeepMainSuppressed());
                    if (this._lmND) this._lmWuRx();
                    if (_lmMbHeldZ || this._spawnTransitGate) {
                        if (this._lmCellIdentity) this._lmCellIdentityScan(message, e);
                        break;
                    }
                    var _tPkt = performance.now();
                    this.updateCells(message, e);
                    this.countPps();
                    if (window.clientProfiler) window.clientProfiler.recordPacket(performance.now() - _tPkt);
                    /* the main role's world update in the role timing (profiler.js clientProfiler.net) */
                    if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.apply(this, _tPkt);
                    break;
                case 64:
                    /* a cut-short border is dropped whole instead of half-stored */
                    if (message.length < e + 32) break;
                    this._lmOnServerBorder(message.readDoubleLE(e), message.readDoubleLE(e + 8), message.readDoubleLE(e + 16), message.readDoubleLE(e + 24), 'compressed');
                    break;
                default:
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Unknown sub opcode:', message.readUInt8(0));
            }
        },
        /* #80 C4: server disconnect, recorded for master.onDisconnect (unpackageMessage case 20) */
        _lmProtoDisconnect(u) {
            /* Read by master.onDisconnect() to avoid reconnect loops on fatal reasons.
             * Record it first: a missing sub-message must not throw before this. */
            var _lmDcRecord = {
                reason: u && u.reason,
                time: Date.now(),
                ws: LM.ws,
                socket: LM.socket,
                connectSeq: LM._connectSeq
            };
            LM._lmLastDisconnect = _lmDcRecord;
            window._lmLastDisconnect = _lmDcRecord;
            if (!u) {
                console.warn('[LM] Disconnect (type 20) without disconnectField');
                return;
            }
            console.warn('[LM] Server sent disconnect (type 20), reason:', u.reason);
            this.disconnectMessage(u.reason);

            //window.loggedIn = false;
            //window.logout && window.logout();
        },
        /* #80 C4: no proper response, answers a pending leagues request (unpackageMessage case 22) */
        _lmProtoNoProperResponse(npr) {
            /* No proper response: the server could not answer a request (__for
             * = its type). The official client fails a pending leagues request
             * (130) on it ("no_proper_leagues_response"). */
            try {
                var nprFor = npr ? Number(npr.__for) || 0 : 0;
                console.log("[LM] No proper response" + (nprFor ? " for request type " + nprFor : ""));
                /* __for is a reason code, not the request type (it arrives as 1 for a
                 * leagues request). Like the official LeaguesModel, any 22 while a
                 * leagues request is pending answers that request with "no data". */
                var nprLeagueType = window._lmTakePendingLeagueRequest();
                document.dispatchEvent(new CustomEvent('noProperResponse', {
                    detail: { forType: nprFor, leagueRequestType: nprLeagueType }
                }));
            } catch (nprErr) { }
        },
        /* #80 C4: pong of a native ping (unpackageMessage case 31) */
        _lmProtoPong(pong) {
            /* a replay's recorded pong: not a ping of this page, the live value stays */
            if (this === window.legendmod && !(LM.ws && String(LM.ws).indexOf('replay') !== -1)) {
                /* the pong names its ping: the time of that ping, not of the last one sent.
                 * AP-03: a pong without an id counts only with one ping waiting, then it is
                 * approximate (the stats line shows ~); pingAt: when the value was measured */
                var pongNow = performance.now();
                var pongRtt = typeof window.lmNativePongRtt === 'function'
                    ? window.lmNativePongRtt(this, pong, pongNow) : null;
                if (pongRtt !== null) {
                    drawRender.ping = Math.round(pongRtt);
                    drawRender.pingApprox = this._lmPingApprox === true;
                    drawRender.pingAt = pongNow;
                }
            }
        },
        /* #80 C4: live configuration change (unpackageMessage case 33) */
        _lmProtoConfigChange(cc) {
            // Configuration change (live config update from server)
            try {
                if (cc) {
                    console.log("[LM] Configuration Change received");
                    // Reload GameConfiguration if the server pushes a config change
                    if (typeof window.LoadGameConfiguration === 'function') {
                        console.log("[LM] Reloading GameConfiguration due to server config change...");
                        setTimeout(window.LoadGameConfiguration, 1000);
                    }
                }
            } catch (ccErr) {
                console.warn("[LM] Error parsing configuration change:", ccErr);
            }
        },
        /* #80 C4: user settings response (unpackageMessage case 81) */
        _lmProtoUserSettings(u) {
            // Update user settings response
            try {
                if (u && u.updatedUserSettings) {
                    this.updateUserSettings(u.updatedUserSettings);
                }
            } catch (usErr) { console.warn("[LM] Error parsing user settings response:", usErr); }
        },
        /* #80 C4: user stats response (unpackageMessage case 83) */
        _lmProtoUserStats(st) {
            // User stats response
            try {
                if (st && st.userStats) {
                    console.log("[LM] Inspected User Stats for " + st.userId + ":", st.userStats);
                    /* uint64 may decode as a Long object */
                    var stMass = st.userStats.massConsumed;
                    stMass = (stMass && typeof stMass === 'object' && stMass.toNumber) ? stMass.toNumber() : (Number(stMass) || 0);
                    if (typeof window.showUserStatsModal === 'function') {
                        window.showUserStatsModal({
                            level: Number(st.level) || 1,
                            highestMass: Number(st.userStats.highestMass) || 0,
                            mostCellsEaten: Number(st.userStats.mostCellsEaten) || 0,
                            gamesPlayed: Number(st.userStats.gamesPlayed) || 0,
                            /* AP-15: uint32 seconds; massConsumed is uint64, passed as decoded
                             * (Long / string / number) so the modal keeps its exact digits */
                            longestTimeAlive: Number(st.userStats.longestTimeAlive) || 0,
                            massConsumed: st.userStats.massConsumed,
                            allTimeScore: (function (v) { return (v && typeof v === 'object' && v.toNumber) ? v.toNumber() : (v == null ? null : Number(v)); })(st.userStats.allTimeScore)
                        });
                    } else {
                        toastr.info(_lmG2Tag('stats') + lmT('game2.statsLine', [(st.level || 1), stMass.toLocaleString(), (st.userStats.highestMass || 0)]));
                    }
                }
            } catch (stErr) { console.warn("[LM] Error parsing user stats response:", stErr); }
        }
    });
    window._lmCore_packet_dispatcher = true;
})();
