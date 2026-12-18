// @ts-check
/* unit-spawn.js: the login and spawn state of Spect (_armMultiPendingTimeout .. _lmClearElStartupTimer,
 * _lmSpawnReady .. _lm102, rejoin). _lmArmElStartupNotice (its toast) stays in the class.
 * Moved unchanged out of the Spect class of LMexpress/engine/spect.js (ARCH-A12, as ARCH-A11);
 * loaded with the other unit-*.js right after spect.js, before any unit or tile exists. Declared in
 * developers/types/spect.d.ts (interface Spect). At load it installs the methods on Spect.prototype.
 * Strict, as the class body they come from.
 */
(function () {
    'use strict';
    window._lmMergeDescriptors(Spect.prototype, {
        /*
         * If the multibox login popup is cancelled or blocked, window.MultiPending
         * stayed set and hijacked the next MAIN login. Release it after 60 s and let
         * this unit play as guest (_lmLoginEnd: a unit nobody asked for meanwhile waits for the
         * player's choice instead of spawning by itself). The timer is the login wait's own
         * (#266 FX-MB-11): a socket of this unit that closes or reconnects meanwhile leaves it
         * running (clearAsyncState does not touch it), so the wait ends within its 60 s whatever
         * the sockets do. Only the socket that waited plays as guest (_lmLoginEnd: _lmPendBound); a
         * later one sent its nick itself.
         */
        _armMultiPendingTimeout() {
            var spect = this;
            if (this._multiPendingTimer) clearTimeout(this._multiPendingTimer);
            this._multiPendingTimer = setTimeout(function () {
                spect._multiPendingTimer = null;
                if (window.MultiPending === spect) console.warn('[SPECT] Multibox login not completed; continuing as guest');
                spect._lmLoginEnd(true, true);
            }, 60000);
        },

        /* The login wait of this unit let go (#266 FX-MB-11: its one release): window.MultiPending free
         * for the main player's login again and its 60 s timer gone. _lmLoginEnd (no token: cancelled,
         * blocked, 60 s, logout), lmMbLoginDone (the popup answered: the token is sent after) and
         * closeConnection (closed for good) end the wait through here. */
        _lmLoginRelease() {
            if (window.MultiPending === this) window.MultiPending = null;
            if (this._multiPendingTimer) { clearTimeout(this._multiPendingTimer); this._multiPendingTimer = null; }
        },

        /** @param {string} provider */
        /* this socket and slot wait for the login popup of provider (MultiTokenReady takes its answer
         * only for them); _lmPendId names this request: the popup takes it when it opens (lmMbLoginReq) */
        _lmPendLogin(provider: string) {
            var prev = window.MultiPending
            /* Resolve any earlier pending unit while it still owns window.MultiPending so its
             * timer is cancelled and it falls back cleanly to guest instead of staying stranded. */
            if (prev && prev !== this && typeof prev._lmLoginEnd === 'function') prev._lmLoginEnd(true)
            window.MultiPending = this
            this._lmPendId = (this._lmPendId || 0) + 1
            this._lmPendProv = provider || null
            this._lmPendGen = this.connectionGeneration
            this._lmPendEpoch = this.slotEpoch
            this._armMultiPendingTimeout()
            /* lifecycle: this unit waits for its login; any non-Spect prev already notified */
            if (prev && prev !== this && typeof prev._lmLoginEnd !== 'function' && typeof prev._lmUnitSync === 'function') prev._lmUnitSync('login end')
            this._lmUnitSync('hello')
        },

        /** @returns {boolean} */
        /* the socket and slot that opened the login popup are still this unit's (no reconnect, no
         * removal, the slot not given to another unit since) */
        _lmPendBound(): boolean {
            return !this.closedByUser && this._lmPendGen === this.connectionGeneration && this._lmPendEpoch === this.slotEpoch &&
                (!this.slotId || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.isCurrent(this));
        },

        /** @param {boolean} guest @param {boolean} [timedOut] @returns {boolean} */
        /* The login popup of this unit ended without a token (cancelled, blocked, 60 s): the login is
         * free for the main player again, the timer goes, and with guest the socket that asked plays
         * as guest (a later socket of it, a removed unit: nothing sent). timedOut: the 60 s bound ran
         * out with no answer and no click (_armMultiPendingTimeout). A unit that never lived then
         * spawned as a guest by itself up to a minute after it was added (owner report 2026-12-08:
         * "P2 spawned by itself" as a guest under the profile nick): now it waits connected
         * (_lmHoldGuest, chip "dead") until the player chooses it (the switch key or its roster chip:
         * respawn), unless he chose it during the wait (_lmRespAuth) or Background auto-respawn is
         * on. A cancel (the player closed the popup, or the browser refused it at once) is an answer:
         * the guest spawn goes now, as before. */
        _lmLoginEnd(guest: boolean, timedOut?: boolean): boolean {
            if (window.MultiPending !== this) return false;
            this._lmLoginRelease();
            var bound = this._lmPendBound();
            /* a token that still comes for this popup is not sent (MultiTokenReady): it plays as guest */
            this._lmPendGen = -1;
            /* #240 review PACC-R15: the profile this unit plays was given Guest or an account while the
             * Automatic popup waited: that choice decides this socket's login (mb-login.js lmMbPaccLogin),
             * never the old request's guest spawn */
            if (guest && bound && typeof lmMbPaccBound === 'function' && lmMbPaccBound(this)) {
                this._lmUnitSync('login end');
                this.getTheOppositeSocialToken();
                return true;
            }
            var hold = !!(guest && bound && timedOut && this._lmGuestHolds());
            if (hold) this._lmHoldGuest = true;
            this._lmUnitSync('login end');
            if (hold) {
                if (typeof toastr !== 'undefined' && toastr && typeof toastr.warning === 'function') {
                    toastr.warning('<b>[' + _lmG1e(lmT('game2.tag.multibox')) + ']:</b> ' + _lmG1e(lmT('game2.mbAcc.loginHold', ['P' + (this.slotId || this.number)])));
                }
            } else if (guest && bound) this._lmSpawn('hello');
            return true;
        },

        /** @returns {boolean} */
        /* a guest spawn at the end of this unit's login wait would come without the player asking:
         * a unit that never lived (a unit that lived keeps _lmSpawn's dead wait), not chosen during
         * the wait (respawn: _lmRespAuth of this slot), Background auto-respawn off */
        _lmGuestHolds(): boolean {
            var /** @type {Partial<LmSettingsValues>} */ ms: Partial<LmSettingsValues> = typeof defaultmapsettings !== 'undefined' && defaultmapsettings || {};
            var autoOk = typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() : (ms.autoResp === true && ms.mbAutoRespawn === true);
            if (autoOk || this._lmHasSpawned || this.active) return false;
            return !(this._lmRespAuth && this._lmRespAuth.slotEpoch === this.slotEpoch);
        },

        /** @returns {boolean} */
        /* The server takes a spawn on this socket: open, its handshake (254 / 255) sent, and on agar.io
         * its cipher (opcode 241) and hello (242) read. Before that a spawn was dropped by sendMessage
         * (no client key) and still counted for the 2 s limit, so the hello's own spawn came late. */
        /** @returns {LmElStartupStage} */
        _lmElStartupStage(): LmElStartupStage {
            if (this.active === true) return this.transformReady() ? 'alive' : 'alive-unplaced';
            if (!this.isSocketOpen()) return 'socket-not-open';
            if (!this.connectionOpened || (this.integrity && (!this.clientKey || this._lmHello !== true))) return 'handshake-not-ready';
            if (!this.mapOffsetFixed) return 'no-valid-border';
            if (this._lmDeadIdle && this._lmHasSpawned &&
                this._lmIdleReq !== this.connectionGeneration) return 'dead-idle';
            if (this._lmSpawnGen !== this.connectionGeneration) return 'spawn-not-sent';
            return this.playerCellIDs.length ? 'waiting-owned-record' : 'waiting-owned-id';
        },

        /** @param {number} now @returns {boolean} */
        _lmElInitialPending(now: number): boolean {
            return this._lmServerType === 'expandingland' &&
                !this.integrity && this.player === true && !this.active &&
                !(this._lmLife > 0) &&
                this.connectionGeneration > 0 &&
                this._lmSpawnGen === this.connectionGeneration &&
                this.isSocketOpen() &&
                now - (this._lmLastSpawnReq || 0) >= 0 &&
                now - (this._lmLastSpawnReq || 0) < 4000 &&
                !this._lmElSpawnNotice;
        },

        _lmClearElStartupTimer() {
            if (this._lmElStartupTimer != null) clearTimeout(this._lmElStartupTimer);
            this._lmElStartupTimer = null;
        },

        _lmSpawnReady(): boolean {
            if (!this.isSocketOpen() || this.connectionOpened !== true) return false;
            if (this.integrity && (!this.clientKey || this._lmHello !== true)) return false;
            if (this._lmServerType === 'expandingland' && !this.integrity) {
                return this.mapOffsetFixed === true;
            }
            return true;
        },

        /** @returns {boolean} */
        _lmTryElInitialSpawn(): boolean {
            if (this._lmServerType !== 'expandingland' ||
                this.integrity || this.player !== true ||
                this.active === true || this.closedByUser ||
                !this.mapOffsetFixed || !this._lmSpawnReady() ||
                this._lmSpawnGen === this.connectionGeneration) return false;
            var autoOk = typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() :
                (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.autoResp === true && defaultmapsettings.mbAutoRespawn === true);
            if (this._lmDeadIdle && this._lmHasSpawned &&
                !autoOk &&
                this._lmIdleReq !== this.connectionGeneration) return false;
            return this._lmSpawn('hello');
        },

        /** @param {'hello' | 'login' | 'auto' | 'manual'} kind @returns {boolean} */
        /* The one eligibility test of every spawn kind (_lmSpawn, so also the game over _lm102, the
         * death's recovery _lmArmAutoResp and respawn): its socket takes a spawn (_lmSpawnReady: on
         * agar.io only after its hello), and a background or asked-for respawn ('auto', 'manual') not
         * while this socket's login popup is open (_lmPendBound): the login answer, or the guest
         * fallback when the popup ends (_lmLoginEnd), is that spawn, also for a respawn asked for
         * meanwhile (_lmDeadIdle false). The socket's own spawns ('hello', 'login': the hello, a
         * private server's border, the login answer, the guest fallback) end that wait and go.
         * The silent refresh of this socket's saved account (spect/mb-login.js lmMbAccLogin,
         * _lmAccGen; at most its 20 s bound per refresh) is that wait too: a respawn asked for under
         * it went out as a guest spawn, its login then sent nothing (_lmSpawnGen) and the unit
         * played as a guest with its profile name. */
        _lmSpawnOk(kind: 'hello' | 'login' | 'auto' | 'manual'): boolean {
            if (!this._lmSpawnReady()) return false;
            /* #240 review PACC-R02: held for its profile's account (spect/mb-login.js lmMbPaccHold): no
             * spawn of any kind on this socket, a guest least of all, until the user chooses */
            if (this.connectionGeneration && this._lmPaccHold === this.connectionGeneration) return false;
            return !((kind === 'auto' || kind === 'manual') && this._lmLoginWaits());
        },

        /** @returns {boolean} */
        /* this socket waits for its login: its popup is open (window.MultiPending, _lmPendBound), its
         * saved account's silent refresh runs (_lmAccGen) or it is held for its profile's account until
         * the user chooses (_lmPaccHold, #240 review PACC-R02: a respawn asked for sends no guest spawn) */
        _lmLoginWaits(): boolean {
            return (window.MultiPending === this && this._lmPendBound()) ||
                (!this.closedByUser && !!this.connectionGeneration && (this._lmAccGen === this.connectionGeneration || this._lmPaccHold === this.connectionGeneration));
        },

        /* #253 ROOT-A02-06: the identity of this unit's current life (its socket, connection
         * generation, slot occupancy and life), taken before a step whose synchronous dispatch or
         * callback can replace any of them; _lmOwnsLife(mark) is the one check that it still holds */
        _lmLifeMark(): LmUnitLifeMark {
            return { sock: this.socket, gen: this.connectionGeneration, epoch: this.slotEpoch, life: this._lmLife, slot: this.slotId };
        },

        /* the life of mark is still this unit's: not closed or removed, a player, dead (living: a
         * living unit too, the game over _lm102), the same socket, generation, slot occupancy and life,
         * and still the unit of its slot */
        _lmOwnsLife(mark: LmUnitLifeMark, living?: boolean): boolean {
            return !this.closedByUser && !this._lmRemoved && this.player === true && (!!living || !this.active) &&
                this.socket === mark.sock && this.connectionGeneration === mark.gen && this.slotEpoch === mark.epoch && this._lmLife === mark.life && this.slotId === mark.slot &&
                (!mark.slot || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.isCurrent(this));
        },

        /* #253 ROOT-A02-07: the dead wait is back (a respawn asked for went nowhere or is for another
         * socket): the request for a connection attempt (_lmIdleReq) ends, the unit waits dead when
         * dead is true, and its written state follows (why: the unitTable event) */
        _lmDeadWait(why: LmMbUnitWhy, dead: boolean) {
            this._lmIdleReq = 0;
            if (dead) this._lmDeadIdle = true;
            this._lmUnitSync(why);
        },

        /* #253 ROOT-A02-07: Background auto-respawn turned off (the settings, app-menu setSettings): an
         * automatic respawn armed for this unit ends and a unit that lived waits dead. The player's
         * own respawn waiting for the 2 s limit ('manual') stays. true when one was ended. */
        _lmAutoRespOff(): boolean {
            if (this._lmRespKind !== 'auto') return false;
            this._lmCancelAutoResp();
            if ((this._lmLife > 0 || this._lmHasSpawned) && !this.active) this._lmDeadIdle = true;
            this._lmUnitSync('request refused');
            return true;
        },

        /** @param {'hello' | 'login' | 'auto' | 'manual'} kind @returns {boolean} */
        /*
         * One spawn request (handleSendNick: opcode 0 with the nick) of this unit, by kind:
         *   'hello'  the first spawn on a socket: the server's hello (242, private servers the border),
         *            the end of a login without a token, the guest fallback of a login. On a socket
         *            after a lost one (reconnect) a unit that has lived stays dead with "Background
         *            auto-respawn" off, also one that was alive when its socket was lost (onclose
         *            marks that life _lmDeadIdle): only the player's respawn spawns it. A unit that
         *            never lived (its Add Player not answered yet) spawns.
         *   'login'  the server's answer to this socket's login (opcode 102 after the token): the
         *            same rule as 'hello'.
         *   'auto'   the server's game over (102 type 62) or the death's fallback: Background
         *            auto-respawn (mbAutoRespawn).
         *   'manual' respawn() (Tab, roster, Respawn): always, the setting is for background deaths.
         * Only when its socket takes it (_lmSpawnOk). At most one every 2 s (_lmSpawnWait), except the
         * socket's first ('hello' or 'login' before any spawn went out on this socket, _lmSpawnGen: the
         * last request may be the old socket's). Never while it lives
         * (sendNick sends none then). Returns true only when the request was queued on the socket
         * (handleSendNick: a socket not open, before its client key or a send that threw sends none):
         * only that one takes the 2 s limit, ends the dead wait and the death's pending recovery (the
         * fallback, a deferred game over or respawn) and marks the death recovered (_lmRecovered); a
         * request that did not go out changes nothing.
         */
        _lmSpawn(kind: 'hello' | 'login' | 'auto' | 'manual'): boolean {
            /* A synchronous dispatch or lifecycle callback can replace the slot/socket/life. */
            const mark = this._lmLifeMark(), gen = mark.gen;
            const owns = () => this._lmOwnsLife(mark);
            if (!owns()) return false;
            if (kind === 'manual' && this._lmElInitialPending(Date.now())) return false;
            if (this._lmServerType === 'expandingland' && !this.integrity) {
                if ((kind === 'hello' || kind === 'login') &&
                    this._lmSpawnGen === this.connectionGeneration) return false;
                if (kind === 'auto' && !(this._lmLife > 0)) return false;
            }
            var now = Date.now();
            var /** @type {Partial<LmSettingsValues>} */ ms: Partial<LmSettingsValues> = typeof defaultmapsettings !== 'undefined' && defaultmapsettings || {};
            var autoAllowed = typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() : (ms.autoResp === true && ms.mbAutoRespawn === true);
            if (kind === 'auto' && !autoAllowed) return false;
            /* the event of this request in the lifecycle table (lmMbPlayers.unitTable) */
            var why: LmMbUnitWhy = kind === 'hello' ? 'hello' : kind === 'login' ? 'login answer' : kind === 'auto' ? 'auto-respawn' : 'respawn';
            /* the lifecycle gate (lmMbPlayers.unitCan), before any flag changes: a unit removed or failed,
             * or no longer in its slot, sends no spawn (a stray event or an old socket's timer revives none) */
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers;
            if (reg && typeof reg.unitCan === 'function' && !reg.unitCan(this, why, this._lmLife > 0 ? reg.ST.RESPAWN_REQUESTED : reg.ST.SPAWN_REQUESTED)) return false;
            if (!owns() || ((kind === 'hello' || kind === 'login' || kind === 'manual') && this._lmSelectionObsolete())) return false;
            if (!owns()) return false;
            /* a respawn asked for that lifted the dead wait is for its own connection attempt only
             * (respawn, _lmIdleReq): another socket's hello / login answer finds the unit dead again
             * (a drop and reconnect spawned a dead unit nobody asked for) */
            if ((kind === 'hello' || kind === 'login') && this._lmIdleReq && this._lmIdleReq !== this.connectionGeneration) {
                this._lmDeadWait(why, true);
                if (!owns()) return false;
            }
            /* Un-acked spawn on a prior socket cleared _lmDeadIdle before own cells arrived: once a unit has
             * lived before (_lmHasSpawned), any later socket's hello/login without manual auth must fail closed. */
            if ((kind === 'hello' || kind === 'login') && this._lmHasSpawned && !this.active && !autoAllowed && this._lmIdleReq !== this.connectionGeneration) {
                this._lmDeadWait(why, true);
                return false;
            }
            if ((kind === 'hello' || kind === 'login') && this._lmDeadIdle && this._lmHasSpawned && !autoAllowed) return false;
            /* a unit that never lived, held after its login wait ran out (_lmLoginEnd): a later hello
             * or login answer (a reconnect) spawns it only for the connection attempt the player's
             * respawn asked for (_lmIdleReq) */
            if ((kind === 'hello' || kind === 'login') && this._lmHoldGuest && !autoAllowed && this._lmIdleReq !== this.connectionGeneration) return false;
            if (!this._lmSpawnOk(kind)) return false;
            /* only the socket's first spawn skips the 2 s limit: a 'hello' after a spawn that went
             * out on this socket (_lmSpawnGen: a repeated hello, a later guest fallback) waits for it.
             * The login answer is that first spawn of a socket that logged in (its hello sent the token,
             * no spawn): refused inside the limit of the last socket's request, nothing waited for it
             * and the respawn asked for was lost (AUTH-1 L1). Who may spawn is decided above (MB-R12). */
            if (!((kind === 'hello' || kind === 'login') && this._lmSpawnGen !== this.connectionGeneration) && this._lmSpawnWait(now) > 0) return false;
            if (!owns() || !this.handleSendNick() || !owns()) return false;
            this._lmSpawnGen = gen;
            this._lmElSpawnNotice = null;
            this._lmLastSpawnReq = now;
            this._lmDeadIdle = false;
            this._lmHoldGuest = false;
            this._lmIdleReq = 0;
            this._lmRespAuth = null;
            /* a spawn went out: the death's fallback (or a respawn waiting for the limit) has nothing
             * left to do; one automatic recovery per death (the game over and the fallback do not both
             * spawn it, nor do they after the player's own respawn) */
            this._lmCancelAutoResp();
            if (!owns()) return false;
            /* the death this request recovers: the life that ended, on this socket (_lmRecovered). The
             * first spawn of a unit that never lived (a socket's hello or login answer) recovers none. */
            this._lmAutoRespFor = (kind === 'hello' || kind === 'login') && !(this._lmLife > 0) ? undefined : this._lmLife || 0;
            this._lmAutoRespGen = gen;
            this._lmUnitSync(why);
            return owns();
        },

        /** @returns {boolean} */
        /* The unit's current death (dead after life _lmLife) already got a spawn request that went out
         * on this socket (_lmSpawn, any kind): its automatic recovery is done, a later or repeated game
         * over asks for nothing (_lm102Kind). Queued on the socket is no proof the server spawns it: the
         * player may ask again (respawn) once the 2 s limit allows, never an automatic retry. A new life
         * or another socket (connectionGeneration) starts clean. The protocol carries no id of a death
         * or of a request: a game over is matched to this life by the client's own life count only. */
        _lmRecovered(): boolean {
            return this._lmAutoRespFor !== undefined && this._lmAutoRespFor === (this._lmLife || 0) && this._lmAutoRespGen === this.connectionGeneration;
        },

        /** @param {number} now @returns {number} */
        /* ms until a spawn request other than a socket's first may go (0: now): one every
         * LM_MB_SPAWN_GAP_MS, the one rule of _lmSpawn and of the death's fallback (_lmArmAutoResp) */
        _lmSpawnWait(now: number): number {
            return Math.max(0, (this._lmLastSpawnReq || 0) + LM_MB_SPAWN_GAP_MS + 1 - now);
        },

        /** @param {number} [delay] @param {'auto' | 'manual'} [kind] @returns {boolean} */
        /*
         * The unit's own death on this socket (opcode 16, its last own cell gone): Background
         * auto-respawn came only from the server's game over (102 type 62). If none comes for this
         * socket within LM_MB_AUTORESP_FALLBACK_MS, one auto-respawn of its own: once per death, never
         * a loop, with the rules of _lmSpawn. It goes at the later of that wait (delay: another one,
         * 0 for a game over that came inside the 2 s limit, _lm102) and the first ms the 2 s limit
         * allows (_lmSpawnWait), so a death soon after a spawn request still gets it. When it runs it
         * is checked again; the limit moved meanwhile: it waits once more until then, never again.
         * A spawn request that went out, a new socket, a close or removal (clearAsyncState), a slot
         * given to another unit, a new life, Background auto-respawn off or a login popup open for
         * this socket: nothing.
         * kind 'manual': the player's respawn asked for inside the 2 s limit (respawn), on the same one
         * timer: sent at the first ms the limit allows, also with Background auto-respawn off. It takes
         * the place of the death's automatic recovery (its request satisfies that one) and is never
         * replaced by it. Refused when it runs (the send failed, the limit moved twice) it ends the
         * focus it was to take (_lmFocusDrop); the login popup open for this socket: the login answer
         * spawns it. A new life, socket, close or removal ends it as above (a respawn asked for is for
         * its own socket only: the next socket's hello leaves it dead with Background auto-respawn
         * off, _lmIdleReq).
         */
        _lmArmAutoResp(delay?: number, kind?: 'auto' | 'manual'): boolean {
            var manual = kind === 'manual';
            /* the player's pending respawn is this death's recovery too */
            if (!manual && this._lmManualPend()) return true;
            this._lmCancelAutoResp();
            var /** @type {Partial<LmSettingsValues>} */ ms: Partial<LmSettingsValues> = typeof defaultmapsettings !== 'undefined' && defaultmapsettings || {};
            var autoAllowed = typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() : (ms.autoResp === true && ms.mbAutoRespawn === true);
            /* the lifecycle event: the player's respawn or the death's automatic one (lmMbPlayers.unitTable) */
            var why: LmMbUnitWhy = manual ? 'respawn' : 'auto-respawn';
            if (!this.player || this.active || this.closedByUser || !this.socket || (!manual && !autoAllowed)) {
                this._lmUnitSync(why);
                return false;
            }
            kind = manual ? 'manual' : 'auto';
            var sock = this.socket, gen = this.connectionGeneration, life = this._lmLife, epoch = this.slotEpoch, again = true, id = 0;
            /* each run, then the state its end left (a spawn sent, waiting again, or refused) */
            const mark = this._lmLifeMark();
            const owns = () => this._lmOwnsLife(mark);
            var tick = () => {
                if (this._lmAutoRespTimer !== id || !owns()) return;
                run();
                if (owns()) this._lmUnitSync('request refused');
            };
            var run = () => {
                /* obsolete: a timer cancelled or replaced since (its own id no longer armed), another
                 * socket or slot, a new life */
                if (this._lmAutoRespTimer !== id) return;
                this._lmAutoRespTimer = null;
                if (this.closedByUser || this.socket !== sock || this.connectionGeneration !== gen || this.slotEpoch !== epoch || this.active || this._lmLife !== life) return;
                if (this.slotId && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && !lmMbPlayers.isCurrent(this)) return;
                if (!manual) {
                    var curMs: Partial<LmSettingsValues> = typeof defaultmapsettings !== 'undefined' && defaultmapsettings || {};
                    var curAuto = typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() : (curMs.autoResp === true && curMs.mbAutoRespawn === true);
                    if (!curAuto) return;
                }
                if (manual && this._lmSelectionObsolete()) return;
                if (!owns() || !this._lmSpawnOk(kind) || !owns()) return;
                var wait = this._lmSpawnWait(Date.now());
                if (wait > 0) {
                    if (again) { again = false; id = this._lmAutoRespTimer = setTimeout(tick, wait); return; }
                } else if (this._lmSpawn(kind)) return;
                /* the respawn asked for went nowhere: the focus it was to take ends with it */
                if (manual && owns()) this._lmFocusDrop();
            };
            id = this._lmAutoRespTimer = setTimeout(tick, Math.max(delay === undefined ? LM_MB_AUTORESP_FALLBACK_MS : delay, this._lmSpawnWait(Date.now())));
            this._lmRespKind = kind;
            this._lmUnitSync(why);
            return true;
        },

        _lmCancelAutoResp() {
            if (this._lmAutoRespTimer) clearTimeout(this._lmAutoRespTimer);
            this._lmAutoRespTimer = null;
            this._lmRespKind = '';
        },

        /** @returns {boolean} */
        /* the player's respawn waits for the 2 s limit (_lmArmAutoResp 'manual') */
        _lmManualPend(): boolean {
            return !!this._lmAutoRespTimer && this._lmRespKind === 'manual';
        },

        /* The focus this unit's spawn was to take (respawn, application._lmMbFocus: lmMbPendingUnit)
         * ends: the respawn asked for ended without a request (refused at once or when it ran), so it
         * holds no later choice back. The unit in focus keeps its grace (_lmWantFocusAt, 25 s:
         * beforecalculation), as at its death (terminate). */
        _lmSelectionObsolete(): boolean {
            if (!this._lmRespAuth || this._lmRespAuth.origin !== 'selection') return false;
            var ra = this._lmRespAuth;
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers;
            var seqNow = reg ? reg.selectCount : undefined;
            var stillChosen = window.multiboxPlayerEnabled === this.number || !!this._lmFocusOnSpawn || !!this._lmFocusWait;
            if (ra.slotEpoch === this.slotEpoch && (this._lmLife || 0) === ra.life &&
                (ra.selectionSeq === undefined || seqNow === undefined || seqNow === ra.selectionSeq || stillChosen)) {
                return false;
            }
            this._lmRespAuth = null;
            this._lmDeadWait('request refused', !!this._lmHasSpawned);
            return true;
        },

        _lmCancelSelectionResp() {
            if (!this._lmRespAuth || this._lmRespAuth.origin !== 'selection') return;
            this._lmRespAuth = null;
            if (this._lmManualPend()) this._lmCancelAutoResp();
            this._lmDeadWait('request refused', !this.active && !!this._lmHasSpawned && !this._lmAutoRespTimer);
        },

        _lmFocusDrop() {
            this._lmFocusOnSpawn = false;
            this._lmFocusWait = 0;
            this._lmReadyFocusToken = null;
            this._lmRespAuth = null;
            if (window.multiboxPlayerEnabled !== this.number) this._lmWantFocusAt = 0;
            /* the dead wait that respawn lifted for this request is back (_lmIdleReq) */
            this._lmDeadWait('request refused', !!this._lmIdleReq);
        },

        /** @param {string} why */
        /* The unit's lifecycle state (_lmUnitState) written as its flags now give it (lmMbPlayers.unitSync,
         * the one writer, mb-players.js): called right where those flags change, why naming the event
         * (lmMbPlayers.unitTable). A player only; nothing without the registry (an older page). */
        _lmUnitSync(why: LmMbUnitWhy) {
            if (this.player === true && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.unitSync === 'function') lmMbPlayers.unitSync(this, why);
        },

        /** @param {number} [now] */
        /* AUTH-3: a spectator's (Full Map tile, in-game spectator) written state (_lmTileState) as its
         * inputs give it now (_lmTileStateNow, the one writer _lmTileTo, why 'view'), called where they
         * change: its socket opens or closes (onopen, onclose, closeConnection), a whole world update
         * (updateCells: fresh, calibrated, arrived) and the tile tick (100 ms: what only time changes,
         * a view or camera getting old, the stall, its renewal). Before, only lmFullMapHealth wrote it
         * (when read). Nothing for a player (P2-P6: _lmUnitSync). */
        _lmTileSync(now?: number) {
            if (this.player) return;
            now = now || performance.now();
            var st = this._lmTileStateNow(now);
            if (this.tile != null && typeof this._lmCovSync === 'function') this._lmCovSync(now, st);
        },

        /** @param {number | Spect} target @param {LmMbSelectWhy} why */
        /* An automatic focus change of this unit's (its death, a lost socket, a focus due later): the
         * selection operation (lmMbPlayers.selectPlayer, never a spawn) to target, a connection number
         * (0: the main player) or a unit object (itself: a late call of a unit gone, its number given
         * to a new one, takes nothing); lmSetMbUnit itself without the registry (an older page). */
        _lmFocusTo(target: number | Spect, why: LmMbSelectWhy) {
            var obj = typeof target === 'object' && target ? target : null;
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.selectPlayer === 'function') lmMbPlayers.selectPlayer(obj || (target ? getActiveSpect(/** @type {number} not an object: a number */ ((target) as number)) : null), why);
            else if (obj) lmSetMbUnit(obj.number, obj);
            else lmSetMbUnit(/** @type {number} not an object: a number */ ((target) as number));
        },

        /* ClearAll (18) / ClearOwned (20) on this socket emptied the own cells of a living unit: a
         * world reset, not a death (it was: the next world update found no own cell, terminate
         * 'death', playerDied, the focus moved on, the auto-respawn armed and the menu showed) */
        _lmWorldReset() {
            if (!this.player || !this.active) return;
            this._lmResetGen = this.connectionGeneration;
            /* performance.now(), as _lmWorldAt it is compared with (lmMbPlayers' checks; #125 NET-10) */
            this._lmResetAt = performance.now();
            this._lmUnitSync('world reset');
        },

        /** @param {boolean} force @returns {boolean} */
        /* After a world update (opcode 16): a living unit with no own cell left is lost (its death),
         * except within LM_MB_RESET_MS of a world reset of this socket (_lmWorldReset), whose cells
         * come back (as the main player's: no death without an own cell taken). force: its game over
         * (_lm102), the death after all. Per packet: no allocation. */
        _lmOwnLost(force: boolean): boolean {
            if (!this.player || !this.active) return false;
            if (this.getOwnPlayerCells().length !== 0) {
                if (this._lmResetGen) {
                    this._lmResetGen = 0;
                    this._lmUnitSync('cells back');
                }
                return false;
            }
            if (!force && this._lmResetGen && this._lmResetGen === this.connectionGeneration && performance.now() - /** @type {number} set with _lmResetGen */ ((this._lmResetAt) as number) < LM_MB_RESET_MS) return false;
            this._lmResetGen = 0;
            console.log('[SPECT] Multibox Player ' + this.number + ' lost');
            /* dead until a respawn: a reconnect does not bring it back with Background auto-respawn off (_lmSpawn) */
            this._lmDeadIdle = true;
            this.terminate('death', force ? 'game over' : 'world update');
            /* again: a listener of the death may have changed the flags (a respawn chosen) */
            this._lmUnitSync(force ? 'game over' : 'world update');
            this._lmArmAutoResp();
            return true;
        },

        /** @param {unknown} type @returns {'' | 'login' | 'auto'} */
        /* Opcode 102 (protobuf): which spawn it asks for, by its type ('' none). The game over (62) is
         * a death: Background auto-respawn; the login answer (11) spawns; before the first life any
         * other answer to this socket's token too (a refused login plays as guest, as every 102 did).
         * Pong (31), disconnect (20), server going offline (34), unreadable or unrelated packets never. */
        _lm102Kind(type: unknown): '' | 'login' | 'auto' {
            if (!this.player || typeof type !== 'number' || !(type >= 0)) return '';
            if (this._lmServerType === 'expandingland' && !this.integrity) {
                if (type !== 62 || !(this._lmLife > 0)) return '';
            }
            /* living (the game over came before the update that took its last cell): not for this
             * life, its death then has its own (the fallback); dead: this death already got a spawn
             * request on this socket (the fallback, an earlier game over, the player's respawn, the
             * hello: _lmRecovered), a late or repeated game over */
            if (type === 62) return this.active || this._lmRecovered() ? '' : 'auto';
            if (type === 11) return 'login';
            if (type === 20 || type === 31 || type === 34) return '';
            return !this._lmHasSpawned && this.accessTokenSent ? 'login' : '';
        },

        /** @param {number} type @param {LmSpect102At | null} [at] @returns {boolean} */
        /* A 102 of this socket, by its type (_lm102Kind). at: the unit when a compressed one came (case
         * 102: its life, whether it lived), for the decision made once it is inflated: a game over read
         * while the unit lived, or before a life that began since, is not the death found now (as a
         * game over read while it lives, above). Other types (the login answer) go as they are. The
         * dead wait, the 2 s limit, the recovery mark and its timer change only for a game over that is
         * this death's and whose spawn the socket takes (_lmSpawnOk: before the hello, or while this
         * socket's login popup is open, the hello / login answer spawns it): a repeated or late one
         * leaves them as they are. */
        _lm102(type: number, at?: LmSpect102At | null): boolean {
            const mark = this._lmLifeMark();
            const owns = () => this._lmOwnsLife(mark, true);
            if (!owns()) return false;
            /* a game over while a world reset left the living unit without own cells: its death (the
             * world updates waited for its cells, _lmOwnLost), then this game over as for any death.
             * MB-R33: one of an earlier life (inflated late) ends nothing, before any change; only a
             * reset of this socket's generation is that authority (a same-life one read while it
             * lived still ends this reset's life; outside a reset the at.active guard below holds). */
            if (type === 62) {
                if (at && at.life !== (this._lmLife || 0)) return false;
                if (this._lmResetGen && this._lmResetGen === this.connectionGeneration && this._lmOwnLost(true)) at = null;
                if (!owns()) return false;
            }
            if (type === 11) this._lmLoginAnswered = true;
            /* #240: the profile's account badge shows the login the server answered (or refused) */
            if ((type === 11 || type === 20) && typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
            /* disconnect (20) after this socket's token and before its login answer: the server refused
             * that token (invalid, expired). The cached one (the other provider's, never the main
             * player's) was sent again on every reconnect for 45 min and the unit ended offline: it is
             * dropped and this unit's next hello plays as guest (getTheOppositeSocialToken). Only the
             * token this socket sent (_lmSentToken, sendAccessToken) is dropped: master's cached one when
             * it was that one, the saved account's that holds it; a saved account's token refused left
             * master's cached token of another account (a later popup's) as it is (it was dropped by
             * P1's provider alone). P1's own login (master.accessToken) is never one of them. */
            if (type === 20 && this.player && this.accessTokenSent && !this._lmLoginAnswered && typeof master !== 'undefined' && master) {
                var refusedTok = this._lmSentToken || '';
                if (refusedTok && master.accessTokenGPlus === refusedTok) master.accessTokenGPlus = null;
                if (refusedTok && master.accessTokenFB === refusedTok) master.accessTokenFB = null;
                /* a saved account's token (spect/mb-login.js) is dropped too: refreshed at its next login */
                if (refusedTok && typeof lmMbAccRefused === 'function') lmMbAccRefused(this, refusedTok);
                if (!owns()) return false;
                this._lmGuestNext = true;
            }
            if (!owns()) return false;
            var kind = this._lm102Kind(type);
            if (!kind) return false;
            if (type === 62 && at && (at.active || at.life !== (this._lmLife || 0))) return false;
            if (!this._lmSpawnOk(kind)) return false;
            /* the server ended this life: it waits dead (a reconnect does not bring it back with
             * Background auto-respawn off), unless the player asked for its respawn, which waits for
             * the 2 s limit */
            if (type === 62 && !this._lmManualPend()) {
                this._lmDeadIdle = true;
                this._lmUnitSync('game over');
            }
            /* the spawn that went out ends the death's fallback (_lmSpawn) */
            if (this._lmSpawn(kind)) return true;
            /* a game over inside the 2 s limit: the death's one auto-respawn is kept, moved to the first
             * ms the limit allows; the new life of a spawn asked for meanwhile ends it (refused for
             * another reason: an armed fallback stays as it is; a respawn waiting stays the one) */
            if (kind === 'auto' && this._lmSpawnWait(Date.now()) > 0) this._lmArmAutoResp(0);
            return false;
        },
    });
})();

/** @returns {boolean} a new connection is being made */
/* A unit opened again in its slot (Spect#rejoin): Quick Respawn's refresh of a unit while the main player lives (application.quickResp),
 * alive or dead (a unit the server holds as "anti", or a dead one with Background auto-respawn
 * off). A living unit's life ends first as at a lost socket (terminate 'disconnect': the focus it
 * held goes on, its held input ends; no death). connect() closes the old socket without its
 * onclose, gives the unit a new connection generation and drops the old socket's cells. The
 * request is respawn()'s without its early return for a living unit (explicit, the dead wait
 * lifted for this connection attempt only, _lmIdleReq): the new socket's hello or login answer
 * spawns it. The player in control keeps the focus; a unit that had it takes it back at its
 * spawn. Never closeConnection (that closes the unit for good). false, nothing done: no player,
 * removed or no longer in its slot (the lifecycle gate), or a server where units do not connect
 * (Spect._lmNoUnitServer). Set only when spect.js defined Spect before (the pages load it first):
 * this file alone defines without it. */
if (typeof Spect === 'function') Spect.prototype.rejoin = function (this: Spect): boolean {
    if (!this.player || Spect._lmNoUnitServer()) return false;
    var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers;
    if (reg && typeof reg.unitCan === 'function' && !reg.unitCan(this, 'connect', reg.ST.CONNECTING)) return false;
    var focused = window.multiboxPlayerEnabled === this.number;
    if (this.active) this.terminate('disconnect');
    this._lmPendingSelAuth = null;
    this._reconnectAttempts = 0;
    this.connect();
    this._lmRespAuth = { origin: 'explicit', slotEpoch: this.slotEpoch, connectionGeneration: this.connectionGeneration, life: +this._lmLife || 0 };
    this._lmIdleReq = this.connectionGeneration;
    this._lmDeadIdle = false;
    if (focused) {
        this._lmWantFocusAt = lmMbWantNow();
        this._lmFocusOnSpawn = true;
    }
    this._lmUnitSync('respawn');
    return true;
};
