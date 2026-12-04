// @ts-check
/* agar-world-updates.js — agar.io / Expanding Land / MultiOgar world updates (layouts, _lmWorldWalk, updateCells).
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after cell-identity-scan.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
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
         * nothing: lmWalkWorldLayout (protocols/world-reader.js) in lay, by default the
         * agar.io / Expanding Land / MultiOgar layout or the protocol 6-10 one (_lmWuLegacy).
         * Returns the offset of the remove list, or -1 when the packet does not fit the layout;
         * onRec(r), when given, gets each whole record (r.id, r.flags, r.ext and the offsets
         * r.rgb, r.skin, r.name, r.acc, -1: absent). */
        /** @param {Uint8Array} view @param {number} offset @param {((r: LmWuRecord) => void) | null} [onRec]
         * @param {LmWuLayout} [lay] @returns {number} */
        _lmWorldWalk(view: Uint8Array, offset: number, onRec?: ((r: LmWuRecord) => void) | null, lay?: LmWuLayout): number {
            lay = lay || /** @type {LmWuLayout} */ ((this._lmWuLegacy() ? this._lmWuLay.legacy : this._lmWuLay.agar) as LmWuLayout);
            return lmWalkWorldLayout(view, offset, onRec, lay);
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
                cellUpdateCells._lmSrc = /** @type {ConnectionId} the main connection */ ((0) as ConnectionId);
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
    });
    window._lmCore_world_agar_updates = true;
})();
