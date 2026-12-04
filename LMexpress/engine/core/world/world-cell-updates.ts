// @ts-check
/* world-cell-updates.js — Cell updates (Agar, Garix, Sigmally), death detection, cursor & LM.init.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (vanillaskins..init).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /** @param {string | null | undefined} y the name @param {string | null | undefined} g the skin id sent with the cell
         * @param {string | null} [cellColor] */
        vanillaskins(y: string | null | undefined, g: string | null | undefined, cellColor?: string | null) {
            try {
                if (!y && !g) return;
                var playerKey = /** @type {string} one of them is set (checked above) */ ((y || g) as string);
                if (LM.gameMode === ":party" && cellColor) {
                    playerKey = playerKey + cellColor;
                }

                /*
                 * A skin sent with a cell (g) belongs to that cell, not to its name:
                 * it is cached under the skin id and drawn from cell.skin
                 * (getCustomSkin). It used to be written under the player's name, so
                 * players sharing a name (common on agar.io, and both units of a
                 * multibox) overwrote each other on every packet and their skins kept
                 * switching. Only skins that come from the name itself (flag names,
                 * name skins) are stored under the name.
                 *
                 * nickSkinSeen keeps the last skin seen per name for places that only
                 * have a name (ghost cells / top players); it is never used for a cell.
                 * It belongs to the server: flushSkinsMap starts it over with customSkinsMap,
                 * and it starts over at 5000 names (_lmNickSkinSeenN) like the other skin memos.
                 *
                 * Fast path: skin id (or, without one, the name) already resolved.
                 */
                var seen = application.nickSkinSeen;
                if (!seen || !(application._lmNickSkinSeenN < 5000)) {
                    seen = application.nickSkinSeen = /** @type {Record<string, string>} */ ((Object.create(null)) as Record<string, string>);
                    application._lmNickSkinSeenN = 0;
                }
                var known = g ? application.customSkinsMap[g] : application.customSkinsMap[playerKey];
                if (known) {
                    if (y) {
                        if (!(playerKey in seen)) application._lmNickSkinSeenN++;
                        seen[playerKey] = known;
                    }
                    return;
                }

                var skinUrl = null;
                var isAnimated = false;
                var fromName = false;
                var lowerName = y && typeof y === 'string' ? LowerCase(y) : '';
                var skinRes = _lmSkinRes();

                /* Build O(1) flag/free-skin indexes only when their source arrays change. */
                var resolverCache = window._lmVanillaSkinResolverCache;
                var flagSource = window.legendflags || (typeof legendflags !== 'undefined' ? legendflags : []);
                var freeSource = window.FreeSkins || [];
                var flagsLength = flagSource.length;
                var freeLength = freeSource.length;
                if (!resolverCache ||
                    resolverCache.flagSource !== flagSource ||
                    resolverCache.freeSource !== freeSource ||
                    resolverCache.flagsLength !== flagsLength ||
                    resolverCache.freeLength !== freeLength) {
                    resolverCache = {
                        flagSource: flagSource,
                        freeSource: freeSource,
                        flagsLength: flagsLength,
                        freeLength: freeLength,
                        flags: Object.create(null),
                        free: Object.create(null)
                    };

                    for (var fi = 0; fi < flagSource.length; fi++) {
                        resolverCache.flags[String(flagSource[fi]).toLowerCase()] = true;
                    }

                    for (var fs = 0; fs < freeSource.length; fs++) {
                        var freeSkin = freeSource[fs];
                        if (freeSkin && freeSkin.id && freeSkin.image) {
                            resolverCache.free[String(freeSkin.id).toLowerCase()] = freeSkin.image;
                        }
                    }
                    window._lmVanillaSkinResolverCache = resolverCache;
                }

                /* 1. Direct HTTP/HTTPS skin URL */
                if (g && typeof g === 'string' && (g.startsWith('http://') || g.startsWith('https://'))) {
                    skinUrl = g;
                }
                /*
                 * 2-4. Explicit cell skin id (by LMexpress/engine/skinresolver.js classify): uploaded custom
                 * (skin_custom_*, %custom*, a number), level, premium/spine (VanillaSkinUrlMap). Must run
                 * BEFORE name-based flag/free fallbacks so a player named e.g. "usa" with an explicit
                 * official drawing keeps their drawing rather than the flag.
                 */
                else if (g && typeof g === 'string') {
                    var gKind = skinRes.classify(g);
                    if (gKind === 'custom') skinUrl = skinRes.custom(g);
                    else if (gKind === 'level') {
                        isAnimated = true;
                        skinUrl = skinRes.idUrl(g) || skinRes.level(g);
                    }
                    else if (gKind === 'premium' || gKind === 'spine') skinUrl = skinRes.idUrl(g);
                }
                /* 5. Flag skins (name-based fallback when no explicit cell skin resolved) */
                if (!skinUrl && lowerName && resolverCache.flags[lowerName]) {
                    skinUrl = skinRes.flag(lowerName);
                    fromName = true;
                }
                /* 6. Free skins map */
                else if (!skinUrl && lowerName && resolverCache.free[lowerName]) {
                    skinUrl = skinRes.vanilla(resolverCache.free[lowerName]);
                    fromName = true;
                }
                /* 7. Fallback lookup by player nick (y) if neither g nor flag/free resolved */
                else if (!skinUrl && y && typeof y === 'string' && window.VanillaSkinUrlMap) {
                    var cleanY = lowerName || y.toLowerCase().trim();
                    skinUrl = window.VanillaSkinUrlMap[cleanY] || window.VanillaSkinUrlMap['%' + cleanY];
                    fromName = !!skinUrl;
                }

                if (skinUrl) {
                    if (fromName) {
                        /* the name decides this skin: same for everyone with that name. It never
                         * replaces a skin already set for the name (a teammate "bait" with a Legend
                         * custom skin showed the "bait" flag once his cell came with a skin id). */
                        if (y && application.customSkinsMap[y]) {
                            if (!(playerKey in seen)) application._lmNickSkinSeenN++;
                            seen[playerKey] = application.customSkinsMap[y];
                            return;
                        }
                        /* cacheCustomSkin stores and loads it (core.registerSkin cached it again, as a
                         * custom skin, and kept every such name of every server in
                         * window.customskinsarray; the leaderboard handler then cached the last of
                         * them again as a custom skin, shown with agar.io skins off) */
                        if (isAnimated && !application.customSkinsCache.hasOwnProperty(skinUrl)) {
                            application.loadSkin(application.customSkinsCache, skinUrl, true);
                        }
                        if (y) {
                            window.lastusednameforskin = y;
                            application.cacheCustomSkin(y, cellColor || '#000000', skinUrl, true);
                        }
                        if (playerKey && playerKey !== y) {
                            application.cacheCustomSkin(playerKey, cellColor || '#000000', skinUrl, true);
                        }
                    } else if (g) {
                        /* this cell's own skin: keyed strictly by the exact skin id (no nickname aliases) */
                        if (typeof application.registerSkinId === 'function') {
                            application.registerSkinId(g, skinUrl, skinUrl !== g, isAnimated);
                        } else {
                            var _resolvedG = application.checkSkinURL ? application.checkSkinURL(skinUrl) : skinUrl;
                            if (_resolvedG) {
                                if (typeof application._lmSkinSet === 'function') application._lmSkinSet(g, _resolvedG, skinUrl !== g);
                                else application.customSkinsMap[g] = _resolvedG;
                                if (application.loadSkin && !application.customSkinsCache.hasOwnProperty(_resolvedG)) {
                                    application.loadSkin(application.customSkinsCache, _resolvedG, isAnimated || undefined);
                                }
                            }
                        }
                    }
                    if (y) {
                        if (!(playerKey in seen)) application._lmNickSkinSeenN++;
                        seen[playerKey] = skinUrl;
                    }
                }
            } catch (eVanilla) {
                console.error('[OGARIO SKIN ERROR] Failed resolving skin for name/skin:', y, g, eVanilla);
            }
        },
        //Sonia3 Adding three below functions
        /** @param {number} x @returns {number} */
        translateX(x: number): number {
            return this.mapMaxX - (x - this.mapMinX);
        },
        /** @param {number} x @returns {number} */
        translateY(x: number): number {
            return this.mapMaxY - (x - this.mapMinY);
        },
        /** @param {number} x @returns {number} */
        untranslateX(x: number): number {
            return 0 - (x - this.mapMaxX + this.mapMinX);
        },
        /** @param {number} x @returns {number} */
        untranslateY(x: number): number {
            return 0 - (x - this.mapMaxY + this.mapMinY);
        },
        /** @param {number} x @param {number} y @returns {number} the quadrant (0-3, 4: none) */
        calculatebgpi(x: number, y: number): number {
            var ofs = 150;
            //var ofs = 1;
            var calc = (x < this.mapMidX + ofs && x > this.mapMidX - ofs) || (y < this.mapMidY + ofs && y > this.mapMidY - ofs) ? 4 : x >= this.mapMidX && y < this.mapMidY ? 0 : x < this.mapMidX && y < this.mapMidY ? 1 : x < this.mapMidX && y >= this.mapMidY ? 2 : 3;
            //var calc = (x < this.mapOffsetX + ofs && x > this.mapOffsetX - ofs) || (y < this.mapOffsetY + ofs && y > this.mapOffsetY - ofs) ? 4 : x >= this.mapOffsetX && y < this.mapOffsetY ? 0 : x < this.mapOffsetX && y < this.mapOffsetY ? 1 : x < this.mapOffsetX && y >= this.mapOffsetY ? 2 : 3;
            if ((window.legendmod.lbgpi === 4 || calc === 4 || window.legendmod.lbgpi === calc) && window.legendmod.delstate < 0) {
                window.legendmod.lbgpi = calc;
                return calc;
            } else if (window.legendmod.lbgpi != calc) {
                window.legendmod.delstate = 0;
                window.legendmod.lbgpi = calc;
                return 4;
            } else {
                window.legendmod.lbgpi = calc;
                return 4;
            }
        },
        //https://github.com/NuclearC/agar.io-protocol
        megaFFAscore() {
            if (this.connectionIntegrity) {
                this.totalPlayerMass += this.playerMass
            }
        },
        /** @param {number} x1 @param {number} y1 @param {string} color1 @param {number} length
         * @param {string} sender @param {boolean} moreAnimation */
        sendWaves(x1: number, y1: number, color1: string, length: number, sender: string, moreAnimation: boolean) {
            var wave = /** @type {LmWave} the other fields are set below */ (({
                x: x1,
                y: y1
            }) as LmWave)
            wave.time = Date.now();
            wave.color = color1;
            wave.wavelength = length;
            wave.sender = sender
            wave.moreAnimation = moreAnimation
            this.Waves.push(wave)
        },
        /** @param {number} x1 @param {number} y1 @param {string} color1 @param {number} length
         * @param {string} sender @param {boolean} moreAnimation */
        changeWaves(x1: number, y1: number, color1: string, length: number, sender: string, moreAnimation: boolean) {
            if (this.Waves && this.Waves[0] && this.Waves[0].sender === sender) {
                this.Waves[0].x = x1
                this.Waves[0].y = y1
                this.Waves[0].color = color1;

                this.Waves[0].wavelength = length;
                this.Waves[0].moreAnimation = moreAnimation
            }
        },
        /* ===== Garix UpdateNodes — Protocol 6 format =====
         * Handshake sends protocol 1, server converts to 6 internally.
         * Layout: see the node records below (two sections, each ended by id 0).
         * All or nothing, as updateCells: the packet is walked whole first (_lmWorldWalk,
         * _lmWuLay.garix) and only then applied, so a packet cut short or malformed in any
         * section changes nothing; it is counted by _lmWuIncomplete and false is returned. */
        /** @param {DataView} data @param {number} offset @returns {boolean} false: incomplete, nothing applied */
        garixUpdateCells(data: DataView, offset: number): boolean {
            if (this._lmWorldWalk(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset, null, this._lmWuLay.garix) < 0) {
                this._lmWuIncomplete('Garix');
                return false;
            }
            this.megaFFAscore();
            // UTF-8z string reader (null-terminated; the walk found the 0)
            var encode = function () {
                for (var text = '', ch; (ch = data.getUint8(offset++)) !== 0;) text += String.fromCharCode(ch);
                return text;
            };
            this.time = Date.now();
            this.removePlayerCell = false;

            // 1. Eat list: [u16 count][u32 eater, u32 eaten] x count
            var eatCount = data.getUint16(offset, true); offset += 2;
            for (var ei = 0; ei < eatCount; ei++) {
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
                }
            }

            // 2. Node records, Delta GarixProtocol case 16 layout: two sections
            // (updated, then added), each ended by id 0. Per node:
            //   [u32 id][i32 x][i32 y][u16 size][u8 flags]
            //   [u8 ext_flags if flags & 0x80]
            //   [u32 accountID if ext & 0x04][u24 nick colour if ext & 0x08]
            //   [rgb if flags & 0x02][skin\0 if 0x04][name\0 if 0x08]
            // flags: 0x01 virus, 0x10 agitated, 0x20 ejected, 0x40 other food.
            // accountID is the owner's tab id from opcode 161 (own cells).
            for (var sections = 2; sections;) {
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

                /** @type {LmCell | null} */
                var cellObj: LmCell | null = null;
                if (this.indexedCells.hasOwnProperty(id)) {
                    cellObj = /** @type {LmCell} */ ((this.indexedCells[id]) as LmCell);
                    if (color && !cellObj.isFood && !cellObj.isVirus) cellObj.color = color;
                } else {
                    /* Own cell: the owner accountID is one of our tab ids (Delta giveCellToUnit). */
                    if (accountID && !isEjected && (accountID === this.garixTabID1 || accountID === this.garixTabID2) &&
                        (this._playerCellIDSet ? !this._playerCellIDSet.has(id) : this.playerCellIDs.indexOf(id) === -1)) {
                        this.playerCellIDs.push(id);
                        if (this._playerCellIDSet) this._playerCellIDSet.add(id);
                        if (!this.play) {
                            this._lmLife = (this._lmLife || 0) + 1; /* a new life (lifeGeneration) */
                            this.play = true;
                            this._lmSpawnEndsSpectate();
                            application.hideMenu();
                            this.playerColor = null;
                            application.onPlayerSpawn();
                            window.userBots.isAlive = true;
                            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
                        }
                    }
                    cellObj = new (ogarbasicassembly as LmCellConstructor)(id, x, y, size, color, isFood ? 1 : 0, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                    cellObj.time = this.time;
                    cellObj.spectator = false;
                    if (!isFood) {
                        if (isVirus && defaultmapsettings.virusesRange) {
                            indexedPush(this.viruses, cellObj, '_virusIdx');
                        }
                        indexedPush(this.cells, cellObj, '_cellsIdx');
                        this._cellsDirty = true;
                        if (!isEjected && (this._playerCellIDSet ? this._playerCellIDSet.has(id) : this.playerCellIDs.indexOf(id) != -1) && lmIdxOf(this.playerCells, cellObj, '_playerIdx') === -1) {
                            cellObj.isPlayerCell = true;
                            this.playerColor = color;
                            cellObj.color = color;
                            indexedPush(this.playerCells, cellObj, '_playerIdx');
                            lmTimeAlive(this, this.playerCells.length); /* the first own cell starts the time alive */
                        }
                    } else {
                        indexedPush(this.food, cellObj, '_foodIdx');
                    }
                    this.indexedCells[id] = cellObj;
                    cellObj.isFood = isFood ? 1 : 0;
                    cellObj.isVirus = isVirus;
                }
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
            var removeCount = data.getUint16(offset, true); offset += 2;
            for (var ri = 0; ri < removeCount; ri++) {
                var removeID = data.getUint32(offset, true); offset += 4;
                if (removeID === 0) break;
                /** @type {LmCell | undefined} */
                var rcell: LmCell | undefined = this.indexedCells[removeID];
                if (rcell) rcell.removeCell();
            }
            /* bytes after the remove list (padding, extensions) are left as they are.
             * A world update for the freeze detector (drawRender.render): only a whole one */
            this._lmLastWorldUpdate = Date.now();
            if (window.MergeTimerController) window.MergeTimerController.onWorldCommit(this, this.playerCells, false); /* merge timing (LMexpress/engine/mergetimer.js): an accepted update */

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
                if (_lmGxMb) this.removePlayerCell = false;
                if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) application.showMenu(300);
            }
            if (window.autoPlay && legendmod.play) calcTarget();
            return true;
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
            if (this._lmWuBadAt > now - 5000) return;
            this._lmWuBadAt = now;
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
            var offset = 1; // skip opcode byte
            var u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            if (this._lmWorldWalk(u8, offset, null, this._lmWuLay.sigmally) < 0) {
                this._lmWuIncomplete('Sigmally');
                this.countPps();
                return false;
            }
            this.megaFFAscore();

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
            this.removePlayerCell = false;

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
            for (var ei = 0; ei < eatCount; ei++) {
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
                }
            }

            // 2. Cell update/add loop: u32 id (0 = terminator)
            for (; ;) {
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

                // ext_flags & 4 → accountID
                var accountID = null;
                if (ext_flags & 4) {
                    accountID = data.getUint32(offset, true); offset += 4;
                }

                if (skin || namePresent) {
                    if (this.gameMode !== ':teams') {
                        this.vanillaskins(name, skin, color);
                    }
                }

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
                    cellObj.time = this.time;
                    cellObj.spectator = false;
                    if (!isFood) {
                        if (isVirus && defaultmapsettings.virusesRange) {
                            indexedPush(this.viruses, cellObj, '_virusIdx');
                        }
                        indexedPush(this.cells, cellObj, '_cellsIdx');
                        this._cellsDirty = true;

                        var isOwnPlayerCell = this._playerCellIDSet ? this._playerCellIDSet.has(id) : (this.playerCellIDs.indexOf(id) !== -1);
                        if (isEjected) {
                            isOwnPlayerCell = false;
                            if (this._playerCellIDSet) this._playerCellIDSet.delete(id);
                        }
                        if (!isEjected && isOwnPlayerCell && lmIdxOf(this.playerCells, cellObj, '_playerIdx') === -1) {
                            cellObj.isPlayerCell = true;
                            cellObj.rawServerColor = color;
                            this.playerColor = color || this.playerColor;
                            cellObj.color = this.playerColor || color;
                            this.playerRawServerColor = color;
                            indexedPush(this.playerCells, cellObj, '_playerIdx');
                            lmTimeAlive(this, this.playerCells.length); /* the first own cell starts the time alive */
                        }
                    } else {
                        indexedPush(this.food, cellObj, '_foodIdx');
                    }
                    this.indexedCells[id] = cellObj;
                }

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
                    cellObj.isPlayerCell = false;
                    cellObj.targetNick = '';
                    cellObj.skin = null;
                }
                if (skin && !isEjected) {
                    cellObj.skin = skin;
                }
            }

            // 3. Remove events: u16 count, then u32 per cell (no id 0 end, as Delta reads it)
            var removeCount = data.getUint16(offset, true); offset += 2;
            for (var ri = 0; ri < removeCount; ri++) {
                var removeID = data.getUint32(offset, true); offset += 4;
                /** @type {LmCell | undefined} */
                var rcell: LmCell | undefined = this.indexedCells[removeID];
                if (rcell) rcell.removeCell();
            }
            /* a world update for the freeze detector (drawRender.render): only a whole one */
            this._lmLastWorldUpdate = Date.now();
            if (window.MergeTimerController) window.MergeTimerController.onWorldCommit(this, this.playerCells, false); /* merge timing (LMexpress/engine/mergetimer.js): an accepted update */

            // Death check (eat / remove records may have ended the life)
            if (this.removePlayerCell && !this.playerCells.length) {
                this.play = false;
                application.onPlayerDeath();
                /* same gate as updateCells: the menu only when nothing of ours lives */
                if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) {
                    application.showMenu(300);
                }
                window.userBots.isAlive = false;
                if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
            }
            if (window.autoPlay && legendmod.play) calcTarget();
            this.countPps();
            return true;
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
        /* mainPlayerDeadMbActive drops the dead main client's world updates while a multibox
         * unit plays. It was only cleared on spawn/spectate/connect: when the unit then died or
         * disconnected too, nothing updated the screen (frozen world) until Play. Release it once
         * the unit has had no cells for 1.5 s. */
        _lmKeepMainSuppressed() {
            var now = Date.now();
            /* MB-R23 fix: filter removed cells — a stale array with only removed entries
             * kept the main client suppressed indefinitely (frozen world). */
            if (this.playerCellsMulti && this.playerCellsMulti.length) {
                var hasLiving = false;
                for (var ci = 0; ci < this.playerCellsMulti.length; ci++) {
                    if (this.playerCellsMulti[ci] && !this.playerCellsMulti[ci].removed) { hasLiving = true; break; }
                }
                /* MB-R23: and a unit that holds it (lmMbMainHeld: alive and valid); the cells of a
                 * unit dead, closed or removed that are still listed hold nothing */
                if (hasLiving && lmMbMainHeld()) {
                    this._lmMultiCellsSeenAt = now;
                    return true;
                }
            }
            if (!this._lmMultiCellsSeenAt) this._lmMultiCellsSeenAt = now;
            if (now - this._lmMultiCellsSeenAt < 1500) return true;
            window.mainPlayerDeadMbActive = false;
            console.log('[LM] Multibox unit has no cells: main client world updates resumed');
            return false;
        },
        /* An Expanding Land world update (opcode 16) that is dropped (spawn transit gate, dead
         * main client while a multibox unit plays): only keeps the cell identities of updateCells
         * (_lmIdMem) current, so cells it added are not nameless and grey once updates flow again.
         * Elsewhere the identities exist only after the multibox death switch (agar.io format). */
        /** @param {LmWuBuffer} view @param {number} offset */
        _lmCellIdentityScan(view: LmWuBuffer, offset: number) {
            /** @type {Map<number, LmCellIdentity> | null | undefined} */
            var mem: Map<number, LmCellIdentity> | null | undefined = this._lmCellIdentity;
            if (!mem) return;
            /* a packet updateCells would drop (a section cut short) keeps every identity */
            var rem = this._lmWorldWalk(view, offset);
            if (rem < 0) return;
            var str = /** @param {number} at */ function (at: number) {
                for (var text = ''; view[at]; at++) text += String.fromCharCode(view[at]);
                try { return decodeURIComponent(escape(text)); } catch (e) { return text; }
            };
            var self = this, n = view.readUInt16LE(offset), i;
            for (i = 0; i < n; i++) mem.delete(view.readUInt32LE(offset + 2 + 8 * i + 4));
            this._lmWorldWalk(view, offset, /** @param {LmWuRecord} r */ function (r: LmWuRecord) {
                if (r.ext & 1) return;
                var color = null, srv = null, skin = null, name = '', named = r.name >= 0, accKnown = r.acc >= 0;
                if (r.rgb >= 0) {
                    var o = r.rgb;
                    color = self.rgb2Hex(~~(0.9 * view[o]), ~~(0.9 * view[o + 1]), ~~(0.9 * view[o + 2]));
                    /* the server's unscaled colour too, as updateCells keeps it (_lmServerColor) */
                    srv = self.rgb2Hex(view[o], view[o + 1], view[o + 2]);
                }
                if (r.skin >= 0) skin = str(r.skin);
                if (named) {
                    name = str(r.name) || '';
                    if (!LM.integrity && name && name.includes('}')) name = name.split('}')[1];
                }
                if (!(color || skin !== null || named || accKnown)) return;
                var e = /** @type {Map<number, LmCellIdentity>} checked at the top */ ((mem) as Map<number, LmCellIdentity>).get(r.id);
                if (!e) /** @type {Map<number, LmCellIdentity>} */ ((mem) as Map<number, LmCellIdentity>).set(r.id, e = { color: null, srv: null, skin: null, name: '', named: false });
                if (color) { e.color = color; e.srv = srv; }
                if (skin !== null) e.skin = skin;
                if (named) { e.name = name; e.named = true; }
                if (accKnown) { e.acc = view.readUInt32LE(r.acc); e.accKnown = true; }
            });
            for (n = view.readUInt16LE(rem), i = 0; i < n; i++) mem.delete(view.readUInt32LE(rem + 2 + 4 * i));
        },
        /* Protocol 6-10 records (private, imsolo, agar2: owner id, cell type + party code, no
         * extended flags byte) or agar.io / Expanding Land ones (extended flags, account id). */
        _lmWuLegacy() {
            return (!this.connectionIntegrity && this.serverType !== 'expandingland' && this.serverType !== 'garix') ||
                (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'private');
        },
        /* Record layouts for _lmWorldWalk, one per protocol family. head: bytes after the id, up to
         * and with the flags (fl: the flags byte in them); z: a string after them (Sigmally's v);
         * leg: protocol 6-10 extras, no extended flags byte; pre: account id (ext 4) and nick colour
         * (ext 8) before rgb (Garix), otherwise the account id after the name; sec: record sections,
         * each ended by id 0; eat0 / rem0: an id 0 may end the eat (eater, 4 bytes) / remove list
         * early, so a count bigger than the packet is fine when that 0 is inside it. */
        /** @type {LmWuLayouts} */
        _lmWuLay: {
            agar: { head: 11, fl: 10, z: 0, leg: 0, pre: 0, sec: 1, eat0: 0, rem0: 0 },
            legacy: { head: 11, fl: 10, z: 0, leg: 1, pre: 0, sec: 1, eat0: 0, rem0: 0 },
            garix: { head: 11, fl: 10, z: 0, leg: 0, pre: 1, sec: 2, eat0: 0, rem0: 1 },
            sigmally: { head: 10, fl: 6, z: 1, leg: 0, pre: 0, sec: 1, eat0: 1, rem0: 0 }
        },
        /* The one walk over the layout of a world update (opcode 16, from offset), changing
         * nothing. lay (_lmWuLay; default agar.io / Expanding Land / MultiOgar, or protocol 6-10):
         * u16 eat count + 8 bytes each; records until id 0 (u32 id, i32 x, i32 y, u16 size, u8
         * flags, [u8 ext if 0x80, not protocol 6-10], [rgb if 2], [skin\0 if 4], [name\0 if 8],
         * protocol 6-10: [u16 owner if 0x40], [u16 type, party\0 if 0x80], else [u32 account if
         * ext 4]); u16 remove count + 4 bytes each. Garix and Sigmally differ as _lmWuLay says.
         * Strings are not decoded, only their 0 is found. Returns the offset of the remove list,
         * or -1 when any section, record, string or id 0 end does not fit the packet (bytes after
         * the remove list are left alone). onRec(r), when given, gets each whole record: r.id,
         * r.flags, r.ext and the offsets r.rgb, r.skin, r.name, r.acc (-1: absent). */
        /** @param {Uint8Array} view @param {number} offset @param {((r: LmWuRecord) => void) | null} [onRec]
         * @param {LmWuLayout} [lay] @returns {number} */
        _lmWorldWalk(view: Uint8Array, offset: number, onRec?: ((r: LmWuRecord) => void) | null, lay?: LmWuLayout): number {
            lay = lay || /** @type {LmWuLayout} */ ((this._lmWuLegacy() ? this._lmWuLay.legacy : this._lmWuLay.agar) as LmWuLayout);
            var len = view.length, legacy = lay.leg, head = lay.head, fl = lay.fl, pre = lay.pre, sec = lay.sec,
                r = onRec ? /** @type {LmWuRecord} filled for each record */ (({}) as LmWuRecord) : null, flags, ext, id, n;
            if (offset + 2 > len) return -1;
            n = view[offset] | view[offset + 1] << 8;
            offset += 2;
            if (!lay.eat0) offset += 8 * n;
            else for (; n--; offset += 8) {
                if (offset + 4 > len) return -1;
                if (!(view[offset] | view[offset + 1] | view[offset + 2] | view[offset + 3])) { offset += 4; break; }
            }
            for (; ;) {
                if (offset + 4 > len) return -1;
                id = (view[offset] | view[offset + 1] << 8 | view[offset + 2] << 16 | view[offset + 3] << 24) >>> 0;
                offset += 4;
                if (0 === id) { if (--sec) continue; break; }
                if (offset + head > len) return -1;
                flags = view[offset + fl];
                offset += head;
                if (lay.z) {
                    for (; offset < len && view[offset] !== 0; offset++);
                    if (offset++ >= len) return -1;
                }
                ext = !legacy && 128 & flags ? view[offset++] : 0;
                if (r) { r.id = id; r.flags = flags; r.ext = ext; r.rgb = r.skin = r.name = r.acc = -1; }
                if (pre) {
                    if (ext & 4) { if (r) r.acc = offset; offset += 4; }
                    if (ext & 8) offset += 3;
                }
                if (2 & flags) { if (r) r.rgb = offset; offset += 3; }
                if (4 & flags) {
                    if (r) r.skin = offset;
                    for (; offset < len && view[offset] !== 0; offset++);
                    if (offset++ >= len) return -1;
                }
                if (8 & flags) {
                    if (r) r.name = offset;
                    for (; offset < len && view[offset] !== 0; offset++);
                    if (offset++ >= len) return -1;
                }
                if (legacy) {
                    if (0x40 & flags) offset += 2;
                    if (0x80 & flags) {
                        for (offset += 2; offset < len && view[offset] !== 0; offset++);
                        if (offset++ >= len) return -1;
                    }
                } else if (!pre && ext & 4) { if (r) r.acc = offset; offset += 4; }
                if (offset > len) return -1;
                if (r) /** @type {(r: LmWuRecord) => void} r is made only with onRec */ ((onRec) as (r: LmWuRecord) => void)(r);
            }
            if (offset + 2 > len) return -1;
            n = view[offset] | view[offset + 1] << 8;
            if (offset + 2 + 4 * n > len) {
                if (!lay.rem0) return -1;
                for (id = offset + 2; id + 4 <= len && (view[id] | view[id + 1] | view[id + 2] | view[id + 3]); id += 4);
                if (id + 4 > len) return -1;
            }
            return offset;
        },
        /* All or nothing: the packet is walked whole first (_lmWorldWalk) and only then applied,
         * so a packet cut short or malformed in any section changes nothing (no eat, record or
         * removal, no own death, no freeze-detector stamp). It is counted and dropped: the
         * RangeError goes to the caller's incomplete-update count (_lmWuIncomplete, or handleMessage), which counts it once. */
        /** @param {LmWuBuffer} view @param {number} offset */
        updateCells(view: LmWuBuffer, offset: number) {
            if (this._lmWorldWalk(view, offset) < 0) {
                throw new RangeError('World update: a section does not fit the packet');
            }
            /* a world packet: the multibox search index is built again (_lmMbGridFor) */
            if (typeof lmMbWorldPacket === 'function') lmMbWorldPacket();
            this._lmUpdateCellsRun(view, offset);
        },
        /** @param {LmWuBuffer} view @param {number} offset */
        _lmUpdateCellsRun(view: LmWuBuffer, offset: number) {
            /* (updateCells walked the whole packet first: every read below is inside it) */
            var eatEventsLength = view.readUInt16LE(offset);

            //window.updateCellsClock=true;
            this.megaFFAscore();

            /* ── WASM Performance Timing ────────────────────────────── */
            var _wasmT0 = 0, _jsT0 = 0;
            if (typeof performance !== 'undefined') _jsT0 = performance.now();

            var encode = function () {
                for (var text = ''; ;) {
                    var string = view.readUInt8(offset++);
                    if (0 === string) break;
                    text += String.fromCharCode(string);
                }
                try {
                    return decodeURIComponent(escape(text));
                } catch (e) {
                    return text;
                }
            };
            this.time =
                Date.now();

            this.removePlayerCell =
                false;


            /*
             * ============================================================
             * EXPANDING LAND — CAPTURE BEFORE ANY REMOVE
             * ============================================================
             *
             * This packet may contain the player's final deletion.
             *
             * Capture the last visible screen-space state NOW, while the
             * playerCells still exist.
             */
            _rememberExpandingLandPlayerVisual(
                this
            );


            /* Pre-build O(1) lookup structures once per packet instead of
             * O(N) forEach/indexOf inside the per-cell loop. */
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
            if (!this._teamColorMap) {
                this._teamColorMap = new Map();
            }
            /* last packet's team colours (two maps in turn, nothing made per packet): a teammate
             * whose relay colour changed or came (again) has its live pieces recoloured once
             * (lmMbTeamRecolour); its new pieces only took the new colour, the old ones kept theirs */
            var _tcmWas = this._teamColorPrev || (this._teamColorPrev = new Map());
            var _tcm = _tcmWas;
            this._teamColorPrev = this._teamColorMap;
            this._teamColorMap = _tcm;
            _tcmWas = this._teamColorPrev;
            _tcm.clear();
            var _myNick = (typeof profiles !== 'undefined' && profiles[application.selectedProfile]) ? profiles[application.selectedProfile].nick : '';
            /* two teammates of one nick with other colours (a multiboxer's profiles): the lower
             * colour string, in any order of the list (the last one was taken, so the colour
             * could change every packet) */
            for (var _ti = 0; _ti < application.teamPlayers.length; _ti++) {
                var _tp = application.teamPlayers[_ti];
                if (_tp.nick && _tp.nick !== _myNick && _tp.color && _tp._lmColorSent) {
                    var _tNow = _tcm.get(_tp.nick);
                    if (_tNow === undefined || _tp.color < _tNow) _tcm.set(_tp.nick, _tp.color);
                }
            }
            /* then each nick whose colour is not last packet's, once (its old value is set to the
             * new one: a nick twice in the list is not recoloured twice) */
            if (this.gameMode != ":teams" && this.gameMode != ":party" && typeof lmMbTeamRecolour === 'function') {
                for (_ti = 0; _ti < application.teamPlayers.length; _ti++) {
                    _tp = application.teamPlayers[_ti];
                    var _tCol = _tp.nick ? _tcm.get(_tp.nick) : undefined;
                    if (_tCol !== undefined && _tcmWas.get(_tp.nick) !== _tCol) {
                        _tcmWas.set(_tp.nick, _tCol);
                        lmMbTeamRecolour(this.cells, _tp.nick, _tCol);
                    }
                }
            }

            /*
             * ============================================================
             * EAT EVENTS
             * ============================================================
             *
             * IMPORTANT:
             *
             * Expanding Land uses THIS normal updateCells() parser.
             *
             * Cinematic death effects therefore belong HERE, not inside
             * garixUpdateCells().
             *
             * Other servers continue using the exact normal eat animation.
             */
            /* (eatEventsLength: read and checked at the top) */
            offset += 2;


            /*
             * Exact server isolation.
             *
             * Do NOT use:
             *
             *     legendModFromWebsite
             *     location.hostname
             *     connectionIntegrity
             *
             * because those are not equivalent to actually being connected
             * to the Expanding Land game protocol.
             */
            var _isExpandingLandEatFx =
                _isExpandingLandClient(
                    this
                );

            /* Expanding Land sends a cell's colour, skin and name only when it adds the cell;
             * later records are plain updates. Our respawn wipe (onPlay / sendNick) clears cells
             * the server still counts as ours, so they came back from those updates with no
             * nick, skin or colour. Keep what each cell was added with until the server
             * removes it (also from dropped updates: _lmCellIdentityScan). Elsewhere only once the
             * multibox death switch (onPlayerDeath) has wiped the cells of an open socket. */
            var _lmIdMem = _isExpandingLandEatFx ? (this._lmCellIdentity || (this._lmCellIdentity = new Map())) : (this._lmCellIdentity || null);
            var _lmMtPop = false; /* an own cell ate a virus (MergeTimerController: a pop, not a split) */


            for (
                var length = 0;
                length < eatEventsLength;
                length++
            ) {
                var eaterRawID =
                    view.readUInt32LE(
                        offset
                    );

                var victimRawID =
                    view.readUInt32LE(
                        offset + 4
                    );

                offset += 8;
                if (_lmIdMem) _lmIdMem.delete(victimRawID);


                /** @type {LmCell | undefined} */
                var eaterID: LmCell | undefined =
                    this.indexedCells[
                        eaterRawID
                    ];

                /** @type {LmCell | undefined} */
                var victimID: LmCell | undefined =
                    this.indexedCells[
                        victimRawID
                    ];


                /*
                 * The victim may already have disappeared from our local
                 * visibility table. In that case there is nothing visual
                 * we can animate.
                 */
                if (!victimID) {
                    continue;
                }


                /*
                 * Capture the CURRENT interpolated/rendered victim state
                 * BEFORE changing any target values.
                 *
                 * This is especially important for the 600 ms player
                 * absorption animation. Starting from stale startX/startY
                 * would make the dying cell visibly jump backwards first.
                 */
                if (victimID.isVirus && eaterID && this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)) _lmMtPop = true;
                var _victimStartX =
                    victimID.x;

                var _victimStartY =
                    victimID.y;

                var _victimStartSize =
                    victimID.size;

                /*
                 * ========================================================
                 * AUTHORITATIVE LOCAL-PLAYER DETECTION
                 * ========================================================
                 *
                 * Do not trust only cell.isPlayerCell here.
                 *
                 * The ownership flag can already have become stale during
                 * the same update packet. updateCells() made
                 * _playerCellIDSet at packet entry specifically so we retain
                 * authoritative ownership information throughout parsing.
                 */
                var _victimWasPlayer =
                    !!victimID.isPlayerCell ||
                    lmIdxOf(this.playerCells, victimID, '_playerIdx') !== -1 ||
                    (
                        this._playerCellIDSet &&
                        this._playerCellIDSet.has(
                            victimRawID
                        )
                    );


                /*
                 * Start the eat animation from this packet's timestamp.
                 *
                 * Do not depend on an old updateTime left behind by the
                 * victim's previous movement update.
                 */
                victimID.time =
                    this.time;

                victimID.updateTime =
                    this.time;

                /*
                 * moveCell() interpolates start -> target from updateTime, so the
                 * start must be the current rendered state; otherwise the victim
                 * snaps back to the previous packet's position first.
                 */
                victimID.startX =
                    _victimStartX;

                victimID.startY =
                    _victimStartY;

                victimID.startSize =
                    _victimStartSize;


                /*
                 * Normal eat destination.
                 *
                 * When the eater is unavailable, keep the victim at its
                 * current position instead of throwing away the death FX.
                 */
                if (eaterID) {
                    victimID.targetX =
                        eaterID.x;

                    victimID.targetY =
                        eaterID.y;

                    victimID.targetSize =
                        victimID.size;
                } else {
                    victimID.targetX =
                        victimID.x;

                    victimID.targetY =
                        victimID.y;

                    victimID.targetSize =
                        victimID.size;
                }


                /* optional: remember who ate my cell (Game Over card "Eaten by") */
                /* not when the eater is one of mine: own cell (ownership set of this packet) or my
                 * multibox unit (its copy is stored under lmUnitCellId(id, unit number) with isPlayerCellMulti) */
                /* (a server report from this death, lmKiller, is kept: the last remove packet can come after it) */
                if (_victimWasPlayer && eaterID && !eaterID.isPlayerCell && !eaterID.isPlayerCellMulti && this.playerCells.indexOf(eaterID) === -1 &&
                    !(this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)) &&
                    !(window.spects || []).some(function (s) { var c = s && s.player && legendmod.indexedCells[lmUnitCellId(eaterRawID, s.number)]; return !!(c && c.isPlayerCellMulti); }) &&
                    !(this._lmKiller && this._lmKiller.server && Date.now() - this._lmKiller.at < 3000)) {
                    this._lmKiller = { nick: String(eaterID.targetNick || ''), mass: ~~(eaterID.size * eaterID.size / 100), virus: !!eaterID.isVirus, at: Date.now() };
                }
                /* my multibox unit ate my cell: a server lmKiller report right after would name that unit */
                if (_victimWasPlayer && eaterID && !eaterID.isPlayerCell && (eaterID.isPlayerCellMulti ||
                    (window.spects || []).some(function (s) { var c = s && s.player && legendmod.indexedCells[lmUnitCellId(eaterRawID, s.number)]; return !!(c && c.isPlayerCellMulti); }))) {
                    this._lmKillerMultiAt = Date.now();
                }
                /* LMEvents 'kill': one of my cells ate a cell of another player (not food, ejected
                 * mass, viruses or my multibox units' cells: on this connection the victim is the
                 * main copy of a unit cell, lmMbOwnUnitCell); only built while someone listens */
                if (eaterID && !_victimWasPlayer && window.LMEvents._has('kill') &&
                    (eaterID.isPlayerCell || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID))) &&
                    !victimID.isFood && !victimID.isEjected && !victimID.isVirus && !lmMbOwnUnitCell(victimID, victimRawID)) {
                    window.LMEvents.emit('kill', { time: Date.now(), nick: String(victimID.targetNick || '').slice(0, 60), mass: ~~(victimID.size * victimID.size / 100) });
                }
                /* LMEvents 'merge': one of my cells ate another of mine (counted only while a script
                 * listens; reported by calculatePlayerMassAndPosition) */
                if (_victimWasPlayer && eaterID && window.LMEvents._has('merge') && (eaterID.isPlayerCell ||
                    this.playerCells.indexOf(eaterID) !== -1 || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)))) {
                    this._lmEvMergeN = (this._lmEvMergeN || 0) + 1;
                }
                /* Virus sound (Settings > Sounds): also when an own cell pops a virus or eats one at 16 pieces
                 * (all servers), with the same sound as a virus shot */
                if (eaterID && victimID.isVirus && (eaterID.isPlayerCell || eaterID.isPlayerCellMulti) && window.application &&
                    defaultmapsettings.virusSound && Date.now() - (this._lmVirSndAt || 0) > 300) {
                    this._lmVirSndAt = Date.now();
                    application.playSound(application.virusSoundurl);
                }
                /* Death recap (LMexpress/modules/deathrecap.js): exact eats by and of my cells
                 * (merges, viruses, kills, who ate my pieces); one flag check while its options are off */
                if (window._lmDROn && eaterID) {
                    var _lmDrMine = !!(eaterID.isPlayerCell || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)));
                    /* my multibox unit eating my cell is no killer (the recap's killer is also the Game Over
                     * card's "Eaten by" and the match history's): its copy, not this cell, may carry
                     * isPlayerCellMulti, as in the "Eaten by" check above */
                    /* my cell feeding my multibox unit is no "ate" either: on this connection the victim is
                     * the main copy of the unit's cell, which never carries isPlayerCellMulti (the recap's
                     * own test), so it is asked as the 'kill' check above asks (lmMbOwnUnitCell) */
                    if ((_lmDrMine && (_victimWasPlayer || victimID.isFood || victimID.isEjected || victimID.isVirus ||
                        !lmMbOwnUnitCell(victimID, victimRawID))) || (_victimWasPlayer && !eaterID.isPlayerCellMulti &&
                        !(window.spects || []).some(function (s) { var c = s && s.player && legendmod.indexedCells[lmUnitCellId(eaterRawID, s.number)]; return !!(c && c.isPlayerCellMulti); }))) {
                        try { window.LMDeathRecap.eat(eaterID, victimID, _lmDrMine, _victimWasPlayer, _victimStartSize); } catch (e) { }
                    }
                }
                /* Replay Studio bookmarks (recording only): an own cell ate another player's cell (not one of
                 * my multibox units') or popped a virus */
                if (window._lmRecLive && eaterID && this === window.legendmod && !_victimWasPlayer && !victimID.isFood && !victimID.isEjected &&
                    (eaterID.isPlayerCell || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)))) {
                    if (victimID.isVirus) window._lmRecEv('v', 1);
                    else if (!lmMbOwnUnitCell(victimID, victimRawID) && victimID.size * victimID.size >= 2500) window._lmRecEv('k', victimID.size * victimID.size / 100);
                }
                /*
                 * ========================================================
                 * EXPANDING LAND CINEMATIC EAT EFFECTS
                 * ========================================================
                 */
                if (_isExpandingLandEatFx) {

                    /*
                     * ----------------------------------------------------
                     * 1. DEATH PARTICLES
                     * ----------------------------------------------------
                     *
                     * Any meaningful normal cell can burst.
                     *
                     * Food and ejected mass are intentionally excluded.
                     */
                    if (
                        !victimID.isFood &&
                        !victimID.isEjected &&
                        _victimStartSize > 36
                    ) {
                        _spawnDeathBurst(
                            _victimStartX,
                            _victimStartY,
                            _victimStartSize,
                            victimID.color ||
                            '#808080',
                            /* a virus, an own cell and a multibox unit's cell keep their colour
                             * (Dying Light's colours are for the other players, as its skins).
                             * The unit lookup runs only while Dying Light is on: unused without it */
                            !!victimID.isVirus || (_lmDl && (_victimWasPlayer || !!victimID.isPlayerCellMulti ||
                            lmMbOwnUnitCell(victimID, victimRawID)))
                        );
                    }


                    /*
                     * ----------------------------------------------------
                     * 2. EATER PULSE
                     * ----------------------------------------------------
                     *
                     * The eater itself remains alive, therefore its
                     * timestamp is consumed later by the render path.
                     */
                    if (
                        eaterID &&
                        defaultmapsettings
                            .eatPulse
                    ) {
                        eaterID._eatPulseTime =
                            Date.now();
                    }


                    /*
                     * ----------------------------------------------------
                     * 3. PLAYER-ONLY CINEMATIC ABSORPTION
                     * ----------------------------------------------------
                     *
                     * Other cells continue using the normal animation
                     * duration.
                     *
                     * Player cells:
                     *
                     *     current position
                     *          ↓
                     *     eater position
                     *
                     * while:
                     *
                     *     current radius
                     *          ↓
                     *          0
                     *
                     * over _DEATH_SLOWMO_ANIM (600 ms).
                     */
                    if (
                        _victimWasPlayer &&
                        /* Death only when this was the last own cell and not one of our own cells eating it (merge). */
                        this.playerCells.length <= 1 &&
                        !(eaterID && eaterID.isPlayerCell)
                    ) {
                        /*
                         * ====================================================
                         * EXPANDING LAND — AUTHORITATIVE PLAYER DEATH FX
                         * ====================================================
                         */

                        victimID._deathSlowMo =
                            true;

                        /*
                         * Start from the CURRENT rendered state.
                         */
                        victimID.startX =
                            _victimStartX;

                        victimID.startY =
                            _victimStartY;

                        victimID.startSize =
                            _victimStartSize;


                        /*
                         * Eat-pair packets give us the real eater, so use it.
                         */
                        victimID.targetX =
                            eaterID
                                ? eaterID.x
                                : _victimStartX;

                        victimID.targetY =
                            eaterID
                                ? eaterID.y
                                : _victimStartY;

                        /*
                         * Complete absorption.
                         */
                        victimID.targetSize =
                            0;


                        /*
                         * Restart the 600 ms interpolation exactly at the
                         * current update packet time.
                         */
                        victimID.time =
                            this.time;

                        victimID.updateTime =
                            this.time;

                        victimID.alpha =
                            0;


                        /*
                         * Screen shake begins NOW (not for a death Replay Studio handles
                         * again to rebuild: lmReplayChatCut).
                         */
                        if (!window._lmReplayQuiet) _screenShakeStart =
                            Date.now();


                        /*
                         * Launch overlay top-layer snapshot cinematic so death FX is
                         * visible regardless of WebGL/Canvas rendering mode or server cell removals.
                         */
                        _startExpandingLandDeathVisual(
                            this,
                            'eat-pair'
                        );


                        /*
                         * From this moment until the cinematic completes,
                         * NO other death path is allowed to open stats,
                         * overlays or helloContainer.
                         */
                        window._elDeathUiLockedUntil =
                            Date.now() +
                            _DEATH_SLOWMO_ANIM +
                            50;


                        console.log(
                            '[EL DEATH FX] eater/victim path fired',
                            {
                                eaterID:
                                    eaterRawID,

                                victimID:
                                    victimRawID,

                                x:
                                    _victimStartX,

                                y:
                                    _victimStartY,

                                size:
                                    _victimStartSize
                            }
                        );
                    }
                }


                /*
                 * removeCell() will remove it from authoritative active
                 * collections, but _deathSlowMo victims are retained in
                 * removedCells by the patch below.
                 */
                victimID.removeCell(true);
            }

            var _lmLegacy = this._lmWuLegacy();
            for (var cellIdx = 0; ;) {
                //extendedFlags = false;
                var id = /** @type {CellId} the main connection: the id as sent */ ((view.readUInt32LE(offset)) as CellId);
                if (offset += 4, 0 === id) break;
                var x = view.readInt32LE(offset);
                var _lmRawX = x; /* before Rotate Map (see cellUpdateCells._lmRawX) */
                if (window.legendmod.vector[window.legendmod.vnr][0]) x = this.translateX(x); //Sonia3
                offset += 4;
                var y = view.readInt32LE(offset);
                var _lmRawY = y;
                if (window.legendmod.vector[window.legendmod.vnr][1]) y = this.translateY(y); //Sonia3
                offset += 4;
                var size = view.readUInt16LE(offset);
                offset += 2;
                var flags = view.readUInt8(offset++),
                    extendedFlags = 0;
                var imsoloCellType = -1;
                var imsoloPartyCode = '';
                var imsoloOwnerID = 0;
                var isLegacyMultiOgar = _lmLegacy;

                // For non-LegacyMultiOgar servers (e.g. agar.io / Expanding Land proto 11+): read 1-byte extended flags immediately after flags byte
                if (!isLegacyMultiOgar) {
                    128 & flags && (extendedFlags = view.readUInt8(offset++));
                }
                //128 & d && (f = t.readUInt8(i++));	
                var color = null;
                /* the colour exactly as the packet gave it (color is 0.9 of it, as always) */
                var serverColor = null;
                var skin = null;
                var name = '';
                var namePresent = false;
                var accountID = null;
                var isAgitated = false;
                var isOwnEjected = false;
                var isOtherEjected = false;
                if (2 & flags) { //offset
                    var r = view.readUInt8(offset++);
                    var g = view.readUInt8(offset++);
                    var b = view.readUInt8(offset++);
                    color = this.rgb2Hex(~~(0.9 * r), ~~(0.9 * g), ~~(0.9 * b));
                    serverColor = this.rgb2Hex(r, g, b);
                }

                if (4 & flags) {
                    skin = encode();
                }
                if (8 & flags) {
                    name = encode() || '';
                    namePresent = true;
                    if (!LM.integrity && name && name.includes('}')) {
                        name = name.split('}')[1];
                    }
                }
                /* The rest of the record is read here, before anything is changed: a record cut
                 * short throws now and leaves no trace (same bytes, same order as before). */
                if (isLegacyMultiOgar && (flags & 0x40)) {
                    imsoloOwnerID = view.readUInt16LE(offset);
                    offset += 2;
                }
                if (isLegacyMultiOgar && (flags & 0x80)) {
                    // Protocol 6-10: extended = uint16 cellType + string partyCode (UTF-8, null-terminated)
                    imsoloCellType = view.readUInt16LE(offset);
                    offset += 2;
                    var _pc = '', _pcEnd = false;
                    while (offset < view.byteLength) {
                        var _ch = view.readUInt8(offset++);
                        if (_ch === 0) { _pcEnd = true; break; }
                        _pc += String.fromCharCode(_ch);
                    }
                    /* no terminator: the packet ends inside this record */
                    if (!_pcEnd) throw new RangeError('World update: party code cut short');
                    imsoloPartyCode = _pc;
                }
                var accountPresent = !!(extendedFlags & 4);
                if (accountPresent) {
                    accountID = view.readUInt32LE(offset);
                    offset += 4;
                }
                /* (_lmIdMem) keep the colour, skin, name and account id of each non-food cell; a
                 * cell we no longer have gets them back when the server only sends an update for
                 * it (the account id finds its Facebook friend again: fbID) */
                if (_lmIdMem && !(extendedFlags & 1)) {
                    var _lmId = _lmIdMem.get(id);
                    if (color || skin !== null || namePresent || accountPresent) {
                        if (!_lmId) _lmIdMem.set(id, _lmId = { color: null, srv: null, skin: null, name: '', named: false });
                        if (color) { _lmId.color = color; _lmId.srv = serverColor; }
                        if (skin !== null) _lmId.skin = skin;
                        if (namePresent) { _lmId.name = name; _lmId.named = true; }
                        if (accountPresent) { _lmId.acc = accountID; _lmId.accKnown = true; }
                    }
                    if (_lmId && !this.indexedCells[id]) {
                        if (!color) { color = _lmId.color; serverColor = _lmId.srv; }
                        if (skin === null) skin = _lmId.skin;
                        if (!namePresent && _lmId.named) { name = _lmId.name; namePresent = true; }
                        if (!accountPresent && _lmId.accKnown) { accountID = _lmId.acc; accountPresent = true; }
                    }
                }
                if (skin || namePresent) {
                    if (legendmod && legendmod.gameMode && legendmod.gameMode != ":teams") {
                        this.vanillaskins(name, skin, color);
                    }
                }
                // MultiOgar / LegacyProtocol (protocols 6-10): flag 0x40 and 0x80 come AFTER color/skin/name in byte stream
                if (isLegacyMultiOgar && (flags & 0x40)) {
                    /* (imsoloOwnerID: read with the record above) */
                    if ((!namePresent || name === "") && this.imsoloPlayersByID && this.imsoloPlayersByID.has(imsoloOwnerID)) {
                        var _ownerPlayer = this.imsoloPlayersByID.get(imsoloOwnerID);
                        if (_ownerPlayer && _ownerPlayer.name) {
                            name = _ownerPlayer.name;
                            namePresent = true;
                        }
                    }
                }
                /* (flag 0x80: cell type and party code read with the record above) */
                //Jimboy's
                if (16 & flags) {
                    //isAgitated = true;
                }
                if (32 & flags) {
                    //isOwnEjected = true;
                }
                if (64 & flags) {
                    //isOtherEjected = true;
                }
                //
                //8 & d && (y = window.decodeURIComponent(escape(s())));
                //var isVirus = 1 & flags,
                //    isFood = 1 & extendedFlags,
                //    isFriend = extendedFlags & 2,

                const isVirus = flags & 1;
                const isEjected = Boolean(flags & 32);
                var isFood = extendedFlags & 1;
                const isFriend = extendedFlags & 2;

                // MultiOgar / LegacyProtocol: use cellType-based food detection (cellType 1 = food/pellet, 5 = event pellet)
                if (isLegacyMultiOgar && imsoloCellType >= 0) {
                    isFood = (imsoloCellType === 1 || imsoloCellType === 5) ? 1 : 0; // 1=pellet, 5=event pellet
                } else if (extendedFlags & 1) {
                    isFood = 1;
                } else if (!LM.integrity) { //fix of food for private servers
                    if (size <= 30 && name === '') isFood = 1; //only nameless small cells are food; pop pieces have names
                }
                //const invisible = this.staticX!=null?this.isInView(x, y):false;
                //id = this.newID(id),
                //x = this.getX(x),
                //y = this.getY(y);	
                //FOR COLOR
                //if (!isVirus && !isFood && name != "" && this.gameMode != ":teams") {
                //
                //
                /** @type {LmCell | undefined} */
                var cellUpdateCells: LmCell | undefined = this.indexedCells[id];
                /* a name that comes later for a live piece (agar.io too: a piece can come nameless
                 * and get its name a few packets later): its look is decided again, once, as with
                 * a colour record */
                var _lmReRaw = null;
                if (!color && name && cellUpdateCells && !cellUpdateCells._lmSrvName && cellUpdateCells._lmRawColor && !cellUpdateCells.isPlayerCell && !isFood && !isVirus) {
                    /* (from the colour it has: a look it shared with another connection's copy
                     * stays, unless the name has a team or nick colour) */
                    _lmReRaw = cellUpdateCells._lmRawColor;
                    serverColor = cellUpdateCells._lmServerColor || null;
                    color = cellUpdateCells.color || _lmReRaw;
                }
                var rawServerColor = _lmReRaw || color;
                var _lmLook = null, _lmTmColor = undefined, _lmNew = false;
                /* The colour of a player's piece is decided once per player (lmMbLookPut, shared
                 * with spect.js): a split piece is a new cell, and decided from the team / nick /
                 * raw-colour state of its own moment, one player was drawn in two or three colours.
                 * A record without the name is the known cell's player (a private server sends the
                 * colour alone: also the player its look was given for); a new nameless piece is
                 * the one named player of its server colour (lmMbRawName), or its own. */
                var _lmIdCol = serverColor || rawServerColor, _lmSeq = /** @type {ConnectionGeneration | 0} 0: before the first connect */ ((this._connectSeq || 0) as ConnectionGeneration | 0);
                /* (the known piece's player: one resolver with spect.js and the share step) */
                var _lmColName = name || (cellUpdateCells ? lmMbLookName(cellUpdateCells, /** @type {ConnectionId} the main connection */ ((0) as ConnectionId), _lmSeq, _lmIdCol) : '');
                var _lmOwnRec = cellUpdateCells ? !!cellUpdateCells.isPlayerCell : (this._playerCellIDSet ? this._playerCellIDSet.has(id) : this.playerCellIDs.indexOf(id) != -1);
                /* a new socket: the old one's looks go (lmMbLooksDropSrc), once */
                if (this._lmLookSeq !== _lmSeq) {
                    if (this._lmLookSeq !== undefined) lmMbLooksDropSrc(/** @type {ConnectionId} the main connection */ ((0) as ConnectionId), this._lmLookSeq);
                    this._lmLookSeq = _lmSeq;
                }
                if (!isVirus && !isFood) {
                    /* split pieces come without the name: private servers, Expanding Land */
                    var _lmNamelessPieces = !isEjected && _lmIdCol && (!LM.integrity || _isExpandingLandClient(this));
                    /* (only near a live piece of that player: where its split piece can be) */
                    if (!_lmColName && _lmIdCol && !isEjected) _lmColName = lmMbRawName(/** @type {ConnectionId} the main connection */ ((0) as ConnectionId), _lmSeq, _lmIdCol, x, y, size);
                    /* Ejected mass keeps its server colour (it took the teammate's or nick's). A
                     * nick's colour is one live player's (lmMbNickOwns): two players of one nick
                     * at once are two colours (the second one took the first one's, and so did its
                     * nameless pieces); a player of that nick after it (a respawn) takes it. */
                    var _lmNickOn = this.gameMode != ":teams" && this.gameMode != ":party" && !isEjected;
                    if (_lmNickOn && _lmColName != "" && !_lmOwnRec && _lmIdCol) _lmNickOn = lmMbNickOwns(/** @type {ConnectionId} the main connection */ ((0) as ConnectionId), _lmSeq, _lmIdCol, _lmColName);
                    if (_lmColName != "" && _lmNickOn) {
                        /* Team colour first: a nick cached before the team relay gave its
                         * colour must not keep the raw server colour for the session. */
                        _lmTmColor = this._teamColorMap ? this._teamColorMap.get(_lmColName) : undefined;
                        if (_lmTmColor) {
                            color = _lmTmColor;
                        } else if (LM.cellcolors[_lmColName]) {
                            /* the colour first seen for this nick on this server (all its cells one
                             * colour; the spectators read the same one) */
                            color = LM.cellcolors[_lmColName];
                        }
                    }
                    /* the player's look on this connection (its first pieces' colour, or the one
                     * another connection's copy of it was shown with: each connection gets its own
                     * server colour for one player); a team colour replaces it */
                    if (_lmIdCol && color && !_lmOwnRec && !isEjected) {
                        /* (a nameless one: the look of its split group, by its cell or place) */
                        _lmLook = lmMbLookPut(/** @type {ConnectionId} the main connection */ ((0) as ConnectionId), _lmSeq, _lmIdCol, _lmColName, color, !!_lmTmColor, /** @type {LmCell | null} undefined for a new cell, read as null */ ((cellUpdateCells) as LmCell | null), x, y, size);
                        if (_lmLook) color = _lmLook.c;
                        if (_lmLook && name) lmMbRawNote(/** @type {ConnectionId} the main connection */ ((0) as ConnectionId), _lmSeq, _lmIdCol, name, _lmLook, !!_lmNamelessPieces, x, y, size);
                    }
                    /* the nick's colour is the one its piece is shown with, stored after the look
                     * was read (stored from the server colour before, the first piece showed the
                     * look and every later one the server colour) */
                    if (_lmColName != "" && _lmNickOn && !_lmTmColor && !LM.cellcolors[_lmColName] && color) LM.cellcolors[_lmColName] = color;
                }
                //
                if (imsoloOwnerID > 0) {
                    cellUpdateCells ? (cellUpdateCells.imsoloOwnerID = imsoloOwnerID) : null;
                }
                if (cellUpdateCells) {
                    /* an own cell's later colour record (or the first, for a piece made without
                     * one): the server colour is kept for "My custom colour" off
                     * (_lmOwnColorsRestore), the cell keeps the profile colour (it was set to the
                     * server colour, the renderers still drew the profile colour) */
                    if (cellUpdateCells.isPlayerCell && color && this.gameMode != ":teams") {
                        if (rawServerColor) cellUpdateCells.rawServerColor = rawServerColor;
                        var _lmPp = typeof profiles !== 'undefined' ? profiles[application.selectedProfile] : null;
                        if (_lmPp && _lmPp.color && defaultmapsettings.myCustomColor) color = _lmPp.color;
                    }
                    /* the player's look, colour and kept look together (lmMbApplyLook); an own
                     * cell, or one with no look, as before: a copy that took the colour another
                     * connection's copy was shown with keeps it while the server's colour stays */
                    if (color &&!cellUpdateCells.isFood && !cellUpdateCells.isVirus && !(_lmLook && lmMbApplyLook(cellUpdateCells, _lmLook)) &&
                        !(cellUpdateCells._lmMbLook && (!rawServerColor || rawServerColor === cellUpdateCells._lmRawColor))) {
                        cellUpdateCells.color = color;
                        cellUpdateCells._lmMbLook = null;
                    }
                } else {
                    _lmNew = true;
                    cellUpdateCells = new (ogarbasicassembly as LmCellConstructor)(id, x, y, size, color, isFood, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                    if (imsoloOwnerID > 0) cellUpdateCells.imsoloOwnerID = imsoloOwnerID;
                    cellUpdateCells.time = this.time;
                    cellUpdateCells.spectator = false;
                    if (!isFood) {
                        if (isVirus && defaultmapsettings.virusesRange) {
                            indexedPush(this.viruses, cellUpdateCells, '_virusIdx');
                        }
                        indexedPush(this.cells, cellUpdateCells, '_cellsIdx');
                        this._cellsDirty = true;

                        /* Fast Player Cell & Fragment Detection */
                        var isOwnPlayerCell = (this._playerCellIDSet ? this._playerCellIDSet.has(id) : (this.playerCellIDs.indexOf(id) != -1));
                        if (isLegacyMultiOgar && imsoloOwnerID > 0 && this.imsoloPlayerID && imsoloOwnerID === this.imsoloPlayerID) {
                            isOwnPlayerCell = true;
                        }
                        if (isEjected) {
                            isOwnPlayerCell = false;
                            if (this._playerCellIDSet) this._playerCellIDSet.delete(id);
                            var _pIndex = this.playerCellIDs.indexOf(id);
                            if (_pIndex !== -1) quickSwapDelete(this.playerCellIDs, _pIndex);
                        }

                        /*
                         * Player ownership must come exclusively from authoritative protocol IDs.
                         * Never infer ownership from colour, nickname, position, size or skin.
                         */
                        if (!isEjected && isOwnPlayerCell) this._lmOwnCellAdopt(cellUpdateCells, color, rawServerColor);
                    } else if (isFood) {
                        indexedPush(this.food, cellUpdateCells, '_foodIdx');
                    }
                    this.indexedCells[id] = cellUpdateCells;
                }
                /* a copy of a cell another connection also sees is hidden by the twin search
                 * (lmMultiboxPositionTwin) at the next frame, not here */
                cellUpdateCells.invisible = false;
                /* a new piece: made in its player's look, which it joins (a change of the look
                 * reaches it, lmMbApplyLook) */
                if (_lmLook && _lmNew) lmMbApplyLook(cellUpdateCells, _lmLook);
                /* the server's name, before the own cells' nick (copies on other connections are
                 * compared by it, lmMultiboxPositionTwin) */
                if (namePresent) cellUpdateCells._lmSrvName = name;
                if (cellUpdateCells.isPlayerCell) {
                    name = this.playerNick;
                    if (this.ws && this.ws.includes("replay")) {
                        name = /** @type {string} slot 3: the nick the recording keeps (app-ppv7.js lastSentNick) */ ((window.RecordedArenasSpecifications[legendmod.playingReplayServer][3]) as string)
                    }
                }
                if (name || namePresent) {
                    cellUpdateCells.targetNick = name;
                }
                //15/7/2020
                if (name === "℄🌀JustWatchPro" || name === "℄🌀Ꭵᑎᖴᗝᖇᗰᗩ丅Ꭵᗝᑎ") {
                    if (name === "℄🌀JustWatchPro") cellUpdateCells.targetNick = "℄🌀Let\'s fight for glory. Let\'s fight for our kids";
                    if (name === "℄🌀Ꭵᑎᖴᗝᖇᗰᗩ丅Ꭵᗝᑎ") cellUpdateCells.targetNick = "℄🌀Avoid (Anti ,Corners, Random)";
                    if (!application.customSkinsMap[cellUpdateCells.targetNick] && application.customSkinsMap[name]) {
                        application.customSkinsMap[cellUpdateCells.targetNick] = application.customSkinsMap[name];
                        application.loadSkin(application.customSkinsCache, application.customSkinsMap[name]);
                    }
                }
                //
                /* the server's colour (multibox copies are compared by it, lmMultiboxPositionTwin)
                 * and the speed from the last packet (copies are compared at one time) */
                if (rawServerColor) cellUpdateCells._lmRawColor = rawServerColor;
                /* and the server's own RGB, unscaled; a record without colour keeps the last one */
                if (serverColor) cellUpdateCells._lmServerColor = serverColor;
                if (!isFood && typeof lmObsVelocity === 'function') lmObsVelocity(cellUpdateCells, x, y, this.time || Date.now());
                cellUpdateCells.startX = cellUpdateCells.x;
                cellUpdateCells.startY = cellUpdateCells.y;
                cellUpdateCells.startSize = cellUpdateCells.size;
                cellUpdateCells.targetX = x;
                cellUpdateCells.targetY = y;
                cellUpdateCells.targetSize = size;
                /* the observation as the main connection sent it (spect.js does the same for
                 * its connections): source 0, socket generation, raw id and raw position,
                 * never Rotate Map'd; world = raw - LM._lmBorderCX/CY */
                cellUpdateCells._lmSrc = 0;
                cellUpdateCells._lmGen = this._connectSeq || 0;
                cellUpdateCells._lmRawId = id;
                cellUpdateCells._lmRawX = _lmRawX;
                cellUpdateCells._lmRawY = _lmRawY;
                cellUpdateCells.updateTime = this.time || Date.now();
                cellUpdateCells.isFood = isFood;
                cellUpdateCells.isVirus = isVirus;
                cellUpdateCells.isEjected = isEjected;
                if (cellUpdateCells._lmFoodEnt) lmFoodTouch(cellUpdateCells);
                if (isEjected) {
                    cellUpdateCells.isPlayerCell = false;
                    cellUpdateCells.targetNick = "";
                    cellUpdateCells.skin = null;
                }
                if (skin !== null && !isEjected) {
                    /* Empty is an explicit server update; omitted fields leave the asset alone.
                     * A local profile override remains authoritative until the profile changes. */
                    if (cellUpdateCells._lmProfileSkin) cellUpdateCells._lmSrvSkin = skin;
                    else cellUpdateCells.skin = skin || null;
                }
                /* LW Potion detection: server sends name="$potion" instead of a
                 * skin URL (saves bandwidth). Client assigns the image locally. */
                if (name === '$potion') {
                    cellUpdateCells.skin = 'https://www.legendmod.ml/LMexpress/assets/img/skins/potion-blue.jpg';
                    cellUpdateCells.nick = '';
                    cellUpdateCells.isPotion = true;
                    cellUpdateCells.isFood = false;
                    name = '';
                }
                if (accountPresent) {
                    /* (accountID: read with the record above, or kept by _lmIdMem) */
                    cellUpdateCells.accID = accountID;
                    let friend = LM.fbOnline.length ? _lmFbFriend(LM.fbOnline, accountID) : undefined;
                    /* AP-05: an account without a friend clears the previous one's fbID (it stayed;
                     * undefined as on a new cell: its readers test !== undefined) */
                    if (friend !== undefined) cellUpdateCells.fbID = friend.fbId;
                    else if (cellUpdateCells.fbID !== undefined) cellUpdateCells.fbID = undefined;
                }
                if (extendedFlags & 2) {
                    cellUpdateCells.isFriend = isFriend;
                    //console.log('FB friend cell in view', isFriend)
                }
            }

            /*
             * ============================================================
             * FINAL REMOVE-ID LIST
             * ============================================================
             *
             * This is NOT the eater/victim list above.
             *
             * Expanding Land can send the final local-player disappearance
             * through THIS list.
             *
             * The old implementation simply did:
             *
             *      cell.removeCell();
             *
             * which meant:
             *
             *      player dies                 YES
             *      removePlayerCell set        YES
             *      death screen shown          YES
             *
             * but:
             *
             *      particle burst              NO
             *      slow-motion absorption      NO
             *      eater pulse                 NO
             *      screen shake                NO
             *
             * That precisely explains a death UI with ZERO visual FX.
             */
            eatEventsLength =
                view.readUInt16LE(
                    offset
                );

            offset += 2;


            for (
                length = 0;
                length < eatEventsLength;
                length++
            ) {
                var id = /** @type {CellId} */ ((
                    view.readUInt32LE(
                        offset
                    )) as CellId);

                offset += 4;
                if (_lmIdMem) _lmIdMem.delete(id);


                /** @type {LmCell | undefined} */
                var cell: LmCell | undefined =
                    this.indexedCells[
                        id
                    ];


                if (!cell) {
                    continue;
                }


                /*
                 * --------------------------------------------------------
                 * SNAPSHOT OWNERSHIP BEFORE removeCell()
                 * --------------------------------------------------------
                 *
                 * removeCell() immediately modifies playerCells and
                 * indexedCells, so ownership must be established first.
                 */
                var _removedWasPlayer =
                    !!cell.isPlayerCell ||
                    lmIdxOf(this.playerCells, cell, '_playerIdx') !== -1 ||
                    (
                        this._playerCellIDSet &&
                        this._playerCellIDSet.has(
                            id
                        )
                    );


                /*
                 * Only the FINAL player cell gets the cinematic.
                 *
                 * If we have several split cells and one ordinary piece
                 * disappears, do not treat that as player death.
                 */
                var _playerCellsBeforeRemove =
                    this.playerCells
                        ? this.playerCells.length
                        : 0;


                var _isFinalRemovedPlayer =
                    _removedWasPlayer &&
                    _playerCellsBeforeRemove <=
                        1;


                /*
                 * ========================================================
                 * EXPANDING LAND — REMOVE-LIST DEATH FALLBACK
                 * ========================================================
                 */
                if (
                    _isExpandingLandClient(this) &&
                    _isFinalRemovedPlayer &&
                    !cell._deathSlowMo
                ) {
                    var _removeStartX =
                        cell.x;

                    var _removeStartY =
                        cell.y;

                    var _removeStartSize =
                        cell.size;


                    /*
                     * ----------------------------------------------------
                     * FIND THE MOST PLAUSIBLE EATER
                     * ----------------------------------------------------
                     *
                     * The remove-ID list does not include an eater ID.
                     *
                     * Search ONLY nearby live normal cells that are larger
                     * than the victim.
                     *
                     * If none exists, the cell still shrinks/fades in place;
                     * therefore the cinematic can never silently disappear
                     * merely because no eater ID was supplied.
                     */
                    var _fallbackEater =
                        null;

                    var _fallbackEatDistSq =
                        Infinity;


                    for (
                        var _efi = 0;
                        _efi <
                            this.cells.length;
                        _efi++
                    ) {
                        var _candidate =
                            this.cells[
                                _efi
                            ];


                        if (
                            !_candidate ||
                            _candidate ===
                                cell ||
                            _candidate.removed ||
                            _candidate.invisible ||
                            _candidate.isFood ||
                            _candidate.isEjected ||
                            _candidate.isVirus ||
                            _candidate.size <=
                                _removeStartSize *
                                1.10
                        ) {
                            continue;
                        }


                        var _edx =
                            _candidate.x -
                            _removeStartX;

                        var _edy =
                            _candidate.y -
                            _removeStartY;


                        var _ed2 =
                            _edx *
                                _edx +
                            _edy *
                                _edy;


                        /*
                         * Never pick some unrelated big cell on the other
                         * side of the map.
                         *
                         * Candidate must be spatially close enough to have
                         * plausibly consumed the removed cell.
                         */
                        var _maxEatVisualDistance =
                            _candidate.size +
                            _removeStartSize *
                            1.5;


                        if (
                            _ed2 >
                            _maxEatVisualDistance *
                                _maxEatVisualDistance
                        ) {
                            continue;
                        }


                        if (
                            _ed2 <
                            _fallbackEatDistSq
                        ) {
                            _fallbackEatDistSq =
                                _ed2;

                            _fallbackEater =
                                _candidate;
                        }
                    }


                    /*
                     * ----------------------------------------------------
                     * PARTICLE BURST
                     * ----------------------------------------------------
                     */
                    if (
                        !cell.isFood &&
                        !cell.isEjected &&
                        _removeStartSize >
                            36
                    ) {
                        _spawnDeathBurst(
                            _removeStartX,
                            _removeStartY,
                            _removeStartSize,
                            cell.color ||
                            '#808080',
                            /* as above: a virus or a cell of ours keeps its colour */
                            !!cell.isVirus || !!cell.isPlayerCell || !!cell.isPlayerCellMulti
                        );
                    }


                    /*
                     * ----------------------------------------------------
                     * EATER PULSE
                     * ----------------------------------------------------
                     */
                    if (
                        _fallbackEater &&
                        defaultmapsettings
                            .eatPulse
                    ) {
                        _fallbackEater
                            ._eatPulseTime =
                            Date.now();
                    }


                    /*
                     * ----------------------------------------------------
                     * 600 ms PLAYER ABSORPTION
                     * ----------------------------------------------------
                     */
                    cell._deathSlowMo =
                        true;


                    cell.startX =
                        _removeStartX;

                    cell.startY =
                        _removeStartY;

                    cell.startSize =
                        _removeStartSize;


                    cell.targetX =
                        _fallbackEater
                            ? _fallbackEater.x
                            : _removeStartX;

                    cell.targetY =
                        _fallbackEater
                            ? _fallbackEater.y
                            : _removeStartY;


                    cell.targetSize =
                        0;


                    cell.time =
                        this.time;

                    cell.updateTime =
                        this.time;


                    /*
                     * Removed-cell alpha is removal PROGRESS.
                     *
                     * 0 = fully visible
                     * 1 = completely faded
                     */
                    cell.alpha =
                        0;


                    /*
                     * ----------------------------------------------------
                     * SCREEN SHAKE (not for a death Replay Studio handles
                     * again to rebuild: lmReplayChatCut)
                     * ----------------------------------------------------
                     */
                    if (!window._lmReplayQuiet) _screenShakeStart =
                        Date.now();


                    /*
                     * Launch overlay top-layer snapshot cinematic so death FX is
                     * visible regardless of WebGL/Canvas rendering mode or server cell removals.
                     */
                    _startExpandingLandDeathVisual(
                        this,
                        'remove-list'
                    );


                    /*
                     * ----------------------------------------------------
                     * LOCK DEATH UI UNTIL CINEMATIC FINISHES
                     * ----------------------------------------------------
                     */
                    window
                        ._elDeathUiLockedUntil =
                        Date.now() +
                        _DEATH_SLOWMO_ANIM +
                        50;


                    /*
                     * Keep this diagnostic for the first test.
                     *
                     * If this appears in DevTools, we know conclusively that
                     * Expanding Land killed the final cell through the
                     * remove-ID path.
                     */
                    console.log(
                        '[EL DEATH FX] remove-list fallback fired',
                        {
                            cellId:
                                id,

                            size:
                                _removeStartSize,

                            x:
                                _removeStartX,

                            y:
                                _removeStartY,

                            eaterId:
                                _fallbackEater
                                    ? _fallbackEater.id
                                    : null
                        }
                    );
                }


                /*
                 * IMPORTANT:
                 *
                 * _deathSlowMo was set BEFORE this call.
                 *
                 * removeCell() therefore preserves the cinematic cell in
                 * LM.removedCells instead of throwing it away.
                 */
                cell.removeCell();
            }

            /* a packet that passed the walk in updateCells: a committed world update */
            this._lmLastWorldUpdate = Date.now(); /* freeze detector (drawRender.render) */
            if (window.MergeTimerController) window.MergeTimerController.onWorldCommit(this, this.playerCells, _lmMtPop); /* merge timing (LMexpress/engine/mergetimer.js): an accepted update */

            this._lmOwnDeathCheck();

            //window.counterCell=0;
            if (
                window.autoPlay &&
                legendmod.play
            ) {
                calcTarget();
            }


            //if(defaultmapsettings.clickTargeting) clickTargeting.check();
            //if (window.historystate && legendmod.play) {historystate();}



        },
        /* the own cells are all gone in this update: the life ends (updateCells) */
        _lmOwnDeathCheck() {
            /*
             * ============================================================
             * PLAYER DEATH FINALIZATION
             * ============================================================
             */
            if (
                this.removePlayerCell &&
                !this.playerCells.length
            ) {
                /*
                 * Gameplay ends immediately.
                 *
                 * Rendering itself continues, therefore removedCells,
                 * particles and screen shake can finish.
                 */
                this.play =
                    false;


                window.userBots.isAlive =
                    false;


                if (
                    window.userBots.startedBots
                ) {
                    window.connectionBots.send(
                        new Uint8Array([
                            5,
                            Number(
                                window.userBots
                                    .isAlive
                            )
                        ]).buffer
                    );
                }


                /*
                 * ========================================================
                 * EXPANDING LAND
                 * ========================================================
                 */
                if (
                    this.serverType ===
                        'expandingland' &&
                    !LM.multiBoxPlayerExists
                ) {
                    var _elDeadClient =
                        this;


                    /*
                     * Regardless of which death packet arrived first,
                     * nothing is allowed to show during the 600 ms FX.
                     */
                    window
                        ._elDeathUiLockedUntil =
                        Math.max(
                            Number(
                                window
                                    ._elDeathUiLockedUntil
                            ) || 0,

                            Date.now() +
                                _DEATH_SLOWMO_ANIM +
                                50
                        );


                    /*
                     * Kill every queued jQuery animation left behind by a
                     * previous death/menu callback.
                     *
                     * This prevents:
                     *
                     *      stats show
                     *      stats hide
                     *      stats show again
                     */
                    $('#overlays, #stats')
                        .stop(
                            true,
                            true
                        )
                        .hide();


                    /*
                     * A previous Game Over modal must never survive into the new
                     * Expanding Land death cinematic.
                     */
                    var _oldElGameOverModal =
                        document.getElementById(
                            'lm-gameover-modal'
                        );

                    if (
                        _oldElGameOverModal &&
                        _oldElGameOverModal.parentNode
                    ) {
                        _oldElGameOverModal
                            .parentNode
                            .removeChild(
                                _oldElGameOverModal
                            );
                    }


                    if (
                        this._elDeathUiTimer
                    ) {
                        clearTimeout(
                            this._elDeathUiTimer
                        );

                        this._elDeathUiTimer =
                            null;
                    }


                    /*
                     * ONE timer.
                     * ONE onPlayerDeath().
                     * ONE death-screen presentation.
                     */
                    this._elDeathUiTimer =
                        setTimeout(
                            function () {
                                _elDeadClient
                                    ._elDeathUiTimer =
                                    null;


                                /*
                                 * Release the menu lock first.
                                 */
                                window
                                    ._elDeathUiLockedUntil =
                                    0;


                                /*
                                 * If already alive again, this death belongs
                                 * to an old generation. Do nothing.
                                 */
                                if (
                                    _elDeadClient.play ||
                                    !_isExpandingLandClient(
                                        _elDeadClient
                                    )
                                ) {
                                    return;
                                }


                                /*
                                 * Finalize the death exactly once.
                                 *
                                 * Expanding Land's option-62 handler above
                                 * no longer calls this independently.
                                 */
                                application
                                    .onPlayerDeath();


                                /*
                                 * Auto-respawn owns the screen when enabled.
                                 *
                                 * onPlayerDeath() -> autoResp() may start a
                                 * new spawn. Never reopen death UI over it.
                                 */
                                if (
                                    defaultmapsettings
                                        .autoResp ||
                                    _elDeadClient.play
                                ) {
                                    return;
                                }


                                /*
                                 * A multibox unit of ours still plays: no
                                 * death screen (lmMbDeathMenuDue, as the
                                 * other servers).
                                 */
                                if (typeof lmMbDeathMenuDue === 'function' && !lmMbDeathMenuDue()) {
                                    return;
                                }


                                /*
                                 * =================================================
                                 * SHOW THE LM DEATH SCREEN DIRECTLY
                                 * =================================================
                                 *
                                 * DO NOT call:
                                 *
                                 *      application.showMenu(300)
                                 *
                                 * here.
                                 *
                                 * showMenu() contains an MC.showNickDialog branch
                                 * which independently hides/shows .menu-panel and
                                 * #stats. That is exactly what we do NOT want in
                                 * this single-owner death lifecycle.
                                 */

                                $('#overlays')
                                    .stop(
                                        true,
                                        true
                                    )
                                    .show();


                                $('#helloContainer')
                                    .stop(
                                        true,
                                        true
                                    )
                                    .show();


                                $('.ogario-menu')
                                    .show();


                                $('.menu-panel')
                                    .hide();

                                $('#main-panel')
                                    .stop(
                                        true,
                                        true
                                    )
                                    .show();

                                if (
                                    application
                                        .agarStatsAfterDeath()
                                ) {
                                    $('#stats')
                                        .stop(
                                            true,
                                            true
                                        )
                                        .show();
                                }


                                /*
                                 * gameSessionStats are owned by protobuf
                                 * Game Over case 62.
                                 *
                                 * case 62 now schedules their guaranteed
                                 * post-cinematic presentation itself.
                                 *
                                 * Never show them from updateCells(), or two
                                 * independent death paths can race and create
                                 * duplicate Game Stats modals.
                                 */


                                console.log(
                                    '[EL DEATH] cinematic finished; death UI shown once'
                                );
                            },
                            _DEATH_SLOWMO_ANIM +
                                50
                        );
                }


                /*
                 * ========================================================
                 * ALL OTHER SERVERS — UNCHANGED
                 * ========================================================
                 */
                else {
                    application
                        .onPlayerDeath();


                    /* The menu only when nothing of ours lives (lmMbDeathMenuDue): not while a unit
                     * still plays, whether onPlayerDeath gave it the focus ("Auto-switch focus after
                     * death" on) or the focus stayed on the dead main player (off; it opened the menu
                     * then). With no living unit this used to call multiboxswap, which hid the menu
                     * and spawned the dead unit, also with "Background auto-respawn" off.
                     * On Expanding Land beside a multibox unit (dead or connecting) the eat FX's
                     * death UI lock (_elDeathUiLockedUntil) may still run: showMenu drops a call
                     * then and nothing called it again, so the menu never came back. It waits for
                     * the lock's end, unless the player or a unit plays again meanwhile. */
                    if (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue()) {
                        var _lmDeadMain = this;
                        var _lmUiLockLeft = _isExpandingLandClient(this) ? (Number(window._elDeathUiLockedUntil) || 0) - Date.now() : 0;
                        if (_lmUiLockLeft > 0) {
                            setTimeout(function () {
                                if (!_lmDeadMain.play && (typeof lmMbDeathMenuDue !== 'function' || lmMbDeathMenuDue())) application.showMenu(300);
                            }, _lmUiLockLeft + 10);
                        } else {
                            application.showMenu(
                                300
                            );
                        }
                    }
                }
            }
        },
        /* "My custom colour" turned off: the own cells got the profile colour when they were
         * added and the server sends a cell's colour only then, so they kept it until the next
         * spawn. They take the colour they would have had without it (the nick's colour, else the
         * server's). */
        _lmOwnColorsRestore() {
            var cells = this.playerCells || [], nick = this.playerNick, keep = null;
            if (this.gameMode === ':teams') return;
            /* a spectator / multibox connection remembers the own nick with the profile colour
             * (spect.js): that is no colour of the nick, the server's is */
            var _prof = typeof profiles !== 'undefined' && profiles[application.selectedProfile] ? profiles[application.selectedProfile].color : null;
            var unify = nick && this.gameMode !== ':party';
            if (unify && _prof && this.cellcolors[nick] === _prof) delete this.cellcolors[nick];
            for (var i = 0; i < cells.length; i++) {
                var c = cells[i], raw = c._lmRawColor || c.rawServerColor || null;
                var col = (unify && this.cellcolors[nick]) || raw;
                if (unify && raw && !this.cellcolors[nick]) this.cellcolors[nick] = raw;
                if (col) { c.color = col; keep = keep || col; }
            }
            if (keep) this.playerColor = keep;
        },
        /* The cell becomes one of the player's own (its id came in opcode 32): when updateCells
         * creates it, or at opcode 32 when its record came first (it stayed a stranger's cell: no
         * own mass, camera or time alive). color: the colour it is shown with, rawServerColor:
         * the server's. Once per cell. */
        /** @param {LmCell} cell @param {string | null} color @param {string | null} rawServerColor */
        _lmOwnCellAdopt(cell: LmCell, color: string | null, rawServerColor: string | null) {
            if (lmIdxOf(this.playerCells, cell, '_playerIdx') !== -1) return;
            cell.isPlayerCell = true;
            cell.rawServerColor = rawServerColor;
            if (this.gameMode === ":teams") {
                this.playerColor = color;
            } else {
                if (profiles[application.selectedProfile] && profiles[application.selectedProfile].color && defaultmapsettings.myCustomColor) {
                    color = profiles[application.selectedProfile].color;
                }
                this.playerColor = color || this.playerColor;
                cell.color = this.playerColor || color;
            }
            this.playerRawServerColor = rawServerColor;
            indexedPush(this.playerCells, cell, '_playerIdx');
            lmTimeAlive(this, this.playerCells.length); /* the first own cell starts the time alive */
        },
        /** @param {number} number 0-255 @returns {string} */
        color2Hex(number: number): string {
            var color = number.toString(16);
            return 1 === color.length ? '0' + color : color;
        },
        /** @param {number} r @param {number} g @param {number} b @returns {string} */
        rgb2Hex(r: number, g: number, b: number): string {
            return '#' + this.color2Hex(r) + this.color2Hex(g) + this.color2Hex(b);
        },
        sortCells() {
            /* Insertion sort: O(N) on nearly-sorted data (cells barely move between frames).
             * Avoids Array.sort callback overhead (~2000 function-pointer calls).
             * It is O(N^2) when many cells arrive out of order at once (bulk spawn, reconnect,
             * world spectate: 2500 reversed cells are 3 million shifts in one frame), so the
             * shifts are budgeted and past the budget the native stable sort finishes with the
             * same order (size, then id). Insertion sort never moves a cell past an equal one,
             * so the result is exactly what the full insertion sort gives. */
            var a = this.cells;
            var len = a.length;
            var budget = len * 8 + 1024;
            for (var i = 1; i < len; i++) {
                var tmp = a[i];
                if (!tmp) continue;
                var tSize = tmp.size, tId = tmp.id;
                var j = i - 1;
                while (j >= 0 && a[j] && (a[j].size > tSize || (a[j].size === tSize && a[j].id > tId))) {
                    a[j + 1] = a[j]; a[j + 1]._cellsIdx = j + 1; j--;
                }
                /* only cells that moved get a new slot (no full index pass per frame) */
                if (j + 1 !== i) { a[j + 1] = tmp; tmp._cellsIdx = j + 1; }
                budget -= i - 1 - j;
                if (budget < 0) {
                    /* Preserve the legacy ordering on either side of empty slots, but
                     * never remove the shift budget. Stable-sort each contiguous run
                     * when holes exist; the render compaction will remove the holes. */
                    var holes = false;
                    for (var k = 0; k < len; k++) if (!a[k]) { holes = true; break; }
                    if (!holes) { a.sort(this._lmCellOrder); this._lmRebuildCellsIdx(a); return; }
                    var start = 0;
                    while (start < len) {
                        while (start < len && !a[start]) start++;
                        var end = start;
                        while (end < len && a[end]) end++;
                        if (end - start > 1) {
                            var run = a.slice(start, end).sort(this._lmCellOrder);
                            for (var ri = 0; ri < run.length; ri++) a[start + ri] = run[ri];
                        }
                        start = end + 1;
                    }
                    this._lmRebuildCellsIdx(a);
                    return;
                }
            }
        },
        /* draw order of sortCells: smaller first, equal sizes by id */
        /** @param {LmCell} p @param {LmCell} q @returns {number} */
        _lmCellOrder(p: LmCell, q: LmCell): number {
            if (p.size > q.size || (p.size === q.size && p.id > q.id)) return 1;
            if (q.size > p.size || (q.size === p.size && q.id > p.id)) return -1;
            return 0;
        },
        /* Rebuild _cellsIdx for every element after the native sort or a dedup reorders LM.cells */
        /** @param {LmCell[]} a LM.cells (an empty slot is skipped) */
        _lmRebuildCellsIdx(a: LmCell[]) {
            for (var i = 0, len = a.length; i < len; i++) {
                if (a[i]) a[i]._cellsIdx = i;
            }
        },
        calculatePlayerMassAndPosition() {
            var size = 0;
            var targetSize = 0;
            var x = 0;
            var y = 0;
            var minSize = Infinity, maxSize = 0;
            var playersLength = this.playerCells.length;
            /* optional 16-pieces sounds of the main player (its own cells; the units: spect.js) */
            lmPieceSound(this, playersLength, this.play);
            /* LMEvents 'merge': own merges counted in updateCells(), reported here once per frame */
            if (this._lmEvMergeN) {
                var _lmEvMn = this._lmEvMergeN;
                this._lmEvMergeN = 0;
                if (window.LMEvents._has('merge')) window.LMEvents.emit('merge', { merged: _lmEvMn, cells: playersLength });
            }
            var _lmWS = 0, _lmWX = 0, _lmWY = 0;
            for (let length = 0; length < playersLength; length++) {
                var n = this.playerCells[length];
                size += n.size;
                targetSize += n.targetSize * n.targetSize;
                x += n.x / playersLength;
                y += n.y / playersLength;
                var _lmW = n.size * n.size;
                _lmWS += _lmW; _lmWX += n.x * _lmW; _lmWY += n.y * _lmW;
                /* Track min/max inline to avoid redundant sort in recalculatePlayerMass */
                if (n.size < minSize) minSize = n.size;
                if (n.size > maxSize) maxSize = n.size;
            }

            this.viewX = x;
            this.viewY = y;
            this.viewXTrue = x;
            this.viewYTrue = y;
            /* mass-weighted centre, used only for the camera with "centerWeightCamera" */
            this._lmWeightX = _lmWS > 0 ? _lmWX / _lmWS : x;
            this._lmWeightY = _lmWS > 0 ? _lmWY / _lmWS : y;

            this.playerSize = size;
            this.playerMass = ~~(targetSize / 100);
            this._playerMinSize = minSize;
            this._playerMaxSize = maxSize;
            this.recalculatePlayerMass();
            if (this.play && window.LMEvents._has('massUpdate')) {
                var _lmEvNow = Date.now();
                if (_lmEvNow - (this._lmEvMassAt || 0) >= 250) {
                    this._lmEvMassAt = _lmEvNow;
                    window.LMEvents.emit('massUpdate', { mass: Math.round(+this.playerMass || 0), cells: this.playerCells ? this.playerCells.length : 0 });
                }
            }
            /* Replay Studio samples (4/s): mass, cells and leaderboard place */
            if (this.play && window._lmRecLive && this === window.legendmod) window._lmRecSample(this);

            this.updateMultiboxUnitPositions();
        },
        /*
         * Each multibox unit's centre (spect.playerX/Y, what the camera follows)
         * from where its cells are drawn. setView() calls this every frame; it
         * used to run only while the main player was alive, so with the main
         * player dead the camera on the unit only moved per packet (plus a 10 ms
         * timer chain in spect.js).
         */
        updateMultiboxUnitPositions() {
            if (this.multiBoxPlayerExists && typeof spects !== "undefined" && spects) {
                for (var s = 0; s < spects.length; s++) {
                    if (spects[s] && spects[s].playerCellIDs && spects[s].playerCellIDs.length) {
                        spects[s].calculatePlayerMassAndPosition();
                    }
                }
            }
        },
        recalculatePlayerMass() {
            if (this.playerScore = Math.max(this.playerScore, this.playerMass),
                defaultmapsettings.virColors || defaultmapsettings.splitRange || defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.showStatsSTE || defaultmapsettings.tripleSplitRange) {
                /* Use min/max tracked in calculatePlayerMassAndPosition — eliminates
                 * redundant Array.sort of playerCells (1–16 cells) every frame. */
                var minS = this._playerMinSize || 0;
                var maxS = this._playerMaxSize || 0;
                this.playerMinMass = ~~(minS * minS / 100);
                this.playerMaxMass = ~~(maxS * maxS / 100);
                this.playerSplitCells = this.playerCells.length;
            }
            var mass
            if (window.multiboxPlayerEnabled && getActiveSpect(window.multiboxPlayerEnabled)) {
                mass = this.selectBiggestCell ? /** @type {LmMbUnit} checked above */ ((getActiveSpect(window.multiboxPlayerEnabled)) as LmMbUnit).playerMaxMass : /** @type {LmMbUnit} */ ((getActiveSpect(window.multiboxPlayerEnabled)) as LmMbUnit).playerMinMass;
            } else {
                mass = this.selectBiggestCell ? this.playerMaxMass : this.playerMinMass;
            }
            // this.STE = i > 35 ? ~~(i * (i < 1000 ? 0.35 : 0.38)) : null; //Sonia2
            //this.STE = Math.floor(mass * Math.pow(1.15, 2)/4); //Sonia2	
            /*			
                        this.STE = Math.floor(mass * defaultmapsettings.dominationRate / 4); //Sonia2 //Maximal mass that we can eat by Split
                        this.MTE = Math.floor(mass * defaultmapsettings.dominationRate / 2); //Sonia2 //Maximal mass that we can eat by moving
                        this.BMTE = Math.ceil(mass * defaultmapsettings.dominationRate); //Sonia2 //minimal mass of enemy to Move To Eat
                        this.BSTE = Math.ceil(mass * defaultmapsettings.dominationRate * 2); //Sonia2 //minimal mass of enemy who can Split To Eat 
                        this.TTE = Math.ceil(mass / 6); //Sonia2 //minimal mass of your teammate to tricksplit, 
                        this.PTE = Math.floor(mass * 0.66); //Sonia2 //maximal enemys mass for presplit	
                    	
                    	
                                var i = this.selectBiggestCell ? this.playerMaxMass : this.playerMinMass;
                                // this.STE = i > 35 ? ~~(i * (i < 1000 ? 0.35 : 0.38)) : null; //Sonia2
                                this.STE = Math.floor(i * 0.375); //Sonia2
                                this.MTE = Math.floor(i * 0.75); //Sonia2
                                this.BMTE = Math.ceil(i * 1.33); //Sonia2
                                this.BSTE = Math.ceil(i * 2.66); //Sonia2
                                this.TTE = Math.ceil(i / 6); //Sonia2
                                this.PTE = Math.floor(i * 0.66); //Sonia2					
            */
            lmApplyMassThresholds(this, mass, defaultmapsettings);


        },
        compareCells() {
            /* the selected player's own cells: a unit when one is selected (any unit's cells in
             * playerCellsMulti counted, so a dead selected unit compared everything with mass 0) */
            var _lmSelUnit = !!(window.multiboxPlayerEnabled && getActiveSpect && getActiveSpect(window.multiboxPlayerEnabled));
            var _isPlaying = _lmSelUnit ?
                lmUnitCellsInto(/** @type {number} set (_lmSelUnit) */ ((window.multiboxPlayerEnabled) as number), this._lmActCells || (this._lmActCells = [])).length > 0 :
                !!(this.play && this.playerCells && this.playerCells.length > 0);
            /* the selected unit has own cells this frame: its opponent colours (judged here) and the
             * virus colours are drawn also while the main player is dead (they asked LM.play only) */
            this._lmUnitPlaying = _lmSelUnit && _isPlaying;
            /* Dying Light's threat look asked for the threat level (lmDlSync): judged in this pass,
             * about 4 times a second (its look reads it as often), at once for another player to control */
            var _dlThr = _lmDlThr;
            if (_dlThr && !_isPlaying) { _lmDlThreat.valid = false; _lmDlThreat.level = 0; }
            if (_dlThr && _isPlaying && _lmDlThreat.valid && window.performance.now() - _lmDlThreat.t < LM_DL_THR_MS &&
                _lmDlThreat.unit === (window.multiboxPlayerEnabled && getActiveSpect(window.multiboxPlayerEnabled) ? +window.multiboxPlayerEnabled || 0 : 0)) _dlThr = false;
            if (_isPlaying && (defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.splitRange || defaultmapsettings.tripleSplitRange || _dlThr)) {
                var _splitOrRings = defaultmapsettings.splitRange || defaultmapsettings.oppRings;
                /* Triple split range: separate pooled cache of enemies >= 8x (can triple-split onto you) */
                var _triple = !!defaultmapsettings.tripleSplitRange, _wTSTE = 0;
                var _tsteArr = this.biggerTSTECellsCache || (this.biggerTSTECellsCache = []);
                /* Reset cache write cursors instead of .length=0 + push(new obj).
                 * Reuses pooled objects to avoid GC pressure (~200 allocs/frame → 0). */
                var _wBSTED = 0, _wBSTE = 0, _wB = 0, _wSS = 0, _wS = 0, _wSTE = 0, _wSTED = 0;
                if (_splitOrRings) {
                    if (!this._cachePool) {
                        /* One-time init: pre-allocate 256-slot object pools per category */
                        this._cachePool = true;
                        var _initPool = /** @param {LmThreatRec[] & { _pool?: (LmThreatRec & { targetX: number, targetY: number })[] }} arr */ function (arr: LmThreatRec[] & { _pool?: (LmThreatRec & { targetX: number, targetY: number })[] }) {
                            if (!arr._pool) { arr._pool = []; for (var pi = 0; pi < 256; pi++) arr._pool.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 }); }
                        };
                        (this.biggerSTECellsCache || (this.biggerSTECellsCache = []));
                        (this.biggerCellsCache || (this.biggerCellsCache = []));
                        (this.smallerCellsCache || (this.smallerCellsCache = []));
                        (this.STECellsCache || (this.STECellsCache = []));
                        (this.biggerSTEDCellsCache || (this.biggerSTEDCellsCache = []));
                        (this.STEDCellsCache || (this.STEDCellsCache = []));
                        (this.SSCellsCache || (this.SSCellsCache = []));
                        _initPool(this.biggerSTECellsCache); _initPool(this.biggerCellsCache);
                        _initPool(this.smallerCellsCache); _initPool(this.STECellsCache);
                        _initPool(this.biggerSTEDCellsCache); _initPool(this.STEDCellsCache);
                        _initPool(this.SSCellsCache);
                    }
                }
                /* Hoist invariant lookups outside the cell loop */
                var _oppColors = defaultmapsettings.oppColors;
                var _integrity = LM.integrity;
                var _sizeThreshold = _integrity ? 13 : 14;
                var _mass;
                var _activeSpect2 = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null;
                if (_activeSpect2) {
                    _mass = this.selectBiggestCell ? _activeSpect2.playerMaxMass : _activeSpect2.playerMinMass;
                } else {
                    _mass = this.selectBiggestCell ? this.playerMaxMass : this.playerMinMass;
                }
                var _invMass = _mass > 0 ? 1.0 / _mass : 0;
                /* Pre-compute all 6 dominationRate thresholds (avoid repeated multiply in hot loop) */
                var _domRate = defaultmapsettings.dominationRate;
                var _domRate2 = defaultmapsettings.dominatedRate;
                var _thr4 = _domRate * 4, _thr2 = _domRate * 2, _thr1 = _domRate;
                var _thrD = _domRate2, _thrDh = _domRate2 * 0.5, _thrDq = _domRate2 * 0.25;
                /* Pre-compute oppColor thresholds for inline setCellOppColor */
                var _thr8 = _domRate * 8;
                var _playerOppColor = (typeof ogarcopythelb !== 'undefined' && ogarcopythelb) ? ogarcopythelb.color : null;
                var _cBSTED = defaultSettings.enemyBSTEDColor, _cBSTE = defaultSettings.enemyBSTEColor;
                var _cB = defaultSettings.enemyBColor, _cS = defaultSettings.enemySColor;
                var _cSSTE = defaultSettings.enemySSTEColor, _cSSTED = defaultSettings.enemySSTEDColor;
                /* Viewport culling: skip cells outside visible area + ring offset margin */
                /* the screen, with Full Map too (it took the whole map's cells) */
                var _cullMinX = LM.camMinX - 800;
                var _cullMinY = LM.camMinY - 800;
                var _cullMaxX = LM.camMaxX + 800;
                var _cullMaxY = LM.camMaxY + 800;
                /* the frame grows its view by the server's view later (calMinMax): keep that
                 * area too, as the box of the last frame gave it here before (only a view that
                 * overlaps the camera, as there) */
                if (Number.isFinite(LM.srvViewMinX) && Number.isFinite(LM.srvViewMaxY) &&
                    LM.srvViewMinX < LM.camMaxX && LM.srvViewMaxX > LM.camMinX && LM.srvViewMinY < LM.camMaxY && LM.srvViewMaxY > LM.camMinY) {
                    _cullMinX = Math.min(_cullMinX, LM.srvViewMinX - 800); _cullMinY = Math.min(_cullMinY, LM.srvViewMinY - 800);
                    _cullMaxX = Math.max(_cullMaxX, LM.srvViewMaxX + 800); _cullMaxY = Math.max(_cullMaxY, LM.srvViewMaxY + 800);
                }
                var _cells = this.cells, _len = _cells.length;
                /* the threat: the own cells of the player you control, the smallest one's mass; also
                 * for the opponent rings (oppRings: an approaching player's ring is stronger, the
                 * records' threatLevel / motionConfidence), with the observed speeds followed
                 * LM_THR_HORIZON ms ahead (lmDlThreatLevel; time: the packets' clock, updateTime) */
                var _dlOwn = null, _dlMin = Infinity, _dlLvl = 0;
                /* (a cached older copy of the helpers' files: no motion, no ring threat) */
                var _thrRings = !!defaultmapsettings.oppRings && typeof lmDlThreatLevel === 'function', _thrH = 0, _thrNow = 0, _thrLeft = 0;
                /* the cheap reach test before a judgement (no sort, no other pass): the box of the own
                 * pieces' drawn and packet places, their biggest radius and fastest speed (L1) */
                var _rbX0 = Infinity, _rbY0 = Infinity, _rbX1 = -Infinity, _rbY1 = -Infinity, _rbR = 0, _rbV = 0, _rbT = 0;
                if (_dlThr || _thrRings) {
                    _thrH = typeof LM_THR_HORIZON === 'number' ? LM_THR_HORIZON : 0;
                    /* bounded: at most 192 players a frame judged for the rings, counted only for the
                     * ones the reach test lets through (a crowd past it keeps its rings as before) */
                    _thrLeft = 192;
                    _thrNow = this.time || Date.now();
                    /* how far a speed may move a place: the horizon and the oldest sample followed */
                    _rbT = _thrH > 0 ? _thrH + (typeof LM_THR_AGE_MS === 'number' ? LM_THR_AGE_MS : 250) : 0;
                    _dlOwn = _activeSpect2 ? this._lmActCells : this.playerCells;
                    for (var _di = 0; _di < _dlOwn.length; _di++) {
                        var _dc = _dlOwn[_di];
                        if (_dc && _dc.size > 0) {
                            _dlMin = Math.min(_dlMin, ~~(_dc.size * _dc.size * 0.01));
                            if (_dc.removed) continue;
                            if (_dc.size > _rbR) _rbR = _dc.size;
                            if (_dc.x < _rbX0) _rbX0 = _dc.x;
                            if (_dc.x > _rbX1) _rbX1 = _dc.x;
                            if (_dc.y < _rbY0) _rbY0 = _dc.y;
                            if (_dc.y > _rbY1) _rbY1 = _dc.y;
                            if (_dc.targetX < _rbX0) _rbX0 = _dc.targetX;
                            if (_dc.targetX > _rbX1) _rbX1 = _dc.targetX;
                            if (_dc.targetY < _rbY0) _rbY0 = _dc.targetY;
                            if (_dc.targetY > _rbY1) _rbY1 = _dc.targetY;
                            var _dv = Math.abs(Number(_dc._lmVX)) + Math.abs(Number(_dc._lmVY));
                            if (_dv > _rbV && _dv < Infinity) _rbV = _dv;
                        }
                    }
                }

                for (var t = 0; t < _len; t++) {
                    var cell = _cells[t];
                    if (!cell || cell.isVirus || cell.invisible) continue;
                    /* Skip cells outside viewport + ring margin */
                    var _cx = cell.x, _cy = cell.y, _cs = cell.size;
                    if (_cx + _cs < _cullMinX || _cx - _cs > _cullMaxX ||
                        _cy + _cs < _cullMinY || _cy - _cs > _cullMaxY) continue;

                    var size = ~~(_cs * _cs * 0.01); /* same as /100 but avoids division */

                    if (size > _sizeThreshold) {
                        var fixMass = size * _invMass, _tl = 0, _tc = 0;
                        /* the threat: another real player's cell (no own cell of any unit, no hidden
                         * copy, food or ejected mass) bigger than the smallest own cell; for the rings
                         * only the ones that get a "bigger" ring and have a speed (lmObsVelocity; the
                         * rest keep 0: their rings as before) */
                        var _thrRing = _thrRings && _thrH > 0 && _thrLeft > 0 && fixMass >= _thr1 && typeof cell._lmVX === 'number';
                        if (size >= _dlMin * _domRate && !cell.isPlayerCell && !cell.isPlayerCellMulti &&
                            !cell._lmOwnProxy && !cell._lmMbPosDup && !cell.isFood && !cell.isEjected && !cell.removed &&
                            ((_dlThr && _dlLvl < 2) || _thrRing)) {
                            /* reach test: farther from every own piece's drawn and packet places than
                             * its widest reach (2 radii + the biggest own one + 1520, never less than
                             * the split reach) plus what both speeds can add (lmDlThreatLevel: 0) */
                            var _rq = _cs + _cs + _rbR + lmPhysicsRules.TWO_SPLIT_DISTANCE, _cv = Math.abs(Number(cell._lmVX)) + Math.abs(Number(cell._lmVY));
                            if (_rbT > 0 && _cv < Infinity) _rq += (_cv + _rbV) * _rbT;
                            if ((_cx >= _rbX0 - _rq && _cx <= _rbX1 + _rq && _cy >= _rbY0 - _rq && _cy <= _rbY1 + _rq) ||
                                (cell.targetX >= _rbX0 - _rq && cell.targetX <= _rbX1 + _rq && cell.targetY >= _rbY0 - _rq && cell.targetY <= _rbY1 + _rq)) {
                                if (_thrRing) _thrLeft--;
                                _tl = lmDlThreatLevel(cell, size, _dlOwn, _domRate, _thrH, _thrNow);
                                _tc = _lmThrConf;
                                if (_tl > _dlLvl) _dlLvl = _tl;
                            }
                        }
                        /* Inline setCellOppColor — eliminates function call per cell */
                        if (_oppColors) {
                            if (cell.isPlayerCell) {
                                cell.oppColor = _playerOppColor;
                            } else {
                                cell.oppColor = fixMass >= _thr8 ? _cBSTED :
                                    fixMass >= _thr4 ? _cBSTED :
                                        fixMass >= _thr2 ? _cBSTE :
                                            fixMass >= _thr1 ? _cB :
                                                fixMass >= _thrD ? '#FFDC00' :
                                                    fixMass >= _thrDh ? _cS :
                                                        fixMass >= _thrDq ? _cSSTE : _cSSTED;
                            }
                        }
                        /* Inline cacheCells — reuse pooled objects, zero allocation */
                        /* (a main copy drawn for a unit's own cell, _lmOwnProxy, is ours: no ring) */
                        if (!cell.isPlayerCell && !cell._lmOwnProxy && _splitOrRings) {
                            var _arr, _wi;
                            if (fixMass >= _thr4) { _arr = this.biggerSTEDCellsCache; _wi = _wBSTED++; }
                            else if (fixMass >= _thr2) { _arr = this.biggerSTECellsCache; _wi = _wBSTE++; }
                            else if (fixMass >= _thr1) { _arr = this.biggerCellsCache; _wi = _wB++; }
                            else if (fixMass < _thr1 && fixMass > _thrD) { _arr = this.SSCellsCache; _wi = _wSS++; }
                            else if (fixMass > _thrDh) { _arr = this.smallerCellsCache; _wi = _wS++; }
                            else if (fixMass > _thrDq) { _arr = this.STECellsCache; _wi = _wSTE++; }
                            else { _arr = this.STEDCellsCache; _wi = _wSTED++; }
                            /* Grow pool on demand (rare: only if >256 cells in one category) */
                            if (_wi >= _arr.length) {
                                if (!_arr._pool) _arr._pool = [];
                                while (_arr._pool.length <= _wi) _arr._pool.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 });
                                _arr.push(_arr._pool[_wi]);
                            } else if (!_arr[_wi]) {
                                if (!_arr._pool) _arr._pool = [];
                                if (!_arr._pool[_wi]) _arr._pool.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 });
                                _arr[_wi] = _arr._pool[_wi];
                            }
                            var _obj = _arr[_wi];
                            _obj.x = _cx; _obj.y = _cy;
                            _obj.targetX = cell.targetX; _obj.targetY = cell.targetY;
                            _obj.size = _cs;
                            _obj.threatLevel = _tl; _obj.motionConfidence = _tc;
                        }
                        if (_triple && !cell.isPlayerCell && !cell._lmOwnProxy && fixMass >= _thr8) {
                            if (!_tsteArr._pool) _tsteArr._pool = [];
                            var _tObj = _tsteArr._pool[_wTSTE] || (_tsteArr._pool[_wTSTE] = { x: 0, y: 0, targetX: 0, targetY: 0, size: 0, threatLevel: 0, motionConfidence: 0 });
                            _tsteArr[_wTSTE++] = _tObj;
                            _tObj.x = _cx; _tObj.y = _cy;
                            _tObj.targetX = cell.targetX; _tObj.targetY = cell.targetY;
                            _tObj.size = _cs;
                            _tObj.threatLevel = _tl; _tObj.motionConfidence = _tc;
                        }
                    }
                }
                _tsteArr.length = _wTSTE;
                if (_dlThr) {
                    _lmDlThreat.t = window.performance.now();
                    _lmDlThreat.unit = _activeSpect2 ? +/** @type {number} set (_activeSpect2) */ ((window.multiboxPlayerEnabled) as number) || 0 : 0;
                    _lmDlThreat.level = _dlLvl;
                    /* from the own cells themselves: playerMinMass / playerMaxMass are only kept
                     * up while an opponent indicator is on */
                    _lmDlThreat.valid = _dlMin > 0 && _dlMin < Infinity;
                }
                /* Truncate arrays to actual count (no splice, just length assignment) */
                if (_splitOrRings) {
                    this.biggerSTEDCellsCache.length = _wBSTED;
                    this.biggerSTECellsCache.length = _wBSTE;
                    this.biggerCellsCache.length = _wB;
                    this.SSCellsCache.length = _wSS;
                    this.smallerCellsCache.length = _wS;
                    this.STECellsCache.length = _wSTE;
                    this.STEDCellsCache.length = _wSTED;
                }
            } else {
                if (this.biggerTSTECellsCache) this.biggerTSTECellsCache.length = 0;
                if (this.biggerSTEDCellsCache) {
                    this.biggerSTEDCellsCache.length = 0;
                    this.biggerSTECellsCache.length = 0;
                    this.biggerCellsCache.length = 0;
                    this.SSCellsCache.length = 0;
                    this.smallerCellsCache.length = 0;
                    this.STECellsCache.length = 0;
                    this.STEDCellsCache.length = 0;
                }
            }
        },
        /** @param {boolean} isPlayer @param {number} mass @returns {string} */
        setCellOppColor(isPlayer: boolean, mass: number): string {
            if (isPlayer) {
                return ogarcopythelb.color
            } else {
                if (mass >= defaultmapsettings.dominationRate * 8) return defaultSettings.enemyBSTEDColor
                else if (mass >= defaultmapsettings.dominationRate * 4) return defaultSettings.enemyBSTEDColor
                else if (mass >= defaultmapsettings.dominationRate * 2) return defaultSettings.enemyBSTEColor
                else if (mass >= defaultmapsettings.dominationRate) return defaultSettings.enemyBColor
                else if (mass >= defaultmapsettings.dominatedRate) return '#FFDC00'
                else if (mass >= defaultmapsettings.dominatedRate / 2) return defaultSettings.enemySColor
                else if (mass >= defaultmapsettings.dominatedRate / 4) return defaultSettings.enemySSTEColor
                else return defaultSettings.enemySSTEDColor
            }
        },

        /*
         * ═══════════════════════════════════════════════════════════════════
         * SCAN TRICK MOVEMENT ENGINE
         * ═══════════════════════════════════════════════════════════════════
         */

        /* The Scan Trick has no settings, only its key. Directions while LMB is held too,
         * as before: 16 (22.5 degrees each). */
        SCAN_TRICK_DIRECTIONS: 16,
        /* How far ahead of the cell the aim point goes, exact angle or snapped: the old
         * slider's maximum (10,000,000 world units), the value it always defaulted to. The
         * direction then barely changes while the cell crosses the map (under 0.1 degree),
         * and the point plus the map offset, a mirrored map, the bots' scale or a server
         * subtracting the cell position stays far inside signed Int32 packet coordinates. */
        SCAN_TRICK_DISTANCE: 10000000,

        getScanTrickOrigin() {
            var originX =
                Number.isFinite(this.viewX)
                    ? this.viewX
                    : 0;

            var originY =
                Number.isFinite(this.viewY)
                    ? this.viewY
                    : 0;

            /*
             * While alive, movement should be projected from the controlled
             * player's center rather than from a delayed camera position.
             * A multibox unit you control: from its own centre (client space,
             * like the cursor), the view while it is dead, never the main player.
             */
            var unit = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
            if (unit && unit.transport === 'spect') {
                var sp = /** @type {LmMbUnit} the target of a spect transport */ ((unit.target) as LmMbUnit);
                if (unit.alive && sp.playerCellIDs && sp.playerCellIDs.length && Number.isFinite(sp.playerX) && Number.isFinite(sp.playerY)) {
                    originX = sp.playerX;
                    originY = sp.playerY;
                }
            } else if (
                this.play &&
                this.playerCells &&
                this.playerCells.length
            ) {
                /* P1's own centre (lmPlayerPoint), not playerX/Y: that is the camera, which with
                 * "View on middle of the players" sits between the players */
                var own = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
                var ownX = own ? own.x : this.playerX, ownY = own ? own.y : this.playerY;
                if (Number.isFinite(ownX)) originX = ownX;
                if (Number.isFinite(ownY)) originY = ownY;
            }

            return {
                x: originX,
                y: originY
            };
        },

        /** @param {unknown} enabled */
        setScanTrickHeld(enabled: unknown) {
            enabled =
                !!enabled;

            /*
             * Ignore duplicate keyboard-repeat events.
             */
            if (
                this.scanTrickHeld ===
                enabled
            ) {
                return;
            }

            this.scanTrickHeld =
                enabled;

            if (!enabled) {
                this.scanTrickActive =
                    false;

                this.scanTrickSnapped =
                    false;
            }

            this.scanTrickRevision =
                (
                    this.scanTrickRevision +
                    1
                ) >>> 0;

            /*
             * Recalculate immediately.
             *
             * Without this, releasing the hotkey could leave the old far
             * target active until the next mousemove or render frame.
             */
            this.getCursorPosition();
        },

        /** @param {unknown} enabled */
        setScanTrickLMB(enabled: unknown) {
            enabled =
                !!enabled;

            if (
                this.scanTrickLMB ===
                enabled
            ) {
                return;
            }

            this.scanTrickLMB =
                enabled;

            if (
                this.scanTrickHeld
            ) {
                this.getCursorPosition();
            }
        },

        releaseScanTrickInput() {
            var wasActive =
                this.scanTrickHeld ||
                this.scanTrickLMB ||
                this.scanTrickActive;

            this.scanTrickHeld =
                false;

            this.scanTrickLMB =
                false;

            this.scanTrickActive =
                false;

            this.scanTrickSnapped =
                false;

            if (wasActive) {
                this.scanTrickRevision =
                    (
                        this.scanTrickRevision +
                        1
                    ) >>> 0;

                this.getCursorPosition();
            }
        },

        /*
         * Return the current direction as a normalized vector.
         *
         * Multibox, split and eject code can use this without deriving the
         * direction again from very large coordinates.
         */
        getScanTrickDirection() {
            var directionX =
                Number(
                    this.scanTrickDirectionX
                );

            var directionY =
                Number(
                    this.scanTrickDirectionY
                );

            var length =
                Math.hypot(
                    directionX,
                    directionY
                );

            if (
                !Number.isFinite(length) ||
                length < 0.000001
            ) {
                return {
                    x: 1,
                    y: 0
                };
            }

            return {
                x:
                    directionX /
                    length,

                y:
                    directionY /
                    length
            };
        },

        /*
         * Central cursor calculation.
         *
         * Normal:
         *
         *     physical screen cursor
         *              ↓
         *     ordinary world cursor
         *
         * Scan Trick:
         *
         *     angle from screen center to mouse
         *              ↓
         *     16 directions while LMB is held too
         *              ↓
         *     far target from player/view origin
         *
         * Line split (wins over both while it runs):
         *
         *     fixed spot on the map, chosen when the key was pressed
         */
        getCursorPosition() {
            if (this.lineSplitActive) {
                /* The unit died or the multibox unit was switched: release the
                 * lock (stopLineSplit runs this function again, unlocked). */
                if (!this.lineSplitStillValid()) {
                    this.stopLineSplit();
                    return;
                }
                this.cursorX = this.lineSplitTarget.x;
                this.cursorY = this.lineSplitTarget.y;
                return;
            }
            var canvasWidth =
                Number.isFinite(
                    this.canvasWidth
                )
                    ? this.canvasWidth
                    : 0;

            var canvasHeight =
                Number.isFinite(
                    this.canvasHeight
                )
                    ? this.canvasHeight
                    : 0;

            var halfWidth =
                canvasWidth * 0.5;

            var halfHeight =
                canvasHeight * 0.5;

            var clientX =
                Number.isFinite(
                    this.clientX
                )
                    ? this.clientX
                    : halfWidth;

            var clientY =
                Number.isFinite(
                    this.clientY
                )
                    ? this.clientY
                    : halfHeight;

            var screenDX =
                clientX -
                halfWidth;

            var screenDY =
                clientY -
                halfHeight;

            var viewScale =
                Number.isFinite(
                    this.viewScale
                ) &&
                Math.abs(
                    this.viewScale
                ) > 0.000001
                    ? this.viewScale
                    : 1;

            /*
             * Aim at what is under the mouse on screen: the centre the frame was
             * drawn around (drawRender.camX/Y). viewX is where the camera is
             * heading; with multibox it was at times a different point (the
             * middle of both players while the camera showed one of them), and
             * the controlled player went off course.
             */
            var screenCam =
                window.drawRender;

            var viewX =
                screenCam &&
                Number.isFinite(
                    screenCam.camX
                )
                    ? screenCam.camX
                    : Number.isFinite(
                        this.viewX
                    )
                        ? this.viewX
                        : 0;

            var viewY =
                screenCam &&
                Number.isFinite(
                    screenCam.camY
                )
                    ? screenCam.camY
                    : Number.isFinite(
                        this.viewY
                    )
                        ? this.viewY
                        : 0;

            /*
             * Calculate the ordinary cursor every time so key release can
             * return to normal movement immediately.
             */
            var normalCursorX =
                screenDX /
                viewScale +
                viewX;

            var normalCursorY =
                screenDY /
                viewScale +
                viewY;

            if (!this.scanTrickHeld) {
                this.scanTrickActive =
                    false;

                this.scanTrickSnapped =
                    false;

                this.cursorX =
                    normalCursorX;

                this.cursorY =
                    normalCursorY;

                return;
            }

            /*
             * Preserve the last valid angle while the mouse is within two
             * pixels of screen center.
             */
            var angle =
                Number.isFinite(
                    this.scanTrickAngle
                )
                    ? this.scanTrickAngle
                    : 0;

            var distanceSquared =
                screenDX *
                    screenDX +
                screenDY *
                    screenDY;

            if (distanceSquared > 4) {
                angle =
                    Math.atan2(
                        screenDY,
                        screenDX
                    );
            }

            /*
             * Snapped to one of 16 directions only while LMB is held too
             * (as Stage.js does); otherwise the exact angle.
             */
            var snapped =
                !!this.scanTrickLMB;

            if (snapped) {
                var directions =
                    this.SCAN_TRICK_DIRECTIONS;

                var step =
                    Math.PI *
                    2 /
                    directions;

                angle =
                    Math.round(
                        angle /
                        step
                    ) *
                    step;
            }

            /*
             * Normalize to [0, 2π).
             */
            angle %=
                Math.PI * 2;

            if (angle < 0) {
                angle +=
                    Math.PI * 2;
            }

            var directionX =
                Math.cos(angle);

            var directionY =
                Math.sin(angle);

            var projectionDistance =
                this.SCAN_TRICK_DISTANCE;

            var origin =
                this
                    .getScanTrickOrigin();

            var cursorX =
                origin.x +
                directionX *
                projectionDistance;

            var cursorY =
                origin.y +
                directionY *
                projectionDistance;

            this.scanTrickAngle =
                angle;

            this.scanTrickDirectionX =
                directionX;

            this.scanTrickDirectionY =
                directionY;

            this.scanTrickCursorX =
                cursorX;

            this.scanTrickCursorY =
                cursorY;

            this.scanTrickActive =
                true;

            this.scanTrickSnapped =
                snapped;

            this.cursorX =
                cursorX;

            this.cursorY =
                cursorY;
        },
        /*
         * ═══════════════════════════════════════════════════════════════
         * LINE SPLIT
         * ═══════════════════════════════════════════════════════════════
         *
         * One key press locks the aim on one fixed spot on the map, on the
         * line from the unit's biggest cell through the cursor, splits
         * lineSplitCount times macroSplitDelay ms apart, and keeps the aim
         * locked for lineSplitHold ms after the last split, so the pieces
         * fly out in one straight line. The same key again cancels.
         *
         * The lock is applied in getCursorPosition(), so everything that
         * sends or draws the cursor uses the locked spot: sendPosition() of
         * the main client, the active multibox unit (it sends
         * legendmod.cursorX/Y) and the cursor helpers. Mouse moves still
         * update clientX/clientY, so the real cursor is back on release.
         * Nothing here depends on the renderer.
         */
        /** @returns {LmLineSplitSettings} */
        getLineSplitSettings(): LmLineSplitSettings {
            /** @param {number | string | null | undefined} value (imported settings) @param {number} min @param {number} max @param {number} fallback @returns {number} */
            function num(value: number | string | null | undefined, min: number, max: number, fallback: number): number {
                value = Number(value);
                if (!Number.isFinite(value)) return fallback;
                return Math.min(max, Math.max(min, value));
            }
            /* Settings can be imported: clamp them here. */
            return {
                splits: Math.round(num(defaultmapsettings.lineSplitCount, 2, 4, 3)),
                /* the same time between splits as the double/triple/16 split macros */
                delay: window._lmSplitDelay(1),
                hold: num(defaultmapsettings.lineSplitHold, 0, 5000, 1000)
            };
        },
        /* The unit a split goes to, as window.core routes it (lmActiveUnit): the active
         * multibox unit, or 0 for the main player. */
        getLineSplitUnitNumber() {
            var unit = lmActiveUnit(true);
            return unit && unit.transport === 'spect' ? unit.sourceId : 0;
        },
        /* Biggest cell of that unit, or null when it has none. */
        /** @param {number} unitNumber 0: the main player @returns {LmCell | null} */
        getLineSplitCell(unitNumber: number): LmCell | null {
            var cells = this.playerCells;
            if (unitNumber) {
                var unit = getActiveSpect(unitNumber);
                if (!unit || typeof unit.getOwnPlayerCells !== 'function') return null;
                cells = unit.getOwnPlayerCells();
            }
            var best = null;
            var bestSize = 0;
            for (var i = 0; cells && i < cells.length; i++) {
                var cell = cells[i];
                if (!cell || cell.removed || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) continue;
                /* targetSize is the server's latest radius; size is interpolated. */
                var size = Number(cell.targetSize);
                if (!Number.isFinite(size) || size <= 0) size = Number(cell.size);
                if (!Number.isFinite(size) || size <= 0) continue;
                if (!best || size > bestSize) {
                    best = cell;
                    bestSize = size;
                }
            }
            return best;
        },
        /*
         * Where to lock the aim: on the ray from the cell through the cursor,
         * just inside the map border, so the direction stays the same while
         * the cell moves. The server clamps the cursor to the map one axis at
         * a time, which would bend a target past the border. When the cell
         * hugs a wall or aims almost along one, the target slides along the
         * wall instead, as the game moves the cell there. Border unknown: a
         * point 3000 units out. null when there is no usable direction.
         * Client space in and out (the map box is the same box mirrored).
         */
        /** @param {LmCell} cell @param {number} cursorX @param {number} cursorY @returns {{ x: number, y: number } | null} */
        getLineSplitAimPoint(cell: LmCell, cursorX: number, cursorY: number): { x: number, y: number } | null {
            var dx = cursorX - cell.x;
            var dy = cursorY - cell.y;
            var d = Math.hypot(dx, dy);
            if (!(d > 2)) return null;
            var ux = dx / d;
            var uy = dy / d;
            var reach = 1500;
            var minX = this.mapMinX;
            var minY = this.mapMinY;
            var maxX = this.mapMaxX;
            var maxY = this.mapMaxY;
            var known = Number.isFinite(minX) && Number.isFinite(minY) &&
                Number.isFinite(maxX) && Number.isFinite(maxY) &&
                maxX - minX > 200 && maxY - minY > 200 &&
                cell.x >= minX - 1 && cell.x <= maxX + 1 &&
                cell.y >= minY - 1 && cell.y <= maxY + 1;
            if (!known) {
                return { x: cell.x + ux * reach * 2, y: cell.y + uy * reach * 2 };
            }
            /* Distance along the ray to the first wall. */
            var hit = Infinity;
            if (ux > 1e-9) hit = Math.min(hit, (maxX - cell.x) / ux);
            else if (ux < -1e-9) hit = Math.min(hit, (minX - cell.x) / ux);
            if (uy > 1e-9) hit = Math.min(hit, (maxY - cell.y) / uy);
            else if (uy < -1e-9) hit = Math.min(hit, (minY - cell.y) / uy);
            hit = Math.max(0, hit);
            if (hit < reach) {
                var ex = Math.max(minX, Math.min(maxX, cell.x + ux * reach)) - cell.x;
                var ey = Math.max(minY, Math.min(maxY, cell.y + uy * reach)) - cell.y;
                var el = Math.hypot(ex, ey);
                var radius = Number(cell.size) || 0;
                if (el > 1 && (hit < radius || (ex * ux + ey * uy) / el > 0.9986)) {
                    return { x: cell.x + ex, y: cell.y + ey };
                }
            }
            var len = hit - Math.min(hit * 0.5, 2);
            /* Pressed against the wall it aims into: no point to lock on. */
            if (!(len >= 1)) return null;
            return { x: cell.x + ux * len, y: cell.y + uy * len };
        },
        lineSplitStillValid() {
            return !!this.lineSplitTarget &&
                this.getLineSplitUnitNumber() === this.lineSplitUnit &&
                !!this.getLineSplitCell(this.lineSplitUnit);
        },
        /* Hotkey action (hk-lineSplit). */
        lineSplit() {
            if (this.lineSplitActive) {
                this.stopLineSplit();
                return;
            }
            /* Pause and Auto Play steer without the cursor: a lock would do nothing. */
            if (this.pause || window.autoPlay) return;
            var unitNumber = this.getLineSplitUnitNumber();
            var cell = this.getLineSplitCell(unitNumber);
            if (!cell) return;
            /* Still the real cursor here (or Scan Trick's far point: same direction). */
            var cursorX = this.cursorX;
            var cursorY = this.cursorY;
            if (!Number.isFinite(cursorX) || !Number.isFinite(cursorY)) return;
            /* No direction (cursor on the cell): hold the cursor where it is. */
            var target = this.getLineSplitAimPoint(cell, cursorX, cursorY) || { x: cursorX, y: cursorY };
            /** @type {LmLineSplitSettings} */
            var settings: LmLineSplitSettings = this.getLineSplitSettings();
            var app = this;
            var seq = this.lineSplitSeq = (this.lineSplitSeq + 1) >>> 0;
            this.lineSplitActive = true;
            this.lineSplitTarget = { x: Math.round(target.x), y: Math.round(target.y) };
            this.lineSplitUnit = unitNumber;
            this.getCursorPosition();
            this.updateLineSplitStatus();

            /* Imsolo and Agar2 have one opcode for a 2-, 3- and 4-split, which
             * the double, triple and 16 split hotkeys use there too. */
            var core = window.core;
            /** @type {string | null} */
            var atomic: string | null = null;
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                atomic = /** @type {Record<number, string>} */ (({ 2: 'doubleSplit', 3: 'tripleSplit', 4: 'quadSplit' }) as Record<number, string>)[settings.splits] || null;
            }
            var fired = 0, bound = lmActiveUnit(true), sent;
            var release = function () {
                if (app.lineSplitSeq === seq) app.stopLineSplit();
            };
            var step = function () {
                if (app.lineSplitSeq !== seq || !app.lineSplitActive) return;
                if (!app.lineSplitStillValid()) {
                    app.stopLineSplit();
                    return;
                }
                /* window.core sends the split to the unit chosen above; its
                 * sendSplit() sends the (locked) cursor first. Refused (another
                 * socket, connection or life of it since the lock): the lock ends. */
                if (core && atomic && typeof core[atomic] === 'function') {
                    sent = core[atomic](bound);
                    fired = settings.splits;
                } else {
                    sent = core && typeof core.split === 'function' ? core.split(bound) : true;
                    fired++;
                }
                if (sent === false) {
                    app.stopLineSplit();
                    return;
                }
                if (fired < settings.splits) {
                    setTimeout(step, settings.delay);
                } else {
                    setTimeout(release, settings.hold);
                }
            };
            step();
        },
        stopLineSplit() {
            if (!this.lineSplitActive) return;
            this.lineSplitActive = false;
            this.lineSplitTarget = null;
            /* Pending split and release timers see a new number and stop. */
            this.lineSplitSeq = (this.lineSplitSeq + 1) >>> 0;
            this.getCursorPosition();
            this.updateLineSplitStatus();
            /* Hand the aim back to the real cursor now, not at the next 40 ms tick. */
            this.sendPosition();
        },
        /* Line split status: a HUD line while the aim is locked, always (it had a switch of its own). */
        updateLineSplitStatus() {
            var text = '';
            if (this.lineSplitActive) {
                /* no x8 / x16: how many pieces come out depends on the cells already split */
                text = lmT('settings.hk-lineSplit');
            }
            if (text === this._lineSplitStatusText) return;
            this._lineSplitStatusText = text;
            var el = document.getElementById('line-split-status');
            if (!el) {
                if (!text) return;
                el = document.createElement('div');
                el.id = 'line-split-status';
                el.className = 'hud';
                el.style.cssText = 'position:fixed;left:50%;top:146px;transform:translateX(-50%);padding:2px 10px;font-size:13px;pointer-events:none;z-index:100;';
                document.body.appendChild(el);
            }
            el.textContent = text;
            el.style.display = text ? 'block' : 'none';
        },

        /** @param {{ wheelDelta: number, detail: number }} t a wheel event (DOMMouseScroll: no wheelDelta, so detail) */
        setZoom(t: { wheelDelta: number, detail: number }) {
            //t.preventDefault(), this.zoomValue *= Math.pow(defaultmapsettings.zoomSpeedValue2, t.wheelDelta / -120 || t.detail || 0), this.zoomValue > 4 / this.viewScale && (this.zoomValue = 4 / this.viewScale);
            this.zoomValue *= Math.pow(defaultmapsettings.zoomSpeedValue2 + 1, t.wheelDelta / -120 || t.detail || 0);
            if (this.zoomValue > 4 / this.viewScale) {
                this.zoomValue = 4 / this.viewScale;
            }
            if (this.zoomValue < 0.01) {
                this.zoomValue = 0.01;
            }
        },
        /** @param {number} t @param {number} e */
        setTargetPosition(t: number, e: number) {
            this.targetX = t - this.mapOffsetX;
            this.targetY = e - this.mapOffsetY;
            /* from the player you control (lmPlayerPoint), not playerX/Y: the camera, between the
             * players with "View on middle of the players" */
            var me = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(false, false, this._lmMePt || (this._lmMePt = { x: 0, y: 0, mass: 0 })) : null;
            var meX = me ? me.x : this.playerX, meY = me ? me.y : this.playerY;
            this.targetDistance = Math.round(Math.sqrt(Math.pow(meX - this.targetX, 2) + Math.pow(meY - this.targetY, 2)));
            window.targetDistance = this.targetDistance;
        },
        resetTargetPosition() {
            /* Keep targetX/Y in local space like setTargetPosition; sendPosition translates.
             * P1's own centre (lmPlayerPoint), not playerX/Y: that is the camera, which with "View
             * on middle of the players" sits between the players, and Pause drove P1 to it. */
            var p = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
            this.targetX = p ? p.x : this.playerX;
            this.targetY = p ? p.y : this.playerY;
        },
        setKeys() {
            var app = this;
            document.onkeydown = function (e) {
                var i = e.keyCode;
                if (!app.pressedKeys[i]) switch (i) {
                    case 13:
                        app.sendNick('');
                        break;
                    case 32:
                        app.sendSplit();
                        break;
                    case 81:
                        app.sendFreeSpectate();
                        break;
                    case 83:
                        app.sendSpectate();
                        break;
                    case 87:
                        app.sendEject();
                        break;
                }
            }, document.onkeyup = function (e) {
                app.pressedKeys[e.keyCode] = false;
            };
        },
        init() {
            if (this._lmCursorInitState === 'bound' || this._lmCursorInitState === 'starting') return;
            if (this._lmCursorInitState === 'failed') throw new Error('[LM INPUT] Cursor startup already failed; reload required');
            this._lmCursorInitState = 'starting';
            /** @type {ReturnType<typeof setInterval> | null} */
            var positionTimer: ReturnType<typeof setInterval> | null = null;
            try {
            var app = this;

            /*
             * ═══════════════════════════════════════════════════════════════
             * SCAN TRICK / CURSOR EVENT LISTENERS
             * ═══════════════════════════════════════════════════════════════
             *
             * Capture mouse raw client coordinates and LMB state globally so
             * angle calculations update cleanly regardless of active UI focus.
             */
            window.addEventListener(
                'mousemove',
                function (e) {
                    /* phones (LMmobile.js, touch-only): the browser's emulated mousemove after a
                     * tap turned the cell toward the tapped minimap, leaderboard or button; the
                     * joystick steers with its own (untrusted) mouseAt events; a real mouse still
                     * moves it (LMmobile.js lmIsEmulatedMouse) */
                    if (window.LM_IS_MOBILE && (typeof window.lmIsEmulatedMouse === 'function' ? window.lmIsEmulatedMouse(e) : e.isTrusted)) return;
                    app.clientX =
                        e.clientX;

                    app.clientY =
                        e.clientY;

                    app.getCursorPosition();
                    /* input delay and the start of input-to-send (profiler.js clientProfiler.net;
                     * off: this one check) */
                    if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.input(e);
                },
                true
            );

            window.addEventListener(
                'mousedown',
                function (e) {
                    if (
                        e.button ===
                        0
                    ) {
                        app.setScanTrickLMB(
                            true
                        );
                    }
                },
                true
            );

            window.addEventListener(
                'mouseup',
                function (e) {
                    if (
                        e.button ===
                        0
                    ) {
                        app.setScanTrickLMB(
                            false
                        );
                    }
                },
                true
            );

            window.addEventListener(
                'blur',
                function () {
                    app.releaseScanTrickInput();
                    app.stopLineSplit();
                },
                true
            );

            /* Ctrl+wheel and touchpad pinch (sent as Ctrl+wheel) over the game zoomed the whole
             * page (HUD and menus) besides the game zoom */
            try {
                window.addEventListener('wheel', function (e) {
                    if (e.ctrlKey && e.target && /** @type {Element} a wheel event's target */ ((e.target) as Element).id === 'canvas') e.preventDefault();
                }, { passive: false });
            } catch (e) { }
            /firefox/i.test(navigator.userAgent) ? document.addEventListener('DOMMouseScroll', function (e) {
                app.setZoom(e);
            }, false) : /** @type {HTMLElement & { onmousewheel: unknown }} the old wheel event (not in the DOM types) */ ((document.body) as HTMLElement & { onmousewheel: unknown }).onmousewheel = /** @param {WheelEvent} e */ function (e: WheelEvent) {
                app.setZoom(e);
            };
            positionTimer = setInterval(function () {
                /* role timing (profiler.js clientProfiler.net; off: this one check): this timer's
                 * delay and, P1 in control, its input-to-send (a cursor went out: sendPosition
                 * stamped _lmLastCursorAt) */
                var net = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null, at = net ? app._lmLastCursorAt : 0;
                if (net) net.tick(app, !window.multiboxPlayerEnabled);
                app.sendPosition(undefined, undefined, undefined, true);
                if (net && !window.multiboxPlayerEnabled) net.sent(app._lmLastCursorAt !== at);
            }, 40);
            window.master && window.master.clientVersion && this.setClientVersion(window.master.clientVersion, window.master.clientVersionString);
            this._lmCursorInitState = 'bound';
            } catch (e) {
                if (positionTimer !== null) clearInterval(positionTimer);
                this._lmCursorInitState = 'failed';
                throw e;
            }
        }
    });
    window._lmCore_world_cell_updates = true;
})();
