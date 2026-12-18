// @ts-check
/* app-respawn.js — Respawn: the menu Play trigger, quick respawn and auto respawn (_lmPlayButton ..
 * toggleAutoResp).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-visibility.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        _lmPlayButton(sel: string): HTMLElement | null {
            if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return null;
            var list = document.querySelectorAll(sel), i, el: HTMLButtonElement;
            for (i = 0; i < list.length; i++) {
                el = /** @type {HTMLButtonElement} */ ((list[i]) as HTMLButtonElement);
                if (el.closest && el.closest('#toast-container, .toast')) continue;
                if (el.classList && el.classList.contains('btn-login-play')) continue;
                if (el.disabled) continue;
                if (typeof getComputedStyle === 'function') {
                    try {
                        if (getComputedStyle(el).display === 'none') continue;
                    } catch (e) { }
                } else if (el.style && el.style.display === 'none') {
                    continue;
                }
                return el;
            }
            return null;
        },
        _lmTriggerMenuPlay(): boolean {
            var hc = typeof document !== 'undefined' && document.getElementById ? document.getElementById('helloContainer') : null;
            var loggedInAttr = hc && hc.getAttribute ? hc.getAttribute('data-logged-in') : null;
            var auth = loggedInAttr === '1' || (loggedInAttr !== '0' && Boolean((typeof window.master === 'object' && window.master && window.master.accessToken) || window.loggedIn));
            var guestBtn = this._lmPlayButton('.btn-play-guest');
            var playBtn = this._lmPlayButton('.btn-play');
            var chosen = auth ? (playBtn || guestBtn) : (guestBtn || playBtn);
            if (chosen) {
                if (typeof $ === 'function') {
                    try {
                        $(chosen).click();
                        return true;
                    } catch (e) { }
                }
                if (typeof chosen.click === 'function') {
                    chosen.click();
                    return true;
                }
            }
            /* no enabled menu Play button: nothing is pressed (never every match, a disabled one or
             * one chosen by :visible while the menu is hidden) */
            return false;
        },
        _lmQuickAudit(r, outcome, detail) {
            if ((!r.profileLogin || r.profileLogin.quick) && typeof window !== 'undefined' && window.lmCounters && typeof window.lmCounters.inc === 'function') {
                window.lmCounters.inc(outcome === 'spawned' ? 'quickRespSpawned' : outcome === 'cancelled' ? 'quickRespCancelled' : 'quickRespFailed');
            }
            if (typeof window !== 'undefined' && window._lmProtocolAuditEnabled) {
                console.log('[QuickRespawn]', {
                    id: r.id,
                    reason: r.reason,
                    slot: 1,
                    generation: r.generation,
                    life: r.life,
                    phase: r.phase,
                    dispatch: r.lastDispatch ? r.lastDispatch.kind : null,
                    outcome: outcome,
                    detail: detail || null,
                    elapsedMs: Date.now() - r.startedAt
                });
            }
        },
        _lmQuickValid(r) {
            if (this._lmQuickReq !== r) return false;
            var p = r.profileLogin;
            if ((!p || p.quick) && (typeof defaultmapsettings === 'undefined' || defaultmapsettings.quickResp !== true)) return false;
            if (p) {
                var p1Mode = typeof window.lmMbPaccMainMode === 'function' ? window.lmMbPaccMainMode() : 'auto';
                if (!window.master || (window.master.authGeneration || 0) !== p.auth ||
                    typeof lmMbProfileIdx !== 'function' || lmMbProfileIdx(r.target) !== p.idx ||
                    typeof lmMbAccMainId !== 'function' || lmMbAccMainId() !== p.account) return false;
                if (p1Mode !== p.binding) return false;
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && (lmMbPlayers.selectCount || 0) !== p.selection) return false;
                if (p.auto && !this._lmAutoRespawnDue()) return false;
            }
            var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            if (sess === 'practice' || sess === 'replay' || window._lmEvReplayOn || window._lmReplayQuiet) return false;
            var units = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
            if (!p && units && units.length) {
                var au = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
                if (!au || au.transport !== 'lm') return false;
            }
            var lm = window.legendmod;
            if (!lm || lm !== r.target) return false;
            if (p && (lm.serverType !== 'agario' || lm.isLegendWorld || (lm.ws && lm.ws !== r.sourceUrl) ||
                ((lm.isSpectateEnabled || lm._isWorldSpectating) && !(r.pendingConnect && (lm._connectSeq || 0) === r.generation - 1)))) return false;
            if (r.pendingConnect) return !p || (lm._connectSeq || 0) === r.generation - 1 || (lm._connectSeq || 0) === r.generation;
            if ((lm._connectSeq || 0) !== r.generation) return false;
            if (r.socket && lm.socket !== r.socket) return false;
            if (lm.isSpectateEnabled || lm._isWorldSpectating) return false;
            return true;
        },
        _lmQuickAlive(r) {
            if (r.pendingConnect) return false;
            var lm = window.legendmod;
            if (!lm || lm !== r.target) return false;
            if ((lm._connectSeq || 0) !== r.generation) return false;
            if (r.socket && lm.socket !== r.socket) return false;
            if (!lm.play) return false;
            if ((+lm._lmLife || 0) > r.life) return true;
            return lm._lmLife === undefined && r.phase === 'waiting-ack';
        },
        _lmQuickReady(r) {
            if (r.pendingConnect) return false;
            var lm = r.target;
            if (!lm) return false;
            var p = r.profileLogin;
            // Do not spawn a Guest while the selected account's server login is still pending.
            if (p && (p.account ? !lm.loginConfirmed || typeof lmMbAccMainSentId !== 'function' || lmMbAccMainSentId() !== p.account :
                lm.loginConfirmed || lm.accessTokenSent)) return false;
            if (typeof lm._lmSpawnReady === 'function') return lm._lmSpawnReady();
            return !!(lm.isSocketOpen ? lm.isSocketOpen() : (lm.socket && lm.socket.readyState === 1)) &&
                (!lm.connectionIntegrity || !!lm.clientKey);
        },
        /* the one clearer of _lmLastSpawnDispatch (read below and by the multibox P1 focus): the next Play sets it afresh */
        _lmClearSpawnDispatch(lm?: LmConnection | null) {
            lm = lm || window.legendmod;
            if (lm) lm._lmLastSpawnDispatch = null;
        },
        _lmQuickDispatchPlayOnce(r) {
            var lm = r.target;
            this._lmClearSpawnDispatch(lm);
            /* the play gate holds Play while the server connects, is closed or stalls: wait for it,
             * never press past it (master.setNick below would). A world stall alone does not hold the
             * dead player's one Play on a connection that still works, as it does not hold the menu's
             * Play (lmMenuPlayReason: the current connection, open, a message within 3 s, ready to
             * spawn): a server that streams the world again only after a spawn kept this request
             * waiting on its own spawn until the deadline (#136 DEP-06, LM-R01). A silent, older,
             * unready, closed or connecting connection still holds it; the gate's return stays the
             * strict reason (its diagnostics). */
            var gate = typeof lmPlayGate === 'function' ? lmPlayGate(false) : '';
            if (gate === 'stalled' && lm && typeof lmMenuPlayReason === 'function' && lmMenuPlayReason(lm, performance.now(), gate) === '') gate = '';
            if (gate) {
                r.lastDispatch = { kind: 'waiting-ready' };
                return 'waiting';
            }
            if (r.profileLogin) {
                var p = r.profileLogin, m = window.master;
                if (!m || typeof m.setNick !== 'function') return 'refused';
                var prevBg = this._lmBackgroundPlayDispatch, prevManual = this._lmManualPlayDispatch,
                    prevAuto = this._lmAutoRespDispatch, prevProfile = this._lmProfilePlayDispatch;
                this._lmProfilePlayDispatch = true;
                this._lmBackgroundPlayDispatch = p.background;
                this._lmManualPlayDispatch = !p.auto;
                this._lmAutoRespDispatch = p.auto;
                try {
                    // Rebind the existing focus mark to the new socket/life only when the
                    // original user selection is still current. Never move a living survivor early.
                    if (p.background && !p.auto && typeof lmMbPlayers !== 'undefined' && lmMbPlayers &&
                        typeof lmMbPlayers.noteP1Focus === 'function') lmMbPlayers.noteP1Focus();
                    var ok = m.setNick();
                    var dispatch: LmSpawnDispatch = (lm && lm._lmLastSpawnDispatch) || (ok ? { kind: 'sent' } : { kind: 'waiting-ready' });
                    r.lastDispatch = dispatch;
                    if (this._lmQuickReq !== r) return 'refused';
                    if (ok && dispatch.kind === 'sent' && typeof this.onPlay === 'function') this.onPlay();
                    if (dispatch.kind === 'sent' || dispatch.kind === 'auth-pending') return 'queued';
                    if (dispatch.kind === 'waiting-ready') return 'waiting';
                    return 'refused';
                } finally {
                    this._lmProfilePlayDispatch = !!prevProfile;
                    this._lmBackgroundPlayDispatch = !!prevBg;
                    this._lmManualPlayDispatch = !!prevManual;
                    this._lmAutoRespDispatch = !!prevAuto;
                }
            }
            var clicked = this._lmTriggerMenuPlay();
            var d: LmSpawnDispatch | null = (lm && lm._lmLastSpawnDispatch) || null;
            if (!clicked && typeof window.master === 'object' && window.master && typeof window.master.setNick === 'function') {
                var sentOk = window.master.setNick();
                d = (lm && lm._lmLastSpawnDispatch) || (sentOk === true ? { kind: 'sent' } : { kind: 'waiting-ready' });
                if (sentOk === true && (!d || d.kind === 'sent') && typeof this.onPlay === 'function') this.onPlay();
            } else if (clicked && !d) {
                /* #play-btn dispatched synchronously without touching ws-client (e.g. legacy handler or mock click) */
                d = { kind: 'sent' };
            } else if (!clicked && !d) {
                d = { kind: 'refused', reason: 'no-play-button' };
            }
            r.lastDispatch = d;
            if (!d || d.kind === 'waiting-ready') return 'waiting';
            if (d.kind === 'sent' || d.kind === 'auth-pending') return 'queued';
            return 'refused';
        },
        _lmQuickFinish(r, result, why) {
            if (this._lmQuickReq !== r) return;
            if (this._lmQuickTimer != null) {
                clearTimeout(this._lmQuickTimer);
                this._lmQuickTimer = null;
            }
            this._lmQuickReq = null;
            if (r.profileLogin && result !== 'spawned' && typeof lmMbPlayers !== 'undefined' && lmMbPlayers &&
                (lmMbPlayers.selectCount || 0) === r.profileLogin.selection && typeof lmMbPlayers.clearP1Focus === 'function') lmMbPlayers.clearP1Focus();
            /* a captcha answer still kept for it has nothing left to answer (sendRecaptcha) */
            if (r.target && r.target._lmCaptchaDone) r.target._lmCaptchaDone = null;
            this._lmQuickAudit(r, result, why);
            if (result === 'failed') {
                var lm = window.legendmod;
                var mbAlive = typeof lmMbUnits === 'function' && lmMbUnits().length && typeof lmMbLiving === 'function' && lmMbLiving();
                if ((!lm || !lm.play) && !mbAlive) {
                    if (lm) lm._spawnTransitGate = false;
                    if (typeof this.unlockButtons === 'function') this.unlockButtons();
                    if (typeof this.showMenu === 'function') this.showMenu(0);
                    /* why, in the player's language: no spawn in time, no connection, or not sent */
                    var failKey = why === 'deadline' ? 'game1.qresp.timeout' :
                        why === 'gave-up' || why === 'outdated' || why === 'idle' ? 'game1.qresp.noConnection' : 'game1.qresp.refused';
                    if (typeof toastr !== 'undefined' && toastr && typeof toastr.warning === 'function') toastr.warning(lmT(failKey));
                }
            } else if (result === 'cancelled' && why === 'invalid') {
                /* #270 RESP-09: cancelled with nothing taking over (Quick Respawn turned off while it waited, by the
                 * switch, a profile or an import): the dead player gets the menu and its Play back (it was hidden at the
                 * press). Not when something else owns the screen now: another connection, socket or session, a
                 * spectate, a living unit, or P1 alive. */
                var cl = window.legendmod;
                var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
                var unitsAlive = typeof lmMbUnits === 'function' && lmMbUnits().length && typeof lmMbLiving === 'function' && lmMbLiving();
                if (cl && cl === r.target && !cl.play && !ogario.play && !unitsAlive && sess !== 'practice' && sess !== 'replay' &&
                    !cl.isSpectateEnabled && !cl._isWorldSpectating && (r.pendingConnect || ((cl._connectSeq || 0) === r.generation && (!r.socket || cl.socket === r.socket)))) {
                    if (typeof this.unlockButtons === 'function') this.unlockButtons();
                    if (typeof this.showMenu === 'function') this.showMenu(0);
                }
            }
        },
        _lmQuickStart(r) {
            var old = this._lmQuickReq;
            if (old && this._lmQuickValid(old) && old.target === r.target &&
                ((old.pendingConnect && r.pendingConnect) || (old.generation === r.generation && old.life === r.life))) {
                if (old.phase === 'waiting-ready') this._lmQuickPump(old);
                return;
            }
            this._lmQuickCancel('superseded');
            this._lmQuickReq = r;
            /* no Game Over card stays for the life a Quick Respawn replaces (#270 RESP-02; showSessionStats opens
             * none while it runs) */
            var goLm = window.legendmod; if (goLm && goLm._lmGameOverCard) goLm._lmGameOverCard.retire();
            this._lmQuickPump(r);
        },
        _lmQuickPump(r) {
            if (this._lmQuickReq !== r) return;
            if (this._lmQuickAlive(r)) {
                this._lmQuickFinish(r, 'spawned', 'spawn-ack');
                return;
            }
            if (!this._lmQuickValid(r)) {
                this._lmQuickFinish(r, 'cancelled', 'invalid');
                return;
            }
            var now = Date.now();
            /* a captcha the server asked for has it (auth-pending): its own bounds and answer decide,
             * the deadline does not drop the player back to the menu mid-captcha */
            if (r.phase !== 'auth-pending' && now >= r.deadline) {
                this._lmQuickFinish(r, 'failed', 'deadline');
                return;
            }
            var lm = r.target;
            if (!r.pendingConnect && lm && lm._lmConnState &&
                (lm._lmConnState === 'gave-up' || lm._lmConnState === 'outdated' || lm._lmConnState === 'idle') &&
                !(lm.socket && (lm.socket.readyState === 0 || lm.socket.readyState === 1))) {
                this._lmQuickFinish(r, 'failed', lm._lmConnState);
                return;
            }
            if (r.phase === 'waiting-ready' && this._lmQuickReady(r)) {
                r.phase = 'waiting-ack';
                var outcome = this._lmQuickDispatchPlayOnce(r);
                if (this._lmQuickReq !== r) return;
                if (outcome === 'refused') {
                    this._lmQuickFinish(r, 'failed', r.lastDispatch && r.lastDispatch.kind === 'refused' ? r.lastDispatch.reason : 'refused');
                    return;
                }
                if (outcome === 'waiting') r.phase = 'waiting-ready';
                if (this._lmQuickAlive(r)) {
                    this._lmQuickFinish(r, 'spawned', 'sync-spawn');
                    return;
                }
            }
            if (this._lmQuickReq !== r) return;
            if (this._lmQuickTimer != null) clearTimeout(this._lmQuickTimer);
            var app = this;
            var stepMs = r.phase === 'auth-pending' ? 1000 : Math.min(r.phase === 'waiting-ack' ? 1000 : 150, Math.max(0, r.deadline - Date.now()));
            this._lmQuickTimer = setTimeout(function () {
                if (app._lmQuickReq !== r) return;
                app._lmQuickTimer = null;
                app._lmQuickPump(r);
            }, stepMs);
        },
        _lmQuickCancel(why) {
            var r = this._lmQuickReq;
            if (r) this._lmQuickFinish(r, 'cancelled', why || 'cancelled');
        },
        _lmQuickWake(conn) {
            var r = this._lmQuickReq;
            if (!r) return;
            if (conn && conn !== r.target) return;
            if (this._lmQuickTimer != null) {
                clearTimeout(this._lmQuickTimer);
                this._lmQuickTimer = null;
            }
            this._lmQuickPump(r);
        },
        _lmQuickOnConnect(conn, seq, url) {
            var r = this._lmQuickReq;
            if (!r) return;
            if (!this._lmQuickConnecting) {
                if (conn === r.target) this._lmQuickFinish(r, 'cancelled', 'superseded-connect');
                return;
            }
            if (r.profileLogin && (r.generation !== seq || !r.pendingConnect || r.sourceUrl !== url)) {
                if (r.target === conn) this._lmQuickFinish(r, 'cancelled', 'superseded-connect');
                return;
            }
            if (r.target === conn && r.pendingConnect && (!r.sourceUrl || !url || url === r.sourceUrl)) {
                r.generation = seq;
                r.socket = conn.socket || null;
                r.life = +conn._lmLife || 0;
                r.phase = r.socket ? 'waiting-ready' : 'waiting-connection';
            }
        },
        _lmQuickOnSocket(conn, seq, sock) {
            var r = this._lmQuickReq;
            if (!r || r.target !== conn || r.generation !== seq) return;
            r.socket = sock;
            r.pendingConnect = false;
            if (r.phase === 'waiting-connection') r.phase = 'waiting-ready';
        },
        _lmQuickNotifySpawn(conn) {
            var r = this._lmQuickReq;
            if (!r || (conn && conn !== r.target)) return;
            this._lmQuickWake(conn);
        },
        /* the server asked this connection for a captcha after the Play of the pending request went
         * out: the request is the captcha's (auth-pending), Play is not pressed again. The returned
         * callback (null: no request of this connection) is its answer: true, the token went out, the
         * spawn is waited for again; false, it failed, the menu comes back. An answer for an older
         * request (another id) does nothing. */
        _lmQuickAuthPending(conn) {
            var r = this._lmQuickReq;
            if (!r || r.target !== conn || r.pendingConnect || (r.phase !== 'waiting-ack' && r.phase !== 'auth-pending')) return null;
            if (!this._lmQuickValid(r)) return null;
            r.phase = 'auth-pending';
            r.lastDispatch = { kind: 'auth-pending' };
            var app = this, id = r.id;
            return function (ok: boolean) {
                var cur = app._lmQuickReq;
                if (!cur || cur.id !== id || cur.phase !== 'auth-pending') return;
                if (!ok) {
                    app._lmQuickFinish(cur, 'failed', 'auth-failed');
                    return;
                }
                cur.phase = 'waiting-ack';
                cur.lastDispatch = { kind: 'sent' };
                cur.deadline = Date.now() + 15000;
                app._lmQuickWake(cur.target);
            };
        },
        quickResp() {
            if (defaultmapsettings.quickResp !== true) return;
            /* Practice and replays run on no server of their own: this.ws is still the real
             * server before them, and the reconnect below ended the session for Play there.
             * A replay has no player to spawn; Practice starts its run again (Play, the spawn
             * packet, restarts it the same way when the player is dead) */
            var session = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            if (session === 'replay' || window._lmEvReplayOn || window._lmReplayQuiet) {
                this._lmQuickCancel('replay');
                return;
            }
            if (session === 'practice') {
                this._lmQuickCancel('practice');
                this.hideMenu();
                if (window.LMPractice && typeof window.LMPractice.restart === 'function') window.LMPractice.restart();
                return;
            }
            /* multibox units open: the dead player you control respawns cleanly (no MB flush). The
             * player you control alive and the main player alive: one unit is refreshed instead
             * (Spect.rejoin: its connection made again, a spawn asked for on the new one, alive or
             * dead; "anti", or dead with Background auto-respawn off): the unit you control, else
             * the one chosen and waiting for its spawn (lmMbPendingUnit), else the one controlled
             * most recently (_lmCtlSeq, lmSetMbUnit), else the lowest slot. The main player is
             * untouched; the control stays where it is (a unit refreshed while controlled takes
             * it back at its spawn). The main player dead (a unit controlled alive): nothing. */
            var sp = typeof spects !== 'undefined' && spects ? spects : [], i;
            for (i = 0; i < sp.length && !(sp[i] && sp[i].player); i++);
            if (i < sp.length) {
                var u = lmActiveUnit(true);
                if (!u || u.transport === 'none' || !u.target) return;
                if (u.alive) {
                    if (!window.legendmod || !window.legendmod.play) return;
                    var ru = u.transport === 'spect' ? u.target : (typeof lmMbPendingUnit === 'function' && lmMbPendingUnit()) || null;
                    if (!ru) {
                        for (var k = 0; k < sp.length; k++) {
                            var c = sp[k], cs = c ? c._lmCtlSeq || 0 : 0;
                            if (!c || c.player !== true || c._lmRemoved) continue;
                            if (!ru || cs > (ru._lmCtlSeq || 0) || (cs === (ru._lmCtlSeq || 0) && (+c.slotId || 99) < (+ru.slotId || 99))) ru = c;
                        }
                    }
                    if (ru && typeof ru.rejoin === 'function') ru.rejoin();
                    return;
                }
                if (u.transport === 'spect') {
                    if (typeof u.target.respawn === 'function') u.target.respawn();
                    return;
                }
                if (u.transport !== 'lm') return;
                this.hideMenu();
                var lmMb = window.legendmod;
                if (!lmMb) return;
                if (lmMb.socket && (lmMb.socket.readyState === 0 || lmMb.socket.readyState === 1)) {
                    this._lmQuickStart({
                        id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                        reason: 'mb-p1-dead',
                        target: lmMb,
                        socket: lmMb.socket,
                        generation: lmMb._connectSeq || 0,
                        life: +lmMb._lmLife || 0,
                        sourceUrl: String(lmMb.ws || ''),
                        pendingConnect: false,
                        phase: 'waiting-ready',
                        startedAt: Date.now(),
                        deadline: Date.now() + 15000
                    });
                } else if (typeof lmMb._lmReopenLost === 'function' && lmMb._lmReopenLost()) {
                    return;
                } else if (typeof this.showMenu === 'function') {
                    this.showMenu(0);
                }
                return;
            }
            /* private room: its single-use ticket is spent, a reconnect would drop the player.
             * Dead: Play on the same connection; alive: the room window asks for a new ticket */
            var curLm = window.legendmod || /** @type {LmConnection} test fallback */ ((ogario) as LmConnection);
            if (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws)) {
                if (ogario.play) {
                    if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('rejoin');
                    return;
                }
                this.hideMenu();
                this._lmQuickStart({
                    id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                    reason: 'solo-dead',
                    target: curLm,
                    socket: curLm.socket || null,
                    generation: curLm._connectSeq || 0,
                    life: +curLm._lmLife || 0,
                    sourceUrl: String(this.ws || ''),
                    pendingConnect: false,
                    phase: 'waiting-ready',
                    startedAt: Date.now(),
                    deadline: Date.now() + 15000
                });
                return;
            }
            var oldReq = this._lmQuickReq;
            if (oldReq && this._lmQuickValid(oldReq) && !ogario.play) {
                this._lmQuickStart(oldReq);
                return;
            }
            /* Dead on a healthy or connecting socket: spawn once on this connection without reconnecting */
            if (!ogario.play && curLm && curLm.socket && (curLm.socket.readyState === 0 || curLm.socket.readyState === 1)) {
                this.hideMenu();
                this._lmQuickStart({
                    id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                    reason: curLm.socket.readyState === 0 ? 'solo-connecting' : 'solo-dead',
                    target: curLm,
                    socket: curLm.socket,
                    generation: curLm._connectSeq || 0,
                    life: +curLm._lmLife || 0,
                    sourceUrl: String(curLm.ws || this.ws || ''),
                    pendingConnect: false,
                    phase: 'waiting-ready',
                    startedAt: Date.now(),
                    deadline: Date.now() + 15000
                });
                return;
            }
            var targetWs = this.ws || (curLm && curLm.ws) || '';
            if (!targetWs && !(typeof window.master === 'object' && window.master && window.master.serverIP)) {
                this._lmQuickCancel('no-server');
                if (typeof this.showMenu === 'function') this.showMenu(0);
                return;
            }
            this.hideMenu();
            var plannedNow = Date.now();
            var plannedReq: LmQuickRequest = {
                id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                reason: ogario.play ? 'solo-alive-restart' : 'solo-dead',
                target: curLm,
                socket: null,
                generation: -1,
                life: -1,
                sourceUrl: String(targetWs),
                pendingConnect: true,
                phase: 'waiting-connection',
                startedAt: plannedNow,
                deadline: plannedNow + 15000
            };
            this._lmQuickCancel('superseded');
            this._lmQuickReq = plannedReq;
            var goLm = window.legendmod; if (goLm && goLm._lmGameOverCard) goLm._lmGameOverCard.retire();
            this._lmQuickConnecting = true;
            try {
                if (!ogario.play && curLm && curLm._lmConnState === 'gave-up' && typeof curLm._lmReopenLost === 'function' && curLm._lmReopenLost()) {
                    // handled via _lmReopenLost -> connect()
                } else if (targetWs) {
                    this.gameServerConnect(targetWs);
                } else if (typeof window.master === 'object' && window.master && typeof window.master.reconnect === 'function') {
                    window.master.reconnect(true, 'quick-respawn');
                }
            } finally {
                this._lmQuickConnecting = false;
            }
            if (this._lmQuickReq === plannedReq && !plannedReq.pendingConnect) {
                if (plannedReq.phase === 'waiting-connection' || (plannedReq.phase === 'waiting-ready' && this._lmQuickTimer == null)) {
                    this._lmQuickPump(plannedReq);
                }
            } else if (this._lmQuickReq === plannedReq && plannedReq.generation < 0 && curLm && curLm.socket && curLm.socket.readyState === 1) {
                plannedReq.generation = curLm._connectSeq || 0;
                plannedReq.socket = curLm.socket;
                plannedReq.life = +curLm._lmLife || 0;
                plannedReq.pendingConnect = false;
                plannedReq.phase = 'waiting-ready';
                this._lmQuickPump(plannedReq);
            } else if (this._lmQuickReq === plannedReq && this._lmQuickTimer == null && plannedReq.phase !== 'waiting-ack') {
                this._lmQuickPump(plannedReq);
            }
        },
        /* Whether auto-respawn presses Play for the main player after its death now (autoResp below): the
         * setting is on, the death is not one Replay Studio handles again to rebuild (lmReplayChatCut) and,
         * with multibox units open, "Background auto-respawn" decides for it as for the units (the Multibox
         * preset leaves auto-respawn on: P1 respawned by itself after every death; selecting it still spawns
         * it, _lmMbFocus). The Game Over card asks it too: no card for a death that respawns by itself. */
        _lmAutoRespawnDue(): boolean {
            if (defaultmapsettings.autoResp !== true || window._lmReplayQuiet) return false;
            var mbUnits = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
            return !(mbUnits && mbUnits.length && !(typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() : (defaultmapsettings.autoResp === true && defaultmapsettings.mbAutoRespawn === true)));
        },
        autoResp() {
            if (!this._lmAutoRespawnDue()) return;
            this._lmAutoRespRefused = false;
            /* a Quick Respawn on the way owns this respawn: no second Play beside it (#270 RESP-06); the death
             * menu waits for it as for auto-respawn's own Play (no fade over the respawn) */
            if (this._lmQuickReq) {
                this._lmMenuAwaitRespawn(false);
                return;
            }
            var mbUnits = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
            this.setAutoResp();
            var bg = !!(mbUnits && mbUnits.length);
            this._lmBackgroundPlayDispatch = bg;
            this._lmAutoRespDispatch = true;
            var pressed = false;
            try {
                pressed = this._lmTriggerMenuPlay();
            } finally {
                this._lmAutoRespDispatch = false;
                this._lmBackgroundPlayDispatch = false;
            }
            /* #270 RESP-10: only a Play really pressed puts the death menu off (the death callers run showMenu right
             * after this: the menu owner waits for the respawn); none pressed (no enabled Play button): the manual
             * death menu comes at once; #276 A4-HUD-08: and this death's Game Over card (match-results.js) */
            if (!pressed) { this._lmAutoRespRefused = true; return; }
            this._lmMenuAwaitRespawn(!bg);
            /* the card of the life it replaces goes (#270 RESP-02) */
            var goLm = window.legendmod; if (goLm && goLm._lmGameOverCard) goLm._lmGameOverCard.retire();
            /* a Play pressed is on the way: the switch keys press no second one for it before P1 spawns
             * (lmMbPlayers.noteP1Play, #120) */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.noteP1Play === 'function') lmMbPlayers.noteP1Play();
        },
        setAutoResp() {
            /* agar.io keeps #skipStats across a reload: so does the note that auto-respawn ticked it
             * (memory only, auto-respawn turned off after a reload left the box ticked) */
            if (this._lmSkipStatsByAutoResp === undefined) {
                try { this._lmSkipStatsByAutoResp = (window.lmStore || window.localStorage).getItem('lmSkipStatsByAutoResp') === '1'; } catch (e) { this._lmSkipStatsByAutoResp = false; }
            }
            if (defaultmapsettings.autoResp) {
                if (!$('#skipStats').prop('checked')) {
                    $('#skipStats').click();
                    this.skipStats = true;
                    /* turned on for auto-respawn only: turned off again with it */
                    this._lmSkipStatsByAutoResp = true;
                    try { (window.lmStore || window.localStorage).setItem('lmSkipStatsByAutoResp', '1'); } catch (e) { }
                }
            } else if (this._lmSkipStatsByAutoResp) {
                this._lmSkipStatsByAutoResp = false;
                try { (window.lmStore || window.localStorage).removeItem('lmSkipStatsByAutoResp'); } catch (e) { }
                if ($('#skipStats').prop('checked')) $('#skipStats').click();
            }
        },
        /* agar.io's own stats panel (#stats) after a death: it lists the same game stats as the
         * Game Over card, so with the card on it is skipped (one stats screen, not the card on
         * top of the panel and a second click on its Continue); with the card off the vanilla
         * "Skip stats after death" box decides as before */
        agarStatsAfterDeath() {
            return !this.skipStats && !defaultmapsettings.gameOverStats;
        },
        toggleAutoResp() {
            /* setSettings runs setAutoResp */
            this._lmSetSoon('autoResp', !defaultmapsettings.autoResp);
            this.displayChatInfo(defaultmapsettings.autoResp, 'autoRespMsg');
        },
    });
    /* Quick Respawn follows the connection's steps (event-driven EV-4): the core announces them on
     * _lmHooks and no longer calls these members; window.application is read when each one comes */
    var H = window._lmHooks;
    if (H) {
        H.on('connectStarted', function (d) { var a = window.application; if (a) a._lmQuickOnConnect(d.conn, d.seq, d.url); });
        H.on('socketOpened', function (d) { var a = window.application; if (a) a._lmQuickOnSocket(d.conn, d.seq, d.socket); });
        H.on('connectionKeyed', function (d) { var a = window.application; if (a) a._lmQuickWake(d.conn); });
        H.on('connectionCloseEnd', function (d) { var a = window.application; if (a) a._lmQuickWake(d.conn); });
        /* #276 A4-HUD-08: a new life ends a refused auto-respawn's note */
        H.on('spawnAcked', function (d) { var a = window.application; if (a) { a._lmAutoRespRefused = false; a._lmQuickNotifySpawn(d.conn); } });
        H.on('playCancelled', function (d) { var a = window.application; if (a) a._lmQuickCancel(d.why); });
        H.on('captchaPending', function (d) { var a = window.application; if (a) d.done = a._lmQuickAuthPending(d.conn); });
        H.on('quickConnectScope', function (d) {
            var a = window.application;
            if (!a) return;
            if (d.phase === 'capture') d.quick = !!a._lmQuickConnecting;
            else a._lmQuickConnecting = d.phase === 'begin';
        });
    }
    window._lmCore_app_respawn = true;
})();
