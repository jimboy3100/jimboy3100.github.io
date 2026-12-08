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
            legendmod.drawCommander2 = true;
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
         * Not while a multibox unit plays on (Q is blocked then too). True when free spectate is on. */
        _lmSpecFree() {
            if (this.play) return false;
            /* before the free spectate answer: a follow started (leaderboard, hotkey, cell pick) while
             * a multibox unit has the focus or steers is refused in free spectate too (LM-B17); a
             * follow already running is kept */
            if (lmMultiboxControlledPlayer() !== 1 || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) return false;
            if (this.isFreeSpectate) return true;
            if (!this.isSpectateEnabled && !this._isWorldSpectating) return false;
            /* from World Spectate Q goes to the follow camera: Spectate first leaves it */
            if (this._isWorldSpectating) this.sendSpectate();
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
        /**
         * @param {number} x
         * @param {number} y
         */
        _lmSpecCellPick(x: number, y: number) {
            var cs = this.cells || [], best = /** @type {LmCell | null} */ ((null) as LmCell | null);
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || !(c.size > 0)) continue;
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
            var t = this._lmSpecCell;
            if (!t) return null;
            /* a follow is of its connection (_connectSeq): on the next server its nick is someone else's */
            if (this.play || !this.isFreeSpectate || (t.seq || 0) !== (this._connectSeq || 0)) { this._lmSpecCellStop(); return null; }
            var now = Date.now(), cs = this.cells || [], ws = 0, wx = 0, wy = 0;
            /* Watch killer: the killer's cell id until it is seen, then its nick + colour like a click,
             * from where that cell is */
            if (t.id) {
                var ic = this.indexedCells && this.indexedCells[t.id];
                if (ic && !ic.removed && !ic.isFood && !ic.isVirus && !ic.isEjected && ic.size > 0) {
                    t.nick = ic.nick || ''; t.color = ic.color; t.id = 0; t.anyColor = false; t.wait = 0;
                    t.x = ic.x; t.y = ic.y; t.mass = ~~(ic.size * ic.size / 100);
                }
            }
            /* his cells: his nick and colour near where he was (_lmSpecCellNear, #134 LM-B01) */
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || !(c.size > 0)) continue;
                if ((c.nick || '') !== t.nick || (t.anyColor ? !t.nick : c.color !== t.color) || !this._lmSpecCellNear(t, c)) continue;
                var w = c.size * c.size;
                ws += w; wx += c.x * w; wy += c.y * w;
            }
            if (ws > 0) {
                t.x = wx / ws; t.y = wy / ws; t.mass = ~~(ws / 100); t.at = now; t.vd = null;
                /* still in view: an eat before was not of his last cell */
                t.next = null;
            } else if (t.next && now - (t.eatAt || 0) < 2000 && (t.next.seq || 0) === (this._connectSeq || 0)) {
                /* his last cell in view was eaten (_lmSpecCellEaten): the eater is followed now, as
                 * if clicked; by its cell when it is still here, else by its nick and colour */
                var nt = t.next, ec = this.indexedCells && this.indexedCells[t.eater || 0];
                if (ec && !ec.removed && !ec.isFood && !ec.isVirus && !ec.isEjected && ec.size > 0) nt = this._lmSpecCellOf(ec);
                nt.at = now;
                this._lmSpecCell = nt;
                return nt;
            } else {
                /* out of view: the one leaderboard ghost with the same nick (lmGhostOfName /
                 * lmGhostName: the list's own row, not the current board's row of its rank); two
                 * ghosts of that nick: either may be his, so the last spot is held (never the first
                 * of the list); none: the last spot is held for 2 s */
                var _lmExp = typeof lmGhostListExpired === 'function' && lmGhostListExpired(this, now);
                var gj = t.nick && !_lmExp ? lmGhostOfName(this, t.nick) : -1;
                var g = gj >= 0 ? this.ghostCells[gj] : null;
                /* a free camera still on its way there holds the spot too: free spectate starts
                 * elsewhere (Expanding Land: at the biggest player, then 35 units a tick), and a
                 * player clicked far away in World Spectate was dropped after 2 s on the way */
                var _lmVd = Number.isFinite(this.viewXTrue) && Number.isFinite(this.viewYTrue) ? Math.abs(t.x - this.viewXTrue) + Math.abs(t.y - this.viewYTrue) : null;
                if (_lmVd != null && t.vd != null && _lmVd < t.vd - 1) t.at = now;
                t.vd = _lmVd;
                if (g) { t.x = g.x; t.y = g.y; if (g.mass) t.mass = g.mass; t.at = now; }
                else if (gj === -2) t.at = now;
                else if (now - t.at > (t.wait || 2000)) {
                    if (t.id && window.toastr) toastr.info(_lmTH('watchKillerGone', ''));
                    this._lmSpecCellStop(); return null;
                }
            }
            return t;
        },
        _lmSpecCellStop() {
            this._lmSpecCell = null;
        },
        /* The follow of a player by one of his cells (its nick and colour, its centre and mass now):
         * a click on him, Watch killer's killer in view and the eater the follow passes to. */
        /** @param {LmCell} c */
        _lmSpecCellOf(c: LmCell): LmSpecCellRecord {
            return { nick: c.nick || '', color: c.color, x: c.x, y: c.y, mass: ~~(c.size * c.size / 100), at: Date.now(), seq: this._connectSeq || 0 };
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
            var t = this._lmSpecCell;
            if (!t || t.id || this.play || !this.isFreeSpectate || (t.seq || 0) !== (this._connectSeq || 0)) return;
            if (victimID.isFood || victimID.isVirus || victimID.isEjected || (victimID.nick || '') !== t.nick || victimID.color !== t.color || !this._lmSpecCellNear(t, victimID)) return;
            if (eaterID.removed || eaterID.isFood || eaterID.isVirus || eaterID.isEjected || !(eaterID.size > 0)) return;
            if ((eaterID.nick || '') === t.nick && eaterID.color === t.color) return;
            /* another cell of his still in view: he lives on (that eat was not of him) */
            var cs = this.cells || [];
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!c || c === victimID || c.removed || c.isFood || c.isVirus || c.isEjected || !(c.size > 0)) continue;
                if ((c.nick || '') === t.nick && c.color === t.color && this._lmSpecCellNear(t, c)) { t.next = null; return; }
            }
            t.eater = eaterRawID;
            t.eatAt = Date.now();
            t.next = this._lmSpecCellOf(eaterID);
        },
        /* "Watch killer" (Game Over card, lmKiller.cellId): free spectate following the cell that ate
         * me; when it is gone, the killer's biggest visible cell (or leaderboard entry) by nick. */
        _lmWatchKiller() {
            var k = this._lmKiller;
            if (!k || !k.cellId || k.virus || this.play) return false;
            if (lmMultiboxControlledPlayer() !== 1 || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) return false;
            /** @param {LmCell | null | undefined} c */
            var live = function (c: LmCell | null | undefined) { return !!(c && !c.removed && !c.isFood && !c.isVirus && !c.isEjected && c.size > 0); };
            var cs = this.cells || [], ic = this.indexedCells && this.indexedCells[k.cellId], best = live(ic) ? ic : null;
            if (!best && k.nick) {
                for (var i = 0; i < cs.length; i++) if (live(cs[i]) && cs[i].nick === k.nick && (!best || cs[i].size > best.size)) best = cs[i];
            }
            if (window.application && typeof application.onSpectate === 'function' && $('#overlays').is(':visible')) application.onSpectate();
            /* from World Spectate Q goes to the follow camera: Spectate first leaves it */
            if ((!this.isSpectateEnabled || this._isWorldSpectating) && !this.isFreeSpectate) this.sendSpectate();
            /* both stop a previous follow (set again below); the main connection's sendFreeSpectate
             * toggles (no argument): only from off, or Watch killer turned free spectate off */
            if (!this.isFreeSpectate) this.sendFreeSpectate();
            this._lmSpecLb = null; /* one follow at a time */
            var vx = Number.isFinite(this.viewXTrue) ? this.viewXTrue : (this.playerX || 0), vy = Number.isFinite(this.viewYTrue) ? this.viewYTrue : (this.playerY || 0);
            this._lmSpecCell = best ? this._lmSpecCellOf(best) :
                /* not in view yet: wait up to 4 s for that id (or a cell / leaderboard entry with the nick) */
                { id: k.cellId, nick: k.nick || '', anyColor: true, x: vx, y: vy, mass: ~~k.mass, at: Date.now(), wait: 4000, seq: this._connectSeq || 0 };
            return true;
        }
    });
    window._lmCore_follow_target = true;
})();
