// @ts-check
/* follow-target.js — Spectator target following, leaderboard clicks, cell & killer lock.
 * Extracted from LMexpress/engine/core/world/economy-handlers.js.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        /** @param {number} o */
        targetingLead(o: number) {
            /* the click is on row o's mass and sector: the ghost of that row's player (lmGhostAtRow,
             * checked again now: a list may have come since the line was written), never the list's
             * ghost of that rank when it is not known to be his (another player was targeted) */
            var _lmRow = legendmod.leaderboard && legendmod.leaderboard[o];
            if (typeof lmGhostListExpired === 'function' && lmGhostListExpired(legendmod, Date.now())) return;
            var _lmGi = _lmRow ? lmGhostAtRow(legendmod, o) : -1;
            var _lmG = _lmGi >= 0 ? legendmod.ghostCells[_lmGi] : null;
            if (!_lmG) return;
            window.targetingLeadX = _lmG.x;
            window.targetingLeadY = _lmG.y;
            /* while spectating the camera follows that player (a second click on him stops): his row,
             * of this connection (_lmSpecLbRow / _lmSpecLbSeq; the follow looks his ghost up by it).
             * He is the player followed only when the followed row's one ghost now (lmGhostOfRow) is
             * the ghost clicked: never by the rank (ranks move: another player is at the old one) nor
             * by the nick alone (players of one nick and id 0 are not told apart: a click on one of
             * them follows that one). The hotkey's follow (a rank, no row): the ghost of that rank. */
            if (!legendmod.play && legendmod._lmSpecFree()) {
                var _lmFi = legendmod._lmSpecLb == null ? -1 : !legendmod._lmSpecLbRow ? legendmod._lmSpecLb :
                    (legendmod._lmSpecLbSeq || 0) === (legendmod._connectSeq || 0) ? lmGhostOfRow(legendmod, legendmod._lmSpecLbRow) : -1;
                legendmod._lmSpecLb = _lmFi >= 0 && _lmFi === _lmGi ? null : _lmGi;
                legendmod._lmSpecLbRow = legendmod._lmSpecLb != null ? _lmRow : null;
                legendmod._lmSpecLbSeq = legendmod._connectSeq || 0;
                legendmod._lmSpecLbPt = legendmod._lmSpecLb != null ? { x: _lmG.x, y: _lmG.y } : null;
                if (legendmod._lmSpecLb != null) legendmod._lmSpecCell = null; /* one follow at a time */
                legendmod._lmSpecLbCheck();
            }
        },
        /* The ghost the leaderboard follow steers to this frame, or null. A follow of a clicked row
         * (_lmSpecLbRow) goes to the ghost of that row's player (lmGhostOfRow: his rank may have
         * moved) and holds his last place while no ghost is known to be his but one may be (the board
         * moved since the list: until the next list); it ends when none of the list can be his, or
         * on another connection. The hotkey's follow (no row: "the next leaderboard player") is of
         * the list's rank, as before. */
        _lmSpecLbGhost() {
            var i = this._lmSpecLb, gc = this.ghostCells;
            if (i == null || this.play || !this.isFreeSpectate || !gc) return null;
            if (typeof lmGhostListExpired === 'function' && lmGhostListExpired(this, Date.now())) return null;
            var row = this._lmSpecLbRow;
            if (!row) return gc[i] || null;
            var at = (this._lmSpecLbSeq || 0) === (this._connectSeq || 0) ? lmGhostOfRow(this, row, i) : -1;
            if (at >= 0) {
                this._lmSpecLb = at;
                var p = this._lmSpecLbPt || (this._lmSpecLbPt = { x: 0, y: 0 });
                p.x = gc[at].x; p.y = gc[at].y;
                return gc[at];
            }
            return at === -2 && this._lmSpecLbPt ? this._lmSpecLbPt : null;
        },
        /* The follows steer the free spectate camera (the cursor sent is the followed player). A follow
         * picked in the follow camera (Spectate) or in Expanding Land World Spectate switches to free
         * spectate first, as Watch killer does: outside free spectate the clicks did nothing at all.
         * Not while a multibox unit plays on (the Free Spectate hotkey is blocked then too). True when free spectate is on. */
        _lmSpecFree() {
            if (this.play) return false;
            /* before the free spectate answer: a follow started (leaderboard, hotkey, cell pick) while
             * a multibox unit has the focus or steers is refused in free spectate too (LM-B17); a
             * follow already running is kept */
            if (lmMultiboxControlledPlayer() !== 1 || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) return false;
            if (this.isFreeSpectate) return true;
            if (!this.isSpectateEnabled && !this._isWorldSpectating) return false;
            /* from World Spectate Q goes to the follow camera: Spectate first leaves it */
            if (this._isWorldSpectating && this.sendSpectate() === false) return false;
            /* the main connection's sendFreeSpectate toggles (no argument): only from off (a
             * Sigmally Spectate above may have turned it on already) */
            if (!this.isFreeSpectate) this.sendFreeSpectate();
            return !!this.isFreeSpectate;
        },
        /* the leaderboard follow (_lmSpecLb = ghostCells index) ends when free spectate ends or the
         * entry is gone (_lmSpecLbGhost: for a clicked row, no ghost of the list can be his) */
        _lmSpecLbCheck() {
            var i = this._lmSpecLb;
            if (i != null && !this._lmSpecLbGhost()) this._lmSpecLb = null;
            if (this._lmSpecLb == null) this._lmSpecLbRow = this._lmSpecLbPt = null;
        },
        /* Free spectate following a clicked player: _lmSpecCell = {nick, color} plus the last centre,
         * mass and time it was seen. Clicking empty space stops. */
        /* #253 ROOT-A15-02: the follow's one identity checks, which the cell pick, the cell follow
         * (_lmSpecCellPos), the eat lineage (_lmSpecCellEaten) and Watch killer (_lmWatchKiller) each wrote
         * again. _lmSpecGenOk: an observation of its source's current socket and world (_lmMbGenCurrent;
         * none given, or an older core without it: yes). _lmSpecDrawnLive: a live player piece drawn this
         * frame (not removed, no pellet, virus or ejected mass, a size, not hidden or a hidden duplicate)
         * of such an observation. */
        /** @param {LmCell | null | undefined} c @returns {boolean} */
        _lmSpecGenOk(c: LmCell | null | undefined): boolean {
            return !c || typeof _lmMbGenCurrent !== 'function' || _lmMbGenCurrent(c, this);
        },
        /** @param {LmCell | null | undefined} c @returns {boolean} */
        _lmSpecDrawnLive(c: LmCell | null | undefined): c is LmCell {
            return !!c && !c.removed && !c.isFood && !c.isVirus && !c.isEjected && c.size > 0 &&
                !c.invisible && !c._lmMbPosDup && this._lmSpecGenOk(c);
        },
        /**
         * @param {number} x
         * @param {number} y
         */
        _lmSpecCellPick(x: number, y: number) {
            var cs = this.cells || [], best = /** @type {LmCell | null} */ ((null) as LmCell | null);
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!this._lmSpecDrawnLive(c)) continue;
                var dx = x - c.x, dy = y - c.y;
                if (dx * dx + dy * dy <= c.size * c.size && (!best || c.size > best.size)) best = c;
            }
            if (!best) {
                /* empty space stops a follow; it never starts free spectate */
                if (this.isFreeSpectate) { this._lmSpecLb = null; this._lmSpecCell = null; }
                return null;
            }
            var pick = this._lmSpecCellOf(best);
            if (!this._lmSpecFree()) return null; /* (switching clears a previous follow) */
            this._lmSpecLb = null; /* one follow at a time */
            this._lmSpecCell = pick;
            return this._lmSpecCell;
        },
        /* A left click on the game canvas (desktop) or a short single tap on it (phone, LMmobile) while
         * spectating: the player cell under it is followed, empty space stops (_lmSpecCellPick). Never
         * while playing, on the HUD or with the menu open. A tap passes its screen point (a phone has
         * no mouse cursor). True when the click or tap was taken. With onlyCheck nothing is picked: true
         * when a click there would be taken (LMmobile blocks the browser's emulated click of a touch that
         * was not a tap). */
        /**
         * @param {LmSpecClickTarget | null | undefined} target
         * @param {number=} clientX
         * @param {number=} clientY
         * @param {boolean=} onlyCheck
         */
        _lmSpecClickAt(target: LmSpecClickTarget | null | undefined, clientX?: number, clientY?: number, onlyCheck?: boolean) {
            if (this.play || !(this.isFreeSpectate || this.isSpectateEnabled || this._isWorldSpectating)) return false;
            /* the main player spectates while you steer a living multibox unit: the click or tap is
             * that unit's (its mouse button command; a tap moved its aim to the tap point) */
            if (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving()) return false;
            if (!target || target.tagName !== 'CANVAS' || (target.closest && target.closest('.hud, .hud-b, #overlays')) || $("#overlays").is(":visible")) return false;
            if (onlyCheck) return true;
            if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
                this.clientX = Number(clientX); this.clientY = Number(clientY);
                this.getCursorPosition();
            }
            this._lmSpecCellPick(this.cursorX, this.cursorY);
            return true;
        },
        _lmSpecCellPos() {
            const t = this._lmSpecCell;
            if (!t) return null;
            /* a follow is of its connection (_connectSeq): on the next server its nick is someone else's */
            if (this.play || !this.isFreeSpectate || (t.seq || 0) !== (this._connectSeq || 0)) { this._lmSpecCellStop(); return null; }
            var now = Date.now(), cs = this.cells || [], ws = 0, wx = 0, wy = 0;
            /* the clock set back: the windows below (hold 2 s, Watch killer 4 s, eat 2 s) run from now, or
             * they lasted as long as it went back */
            if (now < t.at) t.at = now;
            if (t.startedAt && now < t.startedAt) t.startedAt = now;
            if (t.eatAt && now < t.eatAt) t.eatAt = now;
            var curCoordRev = this._lmCoordRev || 0;
            if (t.coordRev === undefined) {
                t.coordRev = curCoordRev;
            } else if (t.coordRev !== curCoordRev) {
                /* Rotate Map changed outside target reprojection: clear pre-flip history (#146 LM-B21) */
                t.cellHist = {};
                t.canonHist = {};
                t.next = null;
                t.coordRev = curCoordRev;
            }
            /* the observations of a cell just eaten (_lmSpecCellEaten): a tile's late copy of it is not him for 2 s */
            var deadIds = t.deadIds && now - (t.eatAt || 0) < 2000 ? t.deadIds : null, deadCanon = deadIds ? (t.deadCanon || 0) : 0;
            if (t.deadIds && !deadIds) { t.deadIds = undefined; t.deadCanon = undefined; }
            var retiredIds = t.retiredIds;
            if (retiredIds) {
                var anyRet = false;
                for (var rk in retiredIds) {
                    if (now - retiredIds[rk as unknown as number] < 2000) anyRet = true;
                    else delete retiredIds[rk as unknown as number];
                }
                if (!anyRet) { t.retiredIds = undefined; retiredIds = undefined; }
            }
            var obsEligible = (c: LmCell | null | undefined): c is LmCell => this._lmSpecDrawnLive(c) &&
                !(deadIds && (deadIds[c.id] || (deadCanon && c._lmCanonId === deadCanon))) &&
                !(retiredIds && retiredIds[c.id] && now - retiredIds[c.id] < 2000);
            /* the drawn copy of a hidden one: the hide step (mb-twins.js) proved them the same cell (_lmMbTwin);
             * without a canonical id (only skin variants give one) this is the one link between them */
            var visTwin = (h: LmCell | null | undefined): LmCell | null => {
                var tw = h && !h.removed && !h.isFood && !h.isVirus && !h.isEjected && h._lmMbPosDup && !h._lmMbAmb &&
                    this._lmSpecGenOk(h) ? h._lmMbTwin : null;
                return obsEligible(tw) ? tw : null;
            };
            var betterObs = (a: LmCell, b: LmCell): boolean => {
                var at = Math.max(Number(a.updateTime) || 0, Number(a.time) || 0);
                var bt = Math.max(Number(b.updateTime) || 0, Number(b.time) || 0);
                if (at !== bt) return at > bt;
                var aSrc = typeof a._lmSrc === 'number' ? a._lmSrc : (typeof a.spectator === 'number' ? a.spectator : 0);
                var bSrc = typeof b._lmSrc === 'number' ? b._lmSrc : (typeof b.spectator === 'number' ? b.spectator : 0);
                var aMain = aSrc > 0 ? 0 : 1, bMain = bSrc > 0 ? 0 : 1;
                if (aMain !== bMain) return aMain > bMain;
                if ((a.size || 0) !== (b.size || 0)) return (a.size || 0) > (b.size || 0);
                return (a.id || 0) > (b.id || 0);
            };
            /* Watch killer: wait up to t.wait (4 s) from t.startedAt for the killer's exact cell id.
             * Neither ghost hints nor camera approach may extend the acquisition deadline (#134 LM-B02).
             * If the indexed observation is hidden/duplicate, resolve an eligible visible canonical twin
             * sharing its _lmCanonId before falling back to waiting (#146 B23/B24-R1). */
            if (t.id) {
                var ic = this.indexedCells && this.indexedCells[t.id];
                var icGenOk = this._lmSpecGenOk(ic);
                /* A protocol nickname is independent of whether the renderer has drawn a label.
                 * The exact id can have been reused; conflicting identity evidence must not steer. */
                var killerMatch = (c: LmCell | null | undefined): boolean => !!c &&
                    ((c.targetNick ?? c.nick ?? '') === t.nick || (!!t.watchKiller && c === t.killerCell)) &&
                    !(t.accId && (c.accID || c._garixAccountID || 0) && (c.accID || c._garixAccountID || 0) !== t.accId) &&
                    !(t.killerCanon && c._lmCanonId && c._lmCanonId !== t.killerCanon) &&
                    (!t.watchKiller || (!c.isPlayerCell && !c.isPlayerCellMulti &&
                        !(typeof lmMbOwnUnitCell === 'function' && lmMbOwnUnitCell(c, c.id)) &&
                        (c === t.killerCell ||
                            (!!t.killerCanon && c._lmCanonId === t.killerCanon) ||
                            (!!t.killerCell && !!t.killerCell._lmMbPosDup && !t.killerCell._lmMbAmb &&
                                t.killerCell._lmMbTwin === c && this._lmSpecGenOk(t.killerCell)))));
                var acqCell: LmCell | null = obsEligible(ic) && killerMatch(ic) ? ic : null;
                // A proven drawn twin may have a different raw ID from the eating packet.
                var held = t.watchKiller ? t.killerCell : undefined;
                if (!acqCell && held && this.indexedCells && this.indexedCells[held.id] === held &&
                    obsEligible(held) && killerMatch(held)) acqCell = held;
                if (!acqCell) {
                    var acqCanon = t.killerCanon || ((ic && icGenOk && killerMatch(ic) && !ic.removed && !ic.isFood && !ic.isVirus && !ic.isEjected && ic._lmCanonId) ? ic._lmCanonId : 0);
                    if (!acqCanon && t.canonIds) {
                        for (var tck in t.canonIds) {
                            if (Object.prototype.hasOwnProperty.call(t.canonIds, tck) && t.canonIds[tck]) { acqCanon = Number(tck); break; }
                        }
                    }
                    if (acqCanon) {
                        for (var ki = 0; ki < cs.length; ki++) {
                            var kc = cs[ki];
                            if (obsEligible(kc) && killerMatch(kc) && kc._lmCanonId === acqCanon && (!acqCell || betterObs(kc, acqCell))) acqCell = kc;
                        }
                    }
                    /* no canonical id: the drawn twin of the hidden indexed cell (it was followed before #146) */
                    if (!acqCell && icGenOk && killerMatch(ic)) {
                        var ktw = visTwin(ic);
                        if (killerMatch(ktw)) acqCell = ktw;
                    }
                }
                if (acqCell && t.watchKiller) {
                    // Keep the exact cell ID acquisition route for every camera tick.
                    // Ordinary click-follow may infer split pieces or transfer to an
                    // eater; Watch killer may not. Never steer by a name-only ghost.
                    t.killerCell = acqCell;
                    t.nick = acqCell.targetNick ?? acqCell.nick ?? '';
                    t.killerCanon = acqCell._lmCanonId || t.killerCanon;
                    t.accId = acqCell.accID || acqCell._garixAccountID || t.accId;
                    t.x = acqCell.x; t.y = acqCell.y;
                    t.mass = ~~(acqCell.size * acqCell.size / 100);
                    t.coordRev = curCoordRev;
                    t.at = now; t.startedAt = now; t.liveMassAt = now;
                    return t;
                }
                if (acqCell) {
                    var kAcc = (acqCell.accID || acqCell._garixAccountID || 0) | 0;
                    var kIds: Record<number, number> = {}; kIds[acqCell.id] = 1;
                    var kCanon: Record<number, number> = {}; if (acqCell._lmCanonId) kCanon[acqCell._lmCanonId] = 1;
                    var ktsz = acqCell.targetSize > 0 ? acqCell.targetSize : acqCell.size;
                    var kMassVal = ~~(ktsz * ktsz / 100);
                    var kMass: Record<number, number> = {}; kMass[acqCell.id] = kMassVal;
                    var kObsKey = acqCell._lmCanonId ? ('c:' + acqCell._lmCanonId) : ('i:' + acqCell.id);
                    var kObsMass: Record<string, number> = {}; kObsMass[kObsKey] = kMassVal;
                    var kHistEntry: LmSpecCellHistEntry = { t: now, misses: 0, x: acqCell.x, y: acqCell.y, size: acqCell.size, mass: kMassVal, canon: acqCell._lmCanonId || undefined };
                    var kCellHist: Record<number, LmSpecCellHistEntry> = {}; kCellHist[acqCell.id] = kHistEntry;
                    var kCanonHist: Record<number, LmSpecCellHistEntry> = {};
                    if (acqCell._lmCanonId) kCanonHist[acqCell._lmCanonId] = { t: now, misses: 0, x: acqCell.x, y: acqCell.y, size: acqCell.size, mass: kMassVal };
                    t.nick = acqCell.targetNick ?? acqCell.nick ?? ''; t.color = acqCell.color; t.id = 0; t.anyColor = false; t.wait = 0;
                    t.provisional = false; t.cellIds = kIds; t.canonIds = kCanon; t.cellMass = kMass; t.obsMass = kObsMass;
                    t.cellHist = kCellHist; t.canonHist = kCanonHist; t.accId = kAcc || undefined;
                    t.coordRev = curCoordRev;
                    t.x = acqCell.x; t.y = acqCell.y; t.mass = ~~(acqCell.size * acqCell.size / 100); t.tm = kMassVal; t.at = now; t.liveMassAt = now;
                } else {
                    var deadlineStart = t.startedAt || t.at;
                    if (now - deadlineStart > (t.wait || 4000)) {
                        if (window.toastr) toastr.info(_lmTH('watchKillerGone', ''));
                        this._lmSpecCellStop(); return null;
                    }
                    /* A same-name ghost is not evidence that it is the eating cell.
                     * Hold the last verified death position until the exact id is acquired. */
                    t.liveMassAt = undefined;
                    return t;
                }
            }
            /* Unified visibility, confirmed identity history, and lineage model (#134 LM-B01/B35/B36/B37/B38):
             * separate current-frame visible members from bounded confirmed history (for returning unobserved
             * split pieces), and compute split budget strictly from observed physical-identity shrink. */
            var tracked = t.cellIds || (t.cellIds = {});
            var canonTracked = t.canonIds || (t.canonIds = {});
            var prevCellMass = t.cellMass || (t.cellMass = {});
            var prevObsMass = t.obsMass || (t.obsMass = {});
            var cellHist = t.cellHist || (t.cellHist = {});
            var canonHist = t.canonHist || (t.canonHist = {});
            var curCellMass: Record<number, number> = {};
            var curObsMass: Record<string, number> = {};
            var liveIds: Record<number, number> = {};
            var liveCanon: Record<number, number> = {};
            var seenForeign = t.foreignIds || (t.foreignIds = {});
            var seenObs: Record<string, number> = {};
            var historyWindowMs = t.wait || 2000;
            var canReturnMatch = function (cell: LmCell, hist: LmSpecCellHistEntry | undefined): boolean {
                if (!hist) return true;
                if ((now - hist.t) > historyWindowMs || hist.misses > 60) return false;
                if (hist.canon && cell._lmCanonId && cell._lmCanonId !== hist.canon) return false;
                var maxReach = Math.max(1000, hist.size * 4) + Math.max(0, now - hist.t) * 1.2;
                var dx = cell.x - hist.x, dy = cell.y - hist.y;
                if (dx * dx + dy * dy > maxReach * maxReach) return false;
                if (cell.size > hist.size * 1.6 + 40) return false;
                return true;
            };
            var cands: LmCell[] = [], twinCands: LmCell[] = [], trackedCount = 0, tws = 0, tsz = 0;
            /* a tracked cell hidden behind its drawn twin (moved between overlapping tiles, a main socket behind
             * the tiles): the twin carries its identity, else the follow held the spot and stopped after 2 s
             * when no canonical id links them (#146 LM-B23) */
            for (var hi = 0; hi < cs.length; hi++) {
                var hc = cs[hi];
                if (!hc || !tracked[hc.id]) continue;
                var hcDrawn: boolean = obsEligible(hc);
                if (hcDrawn) continue;
                var htw = visTwin(hc);
                if (!htw || tracked[htw.id]) continue;
                tracked[htw.id] = 1;
                if (cellHist[hc.id]) cellHist[htw.id] = cellHist[hc.id]!;
                if (hc.id in prevCellMass) prevCellMass[htw.id] = prevCellMass[hc.id]!;
                if (htw._lmCanonId) canonTracked[htw._lmCanonId] = 1;
            }
            /* Pre-select a deterministic eligible representative per obsKey independent of cs order (#146 LM-B23). */
            var bestObs: Record<string, LmCell> = {};
            var bestKeys: string[] = [];
            for (var bi = 0; bi < cs.length; bi++) {
                var bc = cs[bi];
                if (!obsEligible(bc)) continue;
                var bObsKey = bc._lmCanonId ? ('c:' + bc._lmCanonId) : ('i:' + bc.id);
                var existing = bestObs[bObsKey];
                if (!existing) {
                    bestObs[bObsKey] = bc;
                    bestKeys.push(bObsKey);
                } else if (betterObs(bc, existing)) {
                    bestObs[bObsKey] = bc;
                }
            }
            /* Pass 1A: authoritative (t.accId) and previously confirmed (tracked[c.id]) cells claim obsKey first. */
            for (var i = 0; i < bestKeys.length; i++) {
                var obsKey = bestKeys[i];
                var c = bestObs[obsKey];
                if (seenObs[obsKey]) continue;
                var cAcc = (c.accID || c._garixAccountID || 0) | 0;
                if (t.accId) {
                    var accKnownMatch = cAcc === t.accId;
                    /* Allow temporarily missing account metadata ONLY for previously tracked identity of matching nick/color. */
                    if (!accKnownMatch && cAcc === 0 && !seenForeign[c.id] && (c.targetNick ?? c.nick ?? '') === t.nick && c.color === t.color &&
                        (tracked[c.id] || (c._lmCanonId && canonTracked[c._lmCanonId]))) {
                        if (tracked[c.id] && !(c.id in prevCellMass) && !canReturnMatch(c, cellHist[c.id])) continue;
                        accKnownMatch = true;
                    }
                    if (!accKnownMatch) {
                        if (cAcc !== 0 && tracked[c.id]) { delete tracked[c.id]; delete cellHist[c.id]; }
                        continue;
                    }
                    seenObs[obsKey] = 1;
                    tracked[c.id] = 1; liveIds[c.id] = 1;
                    tsz = c.targetSize > 0 ? c.targetSize : c.size;
                    var mAcc = ~~(tsz * tsz / 100);
                    cellHist[c.id] = { t: now, misses: 0, x: c.x, y: c.y, size: c.size, mass: mAcc, canon: c._lmCanonId || undefined };
                    if (c._lmCanonId) {
                        canonTracked[c._lmCanonId] = 1; liveCanon[c._lmCanonId] = 1;
                        canonHist[c._lmCanonId] = { t: now, misses: 0, x: c.x, y: c.y, size: c.size, mass: mAcc };
                    }
                    var wAcc = c.size * c.size;
                    ws += wAcc; wx += c.x * wAcc; wy += c.y * wAcc;
                    curCellMass[c.id] = mAcc; curObsMass[obsKey] = mAcc; tws += tsz * tsz;
                    trackedCount++;
                    continue;
                }
                if ((c.targetNick ?? c.nick ?? '') !== t.nick || c.color !== t.color) {
                    if (tracked[c.id]) { delete tracked[c.id]; delete cellHist[c.id]; }
                    continue;
                }
                if (tracked[c.id]) {
                    if (!(c.id in prevCellMass) && !canReturnMatch(c, cellHist[c.id])) {
                        delete tracked[c.id]; delete cellHist[c.id];
                        continue;
                    }
                    if (cAcc && t.color) t.accId = cAcc;
                    seenObs[obsKey] = 1;
                    liveIds[c.id] = 1;
                    tsz = c.targetSize > 0 ? c.targetSize : c.size;
                    var mTr = ~~(tsz * tsz / 100);
                    cellHist[c.id] = { t: now, misses: 0, x: c.x, y: c.y, size: c.size, mass: mTr, canon: c._lmCanonId || undefined };
                    if (c._lmCanonId) {
                        canonTracked[c._lmCanonId] = 1; liveCanon[c._lmCanonId] = 1;
                        canonHist[c._lmCanonId] = { t: now, misses: 0, x: c.x, y: c.y, size: c.size, mass: mTr };
                    }
                    var wTr = c.size * c.size;
                    ws += wTr; wx += c.x * wTr; wy += c.y * wTr;
                    curCellMass[c.id] = mTr; curObsMass[obsKey] = mTr; tws += tsz * tsz;
                    trackedCount++;
                } else if (!cAcc && !seenForeign[c.id]) {
                    if (c._lmCanonId && canonTracked[c._lmCanonId]) twinCands.push(c);
                    else if (this._lmSpecCellNear(t, c)) cands.push(c);
                }
            }
            /* Pass 1B: canonical twin continuity when raw ID swapped without prior tracking under the new raw ID. */
            if (!t.accId && twinCands.length) {
                for (var ti = 0; ti < twinCands.length; ti++) {
                    var tc = twinCands[ti];
                    var tObsKey = tc._lmCanonId ? ('c:' + tc._lmCanonId) : ('i:' + tc.id);
                    if (seenObs[tObsKey]) continue;
                    if (tc._lmCanonId && !(tc._lmCanonId in liveCanon) && canonHist[tc._lmCanonId] && !canReturnMatch(tc, canonHist[tc._lmCanonId])) {
                        delete canonTracked[tc._lmCanonId]; delete canonHist[tc._lmCanonId];
                        continue;
                    }
                    seenObs[tObsKey] = 1;
                    tracked[tc.id] = 1; liveIds[tc.id] = 1;
                    tsz = tc.targetSize > 0 ? tc.targetSize : tc.size;
                    var mTw = ~~(tsz * tsz / 100);
                    cellHist[tc.id] = { t: now, misses: 0, x: tc.x, y: tc.y, size: tc.size, mass: mTw, canon: tc._lmCanonId || undefined };
                    if (tc._lmCanonId) {
                        canonTracked[tc._lmCanonId] = 1; liveCanon[tc._lmCanonId] = 1;
                        canonHist[tc._lmCanonId] = { t: now, misses: 0, x: tc.x, y: tc.y, size: tc.size, mass: mTw };
                    }
                    var wTw = tc.size * tc.size;
                    ws += wTw; wx += tc.x * wTw; wy += tc.y * wTw;
                    curCellMass[tc.id] = mTw; curObsMass[tObsKey] = mTw; tws += tsz * tsz;
                    trackedCount++;
                }
            }
            /* Pass 2: speculative split adoption only when a tracked physical identity actually shrank (#134 LM-B36/B38). */
            if (!t.accId && cands.length && trackedCount > 0) {
                var filteredCands: LmCell[] = [];
                for (var si = 0; si < cands.length; si++) {
                    var sc = cands[si];
                    var sObsKey = sc._lmCanonId ? ('c:' + sc._lmCanonId) : ('i:' + sc.id);
                    if (seenObs[sObsKey]) continue;
                    seenObs[sObsKey] = 1;
                    filteredCands.push(sc);
                }
                if (filteredCands.length) {
                    var prevMass = typeof t.tm === 'number' ? t.tm : (t.mass || 0);
                    /* Require observed parent shrink by physical identity (curObsMass <= prevObsMass * 0.80 + 5);
                     * temporarily unseen IDs or canonical handovers without size loss never supply split budget (LM-B38 / B01). */
                    var splitDeltaMass = 0;
                    for (var oKeyStr in curObsMass) {
                        var pmo = prevObsMass[oKeyStr] || 0;
                        var cmo = curObsMass[oKeyStr] || 0;
                        if (pmo > 0 && cmo <= pmo * 0.80 + 5) splitDeltaMass += (pmo - cmo);
                    }
                    var rx = t.x, ry = t.y, addedMass = 0;
                    if (splitDeltaMass > 0 && prevMass > 0) {
                        filteredCands.sort(function (a, b) {
                            var da = (a.x - rx) * (a.x - rx) + (a.y - ry) * (a.y - ry);
                            var db = (b.x - rx) * (b.x - rx) + (b.y - ry) * (b.y - ry);
                            return da - db;
                        });
                        for (var ci = 0; ci < filteredCands.length; ci++) {
                            var cc = filteredCands[ci], cm = cc.size * cc.size;
                            var ccObsKey = cc._lmCanonId ? ('c:' + cc._lmCanonId) : ('i:' + cc.id);
                            tsz = cc.targetSize > 0 ? cc.targetSize : cc.size;
                            var ccMass = ~~(tsz * tsz / 100);
                            if ((addedMass + ccMass) <= splitDeltaMass * 1.45 + 30 && (tws + tsz * tsz) / 100 <= prevMass * 1.35 + 30) {
                                tracked[cc.id] = 1; liveIds[cc.id] = 1;
                                cellHist[cc.id] = { t: now, misses: 0, x: cc.x, y: cc.y, size: cc.size, mass: ccMass, canon: cc._lmCanonId || undefined };
                                if (cc._lmCanonId) {
                                    canonTracked[cc._lmCanonId] = 1; liveCanon[cc._lmCanonId] = 1;
                                    canonHist[cc._lmCanonId] = { t: now, misses: 0, x: cc.x, y: cc.y, size: cc.size, mass: ccMass };
                                }
                                curCellMass[cc.id] = ccMass; curObsMass[ccObsKey] = ccMass;
                                addedMass += ccMass;
                                ws += cm; wx += cc.x * cm; wy += cc.y * cm; tws += tsz * tsz;
                                trackedCount++;
                            } else {
                                seenForeign[cc.id] = 1;
                            }
                        }
                    } else {
                        for (var fi = 0; fi < filteredCands.length; fi++) seenForeign[filteredCands[fi].id] = 1;
                    }
                }
            }
            if (ws > 0) {
                t.x = wx / ws; t.y = wy / ws; t.mass = ~~(ws / 100); t.tm = ~~(tws / 100); t.at = now; t.liveMassAt = now; t.vd = null; t.provisional = false;
                t.cellMass = curCellMass;
                t.obsMass = curObsMass;
                /* Maintain bounded confirmed identity history for temporarily out-of-view split pieces (LM-B37),
                 * while immediately expiring explicitly removed or ID-reused entries. */
                var icMap = this.indexedCells;
                var unseenIds = 0;
                for (var tid in tracked) {
                    var tidNum = tid as unknown as number;
                    if (liveIds[tidNum]) continue;
                    var hEntry = cellHist[tidNum];
                    var icOld = icMap ? icMap[tidNum] : undefined;
                    var icMismatch = !!(icOld && (icOld.removed || (icOld.targetNick ?? icOld.nick ?? '') !== t.nick || icOld.color !== t.color ||
                        (t.accId && ((icOld.accID || icOld._garixAccountID || 0) | 0) !== 0 && ((icOld.accID || icOld._garixAccountID || 0) | 0) !== t.accId)));
                    if (icMismatch || !hEntry || (now - hEntry.t) > historyWindowMs || hEntry.misses >= 60 || unseenIds >= 32) {
                        delete tracked[tidNum];
                        delete cellHist[tidNum];
                    } else {
                        hEntry.misses++;
                        unseenIds++;
                    }
                }
                var unseenCanons = 0;
                for (var cidK in canonTracked) {
                    var cidNum = cidK as unknown as number;
                    if (liveCanon[cidNum]) continue;
                    var chEntry = canonHist[cidNum];
                    if (!chEntry || (now - chEntry.t) > historyWindowMs || chEntry.misses >= 60 || unseenCanons >= 32) {
                        delete canonTracked[cidNum];
                        delete canonHist[cidNum];
                    } else {
                        chEntry.misses++;
                        unseenCanons++;
                    }
                }
                var fKeys = 0;
                for (var fk in seenForeign) {
                    if (!icMap || !icMap[fk as unknown as number] || icMap[fk as unknown as number]!.removed || fKeys >= 128) delete seenForeign[fk as unknown as number];
                    else fKeys++;
                }
                /* still in view: an eat before was not of his last cell */
                t.next = null;
            } else if (t.next && now - (t.eatAt || 0) < 2000 && (t.next.seq || 0) === (this._connectSeq || 0)) {
                /* his last cell in view was eaten (_lmSpecCellEaten): the eater is followed now, as
                 * if clicked; by its cell when it is still here, else by its nick and colour */
                var nt = t.next, ec = this.indexedCells && this.indexedCells[t.eater || 0];
                if (obsEligible(ec)) nt = this._lmSpecCellOf(ec);
                else nt.liveMassAt = undefined;
                nt.at = now;
                this._lmSpecCell = nt;
                return nt;
            } else {
                /* out of view: the one leaderboard ghost with the same nick (lmGhostOfName /
                 * lmGhostName: the list's own row, not the current board's row of its rank); two
                 * ghosts of that nick: either may be his, so the last spot is held (never the first
                 * of the list); none: the last spot is held for 2 s */
                var _lmExp = typeof lmGhostListExpired === 'function' && lmGhostListExpired(this, now);
                var gj = !t.watchKiller && t.nick && !_lmExp ? lmGhostOfName(this, t.nick) : -1;
                var g = gj >= 0 ? this.ghostCells[gj] : null;
                /* a free camera still on its way there holds the spot too: free spectate starts
                 * elsewhere (Expanding Land: at the biggest player, then 35 units a tick), and a
                 * player clicked far away in World Spectate was dropped after 2 s on the way */
                var _lmVd = Number.isFinite(this.viewXTrue) && Number.isFinite(this.viewYTrue) ? Math.abs(t.x - this.viewXTrue) + Math.abs(t.y - this.viewYTrue) : null;
                if (_lmVd != null && t.vd != null && _lmVd < t.vd - 1) { t.at = now; t.liveMassAt = undefined; }
                t.vd = _lmVd;
                if (g) { t.x = g.x; t.y = g.y; if (g.mass) t.mass = g.mass; t.at = now; t.liveMassAt = undefined; }
                else if (gj === -2) { t.at = now; t.liveMassAt = undefined; }
                else if (now - t.at > (t.wait || 2000)) {
                    this._lmSpecCellStop(); return null;
                }
            }
            return t;
        },
        _lmSpecCellStop() {
            this._lmSpecCell = null;
        },
        /* #253 ROOT-A14-07: ends every free spectate follow (the leaderboard row's, with its row and spot and its
         * HUD mark, and the clicked player's) as one step of this owner: another camera takes over (the Spectator
         * Director's choice, modules/director.js setManual) */
        _lmSpecFollowStop() {
            this._lmSpecLb = null;
            this._lmSpecLbCheck();
            if (typeof this._lmSpecLbHud === 'function') this._lmSpecLbHud();
            this._lmSpecCellStop();
        },
        /* The follow of a player by one of his cells (its nick and colour, its centre and mass now):
         * a click on him, Watch killer's killer in view and the eater the follow passes to. */
        /** @param {LmCell} c */
        _lmSpecCellOf(c: LmCell): LmSpecCellRecord {
            var ids: Record<number, number> = {};
            var cn: Record<number, number> = {};
            var cm: Record<number, number> = {};
            var om: Record<string, number> = {};
            var ch: Record<number, LmSpecCellHistEntry> = {};
            var cnh: Record<number, LmSpecCellHistEntry> = {};
            var now0 = Date.now();
            var m0 = c ? ~~(c.size * c.size / 100) : 0;
            var tsz0 = c && c.targetSize > 0 ? c.targetSize : (c ? c.size : 0);
            var tm0 = ~~(tsz0 * tsz0 / 100);
            if (c && c.id != null) {
                ids[c.id] = 1; cm[c.id] = tm0;
                om[c._lmCanonId ? ('c:' + c._lmCanonId) : ('i:' + c.id)] = tm0;
                ch[c.id] = { t: now0, misses: 0, x: c.x, y: c.y, size: c.size, mass: tm0, canon: c._lmCanonId || undefined };
            }
            if (c && c._lmCanonId) {
                cn[c._lmCanonId] = 1;
                cnh[c._lmCanonId] = { t: now0, misses: 0, x: c.x, y: c.y, size: c.size, mass: tm0 };
            }
            var acc = c ? ((c.accID || c._garixAccountID || 0) | 0) : 0;
            return { nick: c.targetNick ?? c.nick ?? '', color: c.color, x: c.x, y: c.y, mass: m0, tm: tm0, at: now0, liveMassAt: now0, seq: this._connectSeq || 0, coordRev: this._lmCoordRev || 0, cellIds: ids, canonIds: cn, cellMass: cm, obsMass: om, cellHist: ch, canonHist: cnh, accId: acc || undefined };
        },
        /* #134 LM-B01: a cell of the followed nick and colour is his only near where he was (the
         * follow's last centre, within three radii of his whole mass and at least 1000): his split
         * cells stay together, while another player of the same nick and colour elsewhere is not
         * him (his cells were summed with that player's and the camera sat between them). None
         * near: _lmSpecCellPos holds the last spot as for a player out of view. */
        /** @param {LmSpecCellRecord} t @param {LmCell} c */
        _lmSpecCellNear(t: LmSpecCellRecord, c: LmCell): boolean {
            var r = Math.max(1000, 3 * Math.sqrt(Math.max(0, t.mass || 0) * 100)), dx = c.x - t.x, dy = c.y - t.y;
            return dx * dx + dy * dy <= r * r;
        },
        /* Following passes to whoever eats the followed player (#137 gap 4): an eat record of this
         * connection (agar-world-updates _lmWuEatEvents, before the victim is removed) whose victim is
         * the followed player's last cell in view (nick and colour, as _lmSpecCellPos counts them) and
         * whose eater is another player's cell keeps that eater on the follow (next, the follow of
         * it); _lmSpecCellPos then follows it when the player has no cell left in view. A merge of
         * his own cells is no eat of him. Only while a clicked or Watch killer follow runs; one pass
         * over the cells only when his cell was eaten. Never throws into the world update. */
        /**
         * @param {number} eaterRawID
         * @param {LmCell} eaterID
         * @param {LmCell} victimID
         */
        _lmSpecCellEaten(eaterRawID: number, eaterID: LmCell, victimID: LmCell) {
            const t = this._lmSpecCell;
            if (!t || this.play || !this.isFreeSpectate || (t.seq || 0) !== (this._connectSeq || 0)) return;
            if (t.id) {
                // A confirmed removal of the watched incarnation ends this follow,
                // even if another player has the same nick or a late tile copy.
                if (t.watchKiller && this._lmSpecGenOk(victimID) &&
                    (victimID === t.killerCell || (!!t.killerCanon && victimID._lmCanonId === t.killerCanon))) {
                    this._lmSpecCellStop();
                }
                return;
            }
            const rec = t;
            var tracked = rec.cellIds;
            var canonTracked = rec.canonIds;
            var seenForeign = rec.foreignIds;
            if (seenForeign && seenForeign[victimID.id]) return;
            var icMap = this.indexedCells;
            if (icMap && icMap[victimID.id] && icMap[victimID.id] !== victimID) return;
            var twinEdgeValid = (a: LmCell | null | undefined, b: LmCell | null | undefined): boolean => {
                if (!a || !b || a === b) return false;
                if (a.isFood || a.isVirus || a.isEjected || b.isFood || b.isVirus || b.isEjected) return false;
                if (a._lmMbAmb || b._lmMbAmb) return false;
                if (a._lmMbTwin !== b && b._lmMbTwin !== a) return false;
                if (!this._lmSpecGenOk(a) || !this._lmSpecGenOk(b)) return false;
                if (seenForeign && (seenForeign[a.id] || seenForeign[b.id])) return false;
                if (icMap && ((icMap[a.id] && icMap[a.id] !== a) || (icMap[b.id] && icMap[b.id] !== b))) return false;
                var aAcc = (a.accID || a._garixAccountID || 0) | 0;
                var bAcc = (b.accID || b._garixAccountID || 0) | 0;
                if (aAcc && bAcc && aAcc !== bAcc) return false;
                if (rec.accId && ((aAcc && aAcc !== rec.accId) || (bAcc && bAcc !== rec.accId))) return false;
                if (a._lmCanonId && b._lmCanonId && a._lmCanonId !== b._lmCanonId) return false;
                if ((a.targetNick ?? a.nick ?? '') !== (b.targetNick ?? b.nick ?? '') || a.color !== b.color) return false;
                if (!rec.accId && ((a.targetNick ?? a.nick ?? '') !== rec.nick || a.color !== rec.color)) return false;
                return true;
            };
            var isTrackedVictim = !!(tracked && tracked[victimID.id]) || !!(victimID._lmCanonId && canonTracked && canonTracked[victimID._lmCanonId]);
            if (!isTrackedVictim && tracked && icMap) {
                for (var tidKey in tracked) {
                    var tr = icMap[tidKey as unknown as number];
                    if (!tr || tr.removed || icMap[tidKey as unknown as number] !== tr) continue;
                    if (twinEdgeValid(victimID, tr)) {
                        isTrackedVictim = true;
                        break;
                    }
                }
            }
            var vAcc = (victimID.accID || victimID._garixAccountID || 0) | 0;
            var hasTracked = false;
            if (tracked) { for (var _hk in tracked) { hasTracked = true; break; } }
            if (!isTrackedVictim) {
                if (victimID.isFood || victimID.isVirus || victimID.isEjected || (victimID.targetNick ?? victimID.nick ?? '') !== rec.nick || victimID.color !== rec.color || !this._lmSpecCellNear(rec, victimID)) return;
                if (rec.accId ? vAcc !== rec.accId : hasTracked) return;
            }
            if (eaterID.removed || eaterID.isFood || eaterID.isVirus || eaterID.isEjected || !(eaterID.size > 0)) return;
            var nowEaten = Date.now();
            var retireDead = (id: number): void => {
                if (tracked) delete tracked[id];
                if (rec.cellMass) delete rec.cellMass[id];
                if (rec.cellHist) delete rec.cellHist[id];
                if (rec.obsMass && !victimID._lmCanonId) delete rec.obsMass['i:' + id];
                (rec.retiredIds || (rec.retiredIds = {}))[id] = nowEaten;
            };
            var eAcc = (eaterID.accID || eaterID._garixAccountID || 0) | 0;
            var isSamePlayerMerge = t.accId
                ? (eAcc === t.accId)
                : (!eAcc && !(seenForeign && seenForeign[eaterID.id]) && (eaterID.targetNick ?? eaterID.nick ?? '') === t.nick && eaterID.color === t.color);
            if (isSamePlayerMerge) {
                var mergeTwins: number[] = [];
                if (victimID._lmMbTwin && victimID._lmMbTwin !== eaterID && !victimID._lmMbTwin.removed && twinEdgeValid(victimID, victimID._lmMbTwin)) {
                    mergeTwins.push(victimID._lmMbTwin.id);
                }
                if (tracked && icMap) {
                    for (var mtk in tracked) {
                        var mtr = icMap[mtk as unknown as number];
                        if (mtr && mtr !== eaterID && !mtr.removed && twinEdgeValid(victimID, mtr)) mergeTwins.push(mtr.id);
                    }
                }
                retireDead(victimID.id);
                for (var mi = 0; mi < mergeTwins.length; mi++) retireDead(mergeTwins[mi]);
                if (tracked) tracked[eaterID.id] = 1;
                if (t.cellHist) t.cellHist[eaterID.id] = { t: nowEaten, misses: 0, x: eaterID.x, y: eaterID.y, size: eaterID.size, mass: ~~((eaterID.targetSize > 0 ? eaterID.targetSize : eaterID.size) * (eaterID.targetSize > 0 ? eaterID.targetSize : eaterID.size) / 100), canon: eaterID._lmCanonId || undefined };
                if (canonTracked && eaterID._lmCanonId) canonTracked[eaterID._lmCanonId] = 1;
                if (t.cellMass) {
                    /* Keep merged eater mass inclusive so absorbing a same-player cell does not suppress future splits */
                    var etsz = eaterID.targetSize > 0 ? eaterID.targetSize : eaterID.size;
                    t.cellMass[eaterID.id] = ~~(etsz * etsz / 100);
                }
                if (t.obsMass && victimID._lmCanonId && victimID._lmCanonId !== eaterID._lmCanonId) delete t.obsMass['c:' + victimID._lmCanonId];
                if (t.obsMass) {
                    var etszO = eaterID.targetSize > 0 ? eaterID.targetSize : eaterID.size;
                    t.obsMass[eaterID._lmCanonId ? ('c:' + eaterID._lmCanonId) : ('i:' + eaterID.id)] = ~~(etszO * etszO / 100);
                }
                return;
            }
            var cs = this.cells || [];
            var isVisLive = (c: LmCell | null | undefined): c is LmCell => this._lmSpecDrawnLive(c);
            /* an eat record of the main socket is the cell's death, also of a copy hidden behind a tile's
             * drawn copy: that copy and every other observation of it (its Full Map twins, its canonical id)
             * are the dead cell, shown late, not a piece he lives on with (#146 LM-B24: returning here left
             * the follow on a copy the hide step hides next, and a late copy cancelled the pass) */
            var dead: Record<number, number> = {};
            dead[victimID.id] = 1;
            if (victimID._lmMbTwin && !victimID._lmMbTwin.removed && twinEdgeValid(victimID, victimID._lmMbTwin)) dead[victimID._lmMbTwin.id] = 1;
            if (tracked && icMap) {
                for (var dtk in tracked) {
                    var dtr = icMap[dtk as unknown as number];
                    if (dtr && !dtr.removed && twinEdgeValid(victimID, dtr)) dead[dtr.id] = 1;
                }
            }
            /* another distinct physical piece of his still eligible in view: he lives on (that eat was not of him) */
            var victimCanonAlive = false;
            var stillAlive = false;
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!c || c === victimID) continue;
                if (!c.removed && twinEdgeValid(c, victimID)) dead[c.id] = 1;
                if (dead[c.id] || (rec.retiredIds && rec.retiredIds[c.id]) || !isVisLive(c)) continue;
                if (victimID._lmCanonId && c._lmCanonId === victimID._lmCanonId) {
                    victimCanonAlive = true;
                    continue;
                }
                var cAcc = (c.accID || c._garixAccountID || 0) | 0;
                if (t.accId) {
                    if (cAcc === t.accId || (cAcc === 0 && (c.targetNick ?? c.nick ?? '') === t.nick && c.color === t.color &&
                        ((tracked && tracked[c.id]) || (c._lmCanonId && canonTracked && canonTracked[c._lmCanonId])))) stillAlive = true;
                }
                else if ((tracked && tracked[c.id]) || (c._lmCanonId && canonTracked && canonTracked[c._lmCanonId])) stillAlive = true;
            }
            for (var did in dead) retireDead(Number(did));
            if (victimID._lmCanonId && !victimCanonAlive) {
                if (canonTracked) delete canonTracked[victimID._lmCanonId];
                if (t.canonHist) delete t.canonHist[victimID._lmCanonId];
                if (t.obsMass) delete t.obsMass['c:' + victimID._lmCanonId];
            }
            if (stillAlive) return;
            if (t.watchKiller) { this._lmSpecCellStop(); return; }
            t.eater = eaterRawID;
            t.eatAt = nowEaten;
            t.next = this._lmSpecCellOf(eaterID);
            t.deadIds = dead;
            t.deadCanon = victimID._lmCanonId || undefined;
        },
        /* "Watch killer" (Game Over card, lmKiller.cellId): free spectate following the cell that ate
         * me. Not in view: that id is waited for (_lmSpecCellPos; the verified death position
         * meanwhile, or the spot held), never the biggest cell of his nick (#134 LM-B02: another
         * player of that nick was followed). */
        _lmWatchKiller() {
            const k = this._lmKiller;
            if (!k || !k.cellId || !k.cellRef || !(k.server || k.finalEat) || k.virus ||
                k.coordRev !== (this._lmCoordRev || 0) || !Number.isFinite(k.x) || !Number.isFinite(k.y) ||
                this.play || Date.now() < k.at || Date.now() - k.at >= 15000 ||
                (k.seq !== undefined && k.seq !== (this._connectSeq || 0)) ||
                (k.life !== undefined && k.life !== (this._lmLife || 0))) return false;
            if (lmMultiboxControlledPlayer() !== 1 || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) return false;
            var wkValid = (c: LmCell | null | undefined): c is LmCell => !!c && !c.removed && !c.isFood && !c.isVirus && !c.isEjected &&
                !c.isPlayerCell && !c.isPlayerCellMulti && c.size > 0;
            var wkGenOk = (c: LmCell | null | undefined): boolean => this._lmSpecGenOk(c);
            var wkVisOk = (c: LmCell | null | undefined): c is LmCell => this._lmSpecDrawnLive(c);
            var wkSeq = this._connectSeq || 0;
            var ic0 = this.indexedCells && this.indexedCells[k.cellId];
            if (window.application && typeof application.onSpectate === 'function' &&
                ($('#overlays').is(':visible') || (typeof application._lmGameOverMenuPending === 'function' && application._lmGameOverMenuPending()))) application.onSpectate();
            /* the killer is of this connection and this death: a callback above that connected again or
             * spawned leaves him (#146 LM-B52 pass 14a) */
            if ((this._connectSeq || 0) !== wkSeq || this.play || this._lmKiller !== k) return false;
            /* from World Spectate Q goes to the follow camera: Spectate first leaves it */
            var _lmWasWorld = !!this._isWorldSpectating;
            if ((!this.isSpectateEnabled || _lmWasWorld) && !this.isFreeSpectate) {
                if (this.sendSpectate() === false && _lmWasWorld) return false;
            }
            /* both stop a previous follow (set again below); the main connection's sendFreeSpectate
             * toggles (no argument): only from off, or Watch killer turned free spectate off */
            if (!this.isFreeSpectate) this.sendFreeSpectate();
            /* a refused send (no socket, Sigmally's toggle still pending) left free spectate off: nothing is
             * followed, the card stays (#146 LM-B52) */
            if (!this.isFreeSpectate || (this._connectSeq || 0) !== wkSeq || this.play || this._lmKiller !== k) return false;
            var ic = this.indexedCells && this.indexedCells[k.cellId];
            var wkMatch = (c: LmCell | null | undefined): boolean => !!c &&
                ((c.targetNick ?? c.nick ?? '') === k.nick || c === k.cellRef) &&
                !c.isPlayerCell && !c.isPlayerCellMulti &&
                !(typeof lmMbOwnUnitCell === 'function' && lmMbOwnUnitCell(c, c.id)) &&
                !(k.accId && (c.accID || c._garixAccountID || 0) && (c.accID || c._garixAccountID || 0) !== k.accId) &&
                !(k.canonId && c._lmCanonId && c._lmCanonId !== k.canonId) &&
                (c === k.cellRef || (!!k.canonId && c._lmCanonId === k.canonId) ||
                    (!!k.cellRef && !!k.cellRef._lmMbPosDup && !k.cellRef._lmMbAmb && k.cellRef._lmMbTwin === c && wkGenOk(k.cellRef)));
            var icOk = wkValid(ic) && wkGenOk(ic) && wkMatch(ic) && (!ic0 || ic === ic0);
            var best: LmCell | null = icOk && wkVisOk(ic) ? ic : null;
            if (!best && icOk && ic._lmCanonId) {
                var wcs = this.cells || [];
                for (var wi = 0; wi < wcs.length; wi++) {
                    var wc = wcs[wi];
                    if (wkVisOk(wc) && wkMatch(wc) && wc._lmCanonId === ic._lmCanonId) { best = wc; break; }
                }
            }
            /* no canonical id: the drawn twin the hide step linked to the hidden killer cell (#146 B23/B24-R1) */
            if (!best && icOk && ic._lmMbPosDup && !ic._lmMbAmb) {
                var wtw = ic._lmMbTwin;
                if (wkVisOk(wtw) && wkMatch(wtw)) best = wtw;
            }
            this._lmSpecLb = null; /* one follow at a time */
            var vx = Number.isFinite(this.viewXTrue) ? this.viewXTrue : (this.playerX || 0), vy = Number.isFinite(this.viewYTrue) ? this.viewYTrue : (this.playerY || 0);
            var now = Date.now();
            var original = wkValid(ic0) && wkGenOk(ic0) && wkMatch(ic0) ? ic0 : undefined;
            var wkCanon = k.canonId || (icOk && ic._lmCanonId) || (original && original._lmCanonId) || 0;
            var wkCanonMap: Record<number, number> | undefined = wkCanon ? {} : undefined;
            if (wkCanonMap) wkCanonMap[wkCanon] = 1;
            /* The spectate transition can move the camera to the leader. Keep the death
             * observation in its original coordinate revision, not the new camera centre. */
            if (k.coordRev === (this._lmCoordRev || 0) && Number.isFinite(k.x) && Number.isFinite(k.y)) {
                vx = k.x!; vy = k.y!;
            } else if (icOk && Number.isFinite(ic.x) && Number.isFinite(ic.y)) {
                vx = ic.x; vy = ic.y;
            }
            if (best) { vx = best.x; vy = best.y; }
            else if (!(k.coordRev === (this._lmCoordRev || 0) && Number.isFinite(k.x) && Number.isFinite(k.y)) && !icOk) {
                // A local eat with no usable position must not steer to the leader.
                return false;
            }
            this._lmSpecCell = {
                id: k.cellId, nick: best ? (best.targetNick ?? best.nick ?? '') : k.nick || '', anyColor: true, canonIds: wkCanonMap,
                killerCanon: (best && best._lmCanonId) || wkCanon || undefined,
                killerCell: best || k.cellRef || original || (icOk ? ic : undefined),
                accId: k.accId, x: vx, y: vy, mass: ~~k.mass, at: now, startedAt: now, wait: 4000,
                provisional: false, seq: this._connectSeq || 0, coordRev: this._lmCoordRev || 0,
                watchKiller: true
            };
            return true;
        }
    });
    window._lmCore_follow_target = true;
})();
