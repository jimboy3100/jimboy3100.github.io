// @ts-check
/* app-multibox.js — Multibox player actions and focus on the one registry lmMbPlayers (multiboxswap ..
 * multiboxback, _lmMbFocus).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-spectator-controls.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        multiboxswap() {
            this.multiboxchange();
        },
        /* Starts multibox: one unit (a playing connection) beside the main player, controlled from
         * its first spawn on. The in-game spectator ends (a mode change, LM._lmSpecSetMode: its
         * camera cannot sit beside a playing one, and its switch goes off with its socket); Full Map
         * tiles stay open as they are (same sockets, same numbers). The focus goes to the unit addBox
         * returned: its number is whatever spects held before (16 or more while Full Map runs), it was always 1
         * only because every spectator socket was closed first (LM.flushSpecsData, which is the
         * end of the main session: another game, a private room, a replay..., not this). No unit (addBox missing or the
         * connection could not be made): nothing changes, the main session goes on. */
        _lmMbStart() {
            return this._lmMbStartResult().unit;
        },
        /* _lmMbStart with its outcome (#146 LM-B02): 'created' (the unit), 'pending' (P2 has no
         * profile of its own: the profile question was asked and showed the menu, nothing opened
         * yet) or 'refused' (no addBox, a server or room without units, capacity reached, the
         * socket refused or thrown: nothing changed). */
        _lmMbStartResult(): LmMbStartResult {
            var add = typeof window.addBox === "function" ? window.addBox : (typeof addBox === "function" ? addBox : null), unit = null;
            /* P2 without a profile of its own: the user chooses it first (_lmMbAskFirst) */
            if (add && this._lmMbAskFirst()) return { outcome: 'pending', unit: null };
            try {
                unit = add ? add() : null;
            } catch (e) {
                console.error('[MULTIBOX] The multibox unit could not be opened:', e);
            }
            if (!unit || !unit.number) return { outcome: 'refused', unit: null };
            /* MB-R29: the in-game spectator ends only once the unit is there; closed before addBox, a
             * start that opened nothing (capacity reached, a socket that failed) had already ended it */
            if (window.lmSpecMode === 'ingame' || window.ingameSpectator) LM._lmSpecSetMode('off');
            /* the focus goes to it at its first spawn (Spect.beforecalculation), once it has a place
             * on this map (orientation verified; Spect._lmSpawnHold waits 3 s at most, and a hold
             * that runs out leaves the focus waiting for the place, _lmFocusWait): given here the
             * camera sat on its mirrored place, or on the main player that was no longer steered.
             * Until then the main player stays controlled. */
            if (!legendmod.play) {
                play();
            }
            return { outcome: 'created', unit: unit };
        },
        /* Multibox players, one implementation for the switch keys, the roster and scripts:
         *   mbEnable()            multibox on with exactly one unit (P2), as the switch key starts
         *                         it; once on, it opens nothing more
         *   mbDisable()           the units (P2..P6) close and the focus is back on P1; Full Map and
         *                         the in-game spectator stay (LM._lmMbStop)
         *   mbAddPlayer()         one more unit in the lowest free slot, up to Settings "Maximum
         *                         Multibox players" (lmMbCapacity, six at most); with multibox off it is mbEnable.
         *                         It is controlled once chosen, its spawn does not take the focus
         *   mbRemovePlayer(slot)  that unit closes; the others keep their slots and the slot is
         *                         free for the next Add (with a new slotEpoch)
         *   mbSelectPlayer(slot)  the focus to that player; a dead one spawns again
         *   mbSelectAdjacent(dir) the next (1) or previous (-1) living player in slot order (the
         *                         switch keys); a dead one respawns only when no other lives (#118)
         * Nothing here opens a connection unless asked: enable and Add Player only. */
        mbEnable() {
            var u = lmMbUnits();
            if (u.length) return u[0];
            return this._lmMbStart();
        },
        mbDisable() {
            this._lmMbMobileRoster = false;
            return LM._lmMbStop();
        },
        mbAddPlayer() {
            if (!lmMbUnits().length) return this.mbEnable();
            if (lmMbPlayers.count() >= lmMbCapacity()) return null;
            var add = typeof window.addBox === "function" ? window.addBox : null, unit = null;
            /* the next slot without a profile of its own: the user chooses it first (_lmMbAskFirst) */
            if (add && this._lmMbAskFirst()) return null;
            try {
                unit = add ? add() : null;
            } catch (e) {
                console.error('[MULTIBOX] The multibox unit could not be opened:', e);
            }
            /* an extra player (P3 on, or a slot added again while multibox runs) does not take the
             * focus at its first spawn: the player you control keeps it until you choose the new
             * one (Spect.beforecalculation, _lmFocusClaimed). P2 of mbEnable / the switch key does. */
            if (!unit || !unit.number) return null;
            unit._lmFocusClaimed = true;
            return unit;
        },
        /* Owner (MB-UI): the slot Add Player opens next (the lowest free one, as lmMbPlayers.reserve
         * takes it) keeps the profile it has (saved, lmMbProfileSlots: P3 removed and added again
         * plays its own again); without one the user chooses it first (application._lmMbAsk, the
         * profile list) and it opens then: true, nothing opened now. A higher maximum, a free
         * profile or another player's never chooses for the user. Opened as before (false): a slot
         * with a profile, the default look chosen for it (_lmMbPlain), no slot free, no profile
         * list to choose from (or no page to ask on), or no unit allowed on this server
         * (Spect._lmNoUnitServer: addBox refuses it with its toast, no profile question first). */
        _lmMbAskFirst() {
            if (typeof Spect !== 'undefined' && typeof Spect._lmNoUnitServer === 'function' && Spect._lmNoUnitServer()) return false;
            var reg = lmMbPlayers, sl;
            if (reg._busy || reg.count() >= lmMbCapacity()) return false;
            for (sl = 2; sl <= LM_MB_MAX_PLAYERS && (reg.slots[sl] || reg.reserved[sl]); sl++);
            if (sl > LM_MB_MAX_PLAYERS || typeof this._lmMbAsk !== 'function' || typeof profiles === 'undefined' || !profiles || !profiles.length) return false;
            if (this._lmMbPlain === sl) {
                this._lmMbPlain = 0;
                return false;
            }
            if (lmMbProfileIdx(/** @type {LmMbUnit} a stand-in: only its slotId is read (lmMbSlotOf) */ (({ slotId: sl }) as LmMbUnit)) >= 0) return false;
            if (this._lmMbAskSlot === sl && this._lmMbAskToast) return true;
            this._lmMbAsk(sl);
            return true;
        },
        mbRemovePlayer(slot) {
            var sp = lmMbPlayers.get(+slot);
            if (!sp || sp === window.legendmod) return false;
            /* not the main player (checked): a unit */
            return lmMbRemoveUnit(/** @type {LmMbUnit} */ ((sp) as LmMbUnit), 'removed');
        },
        /* the roster chip: the user's choice through the one selection operation (lmMbPlayers.selectPlayer) */
        mbSelectPlayer(slot) {
            return lmMbPlayers.selectPlayer(+slot || 1, 'roster');
        },
        /* The switch keys (#118, owner 2026-12-07): the next living player in slot order in the
         * direction asked ('switch', never a spawn); only when no other player lives (with two
         * players: the other one is dead), the first dead one in that direction confirmed dead on
         * a socket that takes a spawn (lmMbPlayers.switchRecoverable) is chosen and respawns
         * ('switch-respawn'). Connecting, logging in, already asked to spawn, reconnecting,
         * offline, removed players and spectators (Full Map tiles: no units) are passed; the
         * roster chip still chooses any of them. They go on from the player chosen last: the one
         * waiting to take the focus (lmMbPendingUnit) while there is one, so P1 -> P2 (spawning)
         * -> P1 ends that choice. false: nothing to switch to (focus, menu untouched), or the
         * choice refused. */
        mbSelectAdjacent(dir) {
            dir = dir < 0 ? -1 : 1;
            var reg = lmMbPlayers, units = lmMbUnits().filter(function (u) { return lmMbUnitValid(u); });
            var n = 1 + units.length, cur = 0, i, k, p, pend = lmMbPendingUnit(), dead = -1, alive = -1;
            var p1Pend = !pend && typeof reg.p1Pending === 'function' && reg.p1Pending();
            var at = pend ? +pend.number : p1Pend ? 0 : +/** @type {number} */ ((window.multiboxPlayerEnabled) as number) || 0;
            if (n < 2) return false;
            if (at) {
                for (i = 0; i < units.length; i++) {
                    if (+units[i].number === at) { cur = i + 1; break; }
                }
            }
            /* #186 MB-AR02: with effective auto-respawn off, recover the next eligible dead slot first instead of skipping over dead slots. */
            var deadFirst = !(typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() :
                (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.autoResp === true && defaultmapsettings.mbAutoRespawn === true));
            for (k = 1; k < n; k++) {
                i = (cur + dir * k + n * k) % n;
                p = i ? units[i - 1] : window.legendmod;
                if (deadFirst) {
                    if (!lmMbAlive(p)) {
                        if (reg.switchRecoverable(p)) return reg.selectPlayer(i ? p : null, 'switch-respawn');
                    } else if (alive < 0) {
                        alive = i;
                    }
                } else {
                    if (lmMbAlive(p)) return reg.selectPlayer(i ? p : null, 'switch');
                    if (dead < 0 && reg.switchRecoverable(p)) dead = i;
                }
            }
            if (deadFirst) return alive >= 0 ? reg.selectPlayer(alive ? units[alive - 1] : null, 'switch') : false;
            if (dead < 0) return false;
            return reg.selectPlayer(dead ? units[dead - 1] : null, 'switch-respawn');
        },
        /* The user's choice of lmMbPlayers.selectPlayer (its 'roster' / 'switch' / 'api' branch: call
         * that, not this): the focus to a unit (sp) or to the main player (null); the one chosen spawns when dead.
         * A unit's profile skin is only loaded by its link (its own cells carry it): stored under
         * the profile's nick it replaced the main player's skin when both have that nick. Nothing
         * is written under a nick here, so the main player's skin is not registered again on a
         * switch back (its spawn registers it). The choice wins over the next spawn of the other
         * units (Spect.beforecalculation): the first spawn of one not spawned yet (_lmFocusClaimed;
         * that spawn waits up to 3 s for its place on the map, Spect._lmSpawnHold, and took the
         * focus back from the player chosen meanwhile), the spawn of one chosen before
         * (_lmFocusOnSpawn: P1 -> dead P2 -> P1 gave the focus to P2 at its spawn), and a spawn
         * that went on unverified and waits for its place on the map to take the focus
         * (_lmFocusWait).
         * A unit is controlled at once when it can be steered (lmMbCanSteer), or when it already
         * is the one in focus. Else the choice waits (lmMbPendingUnit, the roster marks it) while
         * the player in focus can be steered, or whenever the unit lives (it cannot be placed or
         * steered yet): the player in control keeps the mouse, keys and camera, and the unit takes
         * them once, when it can (Spect.beforecalculation): a dead one spawns again
         * (respawn: _lmFocusOnSpawn), a spawn being held at its end (_lmFocusOnSpawn), a living
         * one with its orientation not verified once it is (_lmFocusWait 1). No timer ever takes
         * a guessed orientation for a verified one. Nothing of ours to keep the control (the main
         * player dead too): a dead unit chosen is controlled at once and spawns again, as before.
         * A newer choice ends the earlier one; the end of that unit's life or socket ends it too
         * (Spect.terminate, onclose), and a unit removed or replaced in its slot is another
         * object that never had it. false: sp is no unit of ours (removed, a spectator). */
        _lmMbFocus(sp) {
            var focusCtx = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers._lmFocusCtx ? lmMbPlayers._lmFocusCtx : null;
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers) lmMbPlayers._lmFocusCtx = null;
            if (sp && !lmMbUnitValid(sp)) return false;
            var selectOnly = !!(focusCtx && focusCtx.origin === 'select-only');
            var /** @type {LmRespawnOrigin | null} */ selOrigin: LmRespawnOrigin | null = focusCtx && focusCtx.origin === 'selection' ? 'selection' : null;
            var selSeq = focusCtx ? focusCtx.selectionSeq : 0;
            var others = lmMbUnits(), f = +/** @type {number} */ ((window.multiboxPlayerEnabled) as number) || 0;
            if (sp) {
                sp._lmFocusWait = 0;
                sp._lmReadyFocusToken = null;
            }
            for (var i = 0; i < others.length; i++) {
                if (others[i] === sp) continue;
                others[i]._lmFocusOnSpawn = false;
                others[i]._lmFocusWait = 0;
                others[i]._lmReadyFocusToken = null;
                if (typeof others[i]._lmCancelSelectionResp === 'function') others[i]._lmCancelSelectionResp();
                /* the dead unit in focus keeps the grace of its own respawn (Spect.beforecalculation) */
                if (+others[i].number !== f) others[i]._lmWantFocusAt = 0;
                if (!others[i]._lmSpawnedOnce) others[i]._lmFocusClaimed = true;
            }
            if (sp) {
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.clearP1Focus === 'function') lmMbPlayers.clearP1Focus();
                sp._lmFocusClaimed = false;
                if (typeof this._lmQuickCancel === 'function') this._lmQuickCancel('focus-switch');
            }
            /* the focus leaves the dead unit in focus: the grace of its respawn goes with it */
            var pf = f ? getActiveSpect(f) : null;
            if (!sp) {
                var keepAlive = !selectOnly && !legendmod.play && pf && lmMbAlive(pf);
                if (keepAlive) {
                    /* #186 MB-R01 / R08 / R10: keep controlling the living survivor until P1 actually spawns and has own cells,
                     * and reuse any in-flight Play request instead of dispatching duplicate respawns. */
                    var inFlight = typeof lmMbPlayers.p1PlayInFlight === 'function' && lmMbPlayers.p1PlayInFlight();
                    if (typeof lmMbChoicesEnd === 'function') lmMbChoicesEnd();
                    if (typeof lmMbPlayers.noteP1Focus === 'function') lmMbPlayers.noteP1Focus();
                    if (!inFlight) {
                        if (selOrigin) lmMbPlayers.noteP1Play();
                        if (legendmod) legendmod._lmLastSpawnDispatch = null;
                        this._lmBackgroundPlayDispatch = true;
                        this._lmManualPlayDispatch = true;
                        try {
                            play();
                        } finally {
                            this._lmManualPlayDispatch = false;
                            this._lmBackgroundPlayDispatch = false;
                        }
                        if (legendmod._lmLastSpawnDispatch && legendmod._lmLastSpawnDispatch.kind === 'refused' && legendmod._lmLastSpawnDispatch.reason !== 'alive' && typeof lmMbPlayers.clearP1Focus === 'function') {
                            lmMbPlayers.clearP1Focus();
                        }
                    }
                    return true;
                }
                if (pf) pf._lmWantFocusAt = 0;
                /* the choice's focus write (automatic 'chosen': lmSetMbUnit; selectWhy stays the user's) */
                if (typeof lmMbPlayers.clearP1Focus === 'function') lmMbPlayers.clearP1Focus();
                lmMbPlayers.selectPlayer(null, 'chosen');
                if (selectOnly) return true;
                /* a listener of the swap that chose another player meanwhile keeps its choice */
                if (!legendmod.play && !window.multiboxPlayerEnabled) {
                    var inFlightSolo = typeof lmMbPlayers.p1PlayInFlight === 'function' && lmMbPlayers.p1PlayInFlight();
                    if (!inFlightSolo) {
                        /* #118 / #186 R08: this Play, on this socket and life: repeated selections press no second one */
                        if (selOrigin) lmMbPlayers.noteP1Play();
                        this._lmManualPlayDispatch = true;
                        try {
                            play();
                        } finally {
                            this._lmManualPlayDispatch = false;
                        }
                    }
                }
                return true;
            }
            var prof = profiles[lmMbProfileIdx(sp)];
            if (prof && prof.skinURL && typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(prof.skinURL);
            var cur = lmMbFocused();
            /* everything is set before the swap event (lmSetMbUnit last) */
            if (cur !== sp && !lmMbCanSteer(sp) && (sp.active === true || lmMbCanSteer(cur))) {
                if (selectOnly && !sp.active) {
                    lmMbPlayers.selectPlayer(sp, 'chosen');
                    return true;
                }
                sp._lmWantFocusAt = Date.now();
                if (sp.active !== true || sp.openSecond === false) sp._lmFocusOnSpawn = true;
                else sp._lmFocusWait = 1;
                if (sp.active !== true) {
                    if (selOrigin) sp._lmPendingSelAuth = { origin: selOrigin, selectionSeq: selSeq, slotEpoch: sp.slotEpoch, connectionGeneration: sp.connectionGeneration, life: +sp._lmLife || 0 };
                    try { sp.respawn(); }
                    finally {
                        /* a respawn refused before it took the authorization: none left for a later one (#118) */
                        sp._lmPendingSelAuth = null;
                    }
                }
                return true;
            }
            if (pf && pf !== sp) pf._lmWantFocusAt = 0;
            if (!sp.active && !selectOnly) {
                if (selOrigin) sp._lmPendingSelAuth = { origin: selOrigin, selectionSeq: selSeq, slotEpoch: sp.slotEpoch, connectionGeneration: sp.connectionGeneration, life: +sp._lmLife || 0 };
                try { sp.respawn(); }
                finally { sp._lmPendingSelAuth = null; }
            }
            lmMbPlayers.selectPlayer(sp, 'chosen');
            return true;
        },
        /* the switch keys: no unit yet (Full Map tiles do not count) starts multibox, else the
         * next / previous player (mbSelectAdjacent). The menu goes on switch, except the death
         * menu (nothing of ours alive) when the player chosen is dead and spawning again: a unit's
         * spawn hides it (the latch of beforecalculation), P1's Play does (onPlay), and when it
         * never spawns (a captcha, a refused Play) it stays. A no-op leaves focus and the
         * death/roster menu intact. The start (#146 LM-B02, _lmMbStartResult) hides the menu only
         * once a unit was opened (true); the profile question for P2 keeps the menu it opened for
         * the choice (true: the key was taken); a start refused (a server or room without units,
         * capacity, the socket) leaves menu, focus and spectators as they were (false), so a dead
         * player keeps the Play menu. */
        multiboxchange() {
            if (!lmMbUnits().length) {
                var st = this._lmMbStartResult();
                if (st.outcome === 'created') this.hideMenu();
                return st.outcome !== 'refused';
            }
            var dead = !lmMbLiving();
            if (!this.mbSelectAdjacent(1)) return false;
            var t = lmMbFocused();
            if (dead && t && !lmMbAlive(t)) lmMbPlayers.setDeathMenuAt(Date.now());
            else this.hideMenu();
            return true;
        },
        multiboxback() {
            if (!lmMbUnits().length) {
                var st = this._lmMbStartResult();
                if (st.outcome === 'created') this.hideMenu();
                return st.outcome !== 'refused';
            }
            var dead = !lmMbLiving();
            if (!this.mbSelectAdjacent(-1)) return false;
            var t = lmMbFocused();
            if (dead && t && !lmMbAlive(t)) lmMbPlayers.setDeathMenuAt(Date.now());
            else this.hideMenu();
            return true;
        },
        /* the menu opened by hand is the player's: no unit's spawn hides it (the Esc of input-handlers.js;
         * here since core/input reaches core/multibox only through application) */
        _lmMbMenuByHand() {
            this._lmMenuRev = (this._lmMenuRev || 0) + 1;
            if (window.lmMbPlayers) lmMbPlayers.setDeathMenuAt(0);
        },
    });
    window._lmCore_app_multibox = true;
})();
