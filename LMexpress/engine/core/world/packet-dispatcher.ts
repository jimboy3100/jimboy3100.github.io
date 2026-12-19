// @ts-check
/* packet-dispatcher.js — Protocol packet parser & dispatcher (_lmHandlePacket, _lmReadElDecay, _lmClearOwned, _lmParseBr178).
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (_lmHandlePacket..updateProducts). The
 * protobuf (102) channel and its responses, handleSubmessage and countPps moved to proto-economy.js,
 * proto-account.js, proto-skins.js and proto-arena.js, loaded just after this file (ARCH-A5).
 * _lmHandlePacket calls one _lmOp<N> method per opcode through the _lmOpsAgar / _lmOpsPrivate tables.
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    var drawRender = window.drawRender;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /* Opcode 203 Section 2 (old 0xCA), a player's own decay stats, read at s into di: the main
         * connection's LM.decayInfo and each multibox unit's _lmElDecay (spect.ts), one decoder for
         * both. 31 bytes, then an optional 4-byte danger tail: without it (31 bytes) or with a cut one
         * (32-34: nothing read, false) the stale danger and interval fields are cleared. */
        _lmReadElDecay(data: DataView, s: number, di: LmElDecayInfo): boolean {
            var tail = data.byteLength - s - 31;
            if (!(s >= 0) || tail < 0) return false;
            if (tail < 4) { delete di.inDangerZone; delete di.dangerPhaseSecs; delete di.decayIntervalSecs; }
            if (tail > 0 && tail < 4) return false;
            di.totalScore = data.getUint16(s, true); s += 2;
            di.threshold = data.getUint16(s, true); s += 2;
            di.multiplier = data.getUint16(s, true); s += 2;
            di.virusCount = data.getUint8(s++); di.virusScore = data.getUint16(s, true); s += 2; di.virusMaxSecs = data.getUint16(s, true); s += 2;
            di.splitCount = data.getUint8(s++); di.splitScore = data.getUint16(s, true); s += 2; di.splitMaxSecs = data.getUint16(s, true); s += 2;
            di.ejectCount = data.getUint8(s++); di.ejectScore = data.getUint16(s, true); s += 2; di.ejectMaxSecs = data.getUint16(s, true); s += 2;
            di.dangerCount = data.getUint8(s++); di.dangerScore = data.getUint16(s, true); s += 2; di.dangerMaxSecs = data.getUint16(s, true); s += 2;
            di.decayCount = data.getUint8(s++); di.decayScore = data.getUint16(s, true); s += 2; di.decayMaxSecs = data.getUint16(s, true); s += 2;
            if (tail >= 4) {
                di.inDangerZone = data.getUint8(s++) === 1;
                di.dangerPhaseSecs = data.getUint16(s, true); s += 2;
                di.decayIntervalSecs = data.getUint8(s++);
            }
            di.active = true;
            return true;
        },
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
            if (window._lmHooks) window._lmHooks.emit('ownCellsCleared', { conn: this });
            if (typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmClearPendingSpawn === 'function') drawRender._lmClearPendingSpawn(1);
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
        /* The zero-terminated UTF-8 string of a packet at s: it ends at a 0 byte, which is skipped, or at
         * the end of the packet (cut: no terminator). s is where the next field starts. */
        _lmPacketStr(data, s) {
            var textDecoder = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder("utf-8"));
            var start = s;
            while (s < data.byteLength && data.getUint8(s) !== 0) s++;
            var slice = new Uint8Array(data.buffer, data.byteOffset + start, s - start);
            var cut = !(s < data.byteLength);
            if (!cut) s++;
            return { str: textDecoder.decode(slice), s: s, cut: cut };
        },
        _lmHandlePacket(data) {
            //this.pingTimer();
            /* Removed: every packet was copied and posted to the worker, which only
             * handles 'CULL' messages and ignored NETWORK_PACKET (1-3 MB/s of garbage). */
            /* Cap one recording at ~1 hour of packets so long sessions cannot exhaust memory. */
            /* every game is recorded; it stops at 100 MB (busy servers send big packets) and when
             * the memory budget is used up (lmRecRoom, _lmRecFull); the connected server, not text
             * still typed into the Join box, says what is recorded */
            if (window._lmRecLive && lmRecRoom(window.catholicCalculator, window._lmRecSlotBytes, window._lmRecFull) && window.RecordedProtocol[String(window.temporaryRecordedProtocol)]) {
                var _lmRecArr = window.RecordedProtocol[String(window.temporaryRecordedProtocol)];
                _lmRecArr[window.catholicCalculator] = data
                /* its time for Replay Studio (accurate playback speed and seeking) */
                if (_lmRecArr._lm) _lmRecArr._lm.t[window.catholicCalculator] = Date.now() - _lmRecArr._lm.t0;
                var _lmRecPb = lmRecPacketBytes(data);
                window._lmRecSlotBytes = (window._lmRecSlotBytes || 0) + _lmRecPb
                /* the recording's size (lmRecArrBytes) kept up as it grows: the budget check at the
                 * next game's first packet walked this whole recording (up to 90000 packets) once */
                if (window.catholicCalculator === 0) { _lmRecArr._lmBytes = 0; _lmRecArr._lmBytesN = 0; }
                if (_lmRecArr._lmBytesN === window.catholicCalculator) { _lmRecArr._lmBytes = Number(_lmRecArr._lmBytes) + (_lmRecPb + LM_REC_PKT_OVERHEAD); _lmRecArr._lmBytesN++; } /* _lmBytes is set with _lmBytesN; Number: the sum += made */

                //window.RecordedProtocolArenas[legendmod.ws][]
                //window.RecordedProtocolArenas[window.specificRecordedProtocol[legendmod.ws]] = window.RecordedProtocol[window.catholicCalculator] 
                window.catholicCalculator++
                /* past the 10 packets a replay needs to be listed: this recording is a game now,
                 * so only it stays in memory (the playing and the saving one stay too) */
                if (window.catholicCalculator === 11) {
                    var _rcFz1 = window.clientProfiler && window.clientProfiler.freeze, _rcTok1 = 0;
                    try { if (_rcFz1 && (_rcFz1.diagnosticOnly || _rcFz1.on) && _rcFz1.enterScope) _rcTok1 = _rcFz1.enterScope(62, 0); } catch (eScopeRc1) { }
                    try { window._lmRecKeepLatest(); } finally { try { if (_rcFz1 && _rcFz1.leaveScope) _rcFz1.leaveScope(_rcTok1); } catch (eScopeRc1End) { } }
                }
                /* all kept recordings within the memory budget, checked once per MiB from the 11th packet
                 * on (right after the keep-latest): before it this connection is no game yet (a failed
                 * connect or reconnect), and a check then freed the last game that had reached the budget */
                if (window.catholicCalculator > 10 && !(window._lmRecSlotBytes < window._lmRecChkAt)) {
                    window._lmRecChkAt = window._lmRecSlotBytes + 1048576;
                    var _rcFz2 = window.clientProfiler && window.clientProfiler.freeze, _rcTok2 = 0;
                    try { if (_rcFz2 && (_rcFz2.diagnosticOnly || _rcFz2.on) && _rcFz2.enterScope) _rcTok2 = _rcFz2.enterScope(62, 0); } catch (eScopeRc2) { }
                    try { window._lmRecBudgetCheck(); } finally { try { if (_rcFz2 && _rcFz2.leaveScope) _rcFz2.leaveScope(_rcTok2); } catch (eScopeRc2End) { } }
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
            if (!data || data.byteLength < 1) {
                if (this._lmIgnorePkt) this._lmIgnorePkt();
                return;
            }
            var opcode = data.getUint8(0);
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.add(this, 'raw', opcode, data.byteLength); } catch (eA) { } }
            /* 54 is read as 53 (the leaderboard); then the method of the opcode (_lmOps* tables), any other: _lmOpDefault */
            if (opcode === 54) opcode = 53;
            var op = this._lmOpsAgar[opcode] || this._lmOpsPrivate[opcode];
            var _pktFz = window.clientProfiler && window.clientProfiler.freeze;
            var _pktScId = op === '_lmOp53' || op === '_lmOp49' || op === '_lmOp69' || op === '_lmOp50' ? 58 :
                (op === '_lmOp16' || op === '_lmOp255' || op === '_lmOp102' ? -1 : 59);
            var _pktTok = 0;
            if (_pktScId >= 0) {
                try { if (_pktFz && (_pktFz.diagnosticOnly || _pktFz.on) && _pktFz.enterScope) _pktTok = _pktFz.enterScope(_pktScId, 0); } catch (eScP) { }
            }
            try {
                if (op) this[op](data);
                else this._lmOpDefault(data);
            } finally {
                if (_pktTok) { try { if (_pktFz && _pktFz.leaveScope) _pktFz.leaveScope(_pktTok); } catch (eScPEnd) { } }
            }
        },
        /* opcode -> its _lmOp<N> method. Two families with disjoint keys: agar.io and the Ogar servers,
         * and the private servers (Imsolo, Agar2, Garix, the 2020 private ones) and Expanding Land. Each
         * method checks the server type itself where an opcode means different things. */
        _lmOpsAgar: Object.freeze({
            5: '_lmOp5', 17: '_lmOp17', 18: '_lmOp18', 20: '_lmOp20', 32: '_lmOp32', 50: '_lmOp50', 53: '_lmOp53', 69: '_lmOp69',
            85: '_lmOp85', 87: '_lmOp87', 101: '_lmOp101', 102: '_lmOp102', 103: '_lmOp103', 104: '_lmOp104', 112: '_lmOp112', 114: '_lmOp114',
            118: '_lmOp118', 128: '_lmOp128', 131: '_lmOp131', 160: '_lmOp160', 176: '_lmOp176', 177: '_lmOp177', 178: '_lmOp178', 179: '_lmOp179',
            180: '_lmOp180', 226: '_lmOp226', 241: '_lmOp241', 242: '_lmOp242', 255: '_lmOp255'
        }),
        _lmOpsPrivate: Object.freeze({
            16: '_lmOp16', 21: '_lmOp21', 49: '_lmOp49', 64: '_lmOp64', 99: '_lmOp99', 161: '_lmOp161', 172: '_lmOp172', 200: '_lmOp200',
            201: '_lmOp201', 203: '_lmOp203', 220: '_lmOp220', 222: '_lmOp222', 249: '_lmOp249', 250: '_lmOp250', 251: '_lmOp251', 252: '_lmOp252',
            253: '_lmOp253', 254: '_lmOp254'
        }),
        //Yahnych
        _lmOp5(data) {
            var s = 1, _lmStrCut = false;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; if (t.cut) _lmStrCut = true; return t.str; };
            var i: number;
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
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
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
                        if (_lbNickCounts[_fbDone.nick] === 1 && /^\d{1,32}$/.test(String(_fbDone.fbId || ''))) {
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
        },
        _lmOp17(data) {
            var s = 1;
            var _lmCam17 = lmOpcodeReaders.camera17(data, s);
            if (!_lmCam17) {
                console.warn('[Protocol] Ignoring truncated opcode 17 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            var x = _lmCam17.x, y = _lmCam17.y, _camScale = _lmCam17.scale;
            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(_camScale) || _camScale <= 0 || _camScale > 25) {
                console.warn('[Protocol] Ignoring invalid opcode 17 camera values:', x, y, _camScale);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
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
            if (!_lmMbCam) {
                this.viewY = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(y) : y;
            }
            this.viewYTrue = window.legendmod.vector[window.legendmod.vnr][1] ? this.translateY(y) : y;
            this.scale = _camScale;
        },
        _lmOp18(data) {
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
            var clearSock = this.socket, clearSeq = this._connectSeq;
            /* #266 FX-WORLD-06: the flush itself keeps them (resync); #146 Tab 01 re-audit: no identity clear
             * after a reentrant flush */
            if (this.flushCellsData(_lmEl18, _lmEl18) === false || this.socket !== clearSock || this._connectSeq !== clearSeq) return;
            /* the server forgets what it sent us too: every cell is added again */
            if (this._lmCellIdentity) this._lmCellIdentity.clear();
        },
        _lmOp20() {
            this._lmClearOwned();
        },
        _lmOp32(data) {
            var s = 1;
            var _lmOwn32 = lmOpcodeReaders.ownCell32(data, s);
            if (_lmOwn32 === null) {
                console.warn('[Protocol] Ignoring truncated opcode 32 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            /* #232 ARCH-03 D5: a respawn within Expanding Land's 650 ms deferred death finalises
             * that death first, for the life it ended (own-cell-lifecycle.ts _lmElDeathFlush) */
            if (!this.play && this._lmElDeathLife != null) {
                var _lmFlushSock = this.socket, _lmFlushSeq = this._connectSeq;
                this._lmElDeathFlush();
                if (this.socket !== _lmFlushSock || this._connectSeq !== _lmFlushSeq) return;
            }
            /* Grey-cell fix: when spawn confirmation arrives, flush
             * ALL remaining stale cells and open the gate so the
             * next opcode-16 (force_full_diff from server) populates
             * a clean world with proper color/skin/name ADDs. */
            if (this._spawnTransitGate) {
                /* #266 FX-WORLD-07: the world reset (world-session.ts, scope 'spawn-gate'): the multibox and spectator
                 * sockets' cells, pellets, viruses and fades stay, this socket's go, with the jelly grid, the liquid
                 * and the GPU list (the inline copy here left those) */
                this._lmWorldReset('spawn-gate', 'spawn gate ends');
                if (this._cellsDirty !== undefined) this._cellsDirty = true;
                this._spawnTransitGate = false;
                if (this._spawnGateTimer) {
                    clearTimeout(this._spawnGateTimer);
                    this._spawnGateTimer = null;
                }
            }
            /* the id the server gave the cell (cell.id, world-cell-updates.js) */
            var _lmOwnId = /** @type {CellId} */ ((_lmOwn32) as CellId), _lmOwnC = this.indexedCells[_lmOwnId];
            /* listed once: removeCell takes one copy out, a second one stayed as a stale own id */
            if (this.playerCellIDs.indexOf(_lmOwnId) === -1) this.playerCellIDs.push(_lmOwnId);
            if (this._playerCellIDSet) this._playerCellIDSet.add(_lmOwnId);
            if (!this.play) this.playerColor = null;
            /* the cell's record came before its id: ownership was only decided when the
             * cell was created, so it stayed a stranger's cell for its whole life */
            if (_lmOwnC && !_lmOwnC.removed && !_lmOwnC.isFood && !_lmOwnC.isVirus && !_lmOwnC.isEjected && !((_lmOwnC.spectator || 0) > 0)) {
                this._lmOwnCellAdopt(_lmOwnC, _lmOwnC.color, _lmOwnC._lmRawColor || null);
            }
            /* Spawned (the acknowledgement: a pending 1.8 s spawn retry of sendNick is cancelled, so dying
             * before it fires sends no unrequested respawn): P1's life starts (own-cell-lifecycle.ts) */
            if (!this.play) this._lmLifeStart(true);
        },
        _lmOp50(data) {
            var s = 1;
            /* AP-16: the whole packet is checked before the previous pie is replaced: too
             * short for the count or for count records keeps the old one. */
            if (data.byteLength < s + 4) { if (this === window.legendmod) window._lmLive?.competitionPie?.(this, [], null); return; } /* too short for the team count */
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
                !(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1);
            if (a === 0) _pieStride = _pieLeft === 0 ? 4 : 0;
            else if (_pieLeft === a * 7) _pieStride = 7;
            else if (!_pieOfficial && _pieLeft === a * 4) _pieStride = 4;
            if (!_pieStride) {
                if (this === window.legendmod) window._lmLive?.competitionPie?.(this, [], null);
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                return;
            }
            var _pieNew = [];
            var _pieValid = true;
            /** @type {string[] | null} */
            var _pieRgb: string[] | null = _pieStride === 7 ? [] : null;
            for (var n = 0; n < a; n++) {
                var _pieV = data.getFloat32(s, true);
                /* a bad share counts as 0, so the following slices keep their place and colour */
                if (!isFinite(_pieV) || _pieV < 0 || _pieV > 1) _pieValid = false;
                _pieNew.push(isFinite(_pieV) && _pieV > 0 ? _pieV : 0);
                if (_pieRgb) _pieRgb.push('rgb(' + data.getUint8(s + 4) + ',' + data.getUint8(s + 5) + ',' + data.getUint8(s + 6) + ')');
                s += _pieStride;
            }
            this.pieChart = _pieNew;
            /* the colours belong to this pie only (_lmPieRgbOf): a pie put back by Replay
             * Studio (a copy) draws with the legacy colours */
            this.pieChartRgb = _pieRgb;
            this._lmPieRgbOf = _pieNew;
            if (_pieOfficial && this === window.legendmod) window._lmLive?.competitionPie?.(this, _pieNew, _pieValid ? _pieRgb : null);
            drawRender.drawPieChart();
            if (_lmElTeamsActive(this)) _lmElTeamsBoard(this);
        },
        /* the leaderboard (54, its older form, is read as 53 by _lmHandlePacket: the unreachable case 54 went) */
        _lmOp53(data) {
            var s = 1;
            var i: number;
            var textDecoder = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder("utf-8"));
            window.lmCounters && window.lmCounters.inc('leaderboardUpdates');
            window.testobjectsOpcode53 = data;
            /* The whole board is read first (protocols/opcode-readers.js) and replaces the old
             * one only when it is complete: every name ends with its 0 (agar.io, Delta
             * writeZTStringZero), so a name that runs to the end of the packet without it, or an
             * id flag without its 4 bytes, keeps the previous board instead of an empty or half one. */
            var _lbRead = lmOpcodeReaders.board53(data, s, data.getUint8(0) === 54, function (b: Uint8Array) { return textDecoder.decode(b); });
            /* the raw 54 header (-1: a 53), meaning not known (friends? position?): counted by the protocol inventory */
            var _lb54H = _lbRead.header54;
            if (_lb54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.lb54(this, _lb54H); } catch (eA) { } }
            if (_lbRead.cut) {
                console.warn('[Protocol] Ignoring truncated leaderboard packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                lmGhostRowsBoardCut(this);
                return;
            }
            this.leaderboard = [];
            this.friends = this.fbOnline.length;
            this.playerPosition = 0;
            /* the friends before the flag-16 rows, for the inventory's research */
            var _lbFb0 = this.friends;
            for (let position = 1; position <= _lbRead.rows.length; position++) {
                const _lbIn = _lbRead.rows[position - 1];
                var flags = _lbIn.flags;
                let nick = _lbIn.nick;
                /* the id as sent (flag 4: wireId, hasWireId), kept beside id, which the own row
                 * replaces with 'isPlayer': 0 is an id when sent; no flag 4, no wire id */
                /** @type {number | 'isPlayer'} */
                let id: number | 'isPlayer' = _lbIn.wireId;
                let isFriend = false;
                /* the friend's fbId (LmFbFriend: the server's value) or false */
                /** @type {unknown} */
                let isFBFriend: unknown = false;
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
                friend != undefined ? isFBFriend = friend['fbId'] : isFBFriend = false;
                this.leaderboard.push({
                    nick: nick,
                    id: id,
                    wireId: _lbIn.wireId,
                    hasWireId: _lbIn.hasWireId,
                    isFriend: isFriend,
                    isFBFriend: isFBFriend
                });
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
                        } else if (_row.isFBFriend && /^\d{1,32}$/.test(String(_row.isFBFriend))) {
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
            if (_lb54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit && window.lmProtocolAudit.lb54Board) { try { window.lmProtocolAudit.lb54Board(this, _lb54H, this.leaderboard.length, this.playerPosition, this.friends - _lbFb0); } catch (eA) { } }
            /* when the whole list last arrived: the server list counts players from it */
            this._lmLbAt = Date.now();
            /* and on which connection: a whole board with nobody in it is a count of 0 for
             * Full Map (_lmFullMapCrowdCheck), an empty list before any board is no count */
            this._lmLbSeq = this._connectSeq || 0;
            /* the ghost list's rows (lmGhostRowLevel) */
            lmGhostRowsBoard(this);
            /* live daily trophies (#140, challenges/core/live-game.js): the own row of this committed
             * board (flag 8), main connection only; one check while no day is tracked */
            if (window._lmLive && this === window.legendmod) window._lmLive.board(this);
            this.handleLeaderboard();
        },
        //leaderboard for specific private servers
        _lmOp49(data) {
            var s = 1, _lmStrCut = false;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; if (t.cut) _lmStrCut = true; return t.str; };
            var i: number;
            var textDecoder = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder("utf-8"));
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
                if (!_lbGEnd || _lmStrCut) { this.leaderboard = _lb49Prev || []; lmGhostRowsBoardCut(this); return; }
                this.leaderboard = _lbGRows;
                this.playerPosition = _lbGPos;
                /* Ghost cells section (u16 count) is read past but not shown yet. */
                lmGhostRowsBoard(this);
                this.handleLeaderboard();
                return;
            }
            /* A board cut short (count, a row or a name terminator missing) or with more
             * than 200 rows keeps the previous one: the rows are read into a list first,
             * and the board, its bot skins and the leaderboard update come only when the
             * whole list was there (the board was emptied above). */
            this.leaderboard = _lb49Prev || [];
            /* the names decoded once, as UTF-8 (TextDecoder) */
            var _lb49Rows = lmOpcodeReaders.board49(data, s, 200, function (b: Uint8Array) { return textDecoder.decode(b); });
            if (!_lb49Rows) { lmGhostRowsBoardCut(this); return; }
            this.leaderboard = [];
            /* LB-R15: our 1-based row on this board (0 = not on it), as the 53/54 and
             * garix paths do; set only for a whole board, so a cut one keeps the old one */
            this.playerPosition = 0;
            {
                for (i = 0; i < _lb49Rows.length; ++i) {
                    /** @type {boolean | 'isPlayer'} */
                    var isMe: boolean | 'isPlayer' = _lb49Rows[i].isMe;
                    if (isMe) {
                        isMe = 'isPlayer';
                        this.playerPosition = i + 1;
                    }
                    var nick = _lb49Rows[i].nick;
                    /** @type {string | null} */
                    var temp: string | null = null;

                    if (nick.charAt(0) === '{' && nick.includes('}')) {
                        var _skinEnd = nick.indexOf('}');
                        var _candSkin = nick.slice(1, _skinEnd);
                        if (/^[A-Za-z0-9_-]{1,64}$/.test(_candSkin)) temp = _candSkin;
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
            /* live daily trophies (contract 1.10.0, #223, challenges/core/live-game.js): the own row of the
             * official Expanding Land board, main connection only, as opcode 53 does for Agar.io; read only */
            if (window._lmLive && this === window.legendmod && this.isLegendWorld === true) window._lmLive.board(this);
            this.handleLeaderboard();
        },
        _lmOp69(data) {
            var s = 1;
            /* u16 count, 13-byte records (protocols/opcode-readers.js) */
            var _lmGh69 = lmOpcodeReaders.ghosts69(data, s);
            if (!_lmGh69) {
                console.warn('[Protocol] Ignoring truncated opcode 69 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            var u = _lmGh69.count;
            if (!_lmGh69.ghosts) {
                console.warn(
                    '[Protocol] Ignoring truncated opcode 69 packet:',
                    data.byteLength,
                    'expected at least',
                    3 + u * 13,
                    'for',
                    u,
                    'records'
                );
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }

            window.testobjectsOpcode65 = data;
            this.ghostCells = [];

            var mmax = 0; //Sonia3
            var rawFirstX = null, rawFirstY = null; // raw coords for bgpi (no rotation applied)

            for (var n = 0; n < u; n++) {
                var _lmGhIn = _lmGh69.ghosts[n], d = _lmGhIn.x, f = _lmGhIn.y, m = _lmGhIn.mass, g = _lmGhIn.size;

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
                 * the record's rank and its decoded ghost */
                if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.ghostByte(this, _lmGhIn.tail, n, this.ghostCells[n]); } catch (eA) { } }

                if (m > mmax) { //Sonia3
                    mmax = m; //Sonia3
                } //Sonia3
            }

            /* Use RAW (untranslated) coordinates for bgpi calculation.
             * Previously this used ghostCells[0].x/y which were already
             * rotation-translated, creating a feedback loop that caused
             * bgpi to oscillate → rotation to flip → map to shake. */
            if (rawFirstX !== null && rawFirstY !== null) {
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
        },
        _lmOp85(data) {
            window.testobjectsOpcode85 = data;
            /* a recorded request played back in a replay asks nobody: the v2 window opened over the
             * replay (its token went to no server) and the bots path connected to the replay URL */
            if (typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1) return;
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Captcha requested');
            //if (window.master && window.master.recaptchaRequested) {
            if (window.smartbotslimited && legendmod5.autoResp) { //
                if (legendmod.ws) core.connect(legendmod.ws); /* the open connection: its address is set */
                /* the respawn is this new connection's: a later connect() within the 2 s (a server picked,
                 * a reconnect, another captcha's own connect) owns the connection and presses no Play here */
                var _lmBotsSeq = legendmod._connectSeq || 0;
                setTimeout(function () {
                    if ((legendmod._connectSeq || 0) !== _lmBotsSeq) return;
                    application.autoResp();
                }, 2000);
            } else {
                /* a Quick Respawn waiting for this connection's spawn is the captcha's now
                 * (auth-pending): the token (sendRecaptcha) or a captcha that cannot load
                 * answers it */
                var _lmV2Self = this, _lmV2Seq = this._connectSeq || 0, _lmV2Sock = this.socket;
                var _lmV2NextId = (this._lmV2CaptchaId || 0) + 1;
                this._lmV2CaptchaId = _lmV2NextId;
                var _lmV2Req = { id: _lmV2NextId, seq: _lmV2Seq, sock: _lmV2Sock, settled: false };
                this._lmV2CaptchaReq = _lmV2Req;
                var _lmQ85: LmHookMap['captchaPending'] = { conn: this, done: null };
                if (this === window.legendmod && window._lmHooks) window._lmHooks.emit('captchaPending', _lmQ85);
                var _lmAuth85 = _lmQ85.done;
                if (_lmAuth85) {
                    var _lmAuth85Req = _lmAuth85;
                    var _lmAuth85Done = function (ok: boolean) {
                        if (_lmV2Self._lmCaptchaDone === _lmAuth85Done) _lmV2Self._lmCaptchaDone = null;
                        if (_lmV2Self._lmV2CaptchaReq !== _lmV2Req || (_lmV2Self._connectSeq || 0) !== _lmV2Seq || _lmV2Self.socket !== _lmV2Sock) return;
                        _lmAuth85Req(ok);
                    };
                    _lmAuth85 = _lmAuth85Done;
                }
                this._lmCaptchaDone = _lmAuth85;
                if (window.captchawidget != null && typeof grecaptcha !== 'undefined' && grecaptcha && typeof grecaptcha.reset === 'function') {
                    grecaptcha.reset(window.captchawidget);
                    //window.captchawidget=null;
                }
                window.agarCaptcha.requestCaptcha(
                    function () {
                        if (_lmV2Req.settled) return;
                        _lmV2Req.settled = true;
                        if (_lmAuth85 && _lmV2Self._lmV2CaptchaReq === _lmV2Req && (_lmV2Self._connectSeq || 0) === _lmV2Seq && _lmV2Self.socket === _lmV2Sock) _lmAuth85(false);
                    },
                    function (tok: string) {
                        if (_lmV2Req.settled || _lmV2Self._lmV2CaptchaReq !== _lmV2Req ||
                            (_lmV2Self._connectSeq || 0) !== _lmV2Seq || _lmV2Self.socket !== _lmV2Sock) {
                            _lmV2Req.settled = true;
                            window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                            return;
                        }
                        _lmV2Self.sendRecaptcha(tok);
                    },
                    function () {
                        return _lmV2Self._lmV2CaptchaReq === _lmV2Req && (_lmV2Self._connectSeq || 0) === _lmV2Seq && _lmV2Self.socket === _lmV2Sock;
                    }
                );
                //window.master.recaptchaRequested();
            }
            //}
        },
        _lmOp87(data) {
            //(function anonymous(t) {
            console.log('case 87');
            window.testobjectsOpcode87 = data;
            /* played back in a replay: no v3 check (as opcode 85) */
            if (typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1) return;
            var _lmCaptchaSelf = this;
            /* the token answers this connection's request: one that comes back after a server
             * change or reconnect is dropped (the new socket has its own client key), as the
             * 102 inflation drops its stale reply */
            var _lmCaptchaSeq = this._connectSeq || 0, _lmCaptchaSock = this.socket;
            /* #136 DEP-01/DEP-02 (as the v2 challenge's _lmV2CaptchaReq, #146 LM-B51): this socket's v3
             * challenge is open until its token or failure settles it; while open, the 1800 ms retry of an
             * ordinary Play (ws-spawn.js) sends no second spawn under it (reCAPTCHA still loading: a second
             * spawn, a second challenge, two tokens or two failure toasts) */
            var _lmV3Req = { seq: _lmCaptchaSeq, sock: _lmCaptchaSock, settled: false };
            this._lmV3CaptchaReq = _lmV3Req;
            /* a pending Quick Respawn of this connection waits for the token (auth-pending) */
            var _lmQ87: LmHookMap['captchaPending'] = { conn: this, done: null };
            if (this === window.legendmod && window._lmHooks) window._lmHooks.emit('captchaPending', _lmQ87);
            var _lmAuth87 = _lmQ87.done;
            /* until it is answered it holds the request, as the 85 captcha does: the 1800 ms
             * fallback sends no second spawn under it */
            if (_lmAuth87) {
                var _lmAuth87Req = _lmAuth87;
                var _lmAuth87Done = function (ok: boolean) {
                    if (_lmCaptchaSelf._lmCaptchaDone === _lmAuth87Done) _lmCaptchaSelf._lmCaptchaDone = null;
                    if (_lmCaptchaSelf._lmV3CaptchaReq !== _lmV3Req || (_lmCaptchaSelf._connectSeq || 0) !== _lmCaptchaSeq || _lmCaptchaSelf.socket !== _lmCaptchaSock) return;
                    _lmAuth87Req(ok);
                };
                _lmAuth87 = _lmAuth87Done;
                this._lmCaptchaDone = _lmAuth87Done;
            }
            /* #136 DEP-01: the request belongs to this connection's socket and session: one of a socket
             * replaced meanwhile is skipped in the one v3 queue, not run (its token went nowhere and held
             * the widget; a Quick Respawn of it is cancelled by its own generation check); its class there
             * is the player you control (0) or, while a multibox unit has the controls, a playing one (1) */
            var _lmOwn87: LmCaptchaOwner = {
                alive: function () { return _lmCaptchaSelf._lmV3CaptchaReq === _lmV3Req && (_lmCaptchaSelf._connectSeq || 0) === _lmCaptchaSeq && _lmCaptchaSelf.socket === _lmCaptchaSock; },
                prio: function () { return +(window.multiboxPlayerEnabled || 0) ? 1 : 0; }
            };
            _lmOwn87.failed = function () { _lmV3Req.settled = true; if (_lmAuth87) _lmAuth87(false); };
            window.agarCaptcha.requestCaptchaV3("play", /** @param {string} a the token */ function (a: string) {
                if (_lmV3Req.settled || _lmCaptchaSelf._lmV3CaptchaReq !== _lmV3Req || (_lmCaptchaSelf._connectSeq || 0) !== _lmCaptchaSeq || _lmCaptchaSelf.socket !== _lmCaptchaSock) {
                    _lmV3Req.settled = true;
                    window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                    return;
                }
                _lmV3Req.settled = true;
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
            }, 0, false, _lmOwn87);
            //})(window,this)		

            //for(var a='bWaNbAGAR"APTCHAaNbREQUESTy	.6aSHBbPLAYaBLbFUNCTIONaHbAaIb[VARa@bBa^bTaNbCREATE6IEWaHRKbAaNbLENGTHaI[bBaNbSET5INTaXHPLXXI[bFORaHv	SbCa^P[bCa]z	H[bCaKKI}	KQKbCaLbAaNu 6bR"ODE TaHbCaI~ 	lz	WKQLPI[bTu	8ND-ESSAGEaHbBaIb^aI[*',b=93,c,d=1,e,f=-1,g,h={'	':0},i=[],j=String.fromCharCode;b;)h[j(b+(7<b)+(59<b)+31)]=b--;for(;-1<(e=h[a[b++]]);)if(83<e){if(92<e)for(;e+=g=h[a[b++]],92<g;);for(g=f-94*h[a[b++]]-h[a[b++]];81<e--;)i[++f]=i[g++]}else 63<e&&(c=(e<(d=66)?e-64:70>e?e+126:72<e?(d=0,e-73):e+950)<<6,e=h[a[b++]]),i[++f]=j(d?c|e:94*(c|e)+h[a[b++]]);new Function('w','t',i.join(''))(window,this)
        },
        // ===== Imsolo/Agar2 Multi-Protocol Opcodes (2026) =====
        // 0x15 — Death Notification (Imsolo/Agar2 only, protocol ≤10)
        _lmOp21() {
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                this.play = false;
                /* #266 FX-BOOT-10: this death (no onPlayerDeath here) ends P1's life and its clock too */
                if (this === window.legendmod && typeof application._lmP1LifeTo === 'function') application._lmP1LifeTo('dead', 'death');
                this.playerCellIDs = [];
                if (this._playerCellIDSet) this._playerCellIDSet.clear();
                if (!window._lmReplayQuiet) {
                    /* RA-10-03: normal playback is not quiet, but its recorded death does
                     * not own the live bots' life or socket. Keep replay presentation unchanged. */
                    if (!(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1)) {
                        window.userBots.isAlive = false;
                        if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, 0]).buffer);
                    }
                    /* not while a player of ours still lives (the living multibox unit you
                     * control, or one playing on in the background): lmMbDeathMenuDue */
                    if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) application.showMenu();
                }
                console.log('%c[MultiProto]%c Death notification received', 'color:#f3a', 'color:inherit');
            }
        },
        // 0xC8 — MapEvent (Expanding Land) or ShopResponse (Agar2/Imsolo)
        _lmOp200(data) {
            var s = 1;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; return t.str; };
            /* Only Expanding Land sends MapEvent; Imsolo uses 0xC8 for ShopResponse
             * like Agar2, and other private servers must not deform the map. */
            if (!(this.serverType === 'agar2' || this.serverType === 'imsolo') &&
                !(LM.isLegendWorld || this.isLegendWorld || this.serverType === 'expandingland')) {
                return;
            }
            if (this.serverType === 'agar2' || this.serverType === 'imsolo') {
                /*
                 * Agar2 ShopResponse fixed prefix:
                 * action(1) + success(1) + coins(4) + remaining(4)
                 * = 10 payload bytes, or 11 including opcode.
                 */
                if (data.byteLength < 11) {
                    console.warn('[Protocol] Ignoring truncated Agar2 opcode 200 packet:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
                }

                // Parse shop response but don't act on it (no shop UI yet)
                var shopAction = data.getUint8(s++);
                var shopSuccess = data.getUint8(s++);
                var shopCoins = data.getInt32(s, true);
                s += 4;
                data.getInt32(s, true); /* remaining (not shown) */
                s += 4;
                encode(); /* the message (not shown) */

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
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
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
                /* both sizes are a map's (LegendWorld: 7071 and up): a NaN, infinite or not positive
                 * one is a broken packet and changes nothing (a negative target size made the
                 * minimap zone ring's arc throw every frame, which skipped the rest of the minimap) */
                if (!(Number.isFinite(meCurrentSize) && meCurrentSize > 0 && Number.isFinite(meTargetSize) && meTargetSize > 0)) {
                    console.warn('[Protocol] Ignoring an Expanding Land opcode 200 packet with an invalid map size:', meCurrentSize, meTargetSize);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
                }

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
        },
        // 0xC9 — AuthSuccess (Agar2) / Pong (Garix)
        _lmOp201() {
            if (this.serverType === 'agar2') {
                this.imsoloAuthSuccess = true;
                console.log('%c[MultiProto]%c Auth success', 'color:#3f3', 'color:inherit');
            } else if (this.serverType === 'garix') {
                // Garix pong: [0xC9][echo LE32]
                // (its echo could give the RTT if needed)
            }
        },
        // 0xCB — Expanding Land Unified Stats (shared + per-player decay)
        _lmOp203(data) {
            var s = 1;
            if (!(LM.isLegendWorld || this.isLegendWorld || this.serverType === 'expandingland')) {
                return;
            }
            try {
                if (data.byteLength < 5) {
                    console.warn('[Protocol] Ignoring truncated opcode 203 packet:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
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
                /* the alive total (u16), skipped: the team box's player count is application's
                 * (_lmTop5Write, app-hud.js) */
                if (s + 2 <= data.byteLength) s += 2;

                /* Section 2: Per-player decay info (old 0xCA) */
                var _decayRem = data.byteLength - s;
                if (_decayRem >= 31) {
                    /* a cut 4-byte danger tail (32-34 bytes): the decoder rejects it, clears the stale fields */
                    if (_decayRem > 31 && _decayRem < 35) console.warn('[EL Stats] Ignoring truncated opcode 203 danger tail:', _decayRem);
                    LM._lmReadElDecay(data, s, LM.decayInfo);
                }
            } catch (e203) {
                console.error('[EL Stats] opcode 203 parse error:', e203);
            }
        },
        // ===== Garix Protocol Opcodes (2026) =====
        // 0xA1 — DualInfo (Garix)
        _lmOp161(data) {
            var s = 1;
            if (this.serverType === 'garix') {
                if (data.byteLength < 2) {
                    console.warn('[Protocol] Ignoring truncated Garix opcode 161 packet:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
                }

                /* Delta GarixProtocol case 161: [count u8] then count x u32 tab id.
                 * Validate the complete payload before mutating tab state. */
                var gTabCount = data.getUint8(s++);
                if (data.byteLength < 2 + gTabCount * 4) {
                    console.warn('[Protocol] Ignoring truncated Garix opcode 161 packet:', data.byteLength, 'tabs=' + gTabCount);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
                }
                var _gxSock = this.socket, _gxSeq = this._connectSeq || 0, _gxWorld = this.indexedCells;
                this.garixTabID1 = gTabCount >= 1 ? data.getUint32(s, true) : 0;
                this.garixTabID2 = gTabCount >= 2 ? data.getUint32(s + 4, true) : 0;
                console.log('%c[Garix]%c DualInfo: tabs=' + gTabCount + ' tabID1=' + this.garixTabID1 + ' tabID2=' + this.garixTabID2, 'color:#f8a', 'color:inherit');
                // Reconcile any existing Garix cells whose accountID arrived before DualInfo
                if (this.cells && typeof this._lmGarixOwnAdopt === 'function') {
                    for (var gci = 0; gci < this.cells.length; gci++) {
                        var gc = this.cells[gci];
                        if (gc && !gc.removed && !gc.isPlayerCell && !gc.isFood && !gc.isVirus && gc._garixAccountID &&
                            (gc._garixAccountID === this.garixTabID1 || gc._garixAccountID === this.garixTabID2)) {
                            this._lmGarixOwnAdopt(gc, gc.color || null);
                            if (!this._lmWuSame(_gxSock, _gxSeq, _gxWorld)) return;
                        }
                    }
                }
                // Garix ping keepalive is started in onOpen (server disconnects after 8s without opcode 200)
                if (this._lmWuSame(_gxSock, _gxSeq, _gxWorld) && !this.garixPingInterval) this._startGarixPing();
            } else {
                /* agar.io: friend gone, hide the Facebook friend arrow (was a
                 * second, unreachable case 161 label). */
                window.testobjectsOpcode161 = data;
                if (this.arrowFB && this.arrowFB[0]) this.arrowFB[0].visible = false;
            }
        },
        // 0xAC — Handshake Seed (Garix)
        _lmOp172(data) {
            var s = 1;
            if (this.serverType === 'garix') {
                if (data.byteLength < 5) {
                    console.warn('[Protocol] Ignoring truncated Garix opcode 172 packet:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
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
        },
        // 0xDC — Handshake OK (Garix)
        _lmOp220() {
            if (this.serverType === 'garix') {
                console.log('%c[Garix]%c Handshake confirmed! Sending auth...', 'color:#3f3', 'color:inherit');
                // Step 5: Send opcode 221 (auth — empty for guest)
                var authView = this.createView(1);
                authView.setUint8(0, 221); // 0xDD — just opcode, no payload = guest
                this.sendBuffer(authView);
                this.garixHandshakeDone = true;
                if (window._lmHooks) window._lmHooks.emit('connectionKeyed', { conn: this });
            }
        },
        // 0xDE — Auth Result (Garix)
        _lmOp222(data) {
            var s = 1;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; return t.str; };
            if (this.serverType === 'garix') {
                if (data.byteLength < 2) {
                    console.warn('[Protocol] Ignoring truncated Garix opcode 222 packet:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
                }

                var authSuccess = data.getUint8(s++);
                var authReason = encode(); // UTF-8, zero-terminated
                console.log('%c[Garix]%c Auth result: ' + (authSuccess ? 'SUCCESS' : 'FAIL') + (authReason ? ' reason=' + authReason : ''), authSuccess ? 'color:#3f3' : 'color:#f33', 'color:inherit');
            }
        },
        // 0xF9 — BattleBorder Update (Imsolo/Agar2/private)
        _lmOp249(data) {
            var s = 1;
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private' || this.protocolFamily === 'legacy-multiogar') {
                if (s + 10 > data.byteLength) return; // need 2+2+2+4 bytes
                var bbEnabled = data.getUint16(s, true); s += 2;
                var bbCenterX = data.getUint16(s, true); s += 2;
                var bbCenterY = data.getUint16(s, true); s += 2;
                var bbRadius = data.getInt32(s, true); s += 4;
                console.log('%c[MultiProto]%c BattleBorder:', 'color:#fa3', 'color:inherit',
                    'enabled:', bbEnabled, 'center:', bbCenterX, bbCenterY, 'radius:', bbRadius);
            }
        },
        // 0xFA — Admin Toast Warning Notice (Expanding Land) / PlayerID (Imsolo/Agar2/private)
        _lmOp250(data) {
            var s = 1;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; return t.str; };
            var isKnownLegacyMultiOgar = (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.protocolFamily === 'legacy-multiogar');
            var isPrivateLegacyPlayerID = (this.serverType === 'private' && data.byteLength === 3);

            if (isKnownLegacyMultiOgar || isPrivateLegacyPlayerID) {
                if (data.byteLength !== 3) {
                    console.warn('[Protocol] Ignoring malformed LegacyMultiOgar opcode 250 packet length:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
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
                        this._lmUiNotice(toastType === 1 ? 'warning' : toastType === 2 ? 'error' : 'info', application.escapeHTML(toastMsg), lmT('game2.adminNotice'));
                    }
                }
            } else {
                console.warn('[Protocol] Ignoring unsupported opcode 250 packet for server type:', this.serverType, 'length:', data.byteLength);
                if (this._lmIgnorePkt) this._lmIgnorePkt();
            }
        },
        // 0xFB — Admin Command Response (Expanding Land) / PartyFriend Update (Imsolo/Agar2)
        _lmOp251(data) {
            var s = 1;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; return t.str; };
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private' || this.protocolFamily === 'legacy-multiogar') {
                if (s + 1 > data.byteLength) return;
                var _pfHas = data.getUint8(s++);
                if (_pfHas) {
                    if (s + 8 > data.byteLength) return; // need 4+4 for x,y
                    var _pfX = data.getInt32(s, true); s += 4;
                    var _pfY = data.getInt32(s, true); s += 4;
                    /* nick\0 skin\0: a string without its 0 keeps the previous friend */
                    var _pfS = s;
                    var _pfNick = encode();
                    if (s === _pfS || data.getUint8(s - 1) !== 0) return;
                    _pfS = s;
                    var _pfSkin = encode();
                    if (s === _pfS || data.getUint8(s - 1) !== 0) return;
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
                        this._lmUiNotice(adminStatus === 0 ? 'success' : 'error', application.escapeHTML(adminMsg), lmT('game2.adminCommand'));
                    }
                }
            }
        },
        // 0xFC — Minimap Ghost Cells (Imsolo/Agar2/private)
        _lmOp252(data) {
            var s = 1;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; return t.str; };
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private' || this.protocolFamily === 'legacy-multiogar') {
                if (s + 2 > data.byteLength) return;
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
                        if (cell && typeof cell.imsoloOwnerID === 'number' && cell.imsoloOwnerID > 0 && (!cell.name || cell.name === "")) {
                            var owner = this.imsoloPlayersByID.get(cell.imsoloOwnerID);
                            if (owner && owner.name) {
                                cell.name = owner.name;
                            }
                        }
                    }
                }
            }
        },
        // 0xFD — Server Stats (Imsolo/Agar2)
        _lmOp253(data) {
            window.testobjectsOpcode253 = data;
        },
        // 0xFE — Heartbeat/Ping Reply / ServerStat (Imsolo/Agar2)
        _lmOp254(data) {
            window.testobjectsOpcode254 = data;
        },
        //chat for specific private servers
        _lmOp99(data) {
            var s = 1, _lmStrCut = false;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; if (t.cut) _lmStrCut = true; return t.str; };
            if (data.byteLength < 5) {
                console.warn('[Protocol] Ignoring truncated opcode 99 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }

            var flag = data.getUint8(s++);
            /* the prefix colour (r, g, b; not used) */
            data.getUint8(s++);
            data.getUint8(s++);
            data.getUint8(s++);

            // Garix: flag bit 2 (0x04) = prefix and nick have different colors
            if (this.serverType === 'garix' && (flag & 0x04)) {
                // Extra 3 bytes for nick color + 1 byte prefix length
                if (s + 4 > data.byteLength) {
                    console.warn('[Protocol] Ignoring truncated Garix opcode 99 packet:', data.byteLength);
                    if (this._lmRejectPkt) this._lmRejectPkt();
                    return;
                }

                /* the nick colour (r, g, b) and the prefix length (not used) */
                s += 4;
            }

            var name = encode();
            var message = _lmStrCut ? '' : encode();
            if (_lmStrCut) {
                console.warn('[Protocol] Ignoring truncated opcode 99 chat packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            /* The player has left this server: its socket stays open only for the logout wait before the
             * next one (_lmConnAccountSwitch, 500 ms). Its chat is not the next server's: a Garix notice
             * came up under "Delta EU Party" as "[SERVER] : d... SERVER" (owner 2026-12-15) */
            if (this._accountDomainSwitchTimer) return;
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
            /* our own line came back and was shown already: a team line (202) when it was sent, a chat 99
             * line by the relay's echo before this connection's first chat 99 (it was shown twice, ×2) */
            var _lmOwnTeamEcho = _lmOwnEcho === 'shown';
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
            var _lmTagBox = $("#clantag").val(); /* the clan-tag box, read once for this line */
            /* our team chat goes out as 202 (_lmElTeamChat: the stored tag, or Teams): the clan-tag box can
             * disagree with the stored tag (edited since, only spaces) */
            var _lmElTeamOut = _lmElTeamChat(this);
            if (this.isLegendWorld && !(flag & 0xE0) && name !== 'Unnamed' && message.indexOf('Unnamed: ') === 0 &&
                (_lmElTeamOut || _lmTagBox !== "")) message = name + ': ' + message.slice(9);
            /* Settings > Disable chat: no line in the chat, on the cells or in a notification, as for
             * the relay and Delta chat (readChatMessage); the restart check below still runs */
            var _lmChatOn = !defaultmapsettings.disableChat;
            if (_lmChatOn && !_lmOwnTeamEcho && message != "WWW.IMSOLO.PRO " && message != "WWW.IMSOLO.PRO" && (_lmTagBox === "" || server || admin || mod)) {
                /* playerID is null until the relay gives us an id: displayChatMessage then takes the line as
                 * our own (null == playerID), isChatUserMuted finds no null in the list */
                var _lmSrvChatId = _lmOwnEcho ? application.playerID : application.serverChatUserId(name);
                /* Expanding Land Teams without a tag, or a stored tag with an empty tag box: a team mate's team
                 * chat (202) comes back as plain 99 whose text already starts with "nick: " (shown like tagged
                 * team chat; it showed "Bob: Bob: text") */
                var _lmTeamNoTag = this.isLegendWorld && !(flag & 0xE0) && _lmElTeamOut && message.indexOf(name + ': ') === 0;
                /* a guest with no nick: labelled, never over a cell (_lmElChatSender) */
                var _lmUnnamed = _lmElChatSender(name, server || admin || mod, this.isLegendWorld);
                /* Expanding Land: the name comes from the packet (an account name can be over 15 characters) */
                if (!application.isChatUserMuted(_lmSrvChatId)) application.displayChatMessage(time, caseof, _lmSrvChatId, _lmElChatRelabel(_lmTeamNoTag ? message : name + ": " + message, _lmUnnamed), _lmUnnamed, this.isLegendWorld && !_lmUnnamed ? name : null, false, !!_lmOwnEcho); //this.displayChatMessage(time, caseof, plId, msg);	
            }
            /* Expanding Land team chat (sent as opcode 202) comes back as a plain opcode 99 with
             * no server/admin/mod flag, only to same-tag players; the text already has "nick: ". */
            else if (_lmChatOn && !_lmOwnTeamEcho && this.isLegendWorld && _lmTagBox !== "" && !(flag & 0xE0)) {
                /* the server's name when the text starts with it (it can hold ": " or be over 15 characters) */
                var _lmTeamNick = message.indexOf(name + ': ') === 0 ? name : message.split(': ', 1)[0];
                var _lmTeamChatId = application.serverChatUserId(_lmTeamNick);
                var _lmUnnamedT = _lmElChatSender(_lmTeamNick, false, true);
                if (!application.isChatUserMuted(_lmTeamChatId)) application.displayChatMessage(time, 101, _lmTeamChatId, _lmElChatRelabel(message, _lmUnnamedT), _lmUnnamedT, _lmTeamNick === name && !_lmUnnamedT ? name : null, true);
            }
            /* ── Auto-reconnect on server restart chat ── */
            /* not for a line played back in a replay: the replay socket is never open, so the timer
             * connected to the replay URL (a connection flush that stopped the replay) */
            var _lmInReplay99 = typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1;
            if (server && message.toLowerCase().includes('restarting') && !(window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws)) && !window._lmReplayQuiet && !_lmInReplay99) {
                var reconnWs = this.ws;
                console.log(consoleMsgLM + ' Server restart detected, reconnecting in 5s to ' + reconnWs);
                this._reconnAttempts = 0;
                /* One pending timer only (countdown messages repeat "restarting"),
                 * and reconnect only if still on that server and the socket really
                 * went down without onClose's own auto-reconnect pending. */
                if (this._restartReconnTimer) clearTimeout(this._restartReconnTimer);
                var restartSelf = this;
                /* #146 LM-B37: the connection this notice came from: a newer connect() (also onClose's own
                 * retry) owns the connection from then on, and a client version the server rejected on it
                 * (opcode 128, _lmClientOutdated) is never reconnected; closeConnection (a deliberate close)
                 * clears the timer */
                var restartSeq = this._connectSeq || 0;
                var restartTimer = setTimeout(function () {
                    if (restartSelf._restartReconnTimer !== restartTimer) return;
                    restartSelf._restartReconnTimer = null;
                    if ((restartSelf._connectSeq || 0) !== restartSeq) return;
                    if (restartSelf._lmClientOutdated !== undefined && restartSelf._lmClientOutdated === restartSeq) return;
                    if (restartSelf.ws !== reconnWs) return;
                    if (restartSelf._reconnTimer) return;
                    /* master's own delayed reconnect after the drop (onDisconnect's backoff, _lmDropTimer) or
                     * its realm refusal recovery (reason 11: the token refresh or the recovery server,
                     * _lmRealmTimer) is pending: it reopens the connection, no second connect beside it
                     * (core.connect superseded that recovery and went back to the restarting server) */
                    if (window.master && (window.master._lmDropTimer || window.master._lmRealmTimer)) return;
                    if (restartSelf.socket && restartSelf.socket.readyState <= 1) return;
                    if (window.core && window.core.connect && reconnWs) {
                        window.core.connect(reconnWs);
                    }
                }, 5000);
                this._restartReconnTimer = restartTimer;
            }
        },
        _lmOp102(data) {
            if (data.byteLength < 2) {
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            /* Raga.pw's 102 is its own channel (account, minions, its settings), not agar.io's protobuf
             * envelope: nothing of it is read (LMexpress/protocols/Raga.md) */
            if (this.serverType === 'raga') {
                if (this._lmIgnorePkt) this._lmIgnorePkt();
                return;
            }
            var _opFz = window.clientProfiler && window.clientProfiler.freeze, _opTok = 0;
            try { if (_opFz && (_opFz.diagnosticOnly || _opFz.on) && _opFz.enterScope) _opTok = _opFz.enterScope(40, 0); } catch (eScopeOp) { }
            try {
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
                /* a recording played back: its raw login text is another time's (or another player's) account, not
                 * this page's (the identity, level and skin it wrote); onMobileData reads only its gameplay types */
                if (!(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1)) this._lmOp102Raw(data);
                this._lmOp102Node(data);
            } finally {
                try { if (_opFz && _opFz.leaveScope) _opFz.leaveScope(_opTok); } catch (eScopeOpEnd) { }
            }
        },
        /* opcode 102: the raw-text agar.io login parse (UID, level, picture) */
        _lmOp102Raw(data) {
            /*
             * The raw-text UID/level/picture parse below is only valid for the
             * login response (protobuf type 11) inside an uncompressed Data envelope.
             * Parse envelope bounds strictly (max 5-byte uint32 varint, 5th <= 15,
             * nested uncompressedData slice bounded within payload).
             */
            var _lm102Type = -1;
            try {
                /* the strict varint reader of native-proto.js (LmPbNode.readU32Varint); _n.offset the position */
                var _n = new window._lmPbNode(data, 1), _len = data.byteLength;
                /** @param {number} wire @param {number} end @returns {boolean} */
                var _skipPbField = function (wire: number, end: number): boolean {
                    if (wire === 0) return _n.readU32Varint(end) >= 0;
                    if (wire === 1) { _n.offset += 8; return _n.offset <= end; }
                    if (wire === 2) {
                        var _fl = _n.readU32Varint(end);
                        if (_fl < 0 || _n.offset + _fl > end) return false;
                        _n.offset += _fl;
                        return true;
                    }
                    if (wire === 5) { _n.offset += 4; return _n.offset <= end; }
                    return false;
                };
                var _envCt = 1, _envType = -1;
                while (_n.offset < _len) {
                    var _oTag = _n.readU32Varint(_len);
                    if (_oTag <= 0) { _envType = -1; break; }
                    var _oField = _oTag >>> 3, _oWire = _oTag & 7;
                    if (_oField === 0) { _envType = -1; break; }
                    if (_oField === 1 && _oWire === 0) {
                        var _ctVal = _n.readU32Varint(_len);
                        if (_ctVal < 0) { _envType = -1; break; }
                        _envCt = _ctVal;
                    } else if (_oField === 2 && _oWire === 2) {
                        var _nLen = _n.readU32Varint(_len);
                        var _nEnd = _n.offset + _nLen;
                        if (_nLen < 0 || _nEnd > _len) { _envType = -1; break; }
                        var _nFound = -1, _nBad = false;
                        while (_n.offset < _nEnd) {
                            var _iTag = _n.readU32Varint(_nEnd);
                            if (_iTag <= 0) { _nBad = true; break; }
                            var _iField = _iTag >>> 3, _iWire = _iTag & 7;
                            if (_iField === 0) { _nBad = true; break; }
                            if (_iField === 1 && _iWire === 0) {
                                var _iVal = _n.readU32Varint(_nEnd);
                                if (_iVal < 0) { _nBad = true; break; }
                                _nFound = _iVal;
                            } else if (!_skipPbField(_iWire, _nEnd)) {
                                _nBad = true;
                                break;
                            }
                        }
                        if (_nBad) { _envType = -1; break; }
                        _envType = _nFound;
                    } else if (!_skipPbField(_oWire, _len)) {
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
                    var temp: string | null = !_lmRawAgario ? '' : window.testobjects2.split('').slice(-1)[0].split('R')[0].replace('', "");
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
                    /* Account UID is owned by the decoded type-11 response; modules/profile syncs (DEP-D3b). */
                    if (window._lmHooks) window._lmHooks.emit('profileDataChanged', undefined);
                    if (_lmRawAgario) window.lmIdentitySet({ agarioID: window.testobjects2.split('$')[1].split('')[1].split('')[0].replace(/\s/g, "") }, 'raw-102');
                    if (_lmRawAgario) LM._lmSetAgarioLevel(window.testobjects2.split('$')[1].split("(")[0].slice(-1).charCodeAt(0));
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
                                window.lmIdentitySet({ expandingLandUID: uidMatch[1].substr(0, 36) }, 'raw-102');
                                if (window._lmHooks) window._lmHooks.emit('accountChanged', { uid: window.expandingLandUID });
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

                try {
                    localStorage.removeItem("agarioUID");
                    localStorage.removeItem("agarioEncodedUID");
                } catch (e) { }

                if (_lmRawAgario && window.agarioUID && window.agarioUID !== "0" && window.agarioUID.length >= 8) {
                    if (window._lmHooks) window._lmHooks.emit('accountChanged', { uid: window.agarioUID });
                }
                if (window.agarioUID && typeof UIDcontroller === 'function' && !window.checkOneTheUID) {
                    window.checkOneTheUID = true;
                    UIDfunction();
                }
                /* Xsolla token is owned by the decoded type-11 response. */

            }
        },
        /* opcode 102: the protobuf message node; its type (option) picks the _lmOp102Msg* range */
        _lmOp102Node(data) {
            var s = 1;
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
                node.readUint32(); /* response_2 */
                //if (defaultmapsettings.showDevConsole) console.log(option, response, response_2); //see dis
                /* the message type (option) picks one of three range methods: one switch of all of them was ~480 lines */
                if (option < 60) this._lmOp102Msg1(node, option, response);
                else if (option < 100) this._lmOp102Msg60(node, option);
                else this._lmOp102Msg100(node, option);
            }
            } catch (e102Node) {
            }
        },
        /* opcode 102 message types 1-59 (a type without a case: the default) */
        _lmOp102Msg1(node, option, response) {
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
                default:
                    window.testobjects102default = node;
                    //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Unknown", option, response);
                    break;
            }
        },
        /* opcode 102 message types 60-99 (a type without a case: the default) */
        _lmOp102Msg60(node, option) {
            switch (option) {
                case 60:
                    window.testobjects10260 = node;
                    //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena Leaderboard", option, response);
                    break;
                case 61:
                    window.testobjects10261 = node;
                    //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Game Arena State", option, response);
                    break;
                case 62:
                    this._lmOp102GameOver(node);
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
                default:
                    window.testobjects102default = node;
                    //console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " 102 Unknown", option, response);
                    break;
            }
        },
        /* opcode 102 message types 100 and up (a type without a case: the default) */
        _lmOp102Msg100(node, option) {
            switch (option) {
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
        },
        /* opcode 102 message type 62: Game Over */
        _lmOp102GameOver(node) {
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
        },
        _lmOp103(data) {
            window.testobjectsOpcode103 = data;
            //LM["accessTokenSent"] = !![];
            this.accessTokenSent = true;
            if (window.master && window.master.context === 'facebook') { //Yahnych
                /* #257 FB-R06: the login is acknowledged on this connection; the friends go out now
                 * when their list is known, else when it comes (_lmFbIdsSync, once) */
                this._lmFbAckSeq = this._connectSeq || 0;
                this._lmFbAckGen = window.master.authGeneration || 0;
                this._lmFbIdsSync();
            }
        },
        _lmOp104(data) {
            /*
             * Do NOT log out here. Delta ignores opcode 104 too. Calling
             * logout() signed the user out of Google/Facebook and dropped
             * the session ("Logout forced" -> "logout called, not
             * reconnecting" -> socket close -> guest). The social token is
             * kept fresh by master.refreshSocialToken() instead.
             */
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Logout forced (ignored)');
            window.testobjectsOpcode104 = data;
        },
        _lmOp112(data) {
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
            window.testobjectsOpcode112 = data;
        },
        _lmOp114(data) {
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' opcode: ', data.getUint8(0));
            window.testobjectsOpcode114 = data;
        },
        //Yahnych
        _lmOp160(data) {
            var s = 1, _lmStrCut = false;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; if (t.cut) _lmStrCut = true; return t.str; };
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
                if (this._lmRejectPkt) this._lmRejectPkt();
                else if (friendCut && window.lmCounters) window.lmCounters.inc('invalidPackets');
                return;
            }
            /* Mirror like other cells. */
            var fbVec = window.legendmod && window.legendmod.vector && window.legendmod.vector[window.legendmod.vnr];
            if (fbVec && fbVec[0]) friendX = this.translateX(friendX);
            if (fbVec && fbVec[1]) friendY = this.translateY(friendY);
            if (!isFinite(friendX) || !isFinite(friendY)) return;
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
        },
        /* #257 FB-R03/R04: the Facebook friend position every view draws (the arrows round the own
         * cells, the GL overlay switch, the minimap dot), or null. One rule for all of them:
         * - the Facebook tracking setting is on (turned off, everything goes at once, with no new
         *   login or connection; the stored record stays for when it is turned on again);
         * - opcode 160 stored it on this connection (AP-17) and no opcode 161 or new server hid it;
         * - its place is a number;
         * - it is at most 30 s old. What a position means: where the server last
         *   said the friend was (opcode 160 shows, 161 hides). How often the server sends it is not
         *   confirmed (no live capture), so this bound is not a liveness claim: it only keeps a
         *   position whose hide was lost from staying on the screen for the rest of the game. A
         *   friend who moves sends again (agar.io cells drift even with the cursor still), and the
         *   next opcode 160 shows him again at once. Not the 3 s of Team Target: that relay sends
         *   every second, this server may send only on change.
         * @param {number} [now] performance.now() of the frame (read here when not given) */
        _lmFbArrowLive(now?: number): LmFbArrow | null {
            if (!defaultmapsettings.FBTracking) return null;
            var a = this.arrowFB && this.arrowFB[0];
            if (!a || !a.visible || a.seq !== (this._connectSeq || 0)) return null;
            if (typeof a.x !== 'number' || typeof a.y !== 'number' || !isFinite(a.x) || !isFinite(a.y)) return null;
            var t = now === undefined ? performance.now() : now, at = a.seenAt;
            if (typeof at !== 'number' || !(t - at <= 30000)) return null;
            return a;
        },
        /* the friend arrow hide of 161 is in _lmOp161 (Garix DualInfo) above. */
        _lmOp101(data) {
            window.testobjectsOpcode101 = data;
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Opcode 101 (Claim Gifts Response)');
            if (window._lmHooks) window._lmHooks.emit('profileDataChanged', undefined); /* modules/profile syncs (DEP-D3b) */
        },
        _lmOp118(data) {
            window.testobjectsOpcode118 = data;
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Opcode 118 (Activate Rewards Response)');
            if (window._lmHooks) window._lmHooks.emit('profileDataChanged', undefined); /* modules/profile syncs (DEP-D3b) */
        },
        _lmOp131(data) {
            window.testobjectsOpcode131 = data;
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Opcode 131 (User Leagues Info)');
            // Raw handler dispatches basic event; real data comes from proto handler (case 131 below)
        },
        _lmOp128() {
            /* AP-18: the server rejected this client version. Remembered on the connection
             * (_lmClientOutdated = its _connectSeq) and shown once per connection with the
             * disconnect reasons' "Incompatible client" text; no automatic reconnect. */
            console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' client outdated');
            if (this._lmClientOutdated !== (this._connectSeq || 0)) {
                this._lmClientOutdated = this._connectSeq || 0;
                if (this === window.legendmod && !window._lmReplayQuiet) this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disc.incompatible'));
            }
        },
        _lmOp176(data) {
            var s = 1;
            /* Battle starting countdown (server time in seconds): the server has enough players.
             * agar.io never sends the required count, so remember the fewest players a
             * countdown started with; Fill lobby (bots panel) uses it as the lobby size. */
            window.testobjectsOpcode176 = data;
            if (data.byteLength < 5) return;
            this.battleRoyale.startTime = data.getUint32(s, true);
            if (!this.battleRoyale.countdown && !this.battleRoyale.started && this === window.legendmod && this.battleRoyale.players >= 2) {
                try {
                    /* nothing stored (null) parses as NaN: not learned below */
                    var _lmBrLearned = parseInt(/** @type {string} */ (((window.lmStore || window.localStorage).getItem('lmBrStartPlayers')) as string), 10);
                    if (!(_lmBrLearned >= 2) || this.battleRoyale.players < _lmBrLearned) (window.lmStore || window.localStorage).setItem('lmBrStartPlayers', String(this.battleRoyale.players));
                } catch (e) { }
            }
            this.battleRoyale.countdown = true;
            /* a new round is coming: the previous round's after-death Full Map hold ends */
            this._lmBrSpecSeq = 0;
            /* the Battle Royale HUD follows the lobby (no timer) */
            if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
        },
        _lmOp177(data) {
            /* The battle has begun (exact 5-byte packet: opcode 177 + u32 timestamp). */
            window.testobjectsOpcode177 = data;
            if (!data || data.byteLength !== 5) {
                if (this === window.legendmod) window._lmLive?.competitionBR?.(this, 'invalid', 0);
                return;
            }
            this.battleRoyale.joined = true;
            this.battleRoyale.started = true;
            this.battleRoyale.countdown = false;
            if (this === window.legendmod) window._lmLive?.competitionBR?.(this, 'start', data.getUint32(1, true));
            if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
            if (this === window.legendmod && typeof this._lmSpecReconcile === 'function') this._lmSpecReconcile();
        },
        _lmOp178(data) {
            /* Battle Royale state: u16 players [u16 flags [flags&3: u8 state, i32 x, i32 y,
             * u32 radius, u32 shrink time (s)] [flags&2: i32 target x, i32 y, u32 radius]].
             * The packet may end after the player count (lobby). Read all of it first: a
             * packet cut inside the ring left half of the old and half of the new ring. */
            window.testobjectsOpcode178 = data;
            var br178 = this._lmParseBr178(data);
            if (!br178) { if (this === window.legendmod) window._lmLive?.competitionBR?.(this, 'invalid', 0); return; }
            var brSt = this.battleRoyale;
            var _lmBrHeld = () => this._lmBrSpecSeq === (this._connectSeq || 0);
            var brWasActive = !!(brSt.started || (brSt.state > 0 && brSt.radius > 0) || _lmBrHeld());
            brSt.players = br178.players;
            if (!br178.flags) {
                /* #305: a lobby has no active arena overlay. Discard its previous circle and
                 * target, so the first state of the next battle cannot draw the old target.
                 * Leave the lobby countdown and physical map geometry with their own owners. */
                brSt.state = 0; brSt.joined = false; brSt.started = false;
                brSt.x = 0; brSt.y = 0; brSt.radius = 0;
                brSt.targetX = 0; brSt.targetY = 0; brSt.targetRadius = 0;
                brSt.shrinkTime = 0; brSt.timeLeft = 0;
                this._lmBrSpecSeq = 0;
                if (brWasActive) {
                    this._lmSpecRetryAt = 0;
                    this._lmSpecRetryFailures = 0;
                }
                /* Discard any stale in-round protobuf phase when an explicit lobby 178 arrives. */
                if (this === window.legendmod && this.battleRoyalePhase && (this.battleRoyalePhase.phaseId || 0) >= 3 && typeof this._lmProtoArenaPhase === 'function') {
                    this._lmProtoArenaPhase(null);
                }
            }
            if ((br178.flags & 3) && br178.state !== undefined && br178.x !== undefined && br178.y !== undefined && br178.radius !== undefined && br178.shrinkTime !== undefined) {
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
                } else {
                    brSt.timeLeft = 0;
                }
            }
            if ((br178.flags & 2) && br178.targetX !== undefined && br178.targetY !== undefined && br178.targetRadius !== undefined) {
                brSt.targetX = br178.targetX;
                brSt.targetY = br178.targetY;
                brSt.targetRadius = br178.targetRadius;
            }
            if (this === window.legendmod && br178.flags && brSt.started) window._lmLive?.competitionBR?.(this, 'state', br178.players);
            if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
            /* #305: Battle Royale reports population in opcode 178 rather than opcode 53/54,
             * so this connection's player count is current here before handleLeaderboard runs _lmFullMapCrowdCheck. */
            this._lmLbSeq = this._connectSeq || 0;
            this.handleLeaderboard();
            if (brWasActive !== !!(brSt.started || (brSt.state > 0 && brSt.radius > 0) || _lmBrHeld()) && this === window.legendmod && typeof this._lmSpecReconcile === 'function') {
                this._lmSpecReconcile();
            }
        },
        _lmOp179(data) {
            /* Battle Royale event (a byte, then one or two names). Nothing uses it yet.
             * The old reader started the name at that byte and decoded the already
             * decoded text again (a URIError, uncaught, for every non-ASCII name). */
            window.testobjectsOpcode179 = data;
        },
        _lmOp180(data) {
            var s = 1, _lmStrCut = false;
            var encode = () => { var t = this._lmPacketStr(data, s); s = t.s; if (t.cut) _lmStrCut = true; return t.str; };
            var n: number;
            /* Battle Royale results: u32 own rank, 4 unknown bytes, u16 count, then count
             * {name\0, u32 place}. Names are UTF-8 already (encode()); decoding them again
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
                if (this === window.legendmod) window._lmLive?.competitionBR?.(this, 'invalid', 0);
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                return;
            }
            /* Own rank 0 = this connection has no place in the table: the result is about other
             * players (a lobby's bots). While this connection still plays, it only keeps the
             * table; its battle (joined/started/arena) goes on and no result is shown. */
            if (brOwnRank <= 0 && this.play) {
                this.battleRoyale.rank = brRanks;
                return;
            }
            this.battleRoyale.joined = false;
            this.battleRoyale.started = false;
            this.battleRoyale.countdown = false;
            this.battleRoyale.state = 0;
            this.battleRoyale.x = 0;
            this.battleRoyale.y = 0;
            this.battleRoyale.radius = 0;
            this.battleRoyale.targetX = 0;
            this.battleRoyale.targetY = 0;
            this.battleRoyale.targetRadius = 0;
            this.battleRoyale.shrinkTime = 0;
            this.battleRoyale.timeLeft = 0;
            this.battleRoyale.playerRank = brOwnRank;
            /* #317: eliminated while the battle goes on (the results card's own rule: others alive, not the
             * winner's card): Full Map stays eligible for the rest of this round, until the next lobby or
             * countdown (op 178 without a ring, op 176) or a new connection */
            this._lmBrSpecSeq = (this.battleRoyale.players > 1 && brOwnRank !== 1) ? (this._connectSeq || 0) : 0;
            this._lmSpecRetryAt = 0;
            this._lmSpecRetryFailures = 0;
            if (this === window.legendmod) window._lmLive?.competitionBR?.(this, 'result', brOwnRank);
            this.battleRoyale.rank = brRanks;
            this._lmBrRankAt = Date.now();
            /* #322: a result card already open shows the standings that arrive after it */
            if (this === window.legendmod && typeof this._lmRefreshBrStandings === 'function') this._lmRefreshBrStandings();
            /* #311: a complete official match result ends the displayed arena phase. */
            if (this === window.legendmod && this.serverType === 'agario' && !this.isLegendWorld &&
                this.gameMode === ':battleroyale' && this.battleRoyalePhase && typeof this._lmProtoArenaPhase === 'function') {
                this._lmProtoArenaPhase(null);
            }
            if (this === window.legendmod && typeof this._lmSpecReconcile === 'function') this._lmSpecReconcile();
            /** @type {string | null} */
            var temp: string | null = '<b>[' + Premadeletter123 + ']:</b> <b class="main-color">' + lmT('game2.brRanks') + '</b>';
            for (var i = 0; i < this.battleRoyale.rank.length; i++) {
                temp += '<br>' + this.battleRoyale.rank[i].place + ". " + application.escapeHTML(String(this.battleRoyale.rank[i].name || ''));
            }
            if (this.battleRoyale.playerRank > 0) temp += '<br>' + lmT('game2.brYourRank') + ' <b class="main-color">' + this.battleRoyale.playerRank + '</b>';
            /* the result notice is the user's: another connection's (a multibox unit, a tile) has no UI */
            if (this === window.legendmod) this._lmUiNotice('info', temp);
            if (this === window.legendmod && window._brUpdateSection) window._brUpdateSection();
        },
        //227
        _lmOp226(data) {
            if (data.byteLength < 3) {
                console.warn('[Protocol] Ignoring truncated opcode 226 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            //console.log("pong")
            window.testobjectsOpcode226 = data;
            var extraOptions = data.getUint16(1, true);
            /*var extraOptions2 = data.getUint8(1, !![]);
            var extraOptions3 = data.getUint16(s);
            console.log(extraOptions,1);
            console.log(extraOptions2,2);
            console.log(extraOptions3,3);*/
            data = this.createView(3);
            data.setUint8(0, 227);
            data.setUint16(1, extraOptions, true);
            this.sendMessage(data);
        },
        _lmOp241(data) {
            var s = 1;
            var _lmCipher = lmOpcodeReaders.cipher241(data, s);
            if (!_lmCipher) {
                console.warn('[Protocol] Ignoring truncated opcode 241 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            var _d241 = this._lmND;
            var _seq241 = this._connectSeq || 0;
            if (_d241 && _d241.live && (!_d241.seq || _d241.seq === _seq241)) {
                _d241.rx241 = true;
            }
            window.testobjectsOpcode241 = data;
            this.protocolKey = _lmCipher.key;

            //window.testobjectsOpcode241.getUint32(1, true);
            //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Received protocol key:', this.protocolKey);
            window.generatedProtocolKey = this.protocolKey;
            var key = _lmCipher.version;
            //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Received Server version:', key);
            /* sendMessage drops every packet until the client key exists: if the key
             * cannot be made, the socket would sit silent until the server times it
             * out. Close it so the normal unexpected-disconnect reconnect runs. */
            var _lmKeyFailed = false;
            try {
                /* Raga.pw: from the host name of this socket's hello, not the URL (protocols/agario.js) */
                this.clientKey = this.serverType === 'raga' && this._lmRagaHost ? this.generateClientKey(this.ws, key, this._lmRagaHost) : this.generateClientKey(this.ws, key);
            } catch (eKey) {
                _lmKeyFailed = true;
                this.clientKey = null;
                console.error('[Protocol] Client key generation failed, closing the connection:', eKey);
            }
            /* no key made without a throw (a 241 with no server version after the protocol key: generateClientKey
             * returns null) is a failed key too: the connection sat silent (sendMessage sends nothing without one) */
            if (!_lmKeyFailed && this.clientKey == null && this.connectionIntegrity) {
                _lmKeyFailed = true;
                console.error('[Protocol] Client key generation failed (no server version), closing the connection');
            }
            if (_d241 && _d241.live && (!_d241.seq || _d241.seq === _seq241)) {
                _d241.keyFailed = _lmKeyFailed;
                _d241.keyReady = !_lmKeyFailed && this.clientKey != null;
            }
            //legendmod.generateClientKey("wss://live-arena-19y1u3v.agar.io:443",new Uint8Array(window.testobjectsOpcode241['buffer'], 5))
            if (_lmKeyFailed && this.connectionIntegrity) {
                if (this._lmRejectPkt) this._lmRejectPkt();
                if (this.socket) {
                    try { this.socket.close(); } catch (eClose) { }
                }
                return;
            }
            /* a World Spectate the open could not send yet (no key then): now (#146 LM-B75) */
            if (!_lmKeyFailed && this.clientKey && this._worldSpectatePending) this._lmWorldSpectateFlush();
            if (!_lmKeyFailed && this.clientKey && window._lmHooks) window._lmHooks.emit('connectionKeyed', { conn: this });
            /* A login exception must not escape into the socket handler. */
            try {
                if (window.master && window.master.login) {
                    window.master.login();
                }
            } catch (eLogin) {
                console.error('[Protocol] master.login after opcode 241 failed:', eLogin);
            }
        },
        _lmOp242(data) {
            var s = 1;
            var _lmSrvMs = lmOpcodeReaders.clock242(data, s);
            if (_lmSrvMs === null) {
                console.warn('[Protocol] Ignoring truncated opcode 242 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            window.testobjectsOpcode242 = data;
            this.serverTime = _lmSrvMs;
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
        },
        _lmOp255(data) {
            window.testobjectsOpcode255 = data;
            this.handleSubmessage(data);
        },
        //2020 jimboy3100 specific private servers
        _lmOp16(data) {
            var s = 1;
            var wuSock = this.socket, wuSeq = this._connectSeq;
            var _lmMbHeld = !!(window.mainPlayerDeadMbActive && this._lmKeepMainSuppressed());
            if (this.socket !== wuSock || this._connectSeq !== wuSeq) return;
            if (_lmMbHeld || this._spawnTransitGate) {
                /* #146 RA-01-03: held traffic is eligible only after its layout was validated. */
                if (!this._lmCellIdentityScan(new window.LmByteReader(data.buffer, data.byteOffset, data.byteLength), s)) {
                    this._lmWuIncomplete(this.serverType === 'garix' ? 'Garix' : 'opcode 16');
                    return;
                }
                if (this.socket === wuSock && this._connectSeq === wuSeq && this._lmND) this._lmWuRx();
                return;
            }
            var accepted = false;
            var _wuFz = window.clientProfiler && window.clientProfiler.freeze, _wuTok = 0, _wuFail = false;
            try { if (_wuFz && (_wuFz.diagnosticOnly || _wuFz.on) && _wuFz.enterScope) _wuTok = _wuFz.enterScope(1, 0); } catch (e) { }
            try {
                if (this.serverType === 'garix') {
                    accepted = this.garixUpdateCells(data, s);
                } else {
                    accepted = this.updateCells(new window.LmByteReader(data.buffer, data.byteOffset, data.byteLength), s);
                }
            } catch (e) {
                _wuFail = true;
                if (e instanceof RangeError) {
                    if (this.socket === wuSock && this._connectSeq === wuSeq) this._lmWuIncomplete(this.serverType === 'garix' ? 'Garix' : 'opcode 16');
                } else {
                    throw e;
                }
            } finally {
                try { if (_wuFz && _wuFz.leaveScope) _wuFz.leaveScope(_wuTok, _wuFail); } catch (e) { }
            }
            /* An update may return uncommitted after a synchronous session replacement or same-socket abort. */
            if (this.socket !== wuSock || this._connectSeq !== wuSeq) return;
            if (!accepted && this._lmAbortPkt) this._lmAbortPkt();
            if (accepted && this._lmND) this._lmWuRx();
            this.countPps();
        },
        //2020 jimboy3100 specific private servers
        _lmOp64(data) {
            var s = 1;
            /* read into locals (protocols/opcode-readers.js): the border is stored only after it is checked (_lmOnServerBorder) */
            var _lmB64 = lmOpcodeReaders.border64(data, s);
            if (!_lmB64) {
                console.warn('[Protocol] Ignoring truncated opcode 64 packet:', data.byteLength);
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }
            /* the border first: a NaN, infinite, reversed or empty one is a broken packet, refused (and warned
             * about) by _lmOnServerBorder, and nothing else of it is taken; its game type switched Expanding
             * Land Teams on or off while the border was refused */
            if (this._lmOnServerBorder(_lmB64.minX, _lmB64.minY, _lmB64.maxX, _lmB64.maxY, 'packet') === false) {
                if (this._lmRejectPkt) this._lmRejectPkt();
                return;
            }

            /* Expanding Land gameType (see _lmElTeamsActive); other servers are not affected */
            var _lmElWasTeams = _lmElTeamsActive(this);
            /* Only a SetBorder that states the game type (0 FFA, 1 Teams; the handshake one) changes
             * it: after Play the server sends gameType 0xFFFFFFFF, and the tab-return resync and
             * map tier changes send no game type at all (-1), which used to switch Teams off. */
            if (_lmB64.gameType === 0 || _lmB64.gameType === 1) this._lmElTeamsSocket = _lmB64.gameType === 1 ? this.socket : null;
            if (_lmElTeamsActive(this)) lmSetGameMode(':teams', 'el border');
            else if (_lmElWasTeams) lmSetGameMode(':expandingland', 'el border');
        },
        //2020 jimboy3100
        _lmOpDefault(data) {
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
                    this._lmUiNotice('warning', lmT('game2.garixCaptcha', [application.escapeHTML(gcProvider)]));
                } else if (this._lmIgnorePkt) {
                    this._lmIgnorePkt();
                }
                return;
            }
            /* ── Expanding Land opcodes handled in default: so they never
             * interfere with the switch on non-LW servers ── */
            var _lwOp = data.getUint8(0);
            /* 102 and 200 never come here: both are in the opcode tables (_lmOp102, _lmOp200) */
            if (_lwOp === 240 && data.byteLength >= 3 && data.getUint8(1) === 0x4C && data.getUint8(2) === 0x57) {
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
                var _lmRealmChanged = this.serverType !== 'expandingland' || this.isLegendWorld !== true;
                lmSetLegendWorld(true, 'el beacon', this);

                this.serverType =
                    'expandingland';

                LM.serverType =
                    'expandingland';
                // The socket may already be open when its native identity is
                // learned. Refresh only on a real classification change.
                if (_lmRealmChanged && this === window.legendmod && typeof window.lmMbPaccSyncUi === 'function') {
                    try { window.lmMbPaccSyncUi(); } catch (e) { console.warn('[LM] Account controls:', e); }
                }
                /* the recording of this connection is an Expanding Land one too (a proxied
                 * address started it as 'private'); never set from a replay */
                var _lmRecA = window._lmRecLive && window.RecordedProtocol ? window.RecordedProtocol[String(window.temporaryRecordedProtocol)] : null;
                if (_lmRecA && _lmRecA._lm) _lmRecA._lm.p = 'expandingland';

                /* Teams when this socket's SetBorder said so, else Expanding Land: one write (one
                 * gameModeChange), the value the two writes here ended with */
                lmSetGameMode(_lmElTeamsActive(this) ? ':teams' : ':expandingland', 'el beacon');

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
                 *
                 * Once per connection: connect() (_lmConnResetServer) clears it. A
                 * repeated beacon on the same socket (or a Replay Studio seek that handles
                 * the recording's beacon again) started a finished entrance over, so the
                 * world faded out and scaled to nothing in the middle of the game.
                 */
                if (
                    !LM._elWorldEntrance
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

            } else {
                if (this._lmIgnorePkt) this._lmIgnorePkt();
            }
        }
    });
    window._lmCore_packet_dispatcher = true;
})();
