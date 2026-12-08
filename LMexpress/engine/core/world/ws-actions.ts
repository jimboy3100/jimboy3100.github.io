// @ts-check
/* ws-actions.js — Packet senders: buffer, message, actions, spectate, split and eject.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-close.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        createView(t) {
            return new DataView(new ArrayBuffer(t));
        },
        /* true when the bytes were queued on the open socket. Only the view's own bytes go out:
         * a whole-buffer view (every sender today) hands over its ArrayBuffer as it is, a part
         * of a bigger buffer is sliced (same as Spect.sendBuffer). */
        sendBuffer(data) {
            if (!this.socket || this.socket.readyState !== 1) return false;
            return lmSendViewBytes(this.socket, data);
        },
        sendMessage(message) {
            /* delt.io (Delta's legacy protocol): send only the opcodes it reads
             * (spawn, spectate, mouse, split, Q, eject, ping/pong, handshake);
             * never chat 99, agar.io 102 tokens or LM/Expanding Land opcodes. Raga.pw (the agar.io
             * protocol with its own 102 channel) the same, and its 102 hello before the 255
             * (protocols/agario.js adapters.raga, the connection not opened yet). */
            if ((this.serverType === 'deltio' || this.serverType === 'raga') && message && message.buffer) {
                var _dlOp = new Uint8Array(message.buffer, message.byteOffset || 0, 1)[0];
                if ([0, 1, 16, 17, 18, 19, 21, 22, 226, 227, 254, 255].indexOf(_dlOp) === -1 &&
                    !(_dlOp === 102 && this.serverType === 'raga' && !this.connectionOpened)) return false;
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
                return false;
            }
            /* Replay Studio: split moments (17 split; 28/26/27 double/triple/quad on private servers)
             * and feeding (21, at most 4/s: mass lost by feeding is not a "big mass loss" bookmark) */
            if (window._lmRecLive && this === window.legendmod) {
                if (action === 17 || (action >= 26 && action <= 28)) window._lmRecEv('p', action === 17 ? 1 : action === 28 ? 2 : action === 26 ? 3 : 4);
                else if (action === 21 && !(Date.now() - (this._lmRecFeedAt || 0) < 250)) { this._lmRecFeedAt = Date.now(); window._lmRecEv('f', 0); }
            }
            // Sigmally: encode opcode through shuffle table
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                var sv = new DataView(new ArrayBuffer(1));
                sv.setUint8(0, this.sigOpcodeMap[action]);
                /* #125 NET-03: a send that throws went nowhere: false, no splitSent */
                if (!lmSendViewBytes(this.socket, sv)) return false;
                if (action === 17 || (action >= 26 && action <= 28)) this._lmSplitSent();
                return true;
            }
            // Garix: split (17) and eject (21) require tabID
            if (this.serverType === 'garix' && (action === 17 || action === 21)) {
                var gv = this.createView(3);
                gv.setUint8(0, action);
                gv.setUint16(1, this.garixTabID1 || 0, true);
                var gok = this.sendBuffer(gv);
                if (gok && action === 17) this._lmSplitSent();
                return !!gok;
            }
            const view = this.createView(1);
            view.setUint8(0, action);
            var sent = this.sendMessage(view);
            if (sent && (action === 17 || (action >= 26 && action <= 28))) this._lmSplitSent();
            return sent;
        },
        /* a split request went out (sendAction; Senpa's split opcode 22 in sendSplit and the macros): the
         * splitSent hook, which mergetimer.js follows (same position as its direct call before) */
        _lmSplitSent() {
            if (window._lmHooks) window._lmHooks.emit('splitSent', { conn: this });
        },
        sendSpectate() {
            this._lmSpecLb = null;
            this._lmSpecCell = null;
            this.isSpectateEnabled = true;
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry */
            if (this === window.legendmod && window._lmHooks) window._lmHooks.emit('playCancelled', { conn: this, why: 'spectate' });
            /* Expanding Land leaves World Spectate on opcode 1 and 18 (client.c on_spectate /
             * on_spectate_toggle): stop the World Spectate mouse pan here too, or the camera
             * kept panning away from the followed player. */
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            if (this.serverType === 'senpa') {
                this._senpaSpectate = true;
                // Mode byte of the cursor packet: 2 = follow top (Delta default), 1 = free roam.
                this._senpaSpecMode = 2;
                lmSetFreeSpectate(this, false);
                return; // Senpa spectate is toggled by mouse position opcode
            }
            // Sigmally has no plain spectate opcode: use free spectate (qe[18] + qe[19]), as Delta does.
            if (this.serverType === 'sigmally') {
                if (this.sigOpcodeMap && !this.isFreeSpectate) this.sendFreeSpectate();
                return;
            }
            /* opcode 1 is the follow camera: the server ends free roam with it (Expanding Land
             * on_spectate, Ogar servers), so the next Q starts free spectate again */
            lmSetFreeSpectate(this, false);
            this.sendAction(1);
        },
        /* Spawning ends every spectate mode (follow, free spectate, World Spectate) on every
         * protocol. A free spectate flag left on after the spawn was the wrong way round after the
         * next death: Q there started free spectate on the server while the flag went off, and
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
            if (this === window.legendmod && window.lmSpecMode === 'ingame') this._lmSpecSetMode('off');
        },
        sendFreeSpectate() {
            this._lmSpecLb = null;
            this._lmSpecCell = null;
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1; /* cancels a pending spawn retry, like sendSpectate */
            /* Expanding Land: Q in World Spectate goes to the follow camera (client.c
             * on_spectate_toggle: full map -> grouped); elsewhere it toggles free roam */
            var _lmFromWorld = !!(this._isWorldSpectating && this.isLegendWorld);
            lmSetFreeSpectate(this, _lmFromWorld ? false : !this.isFreeSpectate);
            if (_lmFromWorld) this.isSpectateEnabled = true;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            // Senpa has no free-spectate opcode: switch the cursor packet's mode byte instead.
            if (this.serverType === 'senpa') {
                this._senpaSpectate = true;
                this.isSpectateEnabled = true;
                this._senpaSpecMode = this.isFreeSpectate ? 1 : 2;
                return;
            }
            // Sigmally: free spectate requires two opcodes: qe[18] + qe[19] with delay
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                this.sendAction(18);
                /* the 19 belongs to this socket: a server change or reconnect in the 100 ms sends nothing
                 * (the new socket has its own opcode map and handshake) */
                var self = this, _lmFsSock = this.socket, _lmFsSeq = this._connectSeq;
                setTimeout(function () {
                    if (self.socket !== _lmFsSock || self._connectSeq !== _lmFsSeq) return;
                    self.sendAction(19);
                }, 100);
                return;
            }
            this.sendAction(18);
        },
        sendBotEject() {
            //this.sendPosition();
            this.sendAction(23);
        },
        sendBotSplit() {
            //this.sendPosition();
            this.sendAction(22);
        },
        sendEject() {
            this.sendPosition();
            if (this.serverType === 'senpa') {
                // Senpa eject: opcode 23 + unitId(u8) + isMacro(u8)=0
                var ejBuf = new ArrayBuffer(3);
                var ejDV = new DataView(ejBuf);
                ejDV.setUint8(0, 23);
                ejDV.setUint8(1, 0); // unitId
                ejDV.setUint8(2, 0); // isMacro = false
                if (this._senpaCanSend()) lmSendViewBytes(this.socket, ejDV);
                return;
            }
            this.sendAction(21);
        },
        sendSplit() {
            this.sendPosition();
            /* "split" for scripts and the Analytics coach: one event per split sent; before = own
             * cell count when it was sent */
            if (this.play && window.LMEvents._has('split')) window.LMEvents.emit('split', { time: Date.now(), count: 1, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                // Senpa split: opcode 22 + unitId(u8) + count(u8)=1
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22);
                spDV.setUint8(1, 0); // unitId
                spDV.setUint8(2, 1); // split count = 1
                if (this._senpaCanSend() && lmSendViewBytes(this.socket, spDV)) this._lmSplitSent();
                return;
            }
            this.sendAction(17);
        },
        // Multi-protocol split macros for Imsolo/Agar2/Garix (opcodes 0x1A, 0x1B, 0x1C)
        sendDoubleSplit() {
            /* the fallback below sends single splits, which emit their own "split" events */
            if (this.play && window.LMEvents._has('split') && /^(senpa|imsolo|agar2|garix|private)$/.test(/** @type {string} */ ((this.serverType) as string))) window.LMEvents.emit('split', { time: Date.now(), count: 2, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                this.sendPosition();
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, 2);
                if (this._senpaCanSend() && lmSendViewBytes(this.socket, spDV)) this._lmSplitSent();
                return;
            }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendPosition();
                this.sendAction(28); // 0x1C
            } else {
                this.sendSplit(); this.sendSplit(); // fallback: 2x regular split
            }
        },
        sendTripleSplit() {
            /* the fallback below sends single splits, which emit their own "split" events */
            if (this.play && window.LMEvents._has('split') && /^(senpa|imsolo|agar2|garix|private)$/.test(/** @type {string} */ ((this.serverType) as string))) window.LMEvents.emit('split', { time: Date.now(), count: 3, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                this.sendPosition();
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, 3);
                if (this._senpaCanSend() && lmSendViewBytes(this.socket, spDV)) this._lmSplitSent();
                return;
            }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendPosition();
                this.sendAction(26); // 0x1A
            } else {
                this.sendSplit(); this.sendSplit(); this.sendSplit(); // fallback: 3x regular split
            }
        },
        sendQuadSplit() {
            /* the fallback below sends single splits, which emit their own "split" events */
            if (this.play && window.LMEvents._has('split') && /^(senpa|imsolo|agar2|garix|private)$/.test(/** @type {string} */ ((this.serverType) as string))) window.LMEvents.emit('split', { time: Date.now(), count: 4, before: this.playerCells ? this.playerCells.length : 0 });
            if (this.serverType === 'senpa') {
                this.sendPosition();
                var spBuf = new ArrayBuffer(3);
                var spDV = new DataView(spBuf);
                spDV.setUint8(0, 22); spDV.setUint8(1, 0); spDV.setUint8(2, 4);
                if (this._senpaCanSend() && lmSendViewBytes(this.socket, spDV)) this._lmSplitSent();
                return;
            }
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendPosition();
                this.sendAction(27); // 0x1B
            } else {
                this.sendSplit(); this.sendSplit(); this.sendSplit(); this.sendSplit(); // fallback
            }
        },
        sendPlayerFreeze() {
            if (this.serverType === 'imsolo' || this.serverType === 'agar2' || this.serverType === 'garix' || this.serverType === 'private') {
                this.sendAction(32); // 0x20 — player freeze toggle
            }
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
    });
    window._lmCore_ws_actions = true;
})();
