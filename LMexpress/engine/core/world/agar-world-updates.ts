// @ts-check
/* agar-world-updates.js — agar.io / Expanding Land / MultiOgar world updates (layouts, _lmWorldWalk, updateCells).
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after cell-identity-scan.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        /* Protocol 6-10 records (private, imsolo, agar2: owner id, cell type + party code, no
         * extended flags byte) or agar.io / Expanding Land ones (extended flags, account id). */
        _lmWuLegacy() {
            /* delt.io: Delta's records are agar.io's (protocols/deltio.js), without the agar.io keys */
            return (!this.connectionIntegrity && this.serverType !== 'expandingland' && this.serverType !== 'garix' && this.serverType !== 'deltio') ||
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
            lay = lay || (this._lmWuLegacy() ? this._lmWuLay.legacy : this._lmWuLay.agar);
            return lmWalkWorldLayout(view, offset, onRec, lay);
        },
        /* All or nothing: the packet is walked whole first (_lmWorldWalk) and only then applied,
         * so a packet cut short or malformed in any section changes nothing (no eat, record or
         * removal, no own death, no freeze-detector stamp). It is counted and dropped: the
         * RangeError goes to the caller's incomplete-update count (_lmWuIncomplete, or handleMessage), which counts it once.
         * A fault while a whole packet is applied (#119) leaves it uncommitted and still throws, after
         * its deletions are applied (_lmWuFault). */
        /** @param {LmWuBuffer} view @param {number} offset */
        updateCells(view: LmWuBuffer, offset: number): boolean {
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            var rem = this._lmWorldWalk(view, offset);
            if (rem < 0) {
                throw new RangeError('World update: a section does not fit the packet');
            }
            /* a world packet: the multibox search index is built again (_lmMbGridFor) */
            if (typeof lmMbWorldPacket === 'function') lmMbWorldPacket();
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            this._lmWuStep = 0;
            /* Liquid physics: the new ejected cells of this update only (liquidFeeds) */
            /* and its eats, shown only when it commits (liquidEatStage) */
            /* and its accepted motion, published only when it commits (#126 A10, A25: liquidMotionOpen;
             * the receive time on the performance.now() clock of every source) */
            var lqMt = 0, lqRt = this._lmLqRt;
            if (lqRt) {
                try { lqMt = this.liquidMotionOpen(0, this._connectSeq || 0, performance.now(), null); } catch (eLqM) { lqMt = 0; }
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
                if (lqMt) {
                    if (this._lmLqRt === lqRt && lqRt.feed) lqRt.feed.length = 0;
                    if (typeof this.liquidEatsDrop === 'function') this.liquidEatsDrop();
                }
            }
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return false;
            try {
                return this._lmUpdateCellsRun(view, offset, lqMt);
            } catch (e) {
                /* a failed update shows none of its eats (#126 A24, A28 §7), feeds, nor its motion (A10) */
                this._lmLqDropTx(_txSock, _txSeq, _txWorld, lqRt, lqMt);
                /* nor its live trophy evidence (#140: challenges/core/live-game.js drops it, continuity breaks) */
                if (this._lmWuSame(_txSock, _txSeq, _txWorld) && window._lmLive && this === window.legendmod) window._lmLive.fault(this);
                /* its deletions are its own world's: none in a world started during its apply (#146
                 * LM-COMBO-WORLD-REENTRY: they removed that world's cells under the same ids) */
                if (this._lmWuSame(_txSock, _txSeq, _txWorld)) this._lmWuFault(view, offset, rem);
                throw e;
            } finally {
                /* #146 Tab 01: a commit listener may open another Liquid transaction in this same world.
                 * Only clean our runtime and token, including our accepted post-commit staging. */
                this._lmLqDropTx(_txSock, _txSeq, _txWorld, lqRt, lqMt);
            }
        },
        /* Drops this transaction's own Liquid staging (feed, eats, accepted motion) when the world and
         * runtime are still ours; the catch and the finally of updateCells both run it. */
        _lmLqDropTx(_txSock: LmConnection["socket"], _txSeq: number, _txWorld: LmConnection["indexedCells"], lqRt: any, lqMt: number) {
            if (this._lmWuSame(_txSock, _txSeq, _txWorld) && lqMt && lqRt && this._lmLqRt === lqRt &&
                (lqRt.mtk === lqMt || (!lqRt.mtk && (lqRt.mok === lqMt || typeof lqRt.mok !== 'number')))) {
                if (lqRt.feed) lqRt.feed.length = 0;
                if (typeof this.liquidEatsDrop === 'function') this.liquidEatsDrop();
                this.liquidMotionDrop(lqMt);
            }
        },
        /* #119: a step of a whole world update's apply threw (a record's look, skin or list callback,
         * a removal). The update is not committed (no freeze-detector stamp, merge timing or own death
         * check; the error goes on to handleMessage, so no valid packet either), but its deletions are
         * applied: a delta sends an eat or a removal once, so one lost kept that cell in the world for
         * good while the next updates went on. Each removed id still listed is removed, and each eat
         * victim when the fault came before the records (_lmWuStep: after them a record may have added
         * its id again; a removal that throws again does not stop the others); the records after the fault are not
         * read again (the next records of their cells update them). Expanding Land asks for its resync
         * (opcode 206: ClearAll and every cell added again, as the tab return does); the other servers
         * have none and keep their socket (reconnecting would end the player's life). */
        /* lay: the layout walked when not agar.io / protocol 6-10 (Sigmally: an eater 0 ends its eats;
         * its pellets are not pooled, as its own removals do not pool them) */
        /** @param {LmWuBuffer} view @param {number} offset @param {number} rem the remove list's offset @param {LmWuLayout} [lay] */
        _lmWuFault(view: LmWuBuffer, offset: number, rem: number, lay?: LmWuLayout) {
            var mem = this._lmCellIdentity || null, left = 0, n, i, pool = !lay;
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            if (!this._lmWuStep) for (n = view.readUInt16LE(offset), i = 0; i < n; i++) {
                if (lay && lay.eat0 && view.readUInt32LE(offset + 2 + 8 * i) === 0) break;
                left += this._lmWuFaultDrop(/** @type {CellId} */ ((view.readUInt32LE(offset + 2 + 8 * i + 4)) as CellId), true, mem, pool);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
            }
            for (n = view.readUInt16LE(rem), i = 0; i < n; i++) {
                var gone = view.readUInt32LE(rem + 2 + 4 * i);
                if (lay && lay.rem0 && gone === 0) break;
                left += this._lmWuFaultDrop(/** @type {CellId} */ ((gone) as CellId), false, mem, pool);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
            }
            if (this.removePlayerCell && this.playerCells && !this.playerCells.length && this.play) {
                this._lmFaultDeathGen = this._connectSeq || 0;
                this._lmFaultDeathLife = +(this._lmLife || 0);
                this._lmPendingFaultDeath = true;
            }
            /* the fault ring of the Full Map diagnostics (lmFmFaultSnapshot): source 0, this socket's
             * generation, the deletions that could not be applied */
            if (typeof lmFmFault === 'function') lmFmFault('delta-apply-fault', 0, this._connectSeq || 0, 0, left);
            /* at most one resync request and one warning every 5 s: a fault that comes back with each
             * packet asks the server once, not per packet (a replay has no server to ask) */
            /* the 5 s are per connection asked (#146 LM-B53 pass 14a): a fault of a replay or another server
             * just before, or of the Expanding Land connection before this one, does not hold back this
             * connection's first request */
            var now = Date.now();
            var el = _isExpandingLandClient(this) && !(typeof lmIsReplayConn === 'function' && lmIsReplayConn(this));
            var key = el ? (this._connectSeq || 0) : -1;
            if ((this._lmWuFaultAt || 0) > now - 5000 && this._lmWuFaultKey === key) return;
            if (el && (this._lmWuFaultTryAt || 0) > now - 1000 && this._lmWuFaultTryKey === key) return;
            var resyncRequested = false;
            if (el && typeof application.sendResyncRequest === 'function') {
                resyncRequested = application.sendResyncRequest() !== false;
                if (resyncRequested) {
                    this._lmWuFaultAt = now;
                    this._lmWuFaultKey = key;
                } else {
                    this._lmWuFaultTryAt = now;
                    this._lmWuFaultTryKey = key;
                }
            } else {
                this._lmWuFaultAt = now;
                this._lmWuFaultKey = key;
            }
            console.warn('[Protocol] A world update failed while it was applied: not committed, its eats and removals applied' +
                (left ? ' (' + left + ' could not be)' : '') + (el ? (resyncRequested ? ', resync requested' : ', resync send failed') : ''));
        },
        /* one deletion of _lmWuFault: the cell listed under id (also one whose removeCell threw before
         * it left the lookup) is removed; 1 when that throws */
        _lmOwnForgetId(id: CellId): boolean {
            var had = !!(this._playerCellIDSet && this._playerCellIDSet.delete(id));
            if (this.playerCellIDs) {
                var idx = this.playerCellIDs.indexOf(id);
                if (idx !== -1) {
                    quickSwapDelete(this.playerCellIDs, idx);
                    had = true;
                }
            }
            /* If the last pending own id is forgotten before its record ever arrived while no
             * live own cell remains, mark own-cell removal so _lmOwnDeathCheck / _lmWuFault
             * finalizes death instead of leaving play = true with 0 cells and 0 pending ids. */
            if (had && this.play && (!this.playerCells || !this.playerCells.length) && (!this.playerCellIDs || !this.playerCellIDs.length)) {
                this.removePlayerCell = true;
            }
            return had;
        },
        _lmConsumeFaultDeath(): boolean {
            var _carryDeath = !!(
                this._lmPendingFaultDeath &&
                this._lmFaultDeathGen === (this._connectSeq || 0) &&
                this._lmFaultDeathLife === +(this._lmLife || 0) &&
                (!this.playerCells || !this.playerCells.length) &&
                this.play
            );
            this._lmPendingFaultDeath = false;
            return _carryDeath;
        },
        /** @param {CellId} id @param {boolean} eaten @param {Map<number, LmCellIdentity> | null} mem @param {boolean} pool @returns {number} */
        _lmWuFaultDrop(id: CellId, eaten: boolean, mem: Map<number, LmCellIdentity> | null, pool: boolean): number {
            if (mem) mem.delete(id);
            var cell = this.indexedCells[id];
            if (!cell) {
                this._lmOwnForgetId!(id);
                return 0;
            }
            try {
                cell.removeCell(eaten);
                if (pool && cell.isFood && cell.spectator === false) lmPelletPut(lmMainFoodPool, cell);
                return 0;
            } catch (e) {
                return 1;
            }
        },
        /* #146 LM-COMBO-WORLD-REENTRY: still the connection (socket and generation) a world update was
         * received on: an event of its apply (an eat's LMEvents 'kill', a script's listener) may start
         * another connection, Practice or a replay synchronously, and the rest of the update is not the
         * new world's */
        _lmWuSame(sock: LmConnection['socket'], seq: number, world?: LmConnection['indexedCells']): boolean {
            /* #146 Tab 01 re-audit: a world reset replaces the index even on the same socket. */
            return this.socket === sock && (this._connectSeq || 0) === seq && (world === void 0 || this.indexedCells === world);
        },
        /* The apply of a world update updateCells walked whole, in phases: the own ids and team
         * colours of this packet (_lmWuOwnIds, _lmWuTeamColours), the eat records (_lmWuEats), the
         * cell records of the layout (_lmWuRecords), the remove list (_lmWuRemovals), then the commit
         * and its events (merge timing, own death check, auto play). Each phase reads its section at
         * the offset the one before it ended at; nothing is made per cell. */
        /** @param {LmWuBuffer} view @param {number} offset @param {number} [lqMt] */
        _lmUpdateCellsRun(view: LmWuBuffer, offset: number, lqMt?: number): boolean {
            /* (updateCells walked the whole packet first: every read below is inside it) */
            var _lqTok = lqMt !== undefined ? lqMt : (this._lmLqRt ? this._lmLqRt.mtk : 0);
            var _lqOwns = !!(_lqTok && this._lmLqRt && this._lmLqRt.mtk === _lqTok);
            var eatEventsLength = view.readUInt16LE(offset);
            /* the connection this update was received on (_lmWuSame) */
            var _lmTxSock = this.socket, _lmTxSeq = this._connectSeq || 0, _lmTxWorld = this.indexedCells;

            //window.updateCellsClock=true;
            this.megaFFAscore();
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;

            this.time = Date.now();

            this.removePlayerCell = this._lmConsumeFaultDeath();
            /* live daily trophies (#140, challenges/core/live-game.js): the main connection's update
             * opens its evidence transaction (one check while no day is tracked) */
            var _lmLv = window._lmLive && this === window.legendmod ? window._lmLive : null;
            if (_lmLv) _lmLv.begin(this);
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;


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
            _rememberExpandingLandPlayerVisual(this);

            /* own-cell bookkeeping: the own ids of this packet, then the team colours */
            this._lmWuOwnIds();
            this._lmWuTeamColours();
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;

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
            var _isExpandingLandEatFx = _isExpandingLandClient(this);

            /* Expanding Land sends a cell's colour, skin and name only when it adds the cell;
             * later records are plain updates. Our respawn wipe (onPlay / sendNick) clears cells
             * the server still counts as ours, so they came back from those updates with no
             * nick, skin or colour. Keep what each cell was added with until the server
             * removes it (also from dropped updates: _lmCellIdentityScan). Elsewhere only once the
             * multibox death switch (onPlayerDeath) has wiped the cells of an open socket. */
            var _lmIdMem = _isExpandingLandEatFx ? (this._lmCellIdentity || (this._lmCellIdentity = new Map())) : (this._lmCellIdentity || null);
            /* an own cell ate a virus (MergeTimerController: a pop, not a split) */
            var _lmMtPop = this._lmWuEats(view, offset, eatEventsLength, _lmIdMem, _isExpandingLandEatFx, _lqOwns);
            offset += eatEventsLength * 8; /* eater, victim: 4 bytes each */
            /* the update belongs to the world it came for (#146 LM-COMBO-WORLD-REENTRY): a listener of an
             * eat's events (LMEvents 'kill', a script) that synchronously started another connection,
             * Practice or a replay ends it here, uncommitted: its records, removals and commit went
             * into the new world (records stamped with the new generation, its cells removed) */
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;

            this._lmWuStep = 1; /* the eats are applied (_lmWuFault), still in their own world */
            /* the cell records, up to id 0, then the remove list */
            offset = this._lmWuRecords(view, offset, _lmIdMem, _lqTok);
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;
            this._lmWuRemovals(view, offset, _lmIdMem);
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;

            /* a packet that passed the walk in updateCells: a committed world update */
            this._lmLastWorldUpdate = Date.now(); /* freeze detector (drawRender.render) */
            /* Liquid physics: only the update that opened _lqTok commits/drops its motion, eats and feeds */
            if (_lqOwns && this._lmLqRt) {
                var _hasMok = typeof this._lmLqRt.mok === 'number';
                if (this._lmLqRt.mtk === _lqTok) { try { this.liquidMotionCommit(0, this._connectSeq || 0, null); } catch (eLqM) { if (_hasMok) this._lmLqRt.mok = 0; } }
                var _lqAccepted = !_hasMok || (this._lmLqRt.mok || 0) === _lqTok;
                if (this._lmLqRt.en) {
                    if (_lqAccepted) { try { this.liquidEatsCommit(); } catch (eLqE) { } }
                    else if (typeof this.liquidEatsDrop === 'function') { try { this.liquidEatsDrop(); } catch (eLqD) { } }
                }
                if (this._lmLqRt.feed && this._lmLqRt.feed.length) {
                    if (_lqAccepted) { try { this.liquidFeeds(this.playerCells); } catch (eLq) { } }
                    else this._lmLqRt.feed.length = 0;
                }
            }
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;
            if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.commit(this); } catch (e) { } } /* an accepted world update in the role timing (profiler-net.js) */
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;
            if (window._lmHooks && window._lmHooks.has('worldCommitted')) window._lmHooks.emit('worldCommitted', { conn: this, cells: this.playerCells, pop: _lmMtPop }); /* an accepted update: the merge timing follows it (mergetimer.js) */

            /* #146 RA-01-04: a commit listener may replace the session before the death check. */
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq, _lmTxWorld)) return false;
            if (_lmMtPop && window._lmMobileBrowserFeedback) window._lmMobileBrowserFeedback('virus');
            /* Normal own-death handling can intentionally replace the index on this socket.
             * Its committed evidence and readiness still belong to this connection. */
            this._lmOwnDeathCheck();
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq)) return false;
            /* the committed update's live trophy evidence, after its own death check: the eats and
             * losses of a final packet count once, before the life ends (#140) */
            if (_lmLv) _lmLv.commit(this);
            if (!this._lmWuSame(_lmTxSock, _lmTxSeq)) return false;

            //window.counterCell=0;
            if (
                window.autoPlay &&
                legendmod.play
            ) {
                calcTarget();
            }


            //if(defaultmapsettings.clickTargeting) clickTargeting.check();
            //if (window.historystate && legendmod.play) {historystate();}
            return this._lmWuSame(_lmTxSock, _lmTxSeq);
        },
        /* Own-cell bookkeeping at the start of a world update: the own ids of this packet. Pre-build
         * O(1) lookup structures once per packet instead of O(N) forEach/indexOf inside the per-cell
         * loop. */
        _lmWuOwnIds() {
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
        },
        /* The team colours of a world update (by teammate nick), before its records take them */
        _lmWuTeamColours() {
            if (!this._teamColorMap) {
                this._teamColorMap = new Map();
            }
            /* last packet's team colours (two maps in turn, nothing made per packet): a teammate
             * whose relay colour changed or came (again) has its live pieces recoloured once
             * (lmMbTeamRecolour); its new pieces only took the new colour, the old ones kept theirs */
            var _tcmWas = this._teamColorPrev || (this._teamColorPrev = new Map<string, string>());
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
        },
        /* The eat records of a world update (eatEventsLength pairs eater, victim from offset): each
         * victim we have is moved towards its eater and removed (_lmWuEat). Returns true when an own
         * cell of this packet ate a virus (MergeTimerController: a pop, not a split). */
        _lmWuEats(view: LmWuBuffer, offset: number, eatEventsLength: number, _lmIdMem: Map<number, LmCellIdentity> | null, _isExpandingLandEatFx: boolean, _lqOwns?: boolean): boolean {
            var _lmMtPop = false;
            var _stageEats = _lqOwns !== undefined ? _lqOwns : !!this._lmLqRt;
            /* live daily trophies (#140): each eat record, before the eat changes its victim */
            var _lmLv = window._lmLive && this === window.legendmod ? window._lmLive : null;
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            for (
                var length = 0;
                length < eatEventsLength && this._lmWuSame(_txSock, _txSeq, _txWorld);
                length++
            ) {
                var eaterRawID = view.readUInt32LE(offset);

                var victimRawID = view.readUInt32LE(offset + 4);

                offset += 8;
                if (_lmIdMem) _lmIdMem.delete(victimRawID);


                /** @type {LmCell | undefined} */
                var eaterID: LmCell | undefined = this.indexedCells[eaterRawID];

                /** @type {LmCell | undefined} */
                var victimID: LmCell | undefined = this.indexedCells[victimRawID];


                /*
                 * The victim may already have disappeared from our local
                 * visibility table. In that case there is nothing visual
                 * we can animate.
                 */
                if (!victimID) {
                    if ((this._playerCellIDSet?.has(victimRawID) || this.playerCellIDs?.includes(victimRawID)) &&
                        this._lmKiller && !this._lmKiller.server) this._lmKiller.finalEat = false;
                    if (_lmLv) _lmLv.eat(this, eaterRawID, eaterID, victimRawID, undefined);
                    if (this._lmOwnForgetId) this._lmOwnForgetId(/** @type {CellId} */ ((victimRawID) as CellId));
                    continue;
                }

                if (victimID.isVirus && eaterID && this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)) _lmMtPop = true;
                if (_lmLv) _lmLv.eat(this, eaterRawID, eaterID, victimRawID, victimID);
                this._lmWuEat(eaterRawID, eaterID, victimRawID, victimID, _isExpandingLandEatFx, _stageEats);
            }
            return _lmMtPop;
        },
        /* One eat record whose victim we have: the eat animation from the victim's current state,
         * the eat's events (_lmWuEatEvents), Expanding Land's death effects (_lmWuEatFx), then the
         * victim's removal */
        _lmWuEat(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, _isExpandingLandEatFx: boolean, _stageEats?: boolean) {
            /*
             * Capture the CURRENT interpolated/rendered victim state
             * BEFORE changing any target values.
             *
             * This is especially important for the 600 ms player
             * absorption animation. Starting from stale startX/startY
             * would make the dying cell visibly jump backwards first.
             */
            var _victimStartX = victimID.x;

            var _victimStartY = victimID.y;

            var _victimStartSize = victimID.size;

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
                (this._playerCellIDSet && this._playerCellIDSet.has(victimRawID));


            /*
             * Start the eat animation from this packet's timestamp.
             *
             * Do not depend on an old updateTime left behind by the
             * victim's previous movement update.
             */
            victimID.time = this.time;

            victimID.updateTime = this.time;

            /*
             * moveCell() interpolates start -> target from updateTime, so the
             * start must be the current rendered state; otherwise the victim
             * snaps back to the previous packet's position first.
             */
            victimID.startX = _victimStartX;

            victimID.startY = _victimStartY;

            victimID.startSize = _victimStartSize;


            /*
             * Normal eat destination.
             *
             * When the eater is unavailable, keep the victim at its
             * current position instead of throwing away the death FX.
             */
            if (eaterID) {
                victimID.targetX = eaterID.x;

                victimID.targetY = eaterID.y;

                victimID.targetSize = victimID.size;
            } else {
                victimID.targetX = victimID.x;

                victimID.targetY = victimID.y;

                victimID.targetSize = victimID.size;
            }

            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            this._lmWuEatEvents(eaterRawID, eaterID, victimRawID, victimID, _victimWasPlayer, _victimStartSize);
            /* a listener of the events started another world (#146 LM-COMBO-WORLD-REENTRY): the victim's
             * removal and effects are not put into it (its removed-cell lists, its pellet pool) */
            if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
            /* Liquid physics: the eater's membrane takes the eat (only while it runs) when the update
             * commits (liquidEatStage); a look only, so it never throws into the packet (#119 would
             * take the packet as failed) */
            if ((_stageEats !== false) && this._lmLqRt && eaterID) { try { this.liquidEatStage(eaterID, victimID, _victimStartX, _victimStartY, _victimStartSize, !!_victimWasPlayer); } catch (eLq) { } }
            /*
             * ========================================================
             * EXPANDING LAND CINEMATIC EAT EFFECTS
             * ========================================================
             */
            if (_isExpandingLandEatFx) {
                this._lmWuEatFx(eaterRawID, eaterID, victimRawID, victimID, _victimWasPlayer, _victimStartX, _victimStartY, _victimStartSize);
            }


            /*
             * removeCell() will remove it from authoritative active
             * collections, but _deathSlowMo victims are retained in
             * removedCells by the patch below.
             */
            victimID.removeCell(true);
            /* a pellet of this connection: kept for its next pellets (nothing reads the victim after this) */
            if (victimID.isFood && victimID.spectator === false) lmPelletPut(lmMainFoodPool, victimID);
        },
        /* The events of one eat (eaterID / victimID: the cells we have, or undefined; victimRawID's
         * cell was ours by _victimWasPlayer; _victimStartSize: its size before the eat): who ate my
         * cell, LMEvents 'kill' and 'merge', the virus sound, the death recap and the Replay Studio
         * bookmarks */
        _lmWuEatEvents(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, _victimWasPlayer: boolean | undefined, _victimStartSize: number) {
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            /* optional: remember who ate my cell (Game Over card "Eaten by") */
            /* not when the eater is one of mine: own cell (ownership set of this packet) or my
             * multibox unit (its copy is stored under lmUnitCellId(id, unit number) with isPlayerCellMulti) */
            /* (a server report from this death, lmKiller, is kept: the last remove packet can come after it) */
            // A later own loss invalidates any earlier local final-eat candidate,
            // even if this packet's eater is missing or is one of our own units.
            if (_victimWasPlayer && this._lmKiller && !this._lmKiller.server) this._lmKiller.finalEat = false;
            if (_victimWasPlayer && eaterID && !eaterID.removed && !eaterID.isFood && !eaterID.isEjected &&
                !eaterID.isPlayerCell && !eaterID.isPlayerCellMulti && this.playerCells.indexOf(eaterID) === -1 &&
                !(this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)) &&
                !(typeof lmMbOwnUnitCell === 'function' && lmMbOwnUnitCell(eaterID, eaterRawID)) &&
                !(window.spects || []).some(function (s) { var c = s && s.player && legendmod.indexedCells[lmUnitCellId(eaterRawID, s.number)]; return !!(c && c.isPlayerCellMulti); }) &&
                !(this._lmKiller && this._lmKiller.server && Date.now() - this._lmKiller.at < 3000)) {
                // A protocol eat of the last known own piece is stronger evidence than a
                // recap grouping by nick. Pending own ids mean it is not yet a confirmed end.
                var finalEat = this.play && this.playerCells.length === 1 && this.playerCells[0] === victimID &&
                    (!this.playerCellIDs || this.playerCellIDs.every(id => id === victimRawID)) &&
                    (!this._playerCellIDSet || this._playerCellIDSet.size === 0 ||
                        (this._playerCellIDSet.size === 1 && this._playerCellIDSet.has(victimRawID)));
                this._lmKiller = { nick: String(eaterID.targetNick ?? eaterID.nick ?? ''), mass: ~~(eaterID.size * eaterID.size / 100), virus: !!eaterID.isVirus, at: Date.now(),
                    cellId: eaterID.isVirus ? undefined : eaterRawID, seq: _txSeq, life: this._lmLife || 0, finalEat: !!finalEat, coordRev: this._lmCoordRev || 0,
                    x: eaterID.x, y: eaterID.y, canonId: eaterID._lmCanonId, accId: eaterID.accID || eaterID._garixAccountID || undefined,
                    cellRef: eaterID.isVirus ? undefined : eaterID };
            }
            /* Game Over may arrive before the eat packet. Enrich only the server's exact
             * eating cell, never a different eater with the same nickname. */
            var reportedKiller = this._lmKiller;
            if (_victimWasPlayer && eaterID && reportedKiller && reportedKiller.server && !reportedKiller.cellRef &&
                Date.now() >= reportedKiller.at && Date.now() - reportedKiller.at < 3000 &&
                this.playerCells.length === 1 && this.playerCells[0] === victimID &&
                (!this.playerCellIDs || this.playerCellIDs.every(id => id === victimRawID)) &&
                (!this._playerCellIDSet || this._playerCellIDSet.size === 0 ||
                    (this._playerCellIDSet.size === 1 && this._playerCellIDSet.has(victimRawID))) &&
                reportedKiller.cellId === eaterRawID && reportedKiller.seq === _txSeq &&
                (reportedKiller.life === undefined || reportedKiller.life === (this._lmLife || 0)) &&
                reportedKiller.nick === (eaterID.targetNick ?? eaterID.nick ?? '') &&
                !eaterID.removed && !(typeof lmMbOwnUnitCell === 'function' && lmMbOwnUnitCell(eaterID, eaterRawID)) &&
                !eaterID.isPlayerCell && !eaterID.isPlayerCellMulti && !eaterID.isVirus && !eaterID.isFood && !eaterID.isEjected) {
                reportedKiller.x = eaterID.x; reportedKiller.y = eaterID.y;
                reportedKiller.coordRev = this._lmCoordRev || 0;
                reportedKiller.canonId = eaterID._lmCanonId;
                reportedKiller.accId = eaterID.accID || eaterID._garixAccountID || undefined;
                reportedKiller.cellRef = eaterID;
            }
            /* my multibox unit ate my cell: a server lmKiller report right after would name that unit */
            if (_victimWasPlayer && eaterID && !eaterID.isPlayerCell && (eaterID.isPlayerCellMulti ||
                (window.spects || []).some(function (s) { var c = s && s.player && legendmod.indexedCells[lmUnitCellId(eaterRawID, s.number)]; return !!(c && c.isPlayerCellMulti); }))) {
                this._lmKillerMultiAt = Date.now();
            }
            /* free spectate following the victim's player: when it was his last cell in view the
             * follow passes to the eater (follow-target _lmSpecCellEaten; only while following) */
            if (this._lmSpecCell && eaterID && !_victimWasPlayer && typeof this._lmSpecCellEaten === 'function') {
                this._lmSpecCellEaten(eaterRawID, eaterID, victimID);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
            }
            /* LMEvents 'kill': one of my cells ate a cell of another player (not food, ejected
             * mass, viruses or my multibox units' cells: on this connection the victim is the
             * main copy of a unit cell, lmMbOwnUnitCell); only built while someone listens */
            if (eaterID && !_victimWasPlayer && window.LMEvents._has('kill') &&
                (eaterID.isPlayerCell || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID))) &&
                !victimID.isFood && !victimID.isEjected && !victimID.isVirus && !lmMbOwnUnitCell(victimID, victimRawID)) {
                window.LMEvents.emit('kill', { time: Date.now(), nick: String(victimID.targetNick || '').slice(0, 60), mass: ~~(victimID.size * victimID.size / 100) });
                /* A kill listener can connect or seek before quest, audio and recording effects. */
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
            }
            /* LMEvents 'merge': one of my cells ate another of mine (counted only while a script
             * listens or splitMergeSound is enabled; reported by calculatePlayerMassAndPosition) */
            if (_victimWasPlayer && eaterID && (window.LMEvents._has('merge') || defaultmapsettings.splitMergeSound) && (eaterID.isPlayerCell ||
                this.playerCells.indexOf(eaterID) !== -1 || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID)))) {
                this._lmEvMergeN = (this._lmEvMergeN || 0) + 1;
            }
            /* Virus sound (Settings > Sounds): also when an own cell pops a virus or eats one at 16 pieces
             * (all servers), with the same sound as a virus shot */
            if (eaterID && victimID.isVirus && (eaterID.isPlayerCell || eaterID.isPlayerCellMulti)) {
                this._lmSndVirusPopAt = Date.now();
                if (window.application && defaultmapsettings.virusSound && Date.now() - (this._lmVirSndAt || 0) > 300) {
                    var _vObsAt = Date.now();
                    var _vEpoch = application._lmAudioState ? application._lmAudioState().epoch : undefined;
                    this._lmVirSndAt = _vObsAt;
                    application.playSound(application.virusSoundurl, victimID.x, victimID.y, { family: 'virusPop', priority: 85, cooldownMs: 300, dedupKey: 'vir:' + victimRawID, obsAt: _vObsAt, epoch: _vEpoch });
                }
            }
            /* Confirmed eat / elimination audio feedback (strictly off confirmed eat observations). */
            if (defaultmapsettings.eatKillSound && eaterID && !_victimWasPlayer &&
                (eaterID.isPlayerCell || (this._playerCellIDSet && this._playerCellIDSet.has(eaterRawID))) &&
                !victimID.isFood && !victimID.isEjected && !victimID.isVirus && !lmMbOwnUnitCell(victimID, victimRawID) &&
                window.application && typeof application._lmPlayAudioCue === 'function') {
                var _kObsAt = Date.now();
                var _kEpoch = application._lmAudioState ? application._lmAudioState().epoch : undefined;
                application._lmPlayAudioCue('kill', victimID.x, victimID.y, { channel: 'gameplay', family: 'eat', priority: 80, cooldownMs: 120, dedupKey: 'kill:' + victimRawID, obsAt: _kObsAt, epoch: _kEpoch });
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
        },
        /* Expanding Land's cinematic effects of one eat: the death particles, the eater pulse and,
         * for my last cell, the 600 ms absorption, screen shake and death cinematic
         * (_victimStartX / Y / Size: the victim before the eat) */
        _lmWuEatFx(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, _victimWasPlayer: boolean | undefined, _victimStartX: number, _victimStartY: number, _victimStartSize: number) {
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


            /* a virus popped by a cell: the eater's blow-up droplets (Legend 3D only, #252) */
            if (victimID.isVirus && eaterID && !eaterID.isVirus) _spawnVirusPopBurst(eaterID.x, eaterID.y, eaterID.size, eaterID.color || '', eaterRawID);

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
                eaterID._eatPulseTime = Date.now();
            }
            /* #252 3D: one of my cells took another of mine in: the sphere swells and wobbles to rest (more for the bigger piece taken in) */
            if (eaterID && _victimWasPlayer && eaterID.isPlayerCell && !victimID.isVirus && eaterID.size > 0) {
                _lm3dAnimStart(eaterID, 3, 0.03 + 0.05 * Math.min(1, _victimStartSize * _victimStartSize / (eaterID.size * eaterID.size)), victimID.x - eaterID.x, victimID.y - eaterID.y);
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

                victimID._deathSlowMo = true;

                /*
                 * Start from the CURRENT rendered state.
                 */
                victimID.startX = _victimStartX;

                victimID.startY = _victimStartY;

                victimID.startSize = _victimStartSize;


                /*
                 * Eat-pair packets give us the real eater, so use it.
                 */
                victimID.targetX = eaterID ? eaterID.x : _victimStartX;

                victimID.targetY = eaterID ? eaterID.y : _victimStartY;

                /*
                 * Complete absorption.
                 */
                victimID.targetSize = 0;


                /*
                 * Restart the 600 ms interpolation exactly at the
                 * current update packet time.
                 */
                victimID.time = this.time;

                victimID.updateTime = this.time;

                victimID.alpha = 0;


                /*
                 * Screen shake begins NOW (not for a death Replay Studio handles
                 * again to rebuild: lmReplayChatCut).
                 */
                if (!window._lmReplayQuiet) _screenShakeStart = Date.now();


                /*
                 * Launch overlay top-layer snapshot cinematic so death FX is
                 * visible regardless of WebGL/Canvas rendering mode or server cell removals.
                 */
                _startExpandingLandDeathVisual(this, 'eat-pair');


                /*
                 * From this moment until the cinematic completes,
                 * NO other death path is allowed to open stats,
                 * overlays or helloContainer.
                 */
                lmElDeathUiLock.acquire(Date.now(), false);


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
        },
        /* The cell records of a world update from offset, up to id 0, in the agar.io / Expanding Land
         * / MultiOgar layout or the protocol 6-10 one (_lmWuLegacy); returns the offset after the
         * id 0. A record is read whole first (one record object, LM._lmWuCur, filled again for
         * each record: nothing is made per cell), then given its identity and kind
         * (_lmWuRecIdentity), its player's look (_lmWuRecLook) and its cell (_lmWuRecCell,
         * _lmWuRecApply). */
        _lmWuRecords(view: LmWuBuffer, offset: number, _lmIdMem: Map<number, LmCellIdentity> | null, _lqTok?: number): number {
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            /* (a record's skin and name: _lmWuText, _lmWuUtf8; no closure over the walk's offset,
             * which kept it in a context slot for every record of the packet) */
            var _lmText: string;
            var rec = this._lmWuCur || (this._lmWuCur = {
                x: 0, y: 0, rawX: 0, rawY: 0, size: 0, flags: 0, ext: 0, legacy: false, ownerID: 0, cellType: -1,
                color: null, serverColor: null, rawServerColor: null, skin: null, name: '', namePresent: false,
                accountID: undefined, accountPresent: false, isFood: 0, isVirus: 0, isEjected: false, isFriend: 0,
                look: null, cell: undefined, isNew: false
            });
            var _lmLegacy = this._lmWuLegacy();
            /* Liquid physics: the open update's accepted motion (updateCells: liquidMotionOpen; 0 none) */
            var _lmLqMt = _lqTok !== undefined ? _lqTok : (this._lmLqRt ? this._lmLqRt.mtk : 0);
            /* live daily trophies (#143): each applied record, only while a tracked day's unfinished
             * objectives need cell deltas (one check per update otherwise) */
            var _lmLvD = window._lmLive && this === window.legendmod && window._lmLive.deltas() ? window._lmLive : null;
            /* Rotate Map's axes (LM.vector[LM.vnr]), read at the packet's first record and kept for
             * the others: no record changes them (setvnr runs outside a packet), and each record
             * read them four times through LM's properties */
            var _lmAxes: number[] | null = null;
            while (this._lmWuSame(_txSock, _txSeq, _txWorld)) {
                //extendedFlags = false;
                var id = /** @type {CellId} the main connection: the id as sent */ ((view.readUInt32LE(offset)) as CellId);
                if (offset += 4, 0 === id) break;
                var x = view.readInt32LE(offset);
                rec.rawX = x; /* before Rotate Map (see cellUpdateCells._lmRawX) */
                if (_lmAxes === null) _lmAxes = window.legendmod.vector[window.legendmod.vnr];
                if (_lmAxes[0]) x = this.translateX(x); //Sonia3
                offset += 4;
                var y = view.readInt32LE(offset);
                rec.rawY = y;
                if (_lmAxes[1]) y = this.translateY(y); //Sonia3
                offset += 4;
                var size = view.readUInt16LE(offset);
                offset += 2;
                var flags = view.readUInt8(offset++),
                    extendedFlags = 0;
                var imsoloCellType = -1;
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
                /** @type {number | undefined} */
                var accountID: number | undefined = undefined;
                if (2 & flags) { //offset
                    var r = view.readUInt8(offset++);
                    var g = view.readUInt8(offset++);
                    var b = view.readUInt8(offset++);
                    color = this.rgb2Hex(~~(0.9 * r), ~~(0.9 * g), ~~(0.9 * b));
                    serverColor = this.rgb2Hex(r, g, b);
                }

                if (4 & flags) {
                    _lmText = this._lmWuText(view, offset);
                    offset += _lmText.length + 1;
                    skin = this._lmWuUtf8(_lmText);
                    /* Raga.pw's skin ids as their addresses (runtime-globals.js lmRagaSkinUrl) */
                    if (skin && this.serverType === 'raga') skin = lmRagaSkinUrl(skin);
                }
                if (8 & flags) {
                    _lmText = this._lmWuText(view, offset);
                    offset += _lmText.length + 1;
                    name = this._lmWuUtf8(_lmText) || '';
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
                    // Protocol 6-10: extended = uint16 cellType + string partyCode (UTF-8, null-terminated; not used, skipped)
                    imsoloCellType = view.readUInt16LE(offset);
                    offset += 2;
                    var _pcEnd = false;
                    while (offset < view.byteLength) {
                        var _ch = view.readUInt8(offset++);
                        if (_ch === 0) { _pcEnd = true; break; }
                    }
                    /* no terminator: the packet ends inside this record */
                    if (!_pcEnd) throw new RangeError('World update: party code cut short');
                }
                var accountPresent = !!(extendedFlags & 4);
                if (accountPresent) {
                    accountID = view.readUInt32LE(offset);
                    offset += 4;
                }
                rec.x = x; rec.y = y; rec.size = size; rec.flags = flags; rec.ext = extendedFlags; rec.legacy = isLegacyMultiOgar;
                rec.ownerID = imsoloOwnerID; rec.cellType = imsoloCellType;
                rec.color = color; rec.serverColor = serverColor; rec.rawServerColor = null; rec.skin = skin;
                rec.name = name; rec.namePresent = namePresent; rec.accountID = accountID; rec.accountPresent = accountPresent;
                rec.look = null; rec.cell = undefined; rec.isNew = false;
                this._lmWuRecIdentity(rec, id, _lmIdMem);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) break;
                this._lmWuRecLook(rec, id);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) break;
                var _lmRc = this._lmWuRecCell(rec, id);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) break;
                this._lmWuRecApply(rec, id, _lmRc);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) break;
                if (_lmLvD) _lmLvD.rec(this, id, _lmRc, rec.isNew);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) break;
                /* Liquid physics: a new ejected cell or virus, for the feed and virus shot reactions at
                 * the commit (liquidFeeds) */
                if (_lmLqMt && rec.isNew && (rec.isEjected || rec.isVirus) && this._lmLqRt) this.liquidFeedSeen(_lmRc);
                /* and the accepted position of a cell holding a slot, published only when the update
                 * commits (liquidMotionStage; a look only, never thrown into the packet) */
                if (_lmLqMt && _lmRc._lmLq && !rec.isFood) { try { this.liquidMotionStage(_lmLqMt, _lmRc._lmLq, _lmRc, rec.x, rec.y); } catch (eLqM) { } }
            }
            /* (no cell kept past the packet) */
            rec.look = null; rec.cell = undefined;
            return offset;
        },
        /* a record's 0-ended text at at, a character a byte (it takes its length + 1 bytes) */
        /** @param {LmWuBuffer} view @param {number} at @returns {string} */
        _lmWuText(view: LmWuBuffer, at: number): string {
            for (var text = ''; ;) {
                var string = view.readUInt8(at++);
                if (0 === string) break;
                text += String.fromCharCode(string);
            }
            return text;
        },
        /* that text read as UTF-8; the text as it is when it is not UTF-8. ASCII text is its own
         * reading (escape and decodeURIComponent give it back unchanged): it is returned as it is,
         * without their two strings for every record with a name or skin */
        /** @param {string} text @returns {string} */
        _lmWuUtf8(text: string): string {
            for (var i = 0; i < text.length && text.charCodeAt(i) < 128; i++);
            if (i === text.length) return text;
            try {
                return decodeURIComponent(escape(text));
            } catch (e) {
                return text;
            }
        },
        /* A record's identity and kind: what _lmIdMem kept for a cell we no longer have, the
         * vanilla skins, the protocol 6-10 owner's name and the food, virus, ejected and friend
         * flags */
        _lmWuRecIdentity(rec: LmWuCellRec, id: CellId, _lmIdMem: Map<number, LmCellIdentity> | null) {
            var flags = rec.flags, extendedFlags = rec.ext, isLegacyMultiOgar = rec.legacy;
            var color = rec.color, serverColor = rec.serverColor, skin = rec.skin, name = rec.name, namePresent = rec.namePresent;
            var accountID = rec.accountID, accountPresent = rec.accountPresent, imsoloOwnerID = rec.ownerID, imsoloCellType = rec.cellType;
            /* (_lmIdMem) keep the colour, skin, name and account id of each non-food cell; a
             * cell we no longer have gets them back when the server only sends an update for
             * it (the account id finds its Facebook friend again: fbID) */
            if (_lmIdMem && !(extendedFlags & 1)) {
                /* (the one writer of an entry, cell-index.js lmCellIdentityNote, #253 WE-16) */
                var _lmId = color || skin !== null || namePresent || accountPresent ?
                    lmCellIdentityNote(_lmIdMem, id, color, serverColor, skin, name, namePresent, accountID, accountPresent) : _lmIdMem.get(id);
                if (_lmId && !this.indexedCells[id]) {
                    if (!color) { color = _lmId.color; serverColor = _lmId.srv; }
                    if (skin === null) skin = _lmId.skin;
                    if (!namePresent && _lmId.named) { name = _lmId.name; namePresent = true; }
                    if (!accountPresent && _lmId.accKnown) { accountID = _lmId.acc; accountPresent = true; }
                }
            }
            /* #276 SKIN-R13: a skin-only record of a cell we have is that player's skin too: the name skin
             * observations (nickSkinSeen) take it under the cell's server name and colour; an explicit empty
             * skin retires the observation its previous skin id gave (_lmSeenRetire) */
            var vsName = name, vsNamed = namePresent, vsColor = color;
            var exCell = skin !== null && !(extendedFlags & 1) ? this.indexedCells[id] : undefined;
            if (exCell && !vsNamed) {
                var exName = exCell._lmSrvName !== undefined ? exCell._lmSrvName : (exCell.name || exCell.targetNick || '');
                if (exName) {
                    vsName = exName; vsNamed = true;
                    if (!vsColor) vsColor = exCell._lmRawColor !== undefined ? exCell._lmRawColor : (exCell.color || null);
                }
            }
            if (skin || vsNamed) {
                if (legendmod && legendmod.gameMode && legendmod.gameMode != ":teams") {
                    if (skin === '' && exCell && vsName) {
                        var exSkin = exCell._lmProfileSkin ? exCell._lmSrvSkin : exCell.skin;
                        if (exSkin) this._lmSeenRetire(vsName, vsColor, exSkin);
                    }
                    this.vanillaskins(vsName, skin, vsColor);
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
                if (rec.size <= 30 && name === '') isFood = 1; //only nameless small cells are food; pop pieces have names
            }
            rec.color = color; rec.serverColor = serverColor; rec.skin = skin; rec.name = name; rec.namePresent = namePresent;
            rec.accountID = accountID; rec.accountPresent = accountPresent;
            rec.isVirus = isVirus; rec.isEjected = isEjected; rec.isFood = isFood; rec.isFriend = isFriend;
        },
        /* A record's colour: the cell we have of it (rec.cell), its player's look (rec.look) and the
         * colour it is shown with (rec.color, rec.serverColor, rec.rawServerColor) */
        _lmWuRecLook(rec: LmWuCellRec, id: CellId) {
            var x = rec.x, y = rec.y, size = rec.size, name = rec.name, color = rec.color, serverColor = rec.serverColor;
            var isVirus = rec.isVirus, isFood = rec.isFood, isEjected = rec.isEjected;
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
            var _lmLook = null, _lmTmColor = undefined;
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
            rec.cell = cellUpdateCells; rec.look = _lmLook;
            rec.color = color; rec.serverColor = serverColor; rec.rawServerColor = rawServerColor;
        },
        /* A record's cell: the one we have (its colour from the record) or a new one in the cell
         * lists, an own one adopted (_lmOwnCellAdopt); rec.isNew for a new one */
        _lmWuRecCell(rec: LmWuCellRec, id: CellId): LmCell {
            var x = rec.x, y = rec.y, size = rec.size, color = rec.color, rawServerColor = rec.rawServerColor, _lmLook = rec.look;
            var isFood = rec.isFood, isVirus = rec.isVirus, isEjected = rec.isEjected, isLegacyMultiOgar = rec.legacy, imsoloOwnerID = rec.ownerID;
            var cellUpdateCells = rec.cell;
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
                return cellUpdateCells;
            }
            rec.isNew = true;
            /* a pellet: one this connection removed before, made new (lmPelletPut); its other cells are new */
            cellUpdateCells = isFood ? lmPelletTake(lmMainFoodPool, id, x, y, size, color, isFood, isVirus, defaultmapsettings.shortMass, defaultmapsettings.virMassShots) :
                new (ogarbasicassembly as LmCellConstructor)(id, x, y, size, /** @type {string} null: a record without colour, as always */ ((color) as string), isFood, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
            if (imsoloOwnerID > 0) cellUpdateCells.imsoloOwnerID = imsoloOwnerID;
            cellUpdateCells.time = this.time;
            cellUpdateCells.spectator = false;
            try {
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
                        if (this._lmOwnForgetId) this._lmOwnForgetId(id);
                    }

                    /*
                     * Player ownership must come exclusively from authoritative protocol IDs.
                     * Never infer ownership from colour, nickname, position, size or skin.
                     */
                    if (!isEjected && isOwnPlayerCell) this._lmOwnCellAdopt(cellUpdateCells, color, rawServerColor);
                    /* #252 3D: a new cell scales in; a new piece of mine while I have others is a split piece */
                    if (!isVirus && !isEjected) _lm3dAnimStart(cellUpdateCells, isOwnPlayerCell && this.playerCells.length > 1 ? 2 : 1, 0);
                    /* floor dust where an own split piece launches and ejected mass leaves (3D only; _spawnFloorDust) */
                    if (isEjected || (!isVirus && isOwnPlayerCell && this.playerCells.length > 1)) _spawnFloorDust(x, y, size, id as number);
                } else if (isFood) {
                    indexedPush(this.food, cellUpdateCells, '_foodIdx');
                }
                this.indexedCells[id] = cellUpdateCells;
            } catch (pubErr) {
                /* (the shared rollback of a publication, cell-index.js) */
                lmCellUnpublish(this, cellUpdateCells, id, this.food, '_foodIdx', this.playerCells);
                throw pubErr;
            }
            return cellUpdateCells;
        },
        /* A record applied to its cell: its name, colours, position (start and target), flags,
         * skin and account */
        _lmWuRecApply(rec: LmWuCellRec, id: CellId, cellUpdateCells: LmCell) {
            var name = rec.name, namePresent = rec.namePresent, skin = rec.skin, x = rec.x, y = rec.y, size = rec.size;
            var isFood = rec.isFood, isVirus = rec.isVirus, isEjected = rec.isEjected, isFriend = rec.isFriend, extendedFlags = rec.ext;
            var serverColor = rec.serverColor, rawServerColor = rec.rawServerColor, _lmLook = rec.look;
            var accountID = rec.accountID, accountPresent = rec.accountPresent;
            /* a copy of a cell another connection also sees is hidden by the twin search
             * (lmMultiboxPositionTwin) at the next frame, not here */
            cellUpdateCells.invisible = false;
            /* a new piece: made in its player's look, which it joins (a change of the look
             * reaches it, lmMbApplyLook) */
            if (_lmLook && rec.isNew) lmMbApplyLook(cellUpdateCells, _lmLook);
            /* the server's name, before the own cells' nick (copies on other connections are
             * compared by it, lmMultiboxPositionTwin) */
            if (namePresent) cellUpdateCells._lmSrvName = name;
            if (cellUpdateCells.isPlayerCell) {
                name = this.playerNick;
                if (typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : !!(this.ws && this.ws.includes("replay"))) {
                    var _recKey = typeof legendmod !== 'undefined' && legendmod ? String(legendmod.playingReplayServer || '') : '';
                    var _recSpecs = (window.RecordedArenasSpecifications || {})[_recKey];
                    if (_recSpecs && _recSpecs[3] != null) name = String(_recSpecs[3]);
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
            /* the observation as the main connection sent it (spect.js does the same for
             * its connections): source 0, socket generation, raw id and raw position,
             * never Rotate Map'd; world = raw - LM._lmBorderCX/CY */
            cellUpdateCells._lmSrc = /** @type {ConnectionId} the main connection */ ((0) as ConnectionId);
            cellUpdateCells._lmGen = this._connectSeq || 0;
            cellUpdateCells._lmRawId = id;
            cellUpdateCells._lmRawX = rec.rawX;
            cellUpdateCells._lmRawY = rec.rawY;
            /* the speed, the motion to the new position, the packet time and the kind (the step spect.js
             * shares, cell-index.js lmCellObserve) */
            lmCellObserve(cellUpdateCells, x, y, size, this.time || Date.now(), isFood, isVirus, isEjected);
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
            /* (accountID: read with the record above, or kept by _lmIdMem; the step spect.js shares,
             * cell-index.js lmCellAccount) */
            if (accountPresent) lmCellAccount(cellUpdateCells, accountID, LM.fbOnline);
            if (extendedFlags & 2) {
                cellUpdateCells.isFriend = isFriend;
                //console.log('FB friend cell in view', isFriend)
            }
        },
        /* The remove list of a world update (a count, then the ids, from offset): each cell we
         * have is removed; Expanding Land's death effects for my last cell when no eat record gave
         * them (_lmWuRemoveFx) */
        _lmWuRemovals(view: LmWuBuffer, offset: number, _lmIdMem: Map<number, LmCellIdentity> | null) {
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
            var _txSock = this.socket, _txSeq = this._connectSeq || 0, _txWorld = this.indexedCells;
            var eatEventsLength = view.readUInt16LE(offset);

            offset += 2;
            /* live daily trophies (#143): each removed cell, only while cell deltas are needed */
            var _lmLvD = window._lmLive && this === window.legendmod && window._lmLive.deltas() ? window._lmLive : null;


            for (
                var length = 0;
                length < eatEventsLength && this._lmWuSame(_txSock, _txSeq, _txWorld);
                length++
            ) {
                var id = /** @type {CellId} */ ((
                    view.readUInt32LE(
                        offset
                    )) as CellId);

                offset += 4;
                if (_lmIdMem) _lmIdMem.delete(id);


                /** @type {LmCell | undefined} */
                var cell: LmCell | undefined = this.indexedCells[id];


                if (!cell) {
                    if (this._lmOwnForgetId) this._lmOwnForgetId(id);
                    continue;
                }
                if (_lmLvD) _lmLvD.gone(this, id, cell);
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;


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
                    (this._playerCellIDSet && this._playerCellIDSet.has(id));


                /*
                 * Only the FINAL player cell gets the cinematic.
                 *
                 * If we have several split cells and one ordinary piece
                 * disappears, do not treat that as player death.
                 */
                var _playerCellsBeforeRemove = this.playerCells ? this.playerCells.length : 0;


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
                    this._lmWuRemoveFx(cell, id);
                }



                /*
                 * IMPORTANT:
                 *
                 * _deathSlowMo was set BEFORE this call.
                 *
                 * removeCell() therefore preserves the cinematic cell in
                 * LM.removedCells instead of throwing it away.
                 */
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
                cell.removeCell();
                if (!this._lmWuSame(_txSock, _txSeq, _txWorld)) return;
                if (cell.isFood && cell.spectator === false) lmPelletPut(lmMainFoodPool, cell);
            }
        },
        /* Expanding Land's death effects for my last cell removed by the remove list: the particle
         * burst, the pulse of the nearest plausible eater (_lmWuNearestEater), the 600 ms absorption,
         * screen shake and death cinematic */
        _lmWuRemoveFx(cell: LmCell, id: CellId) {
            var _removeStartX = cell.x;

            var _removeStartY = cell.y;

            var _removeStartSize = cell.size;


            var _fallbackEater = this._lmWuNearestEater(cell, _removeStartX, _removeStartY, _removeStartSize);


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
                _fallbackEater._eatPulseTime = Date.now();
            }


            /*
             * ----------------------------------------------------
             * 600 ms PLAYER ABSORPTION
             * ----------------------------------------------------
             */
            cell._deathSlowMo = true;


            cell.startX = _removeStartX;

            cell.startY = _removeStartY;

            cell.startSize = _removeStartSize;


            cell.targetX = _fallbackEater ? _fallbackEater.x : _removeStartX;

            cell.targetY = _fallbackEater ? _fallbackEater.y : _removeStartY;


            cell.targetSize = 0;


            cell.time = this.time;

            cell.updateTime = this.time;


            /*
             * Removed-cell alpha is removal PROGRESS.
             *
             * 0 = fully visible
             * 1 = completely faded
             */
            cell.alpha = 0;


            /*
             * ----------------------------------------------------
             * SCREEN SHAKE (not for a death Replay Studio handles
             * again to rebuild: lmReplayChatCut)
             * ----------------------------------------------------
             */
            if (!window._lmReplayQuiet) _screenShakeStart = Date.now();


            /*
             * Launch overlay top-layer snapshot cinematic so death FX is
             * visible regardless of WebGL/Canvas rendering mode or server cell removals.
             */
            _startExpandingLandDeathVisual(this, 'remove-list');


            /*
             * ----------------------------------------------------
             * LOCK DEATH UI UNTIL CINEMATIC FINISHES
             * ----------------------------------------------------
             */
            lmElDeathUiLock.acquire(Date.now(), false);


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
        },
        /* The eater the remove list does not name (_lmWuRemoveFx): the nearest live normal cell
         * bigger than the removed one (at _removeStartX / Y, _removeStartSize) and near enough to
         * have eaten it, or null */
        _lmWuNearestEater(cell: LmCell, _removeStartX: number, _removeStartY: number, _removeStartSize: number): LmCell | null {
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
            var _fallbackEater = null;

            var _fallbackEatDistSq = Infinity;


            for (
                var _efi = 0;
                _efi <
                    this.cells.length;
                _efi++
            ) {
                var _candidate = this.cells[_efi];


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


                var _ed2 = _edx * _edx + _edy * _edy;


                /*
                 * Never pick some unrelated big cell on the other
                 * side of the map.
                 *
                 * Candidate must be spatially close enough to have
                 * plausibly consumed the removed cell.
                 */
                var _maxEatVisualDistance = _candidate.size + _removeStartSize * 1.5;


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
                    _fallbackEatDistSq = _ed2;

                    _fallbackEater = _candidate;
                }
            }
            return _fallbackEater;
        },
    });
    window._lmCore_world_agar_updates = true;
})();
