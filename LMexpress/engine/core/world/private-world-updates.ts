// @ts-check
/* private-world-updates.js — Garix and Sigmally world updates and leaderboard, incomplete world update diagnostics.
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after world-cell-updates.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        /* ===== Garix UpdateNodes — Protocol 6 format =====
         * Handshake sends protocol 1, server converts to 6 internally.
         * Layout: see the node records below (two sections, each ended by id 0).
         * All or nothing, as updateCells: the packet is walked whole first (_lmWorldWalk,
         * _lmWuLay.garix) and only then applied, so a packet cut short or malformed in any
         * section changes nothing; it is counted by _lmWuIncomplete and false is returned. */
        _lmGarixOwnAdopt(cellObj: LmCell, color: string | null) {
            if (!cellObj || cellObj.removed || cellObj.isFood || cellObj.isVirus) return;
            var id = cellObj.id;
            if (this._playerCellIDSet ? !this._playerCellIDSet.has(id) : this.playerCellIDs.indexOf(id) === -1) {
                this.playerCellIDs.push(id);
                if (this._playerCellIDSet) this._playerCellIDSet.add(id);
            }
            /* P1's life starts (own-cell-lifecycle.ts): without an acknowledgement, Garix sends none */
            if (!this.play) {
                this.playerColor = null;
                var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
                if (!this._lmLifeStart(false) || !this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
            }
            if (lmIdxOf(this.playerCells, cellObj, '_playerIdx') === -1) {
                cellObj.isPlayerCell = true;
                if (color) {
                    cellObj.rawServerColor = color;
                    this.playerColor = color;
                    cellObj.color = color;
                }
                if (this.playerNick && !cellObj.targetNick) cellObj.targetNick = this.playerNick;
                this._lmOwnCellAdded(cellObj, false); /* own-cell-lifecycle.ts: list, time alive, spawn-effect notice */
            }
        },
        /* An own cell whose record now names another account (not one of our tab ids), or that a
         * Garix or Sigmally record now flags as ejected mass (#146 LM-B35): it is no longer ours. The
         * main connection's one revocation, beside the one adoption tail (own-cell-lifecycle.js
         * _lmOwnCellRevoke, #253 WE-03); this name stays for its callers. */
        _lmGarixOwnRevoke(cellObj: LmCell) {
            this._lmOwnCellRevoke(cellObj);
        },
        /* Shared ownership reconciliation across existing & new Garix cell records (#134 LM-B12 / LM-B33):
         * explicitly foreign account (when tab IDs are known) revokes owned cells and retires stale queued IDs,
         * preventing flip-flop adoption across subsequent records. Unresolved tabs fall back to queued ID. */
        _lmGarixReconcileOwn(cellObj: LmCell, id: CellId, accountID: number | null, color: string | null, isFood: boolean, isVirus: boolean, isEjected: boolean) {
            var knownTabs = !!(this.garixTabID1 || this.garixTabID2);
            var effAcc = isEjected ? 0 : (accountID || cellObj._garixAccountID || 0);
            var isOwnAcc = !!(effAcc && (effAcc === this.garixTabID1 || effAcc === this.garixTabID2));
            var isForeignAcc = !!(effAcc && knownTabs && !isOwnAcc);
            var isQueued = !!(this._playerCellIDSet ? this._playerCellIDSet.has(id) : (this.playerCellIDs && this.playerCellIDs.indexOf(id) !== -1));
            /* #146 LM-B35: ejected mass is never an own cell: an owned record flagged ejected leaves the
             * own cells (playerCells, the own ids, the life's last-cell death) like a foreign account */
            if (isForeignAcc || (isEjected && (cellObj.isPlayerCell || isQueued))) {
                if (cellObj.isPlayerCell) this._lmGarixOwnRevoke(cellObj);
                else if (isQueued && this._lmOwnForgetId) this._lmOwnForgetId(id);
                return;
            }
            if (!cellObj.isPlayerCell && !cellObj.removed && !isEjected && !isFood && !cellObj.isFood && !isVirus && !cellObj.isVirus && (isOwnAcc || isQueued)) {
                this._lmGarixOwnAdopt(cellObj, color || cellObj.color || null);
            }
        },
        /** @param {DataView} data @param {number} offset @returns {boolean} false: incomplete, nothing applied */
        garixUpdateCells(data: DataView, offset: number): boolean {
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            var rem = this._lmWorldWalk(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset, null, this._lmWuLay.garix);
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            if (rem < 0) {
                this._lmWuIncomplete('Garix');
                return false;
            }
            /* _lmWuFault applies eats when the fault came before the records, and always applies the
             * remove list from rem (same contract as updateCells and _handleSigmallyCellUpdate). */
            this._lmWuStep = 0;
            try {
                return this._lmGarixApply(data, offset);
            } catch (e) {
                if (this._lmWuSame(_txSock, _txSeq, _txWorld)) this._lmWuFault(new window.LmByteReader(data.buffer, data.byteOffset, data.byteLength), offset, rem, this._lmWuLay.garix);
                throw e;
            }
        },
        /** @param {DataView} data @param {number} offset @returns {boolean} true */
        _lmGarixApply(data: DataView, offset: number): boolean {
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            this.megaFFAscore();
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            // UTF-8z string reader (null-terminated; the walk found the 0)
            var encode = function () {
                for (var text = '', ch; (ch = data.getUint8(offset++)) !== 0;) text += String.fromCharCode(ch);
                return text;
            };
            this.time = Date.now();
            this.removePlayerCell = this._lmConsumeFaultDeath ? this._lmConsumeFaultDeath() : false;

            // 1. Eat list: [u16 count][u32 eater, u32 eaten] x count
            var eatCount = data.getUint16(offset, true); offset += 2;
            for (var ei = 0; ei < eatCount && this._lmWuSame(_txSock, _txSeq, _txWorld); ei++) {
                var eaterID = data.getUint32(offset, true);
                var eatenID = data.getUint32(offset + 4, true);
                offset += 8;
                /** @type {LmCell | undefined} */
                var eater: LmCell | undefined = this.indexedCells[eaterID];
                /** @type {LmCell | undefined} */
                var eaten: LmCell | undefined = this.indexedCells[eatenID];
                /*
                 * Garix keeps its normal eat animation.
                 *
                 * Cinematic death effects are Expanding Land only and are
                 * implemented in updateCells().
                 */
                /* an eater out of view: the victim still goes (it stayed frozen in the world),
                 * as in the other parsers */
                if (eaten) {
                    if (eater) {
                        eaten.targetX =
                            eater.x;

                        eaten.targetY =
                            eater.y;

                        eaten.targetSize =
                            eaten.size;
                    }

                    eaten.time =
                        this.time;

                    eaten.updateTime =
                        this.time;

                    // moveCell() interpolates start -> target from updateTime:
                    // start from the rendered state, not the previous packet.
                    eaten.startX = eaten.x;
                    eaten.startY = eaten.y;
                    eaten.startSize = eaten.size;

                    eaten.removeCell(true);
                } else if (this._lmOwnForgetId) {
                    this._lmOwnForgetId(/** @type {CellId} */ ((eatenID) as CellId));
                }
            }
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            this._lmWuStep = 1; /* the eats are applied (_lmWuFault) */

            // 2. Node records, Delta GarixProtocol case 16 layout: two sections
            // (updated, then added), each ended by id 0. Per node:
            //   [u32 id][i32 x][i32 y][u16 size][u8 flags]
            //   [u8 ext_flags if flags & 0x80]
            //   [u32 accountID if ext & 0x04][u24 nick colour if ext & 0x08]
            //   [rgb if flags & 0x02][skin\0 if 0x04][name\0 if 0x08]
            // flags: 0x01 virus, 0x10 agitated, 0x20 ejected, 0x40 other food.
            // accountID is the owner's tab id from opcode 161 (own cells).
            for (var sections = 2; sections && this._lmWuSame(_txSock, _txSeq, _txWorld);) {
                var id = /** @type {CellId} the main connection: the id as sent */ ((data.getUint32(offset, true)) as CellId); offset += 4;
                if (id === 0) { sections--; continue; }
                var x = data.getInt32(offset, true); offset += 4;
                var y = data.getInt32(offset, true); offset += 4;
                /* Map rotation, as updateCells (Delta receiveX/receiveY): sendPosition
                 * mirrors the cursor back, so raw x/y would invert steering. */
                if (window.legendmod.vector[window.legendmod.vnr][0]) x = this.translateX(x);
                if (window.legendmod.vector[window.legendmod.vnr][1]) y = this.translateY(y);
                var size = data.getUint16(offset, true); offset += 2;
                var flags = data.getUint8(offset++);
                var extFlags = (flags & 0x80) ? data.getUint8(offset++) : 0;

                var isVirus = !!(flags & 0x01);
                var isEjected = !!(flags & 0x20);
                var hasName = !!(flags & 0x08);
                var hasAccountID = !!(extFlags & 0x04);
                var hasNickColor = !!(extFlags & 0x08);
                /* Delta: food = (0x20 | 0x40) without name/nick colour/account.
                 * Ejected mass (0x20) stays a normal cell here, as LM draws it. */
                var isFood = !isVirus && !isEjected && !!(flags & 0x40) && !hasName && !hasNickColor && !hasAccountID;

                var accountID = null;
                if (hasAccountID) { accountID = data.getUint32(offset, true); offset += 4; }
                if (hasNickColor) offset += 3; // nick colour r,g,b (unused)

                var color = null;
                if (flags & 0x02) {
                    var r = data.getUint8(offset++);
                    var g = data.getUint8(offset++);
                    var b = data.getUint8(offset++);
                    color = this.rgb2Hex(~~(0.9 * r), ~~(0.9 * g), ~~(0.9 * b));
                }
                var skin = (flags & 0x04) ? encode() : null;
                var name = '', namePresent = false;
                if (hasName) {
                    name = encode(); namePresent = true;
                }
                if (hasName) {
                    try { name = window.decodeURIComponent(escape(name)); } catch (e) { }
                }
                if (skin || namePresent) {
                    this.vanillaskins(name, skin, color);
                }

                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                /** @type {LmCell | null} */
                var cellObj: LmCell | null = null;
                if (this.indexedCells.hasOwnProperty(id)) {
                    cellObj = /** @type {LmCell} */ ((this.indexedCells[id]) as LmCell);
                    /* ejected mass keeps no account: DualInfo (opcode 161) never adopts it */
                    if (accountID || isEjected) cellObj._garixAccountID = isEjected ? undefined : (accountID as number);
                    if (color && !cellObj.isFood && !cellObj.isVirus) cellObj.color = color;
                    this._lmGarixReconcileOwn(cellObj, id, accountID, color, isFood, isVirus, isEjected);
                } else {
                    cellObj = new (ogarbasicassembly as LmCellConstructor)(id, x, y, size, color, isFood ? 1 : 0, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                    if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                    cellObj.time = this.time;
                    cellObj.spectator = false;
                    if (accountID && !isEjected) cellObj._garixAccountID = accountID;
                    if (!isFood) {
                        if (isVirus && defaultmapsettings.virusesRange) {
                            indexedPush(this.viruses, cellObj, '_virusIdx');
                        }
                        indexedPush(this.cells, cellObj, '_cellsIdx');
                        this._cellsDirty = true;
                    } else {
                        indexedPush(this.food, cellObj, '_foodIdx');
                    }
                    this.indexedCells[id] = cellObj;
                    cellObj.isFood = isFood ? 1 : 0;
                    cellObj.isVirus = isVirus;
                    this._lmGarixReconcileOwn(cellObj, id, accountID, color, isFood, isVirus, isEjected);
                }
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                /* #146 LM-B33: the record's ejected flag on the cell, as updateCells and Sigmally set it (the
                 * Liquid, multibox, spectate and HUD readers of isEjected); it stays a normal, non-food cell */
                cellObj.isEjected = isEjected;
                if (cellObj.isPlayerCell) name = this.playerNick;
                if (name || namePresent) cellObj.targetNick = name;
                if (skin) cellObj.skin = skin;
                cellObj.startX = cellObj.x;
                cellObj.startY = cellObj.y;
                cellObj.startSize = cellObj.size;
                cellObj.targetX = x;
                cellObj.targetY = y;
                cellObj.targetSize = size;
                cellObj.updateTime = this.time || Date.now();
            }

            // 3. Remove list (UInt16 count, an id 0 ends it early: the count may then be
            // bigger than the packet, the walk found that 0 inside it)
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            var removeCount = data.getUint16(offset, true); offset += 2;
            for (var ri = 0; ri < removeCount && this._lmWuSame(_txSock, _txSeq, _txWorld); ri++) {
                var removeID = data.getUint32(offset, true); offset += 4;
                if (removeID === 0) break;
                /** @type {LmCell | undefined} */
                var rcell: LmCell | undefined = this.indexedCells[removeID];
                if (rcell) rcell.removeCell();
                else if (this._lmOwnForgetId) this._lmOwnForgetId(/** @type {CellId} */ ((removeID) as CellId));
            }
            /* bytes after the remove list (padding, extensions) are left as they are.
             * A world update for the freeze detector (drawRender.render): only a whole one */
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            this._lmLastWorldUpdate = Date.now();
            if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.commit(this); } catch (e) { } } /* an accepted world update in the role timing (profiler-net.js) */
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            if (window._lmHooks && window._lmHooks.has('worldCommitted')) window._lmHooks.emit('worldCommitted', { conn: this, cells: this.playerCells, pop: false }); /* an accepted update: the merge timing follows it (mergetimer.js) */

            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            // Death check (eat / remove records may have ended the life)
            if (this.removePlayerCell && !this.playerCells.length) {
                /* application.switchToNextLivingUnit never existed, so this always forced unit 1
                 * and skipped the death handling. Like updateCells: end the game and let
                 * onPlayerDeath() switch to the first living unit. The menu only when nothing of
                 * ours lives (lmMbDeathMenuDue): with "Auto-switch focus after death" off it
                 * opened while a unit still played. */
                var _lmGxMb = defaultmapsettings.mbSwitchAfterDeath && LM.playerCellsMulti && LM.playerCellsMulti.length;
                this.play = false;
                application.onPlayerDeath();
                if (!this._lmWuSame(_txSock, _txSeq)) return false;
                if (_lmGxMb) this.removePlayerCell = false;
                if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) application.showMenu(300, 'death-normal');
            }
            if (window.autoPlay && legendmod.play) calcTarget();
            return this._lmWuSame(_txSock, _txSeq);
        },
        /* A Garix / Sigmally / agar.io / Expanding Land / private server cell update (opcode 16) that was cut short or did not end where
         * its counts and terminators say: counted in _lmWuBadN (the console line gives it) and named in
         * the console at most every 5 s. Only the server name and the count are logged, never
         * packet bytes. Rare: nothing runs for a complete update. */
        /** @param {string} server */
        _lmWuIncomplete(server: string) {
            this._lmWuBadN = (this._lmWuBadN || 0) + 1;
            window.lmCounters && window.lmCounters.inc('invalidPackets');
            var now = Date.now();
            if ((this._lmWuBadAt || 0) > now - 5000) return;
            this._lmWuBadAt = now;
            /* Reuse the warning cadence: one bounded diagnostic sample, not one report per rejected
             * update. The opcode is the decoded logical world update; outer framing/size is unknown here. */
            try {
                if (window.lmDiag && window.lmDiag.enabled() && typeof window.lmDiagCode === 'function') {
                    var srv = this.serverType === 'expandingland' || this.serverType === 'deltio' || this.serverType === 'senpa' ||
                        this.serverType === 'garix' || this.serverType === 'sigmally' ? this.serverType : (this.integrity ? 'agario' : 'other');
                    window.lmDiagCode('world.packet-rejected', 'world-layout', undefined, {
                        cause: 'handler', op: 16, server: srv, state: this.play ? 'playing' : 'menu'
                    });
                }
            } catch (e) { /* reporting cannot change the parser outcome */ }
            console.warn('[Protocol] Incomplete ' + server + ' cell update: a count, record or end marker did not fit the packet, so none of it was applied (' + this._lmWuBadN + ' so far)');
        },
        /* ═══════════════════════════════════════════════════════════════
         * Sigmally cell update parser (opcode 16 after decode)
         * Format (from ProtocolSigmally.ts reference):
         *   Eat list:   u16 count → [u32 eater (break if 0), u32 victim]
         *   Cell loop:  u32 id (0=end) → i16 x, i16 y, u16 size,
         *               u8 flags, u8, u8, u8, utf8z,
         *               ext_flags if flags&128, color/skin/name per flags,
         *               u32 accountID if ext_flags&4
         *   Remove list: u16 count → u32 id
         * All or nothing, as updateCells: the packet is walked whole first (_lmWorldWalk,
         * _lmWuLay.sigmally) and only then applied, so a packet cut short or malformed in
         * any section changes nothing; it is counted by _lmWuIncomplete and false is
         * returned. Bytes after the remove list are ignored. Nothing here throws on a short
         * packet (onMessage calls it with no RangeError catch around it).
         * ═══════════════════════════════════════════════════════════════ */
        /** @param {DataView} data @returns {boolean} false: incomplete, nothing applied */
        _handleSigmallyCellUpdate(data: DataView): boolean {
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            var u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            var rem = this._lmWorldWalk(u8, 1, null, this._lmWuLay.sigmally);
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            if (rem < 0) {
                this._lmWuIncomplete('Sigmally');
                this.countPps();
                return false;
            }
            /* #119: a fault while it is applied leaves it uncommitted and still throws, after its
             * eats and removals are applied (_lmWuFault, as updateCells) */
            this._lmWuStep = 0;
            try {
                return this._lmSigmallyApply(data, u8);
            } catch (e) {
                if (this._lmWuSame(_txSock, _txSeq, _txWorld)) this._lmWuFault(new window.LmByteReader(data.buffer, data.byteOffset, data.byteLength), 1, rem, this._lmWuLay.sigmally);
                throw e;
            }
        },
        /* the apply of a Sigmally cell update _handleSigmallyCellUpdate walked whole */
        /** @param {DataView} data @param {Uint8Array} u8 the same bytes @returns {boolean} true */
        _lmSigmallyApply(data: DataView, u8: Uint8Array): boolean {
            var offset = 1; // skip opcode byte
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            this.megaFFAscore();
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;

            var textDecoder = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder('utf-8'));
            /* (the walk found every string's 0) */
            var encode = function () {
                var start = offset;
                while (u8[offset] !== 0) offset++;
                var slice = u8.subarray(start, offset++);
                try {
                    return decodeURIComponent(escape(textDecoder.decode(slice)));
                } catch (e) {
                    return textDecoder.decode(slice);
                }
            };

            this.time = Date.now();
            this.removePlayerCell = this._lmConsumeFaultDeath ? this._lmConsumeFaultDeath() : false;

            // Build player cell ID set for O(1) lookup
            if (!this._playerCellIDSet) {
                this._playerCellIDSet = new Set();
            } else {
                this._playerCellIDSet.clear();
            }
            if (this.playerCellIDs && this.playerCellIDs.length) {
                for (var _pidx = 0; _pidx < this.playerCellIDs.length; _pidx++) {
                    this._playerCellIDSet.add(this.playerCellIDs[_pidx]);
                }
            }

            // 1. Eat events: u16 count, then [u32 eater, u32 victim]; eater 0 ends the list
            // (the count may then be bigger than the packet, the walk found that 0 inside it).
            var eatCount = data.getUint16(offset, true);
            offset += 2;
            for (var ei = 0; ei < eatCount && this._lmWuSame(_txSock, _txSeq, _txWorld); ei++) {
                var eaterID = data.getUint32(offset, true);
                if (eaterID === 0) { offset += 4; break; }
                var victimID = data.getUint32(offset + 4, true);
                offset += 8;
                /** @type {LmCell | undefined} */
                var eater: LmCell | undefined = this.indexedCells[eaterID];
                /** @type {LmCell | undefined} */
                var victim: LmCell | undefined = this.indexedCells[victimID];
                if (victim) {
                    if (eater) {
                        victim.targetX = eater.x;
                        victim.targetY = eater.y;
                        victim.targetSize = victim.size;

                    }
                    // moveCell() interpolates start -> target from updateTime:
                    // start from the rendered state, not the previous packet.
                    victim.startX = victim.x;
                    victim.startY = victim.y;
                    victim.startSize = victim.size;
                    victim.time = victim.updateTime = this.time;
                    victim.removeCell(true);
                } else if (this._lmOwnForgetId) {
                    this._lmOwnForgetId(/** @type {CellId} */ ((victimID) as CellId));
                }
            }
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            this._lmWuStep = 1; /* the eats are applied (_lmWuFault) */

            // 2. Cell update/add loop: u32 id (0 = terminator)
            for (; this._lmWuSame(_txSock, _txSeq, _txWorld);) {
                var id = /** @type {CellId} the main connection: the id as sent */ ((data.getUint32(offset, true)) as CellId); offset += 4;
                if (id === 0) break;

                // Sigmally uses Int16 for x,y (not Int32 like agar.io)
                var x = data.getInt16(offset, true); offset += 2;
                var y = data.getInt16(offset, true); offset += 2;
                /* Map rotation, as updateCells and opcode 17 (Delta receiveX/receiveY). */
                if (window.legendmod.vector[window.legendmod.vnr][0]) x = this.translateX(x);
                if (window.legendmod.vector[window.legendmod.vnr][1]) y = this.translateY(y);
                var size = data.getUint16(offset, true); offset += 2;

                var flags = data.getUint8(offset++);

                // 3 mystery bytes + 1 zero-terminated string (Sigmally-specific)
                offset++; // u8 unknown
                offset++; // u8 boolean g
                offset++; // u8 boolean p
                encode(); // string v (unknown purpose, skip)

                var ext_flags = (flags & 128) ? data.getUint8(offset++) : 0;

                var isVirus = !!(flags & 1) || !!(flags & 16);
                var isEjected = !!(flags & 32);
                var isFood = 0;

                var color = null;
                var skin = null;
                var name = '';
                var namePresent = false;

                if (flags & 2) {
                    // Has color
                    var r = data.getUint8(offset++);
                    var g = data.getUint8(offset++);
                    var b = data.getUint8(offset++);
                    color = this.rgb2Hex(~~(0.9 * r), ~~(0.9 * g), ~~(0.9 * b));
                }

                if (flags & 4) {
                    // Has skin
                    skin = encode();
                    // Sigmally skins: "1%skinname" → full URL
                    if (skin && skin.startsWith('1%')) {
                        skin = 'https://sigmally.com/static/skins/' + skin.slice(2) + '.png';
                    }
                }

                if (flags & 8) {
                    // Has name
                    name = encode();
                    namePresent = true;
                }

                // Food detection: small nameless non-virus cells
                if (size <= 30 && !isVirus && !name) isFood = 1;
                if (ext_flags & 1) isFood = 1;

                // ext_flags & 4 → accountID (u32, not used here; read so a truncated packet still throws here)
                if (ext_flags & 4) {
                    data.getUint32(offset, true); offset += 4;
                }

                if (skin || namePresent) {
                    if (this.gameMode !== ':teams') {
                        this.vanillaskins(name, skin, color);
                    }
                }

                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                // Create or update cell
                /** @type {LmCell | undefined} */
                var cellObj: LmCell | undefined = this.indexedCells[id];
                if (cellObj) {
                    // Existing cell: update color if not food/virus
                    if (color && !cellObj.isFood && !cellObj.isVirus) {
                        cellObj.color = color;
                    }
                } else {
                    // New cell
                    cellObj = new (ogarbasicassembly as LmCellConstructor)(id, x, y, size, color, isFood, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                    if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                    cellObj.time = this.time;
                    cellObj.spectator = false;
                    if (!isFood) {
                        if (isVirus && defaultmapsettings.virusesRange) {
                            indexedPush(this.viruses, cellObj, '_virusIdx');
                        }
                        indexedPush(this.cells, cellObj, '_cellsIdx');
                        this._cellsDirty = true;

                        var isOwnPlayerCell = this._playerCellIDSet ? this._playerCellIDSet.has(id) : (this.playerCellIDs.indexOf(id) !== -1);
                        /* a queued own id that arrives as ejected mass: forgotten below (#146 LM-B35) */
                        if (isEjected) isOwnPlayerCell = false;
                        if (!isEjected && isOwnPlayerCell && lmIdxOf(this.playerCells, cellObj, '_playerIdx') === -1) {
                            cellObj.isPlayerCell = true;
                            cellObj.rawServerColor = color;
                            this.playerColor = color || this.playerColor;
                            cellObj.color = this.playerColor || color;
                            this.playerRawServerColor = color;
                            indexedPush(this.playerCells, cellObj, '_playerIdx');
                            lmTimeAlive(this, this.playerCells.length); /* the first own cell starts the time alive */
                            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                        }
                    } else {
                        indexedPush(this.food, cellObj, '_foodIdx');
                    }
                    this.indexedCells[id] = cellObj;
                }

                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                if (cellObj.isPlayerCell) {
                    name = this.playerNick;
                }
                if (name || namePresent) {
                    cellObj.targetNick = name;
                }
                cellObj.startX = cellObj.x;
                cellObj.startY = cellObj.y;
                cellObj.startSize = cellObj.size;
                cellObj.targetX = x;
                cellObj.targetY = y;
                cellObj.targetSize = size;
                cellObj.updateTime = this.time || Date.now();
                cellObj.isFood = isFood;
                cellObj.isVirus = isVirus;
                cellObj.isEjected = isEjected;
                if (isEjected) {
                    /* #146 LM-B35: an own cell (or a queued own id) now flagged ejected leaves the own cells
                     * as a revoked one (playerCells, the own ids, the last cell's death at the check below) */
                    if (cellObj.isPlayerCell || cellObj._playerIdx >= 0 || (this._playerCellIDSet ? this._playerCellIDSet.has(id) : this.playerCellIDs.indexOf(id) !== -1)) this._lmGarixOwnRevoke(cellObj);
                    cellObj.isPlayerCell = false;
                    cellObj.targetNick = '';
                    cellObj.skin = null;
                }
                if (skin && !isEjected) {
                    cellObj.skin = skin;
                }
            }

            // 3. Remove events: u16 count, then u32 per cell (no id 0 end, as Delta reads it)
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            var removeCount = data.getUint16(offset, true); offset += 2;
            for (var ri = 0; ri < removeCount && this._lmWuSame(_txSock, _txSeq, _txWorld); ri++) {
                var removeID = data.getUint32(offset, true); offset += 4;
                /** @type {LmCell | undefined} */
                var rcell: LmCell | undefined = this.indexedCells[removeID];
                if (rcell) rcell.removeCell();
                else if (this._lmOwnForgetId) this._lmOwnForgetId(/** @type {CellId} */ ((removeID) as CellId));
            }
            /* a world update for the freeze detector (drawRender.render): only a whole one */
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            this._lmLastWorldUpdate = Date.now();
            if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.commit(this); } catch (e) { } } /* an accepted world update in the role timing (profiler-net.js) */
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            if (window._lmHooks && window._lmHooks.has('worldCommitted')) window._lmHooks.emit('worldCommitted', { conn: this, cells: this.playerCells, pop: false }); /* an accepted update: the merge timing follows it (mergetimer.js) */

            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            // Death check (eat / remove records may have ended the life)
            if (this.removePlayerCell && !this.playerCells.length) {
                this.play = false;
                application.onPlayerDeath();
                if (!this._lmWuSame(_txSock, _txSeq)) return false;
                /* same gate as updateCells: the menu only when nothing of ours lives */
                if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) {
                    application.showMenu(300, 'death-normal');
                }
                window.userBots.isAlive = false;
                if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
            }
            if (window.autoPlay && legendmod.play) calcTarget();
            this.countPps();
            return this._lmWuSame(_txSock, _txSeq);
        },
        /* ═══════════════════════════════════════════════════════════════
         * Sigmally leaderboard (opcode 49 after decode)
         * Format: [u32 count] then per entry:
         *   [u32 id][utf8z nick][u32 unknown][u32 unknown]
         * id === 1 means the entry is the local player.
         * ═══════════════════════════════════════════════════════════════ */
        /** @param {DataView} data */
        _handleSigmallyLeaderboard(data: DataView) {
            var offset = 1; // skip opcode
            var textDecoder = window._textDecoderSIMD || (window._textDecoderSIMD = new TextDecoder('utf-8'));
            /* a nick with no terminator before the end: the row is cut */
            var cut = false;
            var encode = function () {
                var start = offset;
                while (offset < data.byteLength && data.getUint8(offset) !== 0) offset++;
                var slice = new Uint8Array(data.buffer, data.byteOffset + start, offset - start);
                if (offset < data.byteLength) offset++; else cut = true;
                try {
                    return decodeURIComponent(escape(textDecoder.decode(slice)));
                } catch (e) {
                    return textDecoder.decode(slice);
                }
            };

            /* A board cut short (count, a row, a name terminator or a row's two u32 missing) or with
             * more than 200 rows keeps the previous board and rank: the rows are read into a list
             * first and replace the board only when every row was there (as opcode 49/53) */
            if (offset + 4 > data.byteLength) { lmGhostRowsBoardCut(this); return; }
            var count = data.getUint32(offset, true); offset += 4;
            if (count > 200) { lmGhostRowsBoardCut(this); return; } // sanity

            var rows = [], position = 0;
            for (var i = 0; i < count; i++) {
                if (offset + 4 > data.byteLength) { cut = true; break; }
                var id = data.getUint32(offset, true); offset += 4;
                var nick = encode();
                // Skip two unknown u32 values per entry
                if (cut || offset + 8 > data.byteLength) { cut = true; break; }
                offset += 8;

                var isMe = (id === 1);
                if (isMe) {
                    nick = this.playerNick;
                    position = i + 1;
                }

                rows.push({
                    nick: nick,
                    id: isMe ? 'isPlayer' : id,
                    isFriend: false,
                    isFBFriend: false
                });
            }
            if (cut) { lmGhostRowsBoardCut(this); return; }

            this.leaderboard = rows;
            this.playerPosition = position;
            lmGhostRowsBoard(this);
            this.handleLeaderboard();
        },
    });
    window._lmCore_world_private_updates = true;
})();
