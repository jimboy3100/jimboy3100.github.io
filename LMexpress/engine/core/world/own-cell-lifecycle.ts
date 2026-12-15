// @ts-check
/* own-cell-lifecycle.js — Own cell lifecycle: death check, own colours and adoption.
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after agar-world-updates.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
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
                     * #232 ARCH-03 D5: the life this death ends. Its death is
                     * finalised once and for this life only: by the timer
                     * below, or at once by _lmElDeathFlush when a respawn is
                     * acknowledged within the 650 ms (opcode 32, before the
                     * new life is counted). Never for the new life.
                     */
                    var _elDeadLife =
                        this._lmLife || 0;

                    this._lmElDeathLife =
                        _elDeadLife;


                    /*
                     * Regardless of which death packet arrived first,
                     * nothing is allowed to show during the 600 ms FX.
                     */
                    lmElDeathUiLock.acquire(Date.now(), true);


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
                                lmElDeathUiLock.release();


                                /*
                                 * Finalised already: a respawn came first
                                 * (_lmElDeathFlush), or a later death took
                                 * this timer's place.
                                 */
                                if (
                                    _elDeadClient
                                        ._lmElDeathLife !==
                                    _elDeadLife
                                ) {
                                    return;
                                }

                                _elDeadClient
                                    ._lmElDeathLife =
                                    null;


                                /*
                                 * If already alive again, this death belongs
                                 * to an old generation. Do nothing.
                                 */
                                if (
                                    _elDeadClient.play ||
                                    (_elDeadClient._lmLife || 0) !==
                                        _elDeadLife ||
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
        /* #232 ARCH-03 D5: a respawn acknowledged (opcode 32) while Expanding Land's deferred death
         * (650 ms, _lmOwnDeathCheck) still waits. That death belongs to the ended life: it is
         * finalised now, once, before the new life is counted (stats, match history, the death and
         * playerDied events, the relay death, lifeEnded), without the death screen or auto-respawn
         * (the player respawns already). A server change in between ends that life without a death,
         * as the timer does. Returns whether a death was finalised. */
        _lmElDeathFlush() {
            var deadLife = this._lmElDeathLife;
            if (deadLife == null || this.play) return false;
            this._lmElDeathLife = null;
            if (this._elDeathUiTimer) {
                clearTimeout(this._elDeathUiTimer);
                this._elDeathUiTimer = null;
            }
            lmElDeathUiLock.release();
            if ((this._lmLife || 0) !== deadLife || !_isExpandingLandClient(this)) return false;
            application.onPlayerDeath(true);
            return true;
        },
        /* #253 ROOT-A02-04: P1's life starts (its first own cell): the one start the protocol families share
         * (agar.io and Expanding Land opcode 32, packet-dispatcher.ts; Sigmally opcode 32; Senpa's own cell
         * record; Garix's own cell adoption), each keeping its own decoding and calling this while P1 does not
         * play. A new life (_lmLife), playing, the spawn's end of spectating, then (not while Replay Studio
         * rebuilds quietly: only the acknowledgement) the menu hidden, the acknowledgement, the application's
         * spawn and the bots; after each synchronous hook it goes on only while the same socket, connection and
         * life still play. ack: the server acknowledged the spawn (a pending spawn retry of sendNick is cancelled,
         * the spawnAcked hook). Garix sends no acknowledgement: its own cells are known by the account id of
         * their records (opcode 161's tab ids), so its life starts without one, as before. Returns whether it ran
         * to the end. */
        _lmLifeStart(ack: boolean): boolean {
            var self = this, sock = this.socket, seq = this._connectSeq || 0;
            if (ack) this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
            var life = this._lmLife = (this._lmLife || 0) + 1;
            var same = function () {
                var g = window.legendmod;
                return (!g || g === self) && self.socket === sock && (self._connectSeq || 0) === seq && self.play === true && self._lmLife === life;
            };
            this.play = true;
            this._lmSpawnEndsSpectate();
            if (!same()) return false;
            if (window._lmReplayQuiet) {
                if (ack && window._lmHooks) window._lmHooks.emit('spawnAcked', { conn: this });
                return true;
            }
            application.hideMenu();
            if (!same()) return false;
            if (ack && window._lmHooks) window._lmHooks.emit('spawnAcked', { conn: this });
            if (!same()) return false;
            application.onPlayerSpawn();
            if (!same()) return false;
            window.userBots.isAlive = true;
            if (window.userBots.startedBots) window.connectionBots.send(new Uint8Array([5, Number(window.userBots.isAlive)]).buffer);
            return true;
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
            this._lmOwnCellAdded(cell, true);
        },
        /* An own cell joins playerCells: the one tail of every adoption path, this file's _lmOwnCellAdopt
         * (agar.io, Expanding Land, Sigmally, private #gamemode) and the Garix / Senpa records
         * (private-world-updates.ts). The first own cell starts the time alive. settleFocus: P1's focus
         * settles once the cell is listed (the adopt path, as before; the private records never did).
         * The renderer hears of the cell only here, through its spawn-effect notice
         * drawRender._lmOnMainOwnCell (the world -> render contract of render.d.ts, #253 A1-05). */
        /** @param {LmCell} cell @param {boolean} settleFocus */
        _lmOwnCellAdded(cell: LmCell, settleFocus: boolean) {
            indexedPush(this.playerCells, cell, '_playerIdx');
            lmTimeAlive(this, this.playerCells.length);
            if (settleFocus && typeof window !== 'undefined' && window.legendmod === this && window.lmMbPlayers && typeof window.lmMbPlayers.settleP1Focus === 'function') {
                window.lmMbPlayers.settleP1Focus();
            }
            if (typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmOnMainOwnCell === 'function') drawRender._lmOnMainOwnCell(this, cell);
        },
        /* #253 WE-03: the main connection's protocol ownership is written here only: an own cell
         * joins through _lmOwnCellAdopt / the private records' adoption and _lmOwnCellAdded, and an own
         * cell that a record says is no longer ours (another account, ejected mass: #146 LM-B35) leaves
         * through _lmOwnCellRevoke, as removeCell's own-cell step: out of playerCells and the own ids
         * (_lmOwnForgetId, agar-world-updates.js); the last one ends the life at this update's death
         * check. Ownership is never inferred from appearance. A multibox unit's own cells have their own
         * owner (spect/unit-own.js _lmAdoptOwn / _lmOwnDrop / _lmOwnForget / _lmOwnClear). */
        /** @param {LmCell} cell */
        _lmOwnCellRevoke(cell: LmCell) {
            if (lmIdxRemove(this.playerCells, cell, '_playerIdx')) {
                this.removePlayerCell = true;
                if (!this.playerCells.length) lmTimeAlive(this, 0);
            }
            cell.isPlayerCell = false;
            if (this._lmOwnForgetId) this._lmOwnForgetId(cell.id);
        },
    });
    window._lmCore_world_own_lifecycle = true;
})();
