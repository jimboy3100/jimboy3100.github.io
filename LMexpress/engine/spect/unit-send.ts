// @ts-check
/* unit-send.js: the sends of Spect (sendFbToken .. startStaticPositionController: login tokens,
 * cursor and aim, spectate; sendBotEject .. sendPosition: eject, split, freeze, nick, position).
 * getTheOppositeSocialToken (its page reads and toasts) stays in the class.
 * Moved unchanged out of the Spect class of LMexpress/engine/spect.js (ARCH-A12, as ARCH-A11);
 * loaded with the other unit-*.js right after spect.js, before any unit or tile exists. Declared in
 * developers/types/spect.d.ts (interface Spect). At load it only merges them into Spect.prototype.
 * Strict, as the class body they come from.
 */
(function () {
    'use strict';
    window._lmMergeDescriptors(Spect.prototype, {
        /** @param {string} token */
        sendFbToken(token: string) {
            this.sendAccessToken(token, 2);
        },

        /** @param {string} token */
        sendGplusToken(token: string) {
            this.sendAccessToken(token, 4);
        },

        /** @param {string} shapes the token @param {number} options the provider (2 Facebook, 4 Google) @param {number} [oW] the opcode */
        sendAccessToken(shapes: string, options: number, oW?: number) {
            if (!this.integrity) {
                return
            }
            if (this.accessTokenSent) {
                return;
            }
            /* not on a closed socket or before its cipher (sendMessage drops it there): marked as
             * sent, that socket never logged in */
            if (!this.isSocketOpen() || !this.connectionOpened || !this.clientKey) {
                return;
            }
            if (!oW) {
                oW = 102;
            }
            const curr = shapes.length;
            const count = legendmod.clientVersionString.length;
            /** @type {number[] | Uint8Array} */
            let data: number[] | Uint8Array = [oW, 8, 1, 18];
            application.writeUint32(data, curr + count + 23);
            data.push(8, 10, 82);
            application.writeUint32(data, curr + count + 18);
            data.push(8, options, 18, count + 8, 8, 5, 18, count);
            let prev = 0;
            for (; prev < count; prev++) {
                data.push(legendmod.clientVersionString.charCodeAt(prev));
            }
            data.push(24, 0, 32, 0, 26);
            application.writeUint32(data, curr + 3);
            data.push(10);
            application.writeUint32(data, curr);
            prev = 0;
            for (; prev < curr; prev++) {
                data.push(shapes.charCodeAt(prev));
            }
            data = new Uint8Array(data);
            const raw_basefont = new DataView(data.buffer);
            if (this.sendMessage(raw_basefont) !== true) return;
            /* Servers no longer send 103, so mark the token as sent here (as the main
             * client does); re-sending it on an authenticated socket gets it kicked.
             * resetConnectionState() clears it for the next connection. The token itself: a refusal
             * (_lm102, 102 type 20) drops that one only. */
            this.accessTokenSent = true;
            this._lmSentToken = shapes;
        },

        /* #236: can this Multibox account take an account request now? Only a player unit of agar.io
         * (integrity) whose own login the server answered on this very socket (_lmEconomy of this
         * connection generation: none for a guest), still open, keyed and the current unit of its slot
         * (not removed or closed). P1's lmAccountReady is the main connection's; this is the unit's own. */
        _lmAccountReady(): boolean {
            var eco = this._lmEconomy;
            return this.player === true && !!this.integrity && this._lmLoginAnswered === true && !this.closedByUser && !this._lmRemoved &&
                !!eco && eco.gen === this.connectionGeneration && this.isSocketOpen() && !!this.connectionOpened && !!this.clientKey &&
                (!this.slotId || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.isCurrent(this));
        },

        /* #236: one encoded protobuf envelope (application.sendProto with this unit as its target) as
         * opcode 102 on this unit's socket; true: the socket took it */
        _lmSendProto102(envelope: Uint8Array): boolean {
            if (!this._lmAccountReady() || !envelope || !envelope.length) return false;
            var data = new Uint8Array(envelope.length + 1);
            data[0] = 102;
            data.set(envelope, 1);
            return this.sendMessage(new DataView(data.buffer)) === true;
        },

        sendCursor() {
            lmNetTick.remove(this.positionController);
            this.positionController = lmNetTick.add(() => {
                /* role timing (clientProfiler.net; off: this one check): this run's delay and, for the
                 * unit in control, the input-to-send of its cursor */
                const net = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
                if (net) net.tick(this, window.multiboxPlayerEnabled === this.number);
                /* #125 NET-01: the browser still holds 16 KiB or more for this socket: this run's aim or
                 * hold waits for the next run (computed again then); splits and feeds send their own */
                if (lmAimBackpressure(this.socket)) {
                    if (net && window.multiboxPlayerEnabled === this.number) net.sent(false);
                    return;
                }
                /* a playing unit without the centre of this life (_lmCentreOk: its first own cell came
                 * by opcode 32 and no world update computed it yet; playerX/Y are still where the
                 * last life ended, or none): nothing goes out until the next update, the hold, pause,
                 * line lock and keep-moving targets all start from that centre */
                if (this.player === true && !this._lmCentreOk()) return;
                /* orientation not verified (transformReady): no cursor or keep-moving offset goes
                 * out through the guessed transform, the unit holds on its centre (_lmAimSend) */
                var held = this.player === true && typeof this.transformReady === 'function' && !this.transformReady();
                var me = window.multiboxPlayerEnabled === this.number;
                if (!me && this._lmAimHeld()) {
                    /* switched away during its own crazy double split: its aim stays held (nothing goes
                     * out, as the inactive main player's) until that split ends */
                } else if (this.player === true && legendmod.pause && !me) {
                    /* true: an unchanged hold goes again only as a 1 s keepalive (sendPosition) */
                    this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY), true);
                } else if (!(me && this._lmAimHeld()) && typeof lmApUnitTick === 'function' && lmApUnitTick(this)) {
                    /* #137 gap 3, #249: autoplay drives this unit (on, alive, its place verified),
                     * the one you control too (one global switch, owner): its own decision went out
                     * at its own world update (engine/autoplay.js); the controlled one's own crazy
                     * double split keeps its hold (the cursor branch) */
                } else if (me || this.isFreeSpectate || window.multiboxFollowMouse) {
                    /* Only the controlled unit follows the cursor (any truthy value moved every unit).
                     * Same rules as the main cell (_lmAimSend): line lock / dance aim, no update while
                     * its crazy double split holds the position, Pause. The keep-moving offset
                     * is the aim that went out (_lmAimSend, _lmKeepAim), not the raw cursor. */
                    const went = this._lmAimSend();
                    if (net && me) { net.sent(went === true); net.aim(this, went === true ? 1 : 0); }
                } else {
                    /* "Inactive players" (lmMbInactiveMode, the rule of the inactive main player in
                     * LM.sendPosition): Stay still holds it at its own centre, Keep moving runs on by
                     * the offset of the last aim it sent while controlled (distX/Y, world units), Move
                     * to last target goes to the point of that aim (_lmAimPt, world units, made raw
                     * here through the current transform) and the server stops it there. No centre
                     * yet: nothing is sent; no offset or point yet (never controlled, another life or
                     * socket, the orientation not verified): it holds (the offset was NaN: nothing
                     * went out). */
                    /* the main player's rule (lmActionPolicy.inactiveAim, #253 MB-A05) on this unit's own point and offset */
                    var pt = held ? null : this._lmAimPtOk();
                    var aim = lmActionPolicy.inactiveAim(lmMbInactiveMode(), !!pt, !held && Number.isFinite(this.distX) && Number.isFinite(this.distY));
                    if (!Number.isFinite(this.playerX) || !Number.isFinite(this.playerY)) {
                        /* no centre of this life yet: no target to hold or run from */
                    } else if (aim === 'target' && pt) {
                        /* a fixed point gives the same int32 target every tick: it goes again only as
                         * the 1 s keepalive (sendPosition) */
                        this.sendPosition(Math.round(this.worldToRawX(pt.x)), Math.round(this.worldToRawY(pt.y)), true);
                    } else if (aim !== 'move') {
                        this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY), true);
                    } else {
                        this.sendPosition(Math.round(this.worldToRawX(this.rawToWorldX(this.convertX(this.playerX)) + this.distX)),
                            Math.round(this.worldToRawY(this.rawToWorldY(this.convertY(this.playerY)) + this.distY)), true);
                    }
                }
            }, 40, this.slotId || lmNetTick.RANK_SPECT); /* 40 ms like the main cell's cursor (was 50), in its shared run (net-tick.js) after it, a unit in slot order */
            //this.sendSpectate()
            //this.sendFreeSpectate()
        },

        /** @returns {boolean} the aim went out */
        /* The aim sent by the cursor loop and before a split or feed (as LM.sendPosition() before the
         * main player's), in its order: a held Limit position / dance key steers the unit you control
         * (also over a hold and Pause); else nothing while its crazy double split holds the position;
         * Pause holds it on its centre; else the cursor. */
        _lmAimSend(): boolean {
            if (this.player === true && !this._lmCentreOk()) return false;
            var lined = this._lmAimLined();
            /* a crazy double split holds the position: nothing goes out, the keep-moving offset stays */
            if (!lined && this._lmAimHeld()) return false;
            /* Pause holds the controlled unit on its own centre without mutating keep-moving/target aim;
             * Dance and Follow Straight stay exempt via !lined. A window without the focus is no hold:
             * the unit keeps going toward its last aim (#186 NO FOCUS only shows the HUD). */
            if (!lined && this.player === true && legendmod.pause) {
                if (!this._lmCentreOk()) return false;
                return this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY));
            }
            /* orientation not verified: the cursor would go out through a guessed (maybe mirrored)
             * transform and steer the unit away from it; it holds on its own centre (exact: that
             * centre comes from its own raw positions through the same transform) */
            if (this.player === true && typeof this.transformReady === 'function' && !this.transformReady()) {
                if (!this._lmCentreOk()) return false;
                var h = this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY));
                /* what it did is hold: no offset or point through the guessed transform */
                if (h === true && this.active) {
                    this.distX = this.distY = 0;
                    this._lmAimPt = null;
                }
                return h;
            }
            var aim = this._lmAimTarget(), rx = this.convertX(aim[0]), ry = this.convertY(aim[1]);
            var ok = this.sendPosition(rx, ry);
            if (ok === true) this._lmKeepAim(rx, ry);
            return ok;
        },

        /** @returns {boolean} */
        _lmAimLined(): boolean {
            return !!((window.followStraight || legendmod.dance) && !legendmod.lineSplitActive && window.multiboxPlayerEnabled === this.number);
        },

        /** @returns {boolean} */
        /* The aim a split or feed goes with (#146 LM-B50): it went out, or a crazy double split holds it on
         * purpose (no packet needed: the server keeps the held target). A unit without the centre of this
         * life, or an aim that was refused, sends no split or feed: it would go toward the old target.
         * A held aim counts only when a finite target of this socket, connection, life and protocol key
         * went out (sendPosition), the main player's rule (ws-aim-auth.js heldAim, #253 MB-A01). */
        _lmAimForAct(): boolean {
            if (this.player === true && !this._lmCentreOk()) return false;
            if (!this._lmAimLined() && this._lmAimHeld()) {
                return this._lmPosSock === this.socket && this._lmPosGen === this.connectionGeneration &&
                    this._lmPosLife === this._lmLife && this._lmPosK === this.protocolKey &&
                    Number.isFinite(this.targetX) && Number.isFinite(this.targetY);
            }
            /* #253 MB-A02: the aim counts for the action only while it is still this socket, connection, life,
             * protocol key and focus after the send (a synchronous callback of the send can replace any of
             * them), the main player's rule (ws-aim-auth.js sendPosition forAction) */
            var sock = this.socket, gen = this.connectionGeneration, life = this._lmLife, key = this.protocolKey,
                focus = window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0;
            return this._lmAimSend() === true && this.socket === sock && this.connectionGeneration === gen && this._lmLife === life &&
                this.protocolKey === key && (window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0) === focus;
        },

        /** @returns {boolean} */
        /* Is the aim of this unit held by a crazy double split (window.lockPosition): the one pressed
         * for it (window._lmLockBy.to, the player it was pressed for), whoever you control now; a
         * lock without that owner holds the unit you control, as before */
        _lmAimHeld(): boolean {
            if (!window.lockPosition) return false;
            var by = window._lmLockBy;
            return by && by.to ? by.to === this : window.multiboxPlayerEnabled === this.number;
        },

        /** @param {number} rx @param {number} ry */
        /* "Keep moving" (lmMbInactiveMode): the offset of the aim this unit just sent (raw rx, ry of
         * this socket) to its centre, in world units (the same for every socket of the unit, so a
         * background reconnect on a mirrored socket keeps the direction; Rotate Map does not touch it).
         * The effective aim, not the raw cursor: with Limit position, dance or a line split the unit
         * runs on where it was going. Only a send that went out as this unit's own target counts (a
         * not living unit sends its last target instead, sendPosition), and only finite values.
         * "Move to last target" keeps the aim itself (_lmAimPt), also in world units and never raw (a
         * recalibration or a reconnect on a mirrored socket does not move the point), with the life
         * and socket it belongs to (_lmAimPtOk). */
        _lmKeepAim(rx: number, ry: number) {
            if (!this.active || !this._lmCentreOk()) return;
            var wx = this.rawToWorldX(rx), wy = this.rawToWorldY(ry);
            var dx = wx - this.rawToWorldX(this.convertX(this.playerX));
            var dy = wy - this.rawToWorldY(this.convertY(this.playerY));
            if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
            this.distX = dx;
            this.distY = dy;
            var pt = this._lmAimPt || (this._lmAimPt = { x: 0, y: 0, life: 0, gen: 0 });
            pt.x = wx;
            pt.y = wy;
            pt.life = this._lmLife;
            pt.gen = this.connectionGeneration;
        },

        /** @returns {LmAimPoint | null} */
        /* "Move to last target": the point of its last aim (_lmKeepAim) while it is of the unit's
         * current life and socket and the unit lives with a centre of this life; null otherwise (it
         * holds): a respawn (a new _lmLife), a reconnect or another server (a new connectionGeneration,
         * and the next own cell is a new life too) never sends a point of the last one */
        _lmAimPtOk(): LmAimPoint | null {
            var pt = this._lmAimPt;
            if (!pt || this.player !== true || this.active !== true || !this._lmCentreOk()) return null;
            return pt.life === this._lmLife && pt.gen === this.connectionGeneration ? pt : null;
        },

        /** @returns {boolean} */
        /* the unit's centre (playerX/Y) is finite and of its current life (_lmLife): set by
         * calculatePlayerMassAndPosition from this life's own cells, not left from the last one */
        _lmCentreOk(): boolean {
            return Number.isFinite(this.playerX) && Number.isFinite(this.playerY) && this._lmCentreLife === this._lmLife;
        },

        /** @param {number} count */
        /* LMEvents 'split' for a split of this unit, as LM.sendSplit for the main player's, with unit:
         * its number (count: pieces asked for, before: its own cells then) */
        _lmEmitSplit(count: number) {
            var E = window.LMEvents;
            if (!this.player || !this.active || !E || typeof E._has !== 'function' || !E._has('split')) return;
            var own = typeof this.getOwnPlayerCells === 'function' ? this.getOwnPlayerCells() : null;
            lmActionPolicy.emitSplit(count, own ? own.length : 0, this.number);
        },

        /** @returns {number[]} [x, y] */
        /* Cursor target for the controlled unit, in client space (like legendmod.cursorX/Y).
         * Mirrors LM.sendPosition: line lock snaps to the nearest of 8 directions, dance spins;
         * a running line split keeps its locked cursor (legendmod.cursorX/Y) over both. */
        _lmAimTarget(): number[] {
            var cx = legendmod.cursorX, cy = legendmod.cursorY;
            /* (the line and the spin start from this life's centre: none yet, the cursor as before) */
            if ((window.followStraight || legendmod.dance) && !legendmod.lineSplitActive && window.multiboxPlayerEnabled === this.number &&
                Number.isFinite(this.playerX) && Number.isFinite(this.playerY) && this._lmCentreLife === this._lmLife) {
                /* the main player's rule (lmActionPolicy.lineAim, #253 MB-A04) from this unit's own centre */
                var pt = { x: cx, y: cy }, d = lmActionPolicy.lineAim(pt, !!window.followStraight, cx, cy, this.playerX, this.playerY, this._lmLineDir, Date.now());
                if (window.followStraight && d >= 0) this._lmLineDir = d;
                cx = pt.x;
                cy = pt.y;
            }
            return [cx, cy];
        },

        /** @returns {boolean} */
        /* MB-R31: the flag only once the server got the request (a closed socket or a missing
         * client key left it on with no spectate on the server) */
        sendSpectate(): boolean {
            if (!this.sendAction(1)) return false;
            this.isSpectateEnabled = true
            /* MB-H2: the in-game spectator's free spectate wanted (_lmWantFree) survives its socket's
             * renewal (flushCellsData cleared the flag, the new socket's hello followed the leader) and
             * a repeated hello (it resets the server's spectate state, as for a tile in case 242) */
            if (this.staticX == null && this._lmWantFree) {
                lmSetFreeSpectate(this, false);
                this.sendFreeSpectate(true);
            }
            return true;
        },

        /** @param {boolean} [want] @returns {boolean} */
        /* MB-R30: accepts an optional desired state so callers that need
         * idempotency (e.g. tile handshake, spectator reconciliation) can set
         * free-spectate without toggling back and forth.  Called without an
         * argument it still toggles (the user hotkey uses that). */
        sendFreeSpectate(want?: boolean): boolean {
            var next = typeof want === 'boolean' ? want : !this.isFreeSpectate;
            if (next === this.isFreeSpectate) return true;
            /* MB-R31: the flag and the cursor loop change only after opcode 18 went out: a failed
             * send left the flag flipped, so the next (idempotent) request was skipped as done */
            if (!this.sendAction(18)) return false;
            lmSetFreeSpectate(this, next);
            /* In-game spectator (no static tile position): free spectate follows the
             * cursor. staticX is null for it, never 0, so this branch was dead. */
            if (this.staticX == null) {
                /* the mode wanted, changed only here (the user's Follow / Free switch): sendSpectate
                 * sends it again on the next socket */
                this._lmWantFree = this.isFreeSpectate;
                if (this.isFreeSpectate) {
                    this.sendCursor()
                } else {
                    lmNetTick.remove(this.positionController)
                    this.positionController = null
                }
            }
            return true;
        },

        /*
         * Full Map: hold this spectator's free camera on its tile. The target goes out at once and
         * every LM_TILE_MOVING_MS (500 ms) while the camera (opcode 17) is on its way or has drifted
         * off (checked every 100 ms); once the camera
         * sits on the target it is only refreshed every LM_TILE_REFRESH_MS (the server keeps the last
         * target, so the old 50 ms resend of an unchanged target was 20 packets a second per
         * spectator for nothing). A changed raw target (orientation or offset found, Rotate Map,
         * recalibration) is sent at once. Nothing is sent before both borders are known: the target
         * was sent unconverted, i.e. to the wrong place, until then.
         */
        startStaticPositionController() {
            lmNetTick.remove(this.staticPositionController);
            this.staticPositionController = null;
            if (this.staticX == null || this.staticY == null) return;
            this._lmTileSentAt = 0;
            this._lmTileChangedAt = 0;
            this._lmTileSentOn = false;
            this._lmTileSentX = this._lmTileSentY = NaN;
            this.staticPositionController = lmNetTick.add(() => this._lmTileTick(), 100, lmNetTick.RANK_TILE); /* the shared run (net-tick.js): by its own phase, after the cursors */
        },

        sendBotEject(): boolean { //specific private servers
            return this.sendAction(23);
        },

        sendBotSplit(): boolean { //specific private servers
            return this.sendAction(22);
        },

        sendEject(): boolean {
            /* aim like the split (it sent the raw cursor: no line lock / dance, no held position) */
            if (!this._lmAimForAct()) return false;
            return this.sendAction(21);
        },

        sendSplit(): boolean {
            /* aim like the cursor loop (line lock / dance); a crazy split keeps the held position */
            if (!this._lmAimForAct()) return false;
            if (!this.sendAction(17)) return false;
            this._lmEmitSplit(1);
            return true;
        },

        /** @returns {boolean} */
        /*
         * window.core routes double/triple/quad split and freeze to the active
         * multibox unit; these were missing and threw a TypeError. Same opcodes as
         * the main client (LM.sendDoubleSplit etc.).
         */
        _usesMultiSplitOpcodes(): boolean {
            return lmActionPolicy.multiSplitOp(window.legendmod && window.legendmod.serverType, 2) !== 0;
        },

        /** @param {number} count @returns {boolean} */
        /* a double / triple / quad split (count 2 / 3 / 4), the main player's rule (#253 MB-A03,
         * lmActionPolicy.multiSplitOp): the atomic opcode of the servers that have one aims as sendSplit does (they
         * sent the raw cursor) and sends one 'split' event for all pieces; elsewhere count single splits,
         * each with its own, stopping at the first that fails */
        _lmMultiSplit(count: number): boolean {
            var op = lmActionPolicy.multiSplitOp(window.legendmod && window.legendmod.serverType, count);
            if (op) {
                if (!this._lmAimForAct()) return false;
                if (!this.sendAction(op)) return false;
                this._lmEmitSplit(count);
                return true;
            }
            for (var i = 0; i < count; i++) if (!this.sendSplit()) return false;
            return true;
        },

        sendDoubleSplit(): boolean {
            return this._lmMultiSplit(2);
        },

        sendTripleSplit(): boolean {
            return this._lmMultiSplit(3);
        },

        sendQuadSplit(): boolean {
            return this._lmMultiSplit(4);
        },

        sendPlayerFreeze(): boolean {
            return this._usesMultiSplitOpcodes() ? this.sendAction(32) : false;
        },

        /** @param {string} nick @param {string} [profileSkin] @returns {boolean} */
        /* true when the spawn request was queued on the socket (sendMessage); a living unit sends none */
        sendNick(nick: string, profileSkin?: string): boolean {
            const mark = this._lmLifeMark();
            const owns = () => this._lmOwnsLife(mark);
            if (owns()) { //if cell didn't start
                //console.log(nick)
                //this.sendNickOnce=true
                const self = this;
                const sendSpawn = /** @param {string} token */ function (token: string) {
                    //var token = grecaptcha.getResponse();
                    let wire: string;
                    try {
                        wire = window.unescape(window.encodeURIComponent(nick));
                    } catch (e) {
                        return false;
                    }
                    if (self._lmServerType === 'expandingland' && profileSkin && !/[<>\x00]/.test(profileSkin)) {
                        try {
                            const skinWire = window.unescape(window.encodeURIComponent(profileSkin));
                            if (skinWire.length <= 127 && skinWire.length + 2 + wire.length <= 255) {
                                wire = '<' + skinWire + '>' + wire;
                            }
                        } catch (e) { /* malformed optional skin text must not prevent spawning */ }
                    }
                    const view = self.createView(1 + wire.length + 1 + token.length + 1);
                    let pos = 1;
                    for (let length = 0; length < wire.length; length++, pos++) view.setUint8(pos, wire.charCodeAt(length))
                    pos++
                    for (let length = 0; length < token.length; length++, pos++) view.setUint8(pos, token.charCodeAt(length));
                    return owns() && self.sendMessage(view) === true;
                };
                /* Like the main client (LM.sendNick) and Delta: spawn with token "0" on every
                 * server. agar.io asks for a v3 token with opcode 87 when it wants one (case 87
                 * answers it with 88), so the unit no longer waits up to 20 s for reCAPTCHA. */
                /* MB-R31: the nick it spawned with (playerNick) only for a request that went out:
                 * a refused send changes no identity its cells or sounds read */
                if (!owns() || !sendSpawn("0") || !owns()) return false;
                this.playerNick = nick;
                return true;
            }
            return false;
        },

        /** @param {number} x @param {number} y raw, in this socket's frame @param {boolean} [hold] @returns {boolean} */
        sendPosition(x: number, y: number, hold?: boolean): boolean {
            if (!this.isSocketOpen() || !this.connectionOpened || (!this.clientKey && this.integrity)) {
                return false;
            }
            let sendX = x;
            let sendY = y;
            if (this.player === true && !this.active && Number.isFinite(this.targetX) && Number.isFinite(this.targetY)) {
                sendX = /** @type {number} finite (checked) */ ((this.targetX) as number);
                sendY = /** @type {number} finite (checked) */ ((this.targetY) as number);
            }
            if (!Number.isFinite(sendX) || !Number.isFinite(sendY)) return false;
            /* hold: the cursor loop's send for an inactive unit (sendCursor, every 40 ms). The server
             * keeps the last target, so the very same packet (the same int32 target, x | 0 being what
             * setInt32 writes, and protocol key) goes again only as a 1 s keepalive (5 inactive units
             * sent 125 a second); a changed target, any other send and a new socket (_lmPosAt = 0 in
             * resetConnectionState) go out at once. false: nothing went out. */
            /* (the main player's rule, lmActionPolicy.repeats, #253 MB-A06: also of the same connection and life) */
            if (hold === true && lmActionPolicy.repeats(sendX, sendY, this.protocolKey, this.connectionGeneration, this._lmLife,
                this._lmPosX, this._lmPosY, this._lmPosK, this._lmPosGen, this._lmPosLife, this._lmPosAt, Date.now())) return false;
            const view = this.createView(13);
            view.setUint8(0, 16);
            view.setInt32(1, sendX, true);
            view.setInt32(5, sendY, true);
            view.setUint32(9, /** @type {number} null (no key: a private server) is written as 0 */ ((this.protocolKey) as number), true);
            /* MB-R31: true only when the target went out; a failed send keeps the last target the
             * server has (targetX/Y is what a not living unit sends again) */
            if (!this.sendMessage(view)) return false;
            this.targetX = sendX;
            this.targetY = sendY;
            this._lmPosX = sendX | 0;
            this._lmPosY = sendY | 0;
            this._lmPosK = this.protocolKey;
            this._lmPosAt = Date.now();
            /* whose target it is: the socket, connection and life it went out on (_lmAimForAct) */
            this._lmPosSock = this.socket;
            this._lmPosGen = this.connectionGeneration;
            this._lmPosLife = this._lmLife;
            return true;
        },
    });
})();
