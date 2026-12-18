// @ts-check
/* world-session.js: world flush (flushCellsData) and the multibox / spectator socket stops (_lmMbStop, flushSpecsData).
 * Extracted from LMexpress/engine/core/world/economy-handlers.js; the spectator mode controller moved to
 * spectator/spect-controller.js, the map borders to world/map-bounds.js and isInView to world/world-state.js (#80 B1).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var drawRender = window.drawRender;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /** @param {boolean=} preserveMapGeometry */
        /* resync (#266 FX-WORLD-06): an Expanding Land ClearAll resync (_lmOp18): the camera stays where it is
         * (reset to 0 it glided again from the map centre) and a living player's own cell ids stay (world reset
         * 'el-resync') */
        flushCellsData(preserveMapGeometry?: boolean, resync?: boolean): void | false {
            /* #146 RA-01-01: synchronous listeners may establish another connection. */
            var flushSock = this.socket, flushSeq = this._connectSeq;
            /*
             * Called without an argument only for connection changes (connect,
             * socket error/close). Packet-driven flushes (ClearAll 18/20,
             * Expanding Land respawn) pass a boolean and must keep the multibox
             * and spectator sockets alive.
             */
            var _connectionLevelFlush = arguments.length === 0;
            /* #137 gap 1: the multibox units' part in a connection-level flush of the main connection
             * (_lmFlushConnection, the decision _lmMbCarryFor): 'keep' (its socket was lost or opens again
             * on the same server: the units keep their sockets and cells, and their anchor, the map
             * geometry, stays, the camera too), 'move' (another server of the same game: the units
             * reconnect there), '' (the session ends: every unit closes, as before) */
            var carry: LmMbCarry = _connectionLevelFlush && this === window.legendmod && (this._lmMbCarry === 'keep' || this._lmMbCarry === 'move') ? this._lmMbCarry : '';
            /* Consume the decision before callbacks can start another connection flush. */
            if (carry) this._lmMbCarry = '';
            var keep = carry === 'keep';
            preserveMapGeometry = keep || preserveMapGeometry === true;
            this.time = Date.now(); // prevent stale timestamp on first frame after switch
            /* Expanding Land keeps its border only through its packet flushes (ClearAll resync, respawn:
             * preserveMapGeometry); its connection-level flush (onClose / onError run it before the flag is
             * reset) resets the geometry below, so the border is no longer valid either */
            /* #266 FX-WORLD-03: agar.io sends its full border only at the handshake: a ClearAll on the same socket keeps
             * it (the view rects that follow used to become the map). Decided here, once: the border stays fixed (it was
             * cleared here and set again below) */
            var _lmKeepFull = !preserveMapGeometry && !_connectionLevelFlush && !LM.isLegendWorld && this.connectionIntegrity &&
                this.serverType !== 'deltio' && this.serverType !== 'raga' && this._lmFullBorderNow();
            if ((!LM.isLegendWorld || !preserveMapGeometry) && !keep && !_lmKeepFull) {
                this.mapOffsetFixed = false;
                LM.mapOffsetFixed = false;
                if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = false;
            }
            if (_connectionLevelFlush) {
                /* back to P1 through the selection operation (automatic, no spawn: lmSetMbUnit); with the
                 * units kept the focus stays (P1's lost life: onClose, _lmMbMainLost) */
                if (keep) { /* no session reset */ }
                else {
                    if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
                    else lmSetMbUnit(0);
                    if (this === window.legendmod && typeof window !== 'undefined') window.lmFullMapLastPlan = null;
                }
                if (this.socket !== flushSock || this._connectSeq !== flushSeq) return false;
                /* the Expanding Land spawn gate (onPlay) waits for opcode 32 of this connection:
                 * left on, it dropped the next connection's world updates for up to 3 s and its
                 * opcode 32 wiped that world */
                this._spawnTransitGate = false;
                if (this._spawnGateTimer) {
                    clearTimeout(this._spawnGateTimer);
                    this._spawnGateTimer = null;
                }
            }
            /* the life ends with its connection (server change, lost connection, practice arena):
             * the score (best mass of the life) was only reset by a death, so the next life showed
             * and recorded the old life's best; its start is cleared at once (the 1 s check misses
             * a spawn on the new connection within a second) */
            if (_connectionLevelFlush && this === window.legendmod) {
                this.playerScore = 0;
                this.playerMass = 0;
                this._lmSndPrevCount = 0;
                this._lmSndSpawnAt = 0;
                this._lmMassMilestoneTop = 0;
                if (window.application) {
                    /* #253 ROOT-A01-03 / ROOT-A02-10: P1's life ends (its owner, app-life-events.ts) */
                    if (typeof window.application._lmP1LifeEnd === 'function') window.application._lmP1LifeEnd();
                    if (!keep && typeof application._lmResetAudioSession === 'function') application._lmResetAudioSession('flush');
                    if (!keep && typeof application._lmDisposeChatMedia === 'function') {
                        application._lmDisposeChatMedia(typeof document !== 'undefined' ? document.getElementById('toast-container') : null);
                        application._lmDisposeChatMedia(typeof document !== 'undefined' ? document.getElementById('chat-box') : null);
                    }
                }
                lmTimeAlive(this, -1);
                if (this.socket !== flushSock || this._connectSeq !== flushSeq) return false;
            }
            /* Reset camera so the render view doesn't stay at the old server's position.
             * Without this, the camera drifts slowly (1/30 per frame) to the new view
             * which causes "ghost" old content when the tab is backgrounded. */
            /* A packet flush (ClearAll, a respawn wipe) of the main socket while the multibox frame owns the
             * camera (getMultiboxFrame: a unit you control, the middle of the players) leaves it there: the
             * surviving players' camera does not jump to the map origin (#146 LM-B43) */
            var mbCam = !_connectionLevelFlush && this === window.legendmod && typeof drawRender !== 'undefined' && drawRender &&
                typeof drawRender.getMultiboxFrame === 'function' && !!drawRender.getMultiboxFrame(this.playerSize);
            if (typeof drawRender !== 'undefined' && !keep && !mbCam && !resync) {
                drawRender.camX = 0;
                drawRender.camY = 0;
                /* Invalidate cached grid pattern — canvas context may change on reconnect */
                drawRender._staticGridPattern = null;
            }
            /* the world collections, the cell identities, the colours per nick and the jelly index:
             * their one reset (_lmWorldReset below); a ClearAll or respawn flush keeps the multibox
             * and spectator sockets' cells */
            this._lmWorldReset(keep ? 'main-lost' : _connectionLevelFlush ? 'connection' : resync && this.play ? 'el-resync' : 'connection-keep-spect',
                keep ? 'main connection lost, units kept' : _connectionLevelFlush ? 'connection flush' : 'packet flush');
            if (this.socket !== flushSock || this._connectSeq !== flushSeq) return false;
            /* the Sticky cell target (a cell id) was of this world: the next one (a server change,
             * ClearAll, a respawn wipe) reuses ids, and its ring and right-button aim went to
             * whatever cell got that id */
            if (this === window.legendmod) this.selected = null;
            var flushWorld = this.indexedCells;
            /* the merge timing of the cells that left ends here, also when no accepted update
             * follows (ClearAll, a respawn flush, a connection change; the units: their own flush) */
            if (window._lmHooks) window._lmHooks.emit('worldFlush', { conn: this, connectionLevel: _connectionLevelFlush });
            if (this.socket !== flushSock || this._connectSeq !== flushSeq || this.indexedCells !== flushWorld) return false;
            /* Clear stale server-color → team-color mappings to prevent
             * colors from a previous server leaking into a new one */
            if (this._colorByRawMap) this._colorByRawMap.clear();
            if (this._colorByRawNick) this._colorByRawNick.clear();
            /* LB-R18: a new connection (connect() and Practice raise _connectSeq before this) drops
             * the old list's expiry timer; a closed socket keeps it, so its emptied list blanks the
             * data column once */
            if (this._lmLbExpT && this._lmLbExpSeq !== (this._connectSeq || 0)) {
                clearTimeout(this._lmLbExpT);
                this._lmLbExpT = null;
            }
            this.ghostCells = [];
            /* The main observation store was replaced above (_lmWorldReset); invalidate published viewport coverage
             * immediately instead of letting the previous bounding box linger until the next frame. */
            if (this === window.legendmod) {
                this.srvViewMinX = this.srvViewMinY = this.srvViewMaxX = this.srvViewMaxY = NaN;
                if (typeof _lmFoodBox !== 'undefined') {
                    _lmFoodBox.arr = null;
                    _lmFoodBox.len = 0;
                    _lmFoodBox.ok = false;
                    _lmFoodBox.rev++;
                }
            }
            /* Only a connection-level flush resets the multibox units. A ClearAll packet or
             * the Expanding Land respawn flush keeps their sockets, so their own-cell IDs
             * and spectate state must survive (they come back only with opcode 32). */
            if (_connectionLevelFlush && typeof spects !== "undefined" && spects) {
                for (var s = 0; s < spects.length; s++) {
                    /* a unit kept (#137 gap 1) keeps its cells; a moving one flushes them with its lost socket (_lmServerMove) */
                    if (carry && spects[s] && spects[s].player) continue;
                    if (spects[s]) spects[s]._lmCamLast = undefined; /* B007: the held camera box ends with the main session */
                    /* one that throws must not keep the flush below (flushSpecsData) from closing them all */
                    if (spects[s] && typeof spects[s].flushCellsData === "function") {
                        try { spects[s].flushCellsData(); } catch (e) { console.error('[SPECT] flush of connection ' + spects[s].number + ' failed:', e); }
                        if (this.socket !== flushSock || this._connectSeq !== flushSeq || this.indexedCells !== flushWorld) return false;
                    }
                }
            }
            /*
             * A ClearAll packet is primarily an entity-store reset.
             *
             * Expanding Land has a dynamic authoritative border.  During an
             * in-session tab resync, resetting that border to ±7071 corrupts the
             * current tier until the server happens to resize the map again.
             *
             * Real connection/server changes still call flushCellsData() without
             * preserveMapGeometry, so stale borders are still removed there.
             */
            /* the full border kept (decided above, FX-WORLD-03): its geometry again, fixed (no longer cleared first) */
            if (_lmKeepFull) {
                this._lmApplyFullBorder(_lmKeepFull.minX, _lmKeepFull.minY, _lmKeepFull.maxX, _lmKeepFull.maxY);
                this.mapOffsetFixed = true;
                this.viewX = this.mapMidX;
                this.viewY = this.mapMidY;
            } else if (!preserveMapGeometry) {
                if (this.connectionIntegrity) {
                    this.mapMinX = 0;
                    this.mapMinY = 0;
                    this.mapMaxX = 14142;
                    this.mapMaxY = 14142;
                    this.mapMidX = 7071;
                    this.mapMidY = 7071;
                    this.mapOffsetX = -7071;
                    this.mapOffsetY = -7071;
                } else {
                    this.mapMinX = -7071;
                    this.mapMinY = -7071;
                    this.mapMaxX = 7071;
                    this.mapMaxY = 7071;
                    this.mapMidX = 0;
                    this.mapMidY = 0;
                    this.mapOffsetX = 0;
                    this.mapOffsetY = 0;
                }

                this.viewX = (this.mapMinX + this.mapMaxX) / 2;
                this.viewY = (this.mapMinY + this.mapMaxY) / 2;
            }
            this.Waves = [];

            /* the anchor of the units kept (#137 gap 1): the main centre and scale their transforms use now,
             * recorded once until the next connection's border re-anchors them (_lmMbReattach); any other
             * connection-level flush drops it */
            if (_connectionLevelFlush && this === window.legendmod) {
                if (!keep) this._lmMbAnchor = null;
                else if (!this._lmMbAnchor && typeof lmMainCentre === 'function' && typeof lmMainScale === 'function') {
                    this._lmMbAnchor = { cx: lmMainCentre(0), cy: lmMainCentre(1), kx: lmMainScale(0), ky: lmMainScale(1) };
                }
            }

            //for SPECT
            //this.ghostCellsStep = 0;
            if (_connectionLevelFlush) {
                this.flushSpecsData(carry);
            }
        },
        /* #137 gap 1: a connection-level flush of the main connection with the units' part carry (see
         * flushCellsData; _lmMbCarry is consumed at entry and cleared on exit) */
        _lmFlushConnection(carry: LmMbCarry) {
            this._lmMbCarry = carry;
            try { this.flushCellsData(); } finally { this._lmMbCarry = ''; }
        },
        /* #137 gap 1, the one decision of the units' part when the main connection's socket ends (next
         * undefined: lost, ws-lifecycle.js onClose / onError) or is replaced by connect(next) of server
         * type nextType (asked before the old socket and ws go). '': no unit, the current server one where
         * units do not play (Spect._lmNoUnitServer: a private room, a replay, Practice, Sigmally, Senpa) or
         * a replay rebuilt; lost: 'keep'; next: '' for another game or account domain (nextType not
         * LM.serverType), Sigmally / Senpa, a private room, a replay or Practice, 'keep' for the same URL,
         * 'move' for another server of the same game (another arena, mode, region or party) and for the same
         * URL after a version change made the units' handshake stale (_lmMbHandshakeChanged: read and
         * cleared by every connect's decision) (multibox README "Main connection lost, server change"). */
        _lmMbCarryFor(next?: string, nextType?: LmServerType): LmMbCarry {
            var hsStale = false;
            if (next !== undefined && this === window.legendmod) {
                hsStale = this._lmMbHsStale === true;
                this._lmMbHsStale = false;
            }
            if (this !== window.legendmod || window._lmReplayQuiet || typeof lmMbUnits !== 'function') return '';
            var units = lmMbUnits(), any = false;
            for (var i = 0; i < units.length && !any; i++) any = !!units[i] && !units[i]._lmRemoved;
            if (!any) return '';
            if (typeof Spect !== 'undefined' && typeof Spect._lmNoUnitServer === 'function' && Spect._lmNoUnitServer()) return '';
            if (next === undefined) return 'keep';
            if (!next || nextType !== this.serverType || nextType === 'sigmally' || nextType === 'senpa') return '';
            if ((typeof window._lmIsRoomUrl === 'function' && window._lmIsRoomUrl(next)) || next.indexOf('lm-practice:') === 0 ||
                (typeof _lmAddrParts === 'function' && _lmAddrParts(next).host === 'imsolo.pro.replay')) return '';
            return next === this.ws && !hsStale ? 'keep' : 'move';
        },
        /* #137 gap 1: the handshake every unit opened its socket with changed (master: the client, x-support
         * or protocol version, before its reconnect(true)): the next connect moves the units (they reopen
         * with the new one) instead of keeping them on the same URL (_lmMbCarryFor) */
        _lmMbHandshakeChanged() {
            this._lmMbHsStale = true;
        },
        /* #137 gap 1: P1's life ended while the units keep their sockets ('keep': its socket lost, onClose,
         * or a reconnect to the same server, _lmConnResetLink). The focus on P1 goes to a living unit
         * (lmMbFallbackUnit 'disconnect': automatic, never a spawn; one not placed yet takes it later,
         * lmMbFocusLater). P1's life input (Pause, permanent feed, the aim lock: application._lmLifeInputEnd)
         * ends with its life unless you steer a living unit, as onPlayerDeath; a focus that moved ended it
         * already (lmSetMbUnit). true while one of ours still lives (no death menu: lmMbDeathMenuDue). */
        _lmMbMainLost(): boolean {
            var before = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0;
            var reg = typeof lmMbPlayers !== 'undefined' && typeof lmMbPlayers.selectPlayer === 'function' && typeof lmMbFallbackUnit === 'function';
            if (reg && !before) {
                var n = lmMbFallbackUnit(this, 'disconnect');
                if (n) lmMbPlayers.selectPlayer(n, 'disconnect');
            }
            var f = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0;
            var steer = f && typeof getActiveSpect === 'function' ? getActiveSpect(f) : null;
            var app = window.application;
            if (f === before && !(steer && typeof lmMbAlive === 'function' && lmMbAlive(steer)) && app && typeof app._lmLifeInputEnd === 'function') {
                try { app._lmLifeInputEnd(true); } catch (e) { console.error('[LM] life input end of P1 failed:', e); }
            }
            return !!reg && typeof lmMbDeathMenuDue === 'function' && !lmMbDeathMenuDue();
        },
        /* #137 gap 1: the main connection's first border after the units were kept (LM.addSpect, before
         * the borders units kept pending): every kept unit with a fixed frame placed its cells against the
         * recorded anchor (_lmMbAnchor) and is reprojected to the new main centre and scale (affine:
         * exact). Its orientation state stays (multibox README "Main connection lost, server change").
         * Every kept unit that had given up reconnecting meanwhile (FAILED) tries again here, once per
         * such reconnect (Spect#_lmReviveGaveUp: its own reconnect, a new budget; _lmMbRevived counts them).
         * Returns how many units were reprojected; the anchor goes either way. */
        _lmMbReattach(): number {
            var a = this._lmMbAnchor, n = 0, revived = 0;
            /** @type {{ u: LmMbUnit, old: LmSpectXf } | null} */
            var moved: { u: LmMbUnit, old: LmSpectXf } | null = null;
            this._lmMbAnchor = null;
            if (!a || typeof lmMbUnits !== 'function') return 0;
            var units = lmMbUnits();
            for (var i = 0; i < units.length; i++) {
                var u = units[i];
                if (!u || u._lmRemoved) continue;
                if (typeof u._lmReviveGaveUp === 'function') {
                    try { if (u._lmReviveGaveUp()) { revived++; continue; } } catch (e) { console.error('[SPECT] reconnect of unit ' + u.number + ' failed:', e); }
                }
                if (!u.mapOffsetFixed) continue;
                var old = u._lmXf();
                old.mx = a.cx; old.my = a.cy; old.mkx = a.kx; old.mky = a.ky;
                try { u._lmReproject(old); n++; if (!moved) moved = { u: u, old: old }; } catch (e) { console.error('[SPECT] re-anchoring of unit ' + u.number + ' failed:', e); }
            }
            /* the drawn place of everything else of the display moves with them in the same step (#146 LM-B47):
             * the cursor (a unit's cursor loop can send before the next frame recomputes it: the same mouse
             * place aimed elsewhere), the camera and the view centre. The main frame's change is the same
             * for every unit (their own raw frame cancels out), so the first one reprojected gives it. */
            if (moved) {
                var nT = moved.u._lmXf(), oT = moved.old;
                var mvX = function (v: number) { return lmXfFwd(lmXfInv(v, 0, oT), 0, nT); };
                var mvY = function (v: number) { return lmXfFwd(lmXfInv(v, 1, oT), 1, nT); };
                if (Number.isFinite(this.cursorX) && Number.isFinite(this.cursorY)) { this.cursorX = mvX(this.cursorX); this.cursorY = mvY(this.cursorY); }
                if (Number.isFinite(this.viewX) && Number.isFinite(this.viewY)) { this.viewX = mvX(this.viewX); this.viewY = mvY(this.viewY); }
                if (typeof drawRender !== 'undefined' && drawRender && Number.isFinite(drawRender.camX) && Number.isFinite(drawRender.camY)) {
                    drawRender.camX = mvX(drawRender.camX);
                    drawRender.camY = mvY(drawRender.camY);
                }
            }
            if (n && typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
            this._lmMbRevived = revived;
            if (revived) console.log('[SPECT] ' + revived + ' multibox unit(s) that had given up reconnect with the main connection');
            return n;
        },
        /* The world reset: the one place that empties the world collections (indexedCells, cells,
         * food with the per-connection index and food list, viruses, playerCells, playerCellIDs with
         * _playerCellIDSet, removedCells), the colours per nick (cellcolors), the cell identities
         * (_lmCellIdentity), the jelly point grid with the frame's jelly list (the PixiJS frame draws
         * from these collections and keeps no cell of its own), and for a replay the ghost list's
         * board rows (_lmGhostRows) and the world epoch (_lmProtoEpoch). why: what asked for it
         * (kept in _lmWorldResetLast with the scope).
         * scope
         *   'connection'             a connection change (flushCellsData without an argument: connect,
         *                            socket error or close, Practice): everything of the old server
         *                            goes, also the colours per nick (on the next server the same nick
         *                            is mostly someone else, and a colour once wrong stayed for the
         *                            whole page) and the cell identities (an Expanding Land client
         *                            empties its map, elsewhere they exist only from a multibox death
         *                            switch on this connection and go). The world epoch stays: a new
         *                            connection raises _connectSeq and a late reply also checks its
         *                            socket.
         *   'connection-keep-spect'  a packet flush of this socket (ClearAll 18/20, the Expanding Land
         *                            respawn wipe): only this socket's world goes. On the main client
         *                            the multibox and spectator sockets' cells, pellets and viruses
         *                            stay (their servers cleared nothing and each sends a pellet, a
         *                            virus, a name once; dropped, a static Full Map tile showed no
         *                            food, viruses or names again) and so do the units' own cells
         *                            (playerCellsMulti). The colours per nick and the cell identities
         *                            stay (the server still counts those cells as ours).
         *   'replay'                 a replay starts or Replay Studio seeks (lmReplayResetWorld):
         *                            every collection, the colours per nick and the cell identities go
         *                            (the cells come again from the first packet, as a ClearAll does),
         *                            the ghost list's board rows were of the world before (no ghost is
         *                            anybody's until the next list, lmGhostRowLevel 0), and the world
         *                            epoch rises (AP-01: a compressed 102 message still inflating
         *                            belongs to the world before, onMobileData drops its reply; the
         *                            merge timing readers see the new epoch as unknown).
         *   'main-only'              the main connection's world goes while its socket stays open and
         *                            nothing was cleared by the server: Play under the spawn gate
         *                            (onPlay: the spectate view before the spawn) and the main
         *                            player's death beside a living multibox unit (onPlayerDeath).
         *                            The multibox and spectator sockets' cells, pellets, viruses and
         *                            fading removed cells stay (with their slots, _removedIdx), and so
         *                            do the units' own cells (playerCellsMulti), the own cell ids, the
         *                            colours per nick and the per-connection index. The identity keep
         *                            rule: the server still counts the main cells as ours and sends
         *                            them later as plain updates (no colour, skin or name), so what
         *                            each player cell was added with is kept in the cell identities
         *                            first (updateCells _lmIdMem; on agar.io, same record format, the
         *                            map starts here; Expanding Land keeps them anyway).
         *   'main-lost'              #137 gap 1: the main connection's socket was lost or opens again on
         *                            the same server while the multibox units keep theirs
         *                            (flushCellsData 'keep'): its world goes as in 'connection' (its
         *                            cell identities too: per-connection packet metadata), the units'
         *                            cells, pellets, viruses and fading removed cells stay as in
         *                            'main-only', and the colours per nick stay (the same server).
         *   'spawn-gate'             #266 FX-WORLD-07: the spawn gate ends (opcode 32 under the Expanding Land
         *                            spawn gate, _lmOp32): as 'main-only' (the stale world of the gate goes,
         *                            the units' cells and the own cell ids stay), without its identity keep
         *                            (the server adds every cell again with its colour, skin and name) and
         *                            without dropping the pending spawn effect (this is that spawn).
         *   'el-resync'              #266 FX-WORLD-06: an Expanding Land ClearAll resync (opcode 18) while P1
         *                            lives: as 'connection-keep-spect', and the own cell ids stay (the server
         *                            sends opcode 32 only at a spawn or split; the cells come back with the
         *                            same ids). */
        /**
         * @param {LmWorldResetScope} scope
         * @param {string} why
         */
        _lmWorldReset(scope: LmWorldResetScope, why: string) {
            if (scope !== 'connection' && scope !== 'connection-keep-spect' && scope !== 'replay' && scope !== 'main-only' && scope !== 'main-lost' &&
                scope !== 'spawn-gate' && scope !== 'el-resync') throw new Error('[world] unknown reset scope: ' + scope);
            var gate = scope === 'spawn-gate', resync = scope === 'el-resync';
            var mainOnly = scope === 'main-only' || gate, mainLost = scope === 'main-lost';
            var keepSp = mainOnly || ((scope === 'connection-keep-spect' || resync || mainLost) && this === window.legendmod);
            /** @param {LmCell | null | undefined} c */
            var isSp = function (c: LmCell | null | undefined) { return c && typeof c.spectator === 'number' && c.spectator > 0; };
            /** @type {Record<string, LmCell | null | undefined>} */
            var idx: Record<string, LmCell | null | undefined> = this.indexedCells || {};
            if (mainOnly && !gate) {
                /* the identity keep rule (before the main cells leave the index) */
                /** @type {Map<number, LmCellIdentity> | null} */
                var idKeep: Map<number, LmCellIdentity> | null = this._lmCellIdentity ||
                    (this.connectionIntegrity && !this.isLegendWorld ? (this._lmCellIdentity = new Map()) : null);
                if (idKeep) {
                    for (var ik in idx) {
                        var dc = idx[ik];
                        if (!dc || isSp(dc) || dc.isFood || dc.isVirus || dc.isEjected || idKeep.has(+ik)) continue;
                        var dn = dc._lmSrvName || dc.targetNick || '';
                        /* (the one writer of an entry, cell-index.js lmCellIdentityNote, #253 WE-16) */
                        lmCellIdentityNote(idKeep, +ik, dc.color || null, null, dc.skin || null, dn, !!dn, undefined, false);
                    }
                }
            }
            if (this._lmCellIdentity) {
                if (scope === 'replay') this._lmCellIdentity.clear();
                else if (scope === 'connection' || mainLost) {
                    if (_isExpandingLandClient(this)) this._lmCellIdentity.clear();
                    else this._lmCellIdentity = null;
                }
            }
            if (scope !== 'connection-keep-spect' && !resync && !mainOnly && !mainLost) this.cellcolors = Object.create(null);
            if (keepSp) {
                var keptIdx = /** @type {Record<string, LmCell>} */ (({}) as Record<string, LmCell>);
                for (var ki in idx) {
                    var kc = idx[ki];
                    if (kc && isSp(kc)) keptIdx[ki] = kc;
                }
                this.indexedCells = keptIdx;
                this.cells = lmIdxFilter(this.cells || [], '_cellsIdx', isSp);
            } else {
                this.indexedCells = {};
                this.cells = [];
            }
            /* the jelly point grid (and the frame's jelly list) still hold the old world's
             * cells; a tab that is hidden or disconnected may not draw another frame */
            if (typeof this.clearJellyIndex === 'function') this.clearJellyIndex();
            if (typeof drawRender !== 'undefined' && drawRender && drawRender._jellyCellsScratch) drawRender._jellyCellsScratch.length = 0;
            /* so do the packers' accepted-body list and the jelly count's candidates (#256 PERF256-V02,
             * #253 ROOT-REVIEW-01; the next pack makes them again) */
            if (typeof drawRender !== 'undefined' && drawRender) {
                if (typeof drawRender._lmGpuListDrop === 'function') drawRender._lmGpuListDrop();
                if (drawRender._lmJCandC) drawRender._lmJCandC.length = 0;
                if (drawRender._lmJCandI) drawRender._lmJCandI.length = 0;
            }
            /* Liquid physics (#126): its slots hold this world's cells; the next frame starts calm.
             * Beside kept multibox and spectator cells only the main connection's go (A28 §7): the
             * units' material goes on */
            if (this._lmLqRt && typeof this.clearLiquid === 'function') {
                if (keepSp) this.clearLiquid([], 0);
                else this.clearLiquid([]);
            }
            if (keepSp) this.playerCells = lmIdxClear(this.playerCells, '_playerIdx');
            else {
                this.playerCells = [];
                this.playerCellsMulti = []; //for multi fix
            }
            if (!mainOnly && !resync) {
                this.playerCellIDs = [];
                if (this._playerCellIDSet) this._playerCellIDSet.clear();
            }
            if (keepSp) {
                this.food = lmIdxClear(this.food, '_foodIdx');
                /* the other connections' pellets stay in the food list, this socket's go */
                if (typeof lmFoodRebuild === 'function') lmFoodRebuild();
                this.viruses = lmIdxFilter(this.viruses || [], '_virusIdx', isSp);
            } else {
                this.food = [];
                if (scope !== 'replay') this.foodMulti = []; //for multi fix
                /* every connection's cells left the world above: per-connection index and food list too */
                if (typeof lmObsResetAll === 'function') lmObsResetAll();
                this.viruses = [];
            }
            /* with their slots (_removedIdx): a kept copy with a stale slot never left the list (its
             * fade end and the hidden-copy clean-up check the slot) */
            /* the other connections' fades stay wherever their cells do (also a packet flush of the main
             * socket: #146 LM-B44); a fade dropped is marked absent (its stale slot was read as listed) */
            this.removedCells = keepSp ? lmIdxFilter(this.removedCells || [], '_removedIdx', isSp) : lmIdxClear(this.removedCells, '_removedIdx');
            if (scope === 'replay') {
                this._lmGhostRows = null;
                this._lmProtoEpoch = (this._lmProtoEpoch || 0) + 1;
            }
            if (typeof drawRender !== 'undefined' && drawRender) {
                if (!keepSp && typeof drawRender._lmResetSpawnEffects === 'function') drawRender._lmResetSpawnEffects();
                else if (keepSp && !gate && typeof drawRender._lmClearPendingSpawn === 'function') drawRender._lmClearPendingSpawn(1);
            }
            this._lmWorldResetLast = { scope: scope, why: why };
        },
        /* Ends multibox: closes the multibox units only (player true) and gives the focus back to
         * the main player. Full Map tiles and the in-game spectator stay open, and so does the
         * main connection's own state (flushSpecsData, which closes everything, is for the end of
         * the main session). With the main player not in a game the menu opens,
         * as after the death of the last player. Their slots are freed (application.mbDisable). */
        _lmMbStop() {
            var mbApp = window.application;
            if (mbApp) {
                if (typeof mbApp._lmMbAskEnd === 'function' && (mbApp._lmMbAskSlot || mbApp._lmMbAskToast)) mbApp._lmMbAskEnd(false);
                mbApp._lmMbPlain = 0;
            }
            var closed = 0, gone = /** @type {LmMbUnit[]} */ (([]) as LmMbUnit[]);
            /* the units' lives end here without terminate: lifeEnd when one was the player you
             * steer, or a unit lived and the main player does not (nothing of ours lives after) */
            var lifeEnd = typeof lmMbSteersLiving === 'function' && lmMbSteersLiving();
            /* the spectators stay; the units leave the same array (lmSpects.retain, STATE-12) */
            lmSpects.retain((s) => {
                if (!s.player) return true;
                if (lmMbAlive(s) && !this.play) lifeEnd = true;
                s._lmRemoved = true;
                try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                gone.push(s);
                closed++;
                return false;
            }, 'mb-stop');
            for (var gi = 0; gi < gone.length; gi++) {
                var gu = gone[gi];
                var gSlot = +(gu && (gu.slotId || (typeof lmMbSlotOf === 'function' ? lmMbSlotOf(gu) : 0)) || 0);
                if (gSlot && gu && gu.slotEpoch && typeof this._lmFollowRetire === 'function') {
                    this._lmFollowRetire('u' + gSlot + ':' + gu.slotEpoch);
                }
            }
            if (gone.length && window.application && window.application._lmMmView) {
                window.application._lmMmView.at = 0;
            }
            if (typeof lmMbPlayers !== 'undefined') lmMbPlayers.releaseAll();
            /* lmMbSyncExists: the one writer of multiBoxPlayerExists (no unit is left) */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else { this.multiBoxPlayerExists = false; if (window.legendmod) window.legendmod.multiBoxPlayerExists = false; }
            /* back to P1 through the selection operation (automatic, no spawn: lmSetMbUnit) */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'stop');
            else lmSetMbUnit(0);
            /* Pause, permanent feed, the aim lock, the phone's held Feed: not taken over by P1 */
            if (lifeEnd && window.application && typeof window.application._lmLifeInputEnd === 'function') window.application._lmLifeInputEnd(true);
            for (var g = 0; g < gone.length; g++) if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerRemoved', gone[g], 'disabled');
            if (closed && !this.play && window.application && typeof window.application.showMenu === 'function') window.application.showMenu();
            return closed;
        },
        /* The spectator connections of the main session close (Full Map tiles, the in-game spectator) and
         * its multibox units with them: carry '' (the session ended) closes and removes every unit and
         * frees its slot. #137 gap 1 (multibox README "Main connection lost, server change"): 'keep' (the
         * main socket lost or opening again on the same server) leaves the units as they are; 'move'
         * (another server of the same game) keeps them in their slots and drops each one's socket as a
         * lost one (Spect#_lmServerMove), its reconnect opening the new server. */
        flushSpecsData(carry?: LmMbCarry) {
            var keepUnits = carry === 'keep' || carry === 'move';
            var mbApp = window.application;
            /* Add Player's profile question was asked for this server: another one (a move) ends it too,
             * as the end of the session does; the same server's socket opening again ('keep') leaves it
             * (#146 LM-B45) */
            if (mbApp && carry !== 'keep' && typeof mbApp._lmMbAskEnd === 'function' && (mbApp._lmMbAskSlot || mbApp._lmMbAskToast)) mbApp._lmMbAskEnd(false);
            if (mbApp && !keepUnits) mbApp._lmMbPlain = 0;
            this._lmSpecRetryAt = 0;
            this._lmSpecRetryFailures = 0;
            this.isSpectateEnabled = false;
            lmSetFreeSpectate(this, false);
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            var gone = /** @type {LmMbUnit[]} */ (([]) as LmMbUnit[]), moved = 0;
            if (keepUnits) {
                /* a server change: P1 first, so that the units' lost sockets below move no focus */
                if (carry === 'move') {
                    if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
                    else lmSetMbUnit(0);
                }
                /* the spectators close, the units stay in the same array (lmSpects.retain, STATE-12); a
                 * unit whose move throws stays too (its own reconnect goes on) */
                lmSpects.retain((spect) => {
                    if (spect.player) {
                        if (carry === 'move') {
                            try { if (spect._lmServerMove()) moved++; } catch (e) { console.error('[SPECT] server change of unit ' + spect.number + ' failed:', e); }
                        }
                        return true;
                    }
                    try { spect.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + spect.number + ' failed:', e); }
                    return false;
                }, 'flush ' + carry);
            } else {
                /* every unit is closed: P1 takes the focus first, through the selection operation
                 * (automatic: lmSetMbUnit), so no step of a unit's close finds the focus on a unit
                 * already taken out (#266 FX-MB-06: lmMbFocusCheck moved it there when read; a focus
                 * left on a closed unit froze the main cell and camera, HUD "[MB 2/1]") */
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
                else lmSetMbUnit(0);
                /* every connection runs its closing path (socket, timers, generation): one that
                 * throws left the ones after it open on the old server, still in spects. A copy is
                 * walked, and the same array is emptied after (lmSpects.clear, STATE-12) */
                if (Array.isArray(window.spects)) window.spects.slice().forEach((spect) => {
                    if (!spect) return;
                    if (spect.player) { spect._lmRemoved = true; gone.push(spect); }
                    try { spect.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + spect.number + ' failed:', e); }
                });
                lmSpects.clear('flush');
                /* every player slot is free again (the profiles keep their slots, application.mbSlots) */
                if (typeof lmMbPlayers !== 'undefined') lmMbPlayers.releaseAll();
            }
            /* No multibox player exists any more; a stale true made every later
             * death silently spawn a new multibox unit instead of the death menu.
             * lmMbSyncExists is its one writer. */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else { this.multiBoxPlayerExists = false; if (window.legendmod) window.legendmod.multiBoxPlayerExists = false; }
            /* the session ended or the server changed (flushCellsData of the main connection, which
             * also ends the main player's life and already gave it the focus) with multibox units:
             * every life of ours ended, so the Pause, permanent feed, aim lock and the phone's held
             * Feed of the unit you steered are not taken over by the next life (a main player alone
             * keeps its old behaviour) */
            if ((gone.length || moved) && window.application && typeof window.application._lmLifeInputEnd === 'function') window.application._lmLifeInputEnd(true);
            for (var g = 0; g < gone.length; g++) if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerRemoved', gone[g], 'closed');
        }
    });
    window._lmCore_world_session = true;
})();
