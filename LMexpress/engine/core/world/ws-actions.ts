// @ts-check
/* ws-actions.js — Packet senders: buffer, message, actions, spectate, split and eject.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-close.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    /* The main player's action uses the same aim outcome for every protocol. */
    function aimForAct(conn: LmConnection): boolean {
        var aim = conn.sendPosition(undefined, undefined, undefined, false, true);
        return aim === 'sent' || aim === 'held';
    }

    window._lmMergeDescriptors(LM, {
        createView(t) {
            return new DataView(new ArrayBuffer(t));
        },
        /* true when the bytes were queued on the open socket. Only the view's own bytes go out:
         * a whole-buffer view (every sender today) hands over its ArrayBuffer as it is, a part
         * of a bigger buffer is sliced (same as Spect.sendBuffer). */
        sendBuffer(data) {
            if (!this.socket || this.socket.readyState !== 1) return false;
            if (!this.connectionOpened && data && data.byteLength >= 1 && typeof (data as DataView).getUint8 === 'function') {
                this._lmLastTxOp = (data as DataView).getUint8(0);
            }
            return lmSendViewBytes(this.socket, data);
        },
        sendMessage(message) {
            if (message && message.byteLength >= 1 && typeof message.getUint8 === 'function') {
                this._lmLastTxOp = message.getUint8(0);
            }
            /* delt.io: Delta's own protocol (protocols/deltio.js): the packet as Delta's, xored with its key;
             * only the player's spawn, spectate, mouse, split and feed go there (no bots, no autoplay) */
            if (this.serverType === 'deltio') {
                return !!this._lmDl && window.lmDeltio.send(this.socket, this._lmDl, message);
            }
            /* Raga.pw (the agar.io protocol with its own 102 channel): send only the opcodes it reads
             * (spawn, spectate, mouse, split, Q, eject, ping/pong, handshake); never chat 99, agar.io 102
             * tokens or LM/Expanding Land opcodes, except its 102 hello before the 255
             * (protocols/agario.js adapters.raga, the connection not opened yet). */
            if (this.serverType === 'raga' && message && message.buffer) {
                var _dlOp = new Uint8Array(message.buffer, message.byteOffset || 0, 1)[0];
                if ([0, 1, 16, 17, 18, 19, 21, 22, 226, 227, 254, 255].indexOf(_dlOp) === -1 &&
                    !(_dlOp === 102 && !this.connectionOpened)) return false;
            }
            /* The client key steps once per message that went out (as the server's does): only
             * after sendBuffer took it (lmSendCipherSequence, runtime-globals.js). */
            var _lmPhysicsTrace = window.LMPhysicsCapture;
            if (!_lmPhysicsTrace) return lmSendCipherSequence(this, message, !!(this.connectionOpened && this.connectionIntegrity), true);
            /* Only the trace decodes whitelisted movement/split/eject inputs before ciphering.
             * The ordinary sender is called once; failed sends never become recorded inputs, and
             * afterSend drops the input of a trace that was detached meanwhile. */
            var _lmPhysicsInput: LmPhysicsInput | null = null;
            try { _lmPhysicsInput = _lmPhysicsTrace.beforeSend(this, message); }
            catch (e) { if (window.LMPhysicsCapture === _lmPhysicsTrace) window.LMPhysicsCapture = undefined; }
            var _lmPhysicsSent = lmSendCipherSequence(this, message, !!(this.connectionOpened && this.connectionIntegrity), true);
            if (_lmPhysicsSent && _lmPhysicsInput) {
                try { _lmPhysicsTrace.afterSend(this, _lmPhysicsInput); }
                catch (e) { if (window.LMPhysicsCapture === _lmPhysicsTrace) window.LMPhysicsCapture = undefined; }
            }
            return _lmPhysicsSent;
        },
        sendAction(action) {
            /* true when the action went out, false when nothing was sent. A split that went out
             * (17, and 28 / 26 / 27, the double / triple / quad split of private servers) is told
             * by the splitSent hook, which the merge timing state follows (MergeTimerController.onSplitRequest:
             * the cause of the split the next world updates confirm; no send proves the server split). */

            if (!this.isSocketOpen()) {
                try {
                    if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.decision === 'function') {
                        var _aEp1 = typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                        window.lmDiag.decision('ws-actions', action === 21 ? 'canFeed' : 'canSplit', 'not-ready', 'socket-not-open', undefined, undefined, _aEp1 || undefined);
                    }
                } catch (eD) { }
                return false;
            }
            var sent = false;
            // Sigmally: encode opcode through shuffle table
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                var sv = new DataView(new ArrayBuffer(1));
                sv.setUint8(0, this.sigOpcodeMap[action]);
                /* #125 NET-03: a send that throws went nowhere: false, no splitSent */
                if (!lmSendViewBytes(this.socket, sv)) return false;
                sent = true;
            } else if (this.serverType === 'garix' && (action === 17 || action === 21)) {
                // Garix: split (17) and eject (21) require tabID
                var gv = this.createView(3);
                gv.setUint8(0, action);
                gv.setUint16(1, this.garixTabID1 || 0, true);
                sent = !!this.sendBuffer(gv);
                if (!sent) return false;
            } else {
                const view = this.createView(1);
                view.setUint8(0, action);
                sent = this.sendMessage(view) === true;
                if (!sent) return false;
            }
            /* Replay Studio & split hooks fire only after the packet actually went out on the wire.
             * What went out: a split of that many pieces or a feed, as a unit's sendAction reads it
             * (lmActionPolicy.actionKind, #253 MB-A07) */
            var kind = lmActionPolicy.actionKind(action);
            if (window._lmRecLive && this === window.legendmod) {
                if (kind > 0) window._lmRecEv('p', kind);
                else if (kind < 0 && !(Date.now() - (this._lmRecFeedAt || 0) < 250)) { this._lmRecFeedAt = Date.now(); window._lmRecEv('f', 0); }
            }
            if (kind > 0) this._lmSplitSent();
            else if (kind < 0) this._lmEjectSent();
            return true;
        },
        /* a split request went out (sendAction; Senpa's split opcode 22 in sendSplit and the macros): the
         * splitSent hook, which mergetimer.js follows (same position as its direct call before) */
        _lmSplitSent() {
            if (window._lmHooks) window._lmHooks.emit('splitSent', { conn: this });
        },
        /* an eject went out (sendAction 21): the ejectSent hook, only while someone listens (#143: the
         * live trophy collector's input intents; nothing is made otherwise) */
        _lmEjectSent() {
            if (window._lmHooks && window._lmHooks.has('ejectSent')) window._lmHooks.emit('ejectSent', { conn: this });
        },
        sendSpectate() {
            const fs = this._lmFsTok;
            if (this.serverType === 'sigmally' && fs && fs.state === 'incomplete' &&
                fs.socket === this.socket && fs.seq === this._connectSeq) {
                try {
                    if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.decision === 'function') {
                        var _aEp2 = typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                        window.lmDiag.decision('ws-actions', 'spectateReady', 'blocked', 'sigmally-incomplete', undefined, undefined, _aEp2 || undefined);
                    }
                } catch (eD) { }
                return false;
            }
            var _lmFromWorld = !!this._isWorldSpectating;
            if (this.serverType === 'senpa') {
                this._lmSpecLb = null;
                this._lmSpecCell = null;
                this.isSpectateEnabled = true;
                this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry */
                if (this === window.legendmod && window._lmHooks) window._lmHooks.emit('playCancelled', { conn: this, why: 'spectate' });
                this._isWorldSpectating = false;
                this._worldSpecPanX = 0;
                this._worldSpecPanY = 0;
                if (this._worldSpectatePending) this._lmClearWorldSpectatePending();
                this._senpaSpectate = true;
                // Mode byte of the cursor packet: 2 = follow top (Delta default), 1 = free roam.
                this._senpaSpecMode = 2;
                lmSetFreeSpectate(this, false);
                return true; // Senpa spectate is toggled by mouse position opcode
            }
            // Sigmally has no plain spectate opcode: use free spectate (qe[18] + qe[19]), as Delta does.
            if (this.serverType === 'sigmally') {
                if (_lmFromWorld && this.sigOpcodeMap && !this.isFreeSpectate) {
                    if (!this.sendFreeSpectate()) return false;
                }
                this._lmSpecLb = null;
                this._lmSpecCell = null;
                this.isSpectateEnabled = true;
                this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
                if (this === window.legendmod && window._lmHooks) window._lmHooks.emit('playCancelled', { conn: this, why: 'spectate' });
                this._isWorldSpectating = false;
                this._worldSpecPanX = 0;
                this._worldSpecPanY = 0;
                if (this._worldSpectatePending) this._lmClearWorldSpectatePending();
                if (!_lmFromWorld && this.sigOpcodeMap && !this.isFreeSpectate) return this.sendFreeSpectate();
                return true;
            }
            /* When leaving Expanding Land World Spectate, opcode 1 must go out and stay on the same
             * connection/socket before local state or free-spectate exit phases commit (#146 RA-07-03). */
            if (_lmFromWorld) {
                var _wsSeq = this._connectSeq || 0, _wsSock = this.socket;
                if (!this.sendAction(1) || (this._connectSeq || 0) !== _wsSeq || this.socket !== _wsSock) return false;
            }
            this._lmSpecLb = null;
            this._lmSpecCell = null;
            this.isSpectateEnabled = true;
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry */
            if (this === window.legendmod && window._lmHooks) window._lmHooks.emit('playCancelled', { conn: this, why: 'spectate' });
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            /* a World Spectate still waiting for its send (_lmWorldSpectateFlush) is superseded */
            if (this._worldSpectatePending) this._lmClearWorldSpectatePending();
            /* opcode 1 is the follow camera: the server ends free roam with it (Expanding Land
             * on_spectate, Ogar servers), so the next bound Free Spectate hotkey starts it again */
            lmSetFreeSpectate(this, false);
            return _lmFromWorld ? true : !!this.sendAction(1);
        },
        /* Expanding Land World Spectate (opcode 55): the mode starts only when the 55 went out.
         * A refused send (a keyed connection before its key, a socket that refuses) changes no
         * mode, pan or free spectate (#146 LM-B75: it said World Spectate with nothing sent). */
        _lmWorldSpectateSend() {
            var _wsSeq = this._connectSeq || 0, _wsSock = this.socket;
            if (!this.sendAction(55) || (this._connectSeq || 0) !== _wsSeq || this.socket !== _wsSock) return false;
            this._isWorldSpectating = true;
            /* World Spectate is its own mode: a free spectate before it is over (the next bound Free Spectate key
             * goes to the follow camera, sendFreeSpectate), and its follows stop */
            lmSetFreeSpectate(this, false);
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            var _onSend = this._lmWorldSpectateOnSend;
            this._lmWorldSpectateOnSend = null;
            if (typeof _onSend === 'function') _onSend(this);
            return true;
        },
        /* The World Spectate asked for before this connection could send it (the button while
         * connecting or before the key): sent once on this exact Expanding Land URL, at the open
         * (onOpen) and again when the key arrives (_lmOp241). The request stays until it went
         * out, a Spectate or a spawn supersedes it, or the connection ends (closeConnection,
         * connect to another URL): no timer, no repeated sends. */
        _lmWorldSpectateFlush() {
            if (!this._worldSpectatePending || this._worldSpectatePendingUrl !== this.ws ||
                this.serverType !== 'expandingland' || !this.isSocketOpen() || !this._lmConnIs('live')) return false;
            if (!this._lmWorldSpectateSend()) return false;
            if (this._worldSpectatePending) this._lmClearWorldSpectatePending();
            return true;
        },
        /* Spawning ends every spectate mode (follow, free spectate, World Spectate) on every
         * protocol. A free spectate flag left on after the spawn was the wrong way round after the
         * next death: the Free Spectate key started free spectate on the server while the flag went off, and
         * Watch killer and the leaderboard / click follows judged by the stale flag.
         * The in-game spectator ends with them (its follow / free camera cannot drive the playing
         * camera): closed with its socket through the mode, as a toggle does (Play once cleared
         * only its flag, it ran on unseen and the next toggle did nothing). Full Map stays on. */
        _lmSpawnEndsSpectate() {
            this.isSpectateEnabled = false;
            lmSetFreeSpectate(this, false);
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            if (this._worldSpectatePending) this._lmClearWorldSpectatePending();
            /* and a Sigmally 19 still waiting for its 100 ms belonged to the spectator before (#146 LM-B54) */
            this._lmFsTok = null;
            if (this === window.legendmod && window.lmSpecMode === 'ingame') this._lmSpecSetMode('off');
        },
        sendFreeSpectate() {
            var _lmFromWorld = !!(this._isWorldSpectating && this.isLegendWorld);
            var nextFree = _lmFromWorld ? false : !this.isFreeSpectate;
            // Senpa has no free-spectate opcode: switch the cursor packet's mode byte instead.
            if (this.serverType === 'senpa') {
                this._lmSpecLb = null;
                this._lmSpecCell = null;
                this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
                lmSetFreeSpectate(this, nextFree);
                if (_lmFromWorld) this.isSpectateEnabled = true;
                this._isWorldSpectating = false;
                this._worldSpecPanX = 0;
                this._worldSpecPanY = 0;
                this._senpaSpectate = true;
                this.isSpectateEnabled = true;
                this._senpaSpecMode = this.isFreeSpectate ? 1 : 2;
                return true;
            }
            /* Sigmally's two commands are one transition. Keep the token through both sends,
             * including synchronous callbacks, and distinguish refused phase two from completion (#146 RA-02-08). */
            const sig = this.serverType === 'sigmally' && !!this.sigOpcodeMap;
            const socket = this.socket, seq = this._connectSeq, old = this._lmFsTok;
            if (sig && old && old.socket === socket && old.seq === seq) return false;
            const tok: NonNullable<LmConnection['_lmFsTok']> | null = sig ? { socket, seq, state: 'pending' } : null;
            if (tok) this._lmFsTok = tok;
            const owns = () => this.socket === socket && this._connectSeq === seq && (!tok || this._lmFsTok === tok);
            if (!this.sendAction(18) || !owns()) {
                if (tok && this._lmFsTok === tok) this._lmFsTok = null;
                return false;
            }
            this._lmSpecLb = null;
            this._lmSpecCell = null;
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry, like sendSpectate */
            /* Expanding Land: Q in World Spectate goes to the follow camera (client.c
             * on_spectate_toggle: full map -> grouped); elsewhere it toggles free roam */
            lmSetFreeSpectate(this, nextFree);
            if (_lmFromWorld) this.isSpectateEnabled = true;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            if (!owns()) return false;
            // Sigmally: free spectate requires two opcodes: qe[18] + qe[19] with delay
            if (tok) {
                setTimeout(() => {
                    if (this._lmFsTok !== tok) return;
                    if (!owns()) { this._lmFsTok = null; return; }
                    const sent = this.sendAction(19);
                    if (!owns()) {
                        if (this._lmFsTok === tok) this._lmFsTok = null;
                        return;
                    }
                    if (sent) { this._lmFsTok = null; return; }
                    /* RA-02-08: the remote result of 18 alone is unknown. Do not retry, send
                     * another toggle, or claim a rollback. Disable local follow authority until
                     * a confirmed spawn or a new connection resets the transaction. */
                    tok.state = 'incomplete';
                    this.isSpectateEnabled = false;
                    this._lmSpecLb = null;
                    this._lmSpecCell = null;
                    lmSetFreeSpectate(this, false);
                    if (owns() && typeof this._lmUiNotice === 'function')
                        this._lmUiNotice('warning', lmT('game1.sigmally.spectateIncomplete'));
                }, 100);
            }
            return true;
        },
        sendBotEject() {
            //this.sendPosition();
            return this.sendAction(23);
        },
        sendBotSplit() {
            //this.sendPosition();
            return this.sendAction(22);
        },
        sendEject() {
            if (!aimForAct(this)) {
                try {
                    if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.decision === 'function') {
                        var _aEp3 = typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                        window.lmDiag.decision('ws-actions', 'canFeed', 'not-ready', typeof this.isSocketOpen === 'function' && !this.isSocketOpen() ? 'socket-not-open' : 'not-playing', undefined, undefined, _aEp3 || undefined);
                    }
                } catch (eD) { }
                return false;
            }
            if (this.serverType === 'senpa') {
                // Senpa eject: opcode 23 + unitId(u8) + isMacro(u8)=0
                var ejBuf = new ArrayBuffer(3);
                var ejDV = new DataView(ejBuf);
                ejDV.setUint8(0, 23);
                ejDV.setUint8(1, 0); // unitId
                ejDV.setUint8(2, 0); // isMacro = false
                if (!this._senpaCanSend() || !lmSendViewBytes(this.socket, ejDV)) return false;
                if (window._lmRecLive && this === window.legendmod && !(Date.now() - (this._lmRecFeedAt || 0) < 250)) {
                    this._lmRecFeedAt = Date.now(); window._lmRecEv('f', 0);
                }
                return true;
            }
            return this.sendAction(21);
        },
        sendSplit() {
            if (!aimForAct(this)) {
                try {
                    if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.decision === 'function') {
                        var _aEp4 = typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                        window.lmDiag.decision('ws-actions', 'canSplit', 'not-ready', typeof this.isSocketOpen === 'function' && !this.isSocketOpen() ? 'socket-not-open' : 'not-playing', undefined, undefined, _aEp4 || undefined);
                    }
                } catch (eD) { }
                return false;
            }
            var before = this.playerCells ? this.playerCells.length : 0;
            var ok = false;
            if (this.serverType === 'senpa') {
                // Senpa split: opcode 22 + unitId(u8) + count(u8)=1
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22);
                spDV.setUint8(1, 0); // unitId
                spDV.setUint8(2, 1); // split count = 1
                ok = !!(this._senpaCanSend() && lmSendViewBytes(this.socket, spDV));
                if (ok) {
                    if (window._lmRecLive && this === window.legendmod) window._lmRecEv('p', 1);
                    this._lmSplitSent();
                }
            } else {
                ok = this.sendAction(17);
            }
            /* "split" for scripts and the Analytics coach: emit only after the split went out. */
            if (ok && this.play) lmActionPolicy.emitSplit(1, before);
            return ok;
        },
        /* A double / triple / quad split (count 2 / 3 / 4), the units' rule (#253 MB-A03): Senpa's split
         * opcode 22 with the count; the atomic opcode of the servers that have one (lmActionPolicy.multiSplitOp: Imsolo,
         * Agar2, Garix, private: 28 / 26 / 27); elsewhere count single splits, stopping at the first that
         * fails. One 'split' event for all pieces of an atomic split, each single split its own. */
        _lmMultiSplit(count) {
            var before = this.playerCells ? this.playerCells.length : 0;
            if (this.serverType === 'senpa') {
                if (!aimForAct(this)) return false;
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, count);
                if (!this._senpaCanSend() || !lmSendViewBytes(this.socket, spDV)) return false;
                if (window._lmRecLive && this === window.legendmod) window._lmRecEv('p', count);
                this._lmSplitSent();
                if (this.play) lmActionPolicy.emitSplit(count, before);
                return true;
            }
            var op = lmActionPolicy.multiSplitOp(this.serverType, count);
            if (op) {
                if (!aimForAct(this)) return false;
                if (!this.sendAction(op)) return false;
                if (this.play) lmActionPolicy.emitSplit(count, before);
                return true;
            }
            for (var i = 0; i < count; i++) if (!this.sendSplit()) return false; // fallback: stop cleanly if a split fails
            return true;
        },
        sendDoubleSplit() {
            return this._lmMultiSplit(2);
        },
        sendTripleSplit() {
            return this._lmMultiSplit(3);
        },
        sendQuadSplit() {
            return this._lmMultiSplit(4);
        },
        sendPlayerFreeze() {
            if (lmActionPolicy.multiSplitOp(this.serverType, 2) !== 0) {
                return this.sendAction(32); // 0x20 — player freeze toggle
            }
            return false;
        },
        sendFBIDS(data) { //Yahnych
            if (data) {
                var friendsIDs = "";

                /* FacebookIDs is null until setFBIDs: only the friends the master gave go out then */
                var pIDs = application.FacebookIDs ? application.FacebookIDs.split(',') : [];
                for (let length = 0; length < pIDs.length; length++) {
                    if (friendsIDs.length === 0) {
                        friendsIDs += pIDs[length].split(':')[0];
                    } else {
                        friendsIDs += "|" + pIDs[length].split(':')[0];
                    }
                }
                for (let length = 0; length < data.length; length++) {
                    if (friendsIDs.length === 0) {
                        friendsIDs += data[length].id
                    } else {
                        friendsIDs += "|" + data[length].id
                    }
                }
                friendsIDs = unescape(encodeURIComponent(friendsIDs));
                const view = this.createView(2 + friendsIDs.length);
                view.setUint8(0, 5);
                for (let length = 0; length < friendsIDs.length; length++) {
                    view.setUint8(1 + length, friendsIDs.charCodeAt(length));
                }
                view.setUint8(friendsIDs.length + 1, 0);
                this.sendMessage(view);
            }
        },
        /* #257 FB-R06: the Facebook friends go out (sendFBIDS, the same opcode 5 as before) once per
         * connection and login, when both are ready, in either order:
         * - the server acknowledged the login on this connection (opcode 103: _lmFbAckSeq/_lmFbAckGen),
         * - the friend list of this login is known (master._lmFbFriendsGen, set by the /me/friends
         *   answer, also when it had no list: then the list we have, maybe empty, goes).
         * The acknowledgement sent master.fbUsers at once, so a list that came after it was never
         * sent on that connection. A list not known yet waits for its answer (no polling, nothing
         * sent twice); a logout or a new login (another authGeneration) or a new connection
         * (_connectSeq) starts again. Only for a Facebook login. */
        _lmFbIdsSync() {
            var m = window.master;
            if (!m || m.context !== 'facebook') return;
            var seq = this._connectSeq || 0, gen = m.authGeneration || 0;
            if (this._lmFbAckSeq !== seq || this._lmFbAckGen !== gen) return;
            if (m._lmFbFriendsGen !== gen) return;
            if (this._lmFbIdsSentSeq === seq && this._lmFbIdsSentGen === gen) return;
            this._lmFbIdsSentSeq = seq;
            this._lmFbIdsSentGen = gen;
            this.sendFBIDS(m.fbUsers || []);
        },
    });
    window._lmCore_ws_actions = true;
})();
