// @ts-check
/* ws-spawn.js — Spawn: sendNick and sendNick2.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-actions.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        _lmSpawnReady() {
            var session = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            if (session === 'replay' || window._lmEvReplayOn || window._lmReplayQuiet) return false;
            if (!this.isSocketOpen()) return false;
            if (!this._lmConnIs('live') && this.connectionOpened !== true) return false;
            if (this.connectionIntegrity && !this.clientKey) return false;
            if (this.serverType === 'sigmally' && (!this.sigOpcodeMap || !this.sigHandshakeDone)) return false;
            if (this.serverType === 'senpa' && !this._senpaCanSend()) return false;
            if (this.serverType === 'garix' && this.garixHandshakeDone === false) return false;
            return true;
        },
        sendNick(nick) {
            /* The newest request owns the existing fallback, even when it cannot be dispatched.
             * Otherwise a refused request can leave an older callback sending the new nickname. */
            var _lmRetrySeq = this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
            this._lmSpawnAutoRetry = false;
            var _lmReqSocket = this.socket, _lmReqSeq = this._connectSeq || 0;
            nick = String(nick == null ? '' : nick);
            var _lmBg = !!(this._lmPlayBackground || (typeof window !== 'undefined' && window.application && window.application._lmBackgroundPlayDispatch)) &&
                !!(typeof window !== 'undefined' && window.multiboxPlayerEnabled && typeof lmMbAlive === 'function' &&
                    lmMbAlive(typeof lmMbFocused === 'function' ? lmMbFocused() : null));
            /* LW: Don't send spawn if already alive — flushCellsData clears
             * client view and causes cells to disappear even though server
             * ignores the join (cell_count > 0). */
            if (ogario.play) {
                /* Play also resumes the game from the menu: no client-made "[SERVER]" chat line each time */
                this._lmLastSpawnDispatch = { kind: 'refused', reason: 'alive' };
                return false;
            }
            if (!_lmBg && (!this._lmConnState || (typeof this._lmSpawnReady === 'function' && this._lmSpawnReady()))) {
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'play'); else lmSetMbUnit(0);
                /* The focus hook can synchronously replace the connection or dispatch a newer Play.
                 * Neither the old request nor its pending focus cleanup owns that new operation. */
                if (this.socket !== _lmReqSocket || (this._connectSeq || 0) !== _lmReqSeq || this._lmSpawnRetrySeq !== _lmRetrySeq) return false;
                /* the main player spawns: a unit chosen before takes no focus from it (lmMbChoicesEnd) */
                if (typeof lmMbChoicesEnd === 'function') lmMbChoicesEnd();
            }
            if (this.socket !== _lmReqSocket || (this._connectSeq || 0) !== _lmReqSeq || this._lmSpawnRetrySeq !== _lmRetrySeq) return false;
            /* Full Map keeps running through the spawn (owner: play with or without it): its tiles
             * stay open, the same sockets, and only add the rest of the map; the camera, the input
             * and the own cells stay the main connection's. The in-game spectator ends when the
             * player is in the world (_lmSpawnEndsSpectate), not here: a spawn the server ignores
             * or that is never sent (no handshake, no socket, captcha) tears nothing down. */

            // ===== Garix join: [0x00][tabID LE16][nick UTF-8 null-terminated] =====
            if (this.serverType === 'garix') {
                if ((typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) || this.garixHandshakeDone === false) {
                    this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                    return false;
                }
                var gBytes = new TextEncoder().encode(nick);
                var gv = this.createView(3 + gBytes.length + 1); // opcode + tabID + nick + null
                gv.setUint8(0, 0); // opcode 0
                gv.setUint16(1, this.garixTabID1 || 0, true);
                for (var gi = 0; gi < gBytes.length; gi++) {
                    gv.setUint8(3 + gi, gBytes[gi]!);
                }
                gv.setUint8(3 + gBytes.length, 0); // null terminator
                var gSent = this.sendBuffer(gv);
                if (!gSent) {
                    this._lmLastSpawnDispatch = { kind: 'refused', reason: 'send-failed' };
                    return false;
                }
                this.playerNick = nick;
                this._lmLastSpawnDispatch = { kind: 'sent' };
                console.log('%c[Garix]%c Join sent (tabID=' + (this.garixTabID1 || 0) + ' nick=' + nick + ')', 'color:#f8a', 'color:inherit');
                return true;
            }

            // ===== Sigmally join: JSON spawn via opcode qe[0] =====
            /* Before the opcode map arrives a raw frame would be decoded by the
             * server's shuffle table as a random opcode: do not send it. */
            if (this.serverType === 'sigmally' && (!this.sigOpcodeMap || !this.sigHandshakeDone)) {
                console.warn('%c[Sigmally]%c Spawn ignored: handshake not complete yet', 'color:#3af', 'color:inherit');
                this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                return false;
            }
            if (this.serverType === 'sigmally' && this.sigOpcodeMap) {
                var spawnJSON = JSON.stringify({
                    name: nick,
                    skin: '',
                    showClanmates: true,
                    password: ''
                });
                // Build: [qe[0]] + UTF-8 JSON string + null terminator
                // (charCodeAt truncated to a byte corrupted non-ASCII nicks)
                var sjBytes = new TextEncoder().encode(spawnJSON);
                var sjBuf = new ArrayBuffer(1 + sjBytes.length + 1);
                var sjArr = new Uint8Array(sjBuf);
                sjArr[0] = this.sigOpcodeMap[0]; // opcode 0 = spawn, encoded
                sjArr.set(sjBytes, 1);
                sjArr[1 + sjBytes.length] = 0; // null terminator
                /* Commit playerNick only when the raw spawn buffer was handed to an open socket (#49). */
                if (!this.sendBuffer(new DataView(sjBuf))) {
                    this._lmLastSpawnDispatch = { kind: 'refused', reason: 'send-failed' };
                    return false;
                }
                this.playerNick = nick;
                this._lmLastSpawnDispatch = { kind: 'sent' };
                console.log('%c[Sigmally]%c Spawn sent: ' + nick, 'color:#3af', 'color:inherit');
                return true;
            }

            // ===== Senpa join: opcode 10 (nick) + 11 (tag) + 0 (spawn) =====
            if (this.serverType === 'senpa') {
                /* WASM still loading or failed: closeConnection() left this.socket null. */
                if (!this._senpaCanSend()) {
                    if (window.toastr) toastr.warning(lmT('game1.senpa.notConnected'));
                    this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                    return false;
                }
                // Send nick (opcode 10): u8 length + UTF-16 (Delta writeUTF16StringLength)
                var senpaNick = nick.length > 255 ? nick.substring(0, 255) : nick;
                var nickBuf = new ArrayBuffer(1 + 1 + senpaNick.length * 2);
                var nickDV = new DataView(nickBuf);
                var nOff = 0;
                nickDV.setUint8(nOff, 10); nOff += 1;
                nickDV.setUint8(nOff, senpaNick.length); nOff += 1;
                for (var ni = 0; ni < senpaNick.length; ni++) {
                    nickDV.setUint16(nOff, senpaNick.charCodeAt(ni), true); nOff += 2;
                }
                // Send spawn (opcode 0 + unitID 0)
                var spawnBuf = new ArrayBuffer(2);
                var spawnDV = new DataView(spawnBuf);
                spawnDV.setUint8(0, 0);
                spawnDV.setUint8(1, 0); // unitId = 0
                try {
                    this.socket.send(nickBuf);
                    this.socket.send(new Uint8Array([11, 0]).buffer);
                    this.socket.send(spawnBuf);
                } catch (eSenpaSend) {
                    this._lmLastSpawnDispatch = { kind: 'refused', reason: 'send-failed' };
                    return false;
                }
                /* Spawning leaves spectate mode: cursor packets must use the player format again. */
                this._senpaSpectate = false;
                this.playerNick = nick;
                this._lmLastSpawnDispatch = { kind: 'sent' };
                console.log('%c[Senpa]%c Spawn sent: ' + nick, 'color:#fa3', 'color:inherit');
                return true;
            }

            var self = this
            this.playerNick = nick;

            /* Imsolo/Agar2 need the extended spawn [0][nick\0][skin\0][uuid\0][partyCode\0]
             * built in sendNick2; the 1.8 s fallback below never runs there (no LM.integrity). */
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                return this.sendNick2(nick);
            }

            /* ── Build <skin>nick prefix for ExpandingLand servers ──
             * The server's ProtocolLegacy parses <skin>nick format on spawn.
             * Only applied to ExpandingLand — other servers are unaffected. */
            var _isElTokenHost = function () {
                return Boolean(self.isLegendWorld || self.serverType === 'expandingland');
            };
            var _getSkinPrefix = function () {
                if (!_isElTokenHost()) return '';
                var skinForJoin = ogarcopythelb.skinURL || '';
                if (!skinForJoin && window.UserVanillaSkin) {
                    var vs = window.UserVanillaSkin;
                    if (vs.startsWith('skin_')) vs = vs.substring(5);
                    if (vs && vs !== 'empty') skinForJoin = '%' + vs;
                }
                return skinForJoin ? ('<' + skinForJoin + '>') : '';
            };

            /*
             * ================================================================
             * SPAWN REQUEST
             * ================================================================
             *
             * IMPORTANT:
             *
             * Sending a spawn request does NOT mean that the player has
             * entered the world yet.
             *
             * Never start the Expanding Land visual-entry effect from here.
             *
             * The server must first acknowledge/create our player cell.
             * application.onPlayerSpawn() is the authoritative client-side
             * moment when that has happened.
             * ================================================================
             */
            var sendSpawn = /** @param {string} token */ function (token: string) {
                /* [0][<skin>nick][0][token][0], the one spawn packet of the main player and the units
                 * (lmActionPolicy.spawnView, #267 MB-A01; #146 LM-B04: one UTF-8 encoding, the skin URL went
                 * out one UTF-16 unit per byte before, and a lone surrogate threw URIError out of Play) */
                var view = lmActionPolicy.spawnView(function (n: number) { return self.createView(n); }, _getSkinPrefix() + self.playerNick, token);

                if ((typeof self.isSocketOpen === 'function' && !self.isSocketOpen()) ||
                    (self.connectionOpened && self.connectionIntegrity && !self.clientKey) ||
                    (self._lmConnState && self._lmConnState !== 'practice' && typeof self._lmConnIs === 'function' && !self._lmConnIs('live') && self.connectionOpened !== true)) {
                    return false;
                }
                /*
                 * Only transmit the request: the visible join effect starts later from
                 * application.onPlayerSpawn() (the server confirms the player cell).
                 */
                if (self.sendMessage(view) !== true) return false;
                /* Expanding Land still needs its old-cell flush for the new life. #146 LM-B03: only
                 * once the request went out (a refused or throwing send emptied the world before);
                 * the server's answer, a later message event, still finds it flushed. */
                if (_isElTokenHost()) self.flushCellsData(true);
                return true;
            };


            /* the private servers' spawn: the same packet with token '0' */
            var sendSpawnPrivateServer = function () { return sendSpawn('0'); };

            var _lmRetryApp = (typeof window !== 'undefined' && window.application) || null;
            var _lmIsAutoRetry = !!(
                (_lmRetryApp && _lmRetryApp._lmAutoRespDispatch) ||
                ((this._lmPlayBackground || (_lmRetryApp && _lmRetryApp._lmBackgroundPlayDispatch)) &&
                    !(_lmRetryApp && _lmRetryApp._lmManualPlayDispatch))
            );
            var _lmRetryLife = +this._lmLife || 0;
            var dispatched = !LM.integrity ? sendSpawnPrivateServer() : sendSpawn('0');
            if (this.socket !== _lmReqSocket || (this._connectSeq || 0) !== _lmReqSeq || this._lmSpawnRetrySeq !== _lmRetrySeq) return false;
            if (dispatched !== true) {
                var waiting = (typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) ||
                    (this.connectionIntegrity && !this.clientKey) ||
                    (typeof this._lmSpawnReady === 'function' && !this._lmSpawnReady());
                this._lmLastSpawnDispatch = waiting ? { kind: 'waiting-ready' } : { kind: 'refused', reason: 'send-failed' };
                this._lmSpawnAutoRetry = false;
                try {
                    if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.decision === 'function') {
                        var _spEp = typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                        window.lmDiag.decision('ws-spawn', 'spawnReady', waiting ? 'not-ready' : 'blocked',
                            this.connectionIntegrity && !this.clientKey ? 'missing-key' : (typeof this.isSocketOpen === 'function' && !this.isSocketOpen() ? 'socket-not-open' : 'send-failed'),
                            undefined, undefined, _spEp || undefined);
                    }
                } catch (eD) { }
                return false;
            }
            this._lmLastSpawnDispatch = { kind: 'sent' };
            this._lmSpawnAutoRetry = _lmIsAutoRetry;
            /* Retry only on the same connection & socket, while still not playing and with no
             * newer spawn or spectate request (#146 RA-02-03). */
            var _lmRetrySocket = _lmReqSocket;
            setTimeout(function () {
                if (!window.cookieCaptchaOK && LM.integrity) {
                    if (self.socket !== _lmRetrySocket || (self._connectSeq || 0) !== _lmReqSeq || !self.isSocketOpen() || ogario.play || self._lmSpawnRetrySeq !== _lmRetrySeq || (+self._lmLife || 0) !== _lmRetryLife) return;
                    if (_lmIsAutoRetry) {
                        var _lmRetryMb = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
                        var _lmAutoOk = typeof window.lmEffectiveAutoRespawn === 'function'
                            ? window.lmEffectiveAutoRespawn()
                            : (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.autoResp === true &&
                                (!(_lmRetryMb && _lmRetryMb.length) || defaultmapsettings.mbAutoRespawn === true));
                        if (!_lmAutoOk) {
                            self._lmSpawnAutoRetry = false;
                            return;
                        }
                    }
                    self._lmSpawnAutoRetry = false;
                    if (typeof self._lmSpawnReady === 'function' && !self._lmSpawnReady()) return;
                    /* a multibox unit's login popup (window.MultiPending: always a unit, its token goes to
                     * that unit's socket only) does not hold P1's own retry: no P1 login, token or socket
                     * of it waits there (#136 DEP-02, LM-R01) */
                    /* a captcha the server asked for holds the request: no second spawn under it */
                    if (self._lmCaptchaDone) return;
                    /* and so does a challenge of this socket still open without a Quick Respawn waiting on it
                     * (an ordinary Play or AutoRespawn: #146 LM-B51); its token or failure settles it */
                    var v2 = self._lmV2CaptchaReq;
                    if (v2 && !v2.settled && v2.sock === self.socket && v2.seq === (self._connectSeq || 0)) return;
                    /* the same for its v3 challenge (opcode 87, _lmOp87): reCAPTCHA still loading kept
                     * window.cookieCaptchaOK false, and the retry sent a second spawn under it (#136) */
                    var v3 = self._lmV3CaptchaReq;
                    if (v3 && !v3.settled && v3.sock === self.socket && v3.seq === (self._connectSeq || 0)) return;
                    var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
                    if (sess === 'practice' || sess === 'replay') return;
                    if (_isExpandingLandClient(self)) {
                        legendmod.sendNick2(self.playerNick)
                    } else {
                        sendSpawn('0');
                    }
                }
            }, 1800);
            return true;

        },
        sendNick2(nick) {
            /* Direct/extended spawn requests also retire any previous generic fallback. */
            this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
            this._lmSpawnAutoRetry = false;
            if (ogario.play) {
                /* as sendNick: Play also resumes the game from the menu, no client-made "[SERVER]" chat line */
                this._lmLastSpawnDispatch = { kind: 'refused', reason: 'alive' };
                return false;
            }
            if ((typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) ||
                (this.connectionOpened && this.connectionIntegrity && !this.clientKey) ||
                (this._lmConnState && this._lmConnState !== 'practice' && typeof this._lmConnIs === 'function' && !this._lmConnIs('live') && this.connectionOpened !== true)) {
                this._lmLastSpawnDispatch = { kind: 'waiting-ready' };
                return false;
            }
            this.playerNick = nick;
            /* nick as its UTF-8 bytes, one char each (TextEncoder: a lone surrogate becomes U+FFFD,
             * encodeURIComponent threw URIError out of Play, #146 LM-B04) */
            var rawNick = nick;
            var nickBytes = new TextEncoder().encode(rawNick);
            nick = '';
            for (var nb = 0; nb < nickBytes.length; nb++) nick += String.fromCharCode(nickBytes[nb] as number);
            window.Bufferdata = nick;
            // Imsolo/Agar2: extended spawn = [0x00][nick\0][skin\0][uuid\0][partyCode\0]
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                /* #146 RA-02-09: UTF-8 TextEncoder replaces lone surrogates with U+FFFD instead of throwing URIError */
                var skinBytes = new TextEncoder().encode(ogarcopythelb.skinURL || '');
                var uuid = ''; // Guest mode — no Agar2 auth UUID
                /* the party box as the application reads it (app-party-state.js partyInput) */
                var partyCode = String(window.application && window.application.partyInput || '').substring(0, 7); // max 7 chars
                // Calculate total buffer size: opcode + nick + \0 + skin + \0 + uuid + \0 + partyCode + \0
                var totalLen = 1 + nick.length + 1 + skinBytes.length + 1 + uuid.length + 1 + partyCode.length + 1;
                var view = this.createView(totalLen);
                var pos = 0;
                view.setUint8(pos++, 0); // opcode 0x00
                for (var i = 0; i < nick.length; i++) view.setUint8(pos++, nick.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                new Uint8Array(view.buffer, view.byteOffset, view.byteLength).set(skinBytes, pos);
                pos += skinBytes.length;
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < uuid.length; i++) view.setUint8(pos++, uuid.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < partyCode.length; i++) view.setUint8(pos++, partyCode.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                var okIm = this.sendMessage(view) === true;
                this._lmLastSpawnDispatch = okIm ? { kind: 'sent' } : { kind: 'refused', reason: 'send-failed' };
                return okIm;
            }
            // Default (agar.io / Expanding Land / other): <skin>nick format
            /* Include skin in the join packet as <skin>nick format.
             * The server parses this at client.c:302 to store player->skin.
             * Without this, the server has no skin to broadcast in cell ADD packets. */
            var skinForJoin = ogarcopythelb.skinURL || '';
            if (!skinForJoin && window.UserVanillaSkin) {
                /* Use equipped vanilla skin if no custom URL set */
                var vs = window.UserVanillaSkin;
                if (vs.startsWith('skin_')) vs = vs.substring(5);
                if (vs && vs !== 'empty') skinForJoin = '%' + vs;
            }
            /* #146 LM-B04: the whole '<skin>nick' is one UTF-8 encoding (the skin URL went out one
             * UTF-16 unit per byte); a pure-ASCII packet is byte for byte the same */
            var joinBytes = new TextEncoder().encode(skinForJoin ? ('<' + skinForJoin + '>' + rawNick) : rawNick);
            var view = this.createView(1 + joinBytes.length);
            view.setUint8(0, 0);
            new Uint8Array(view.buffer, view.byteOffset, view.byteLength).set(joinBytes, 1);
            var okDefault = this.sendMessage(view) === true;
            this._lmLastSpawnDispatch = okDefault ? { kind: 'sent' } : { kind: 'refused', reason: 'send-failed' };
            /* the Expanding Land respawn flush (the map geometry stays) once the request went out:
             * a refused or throwing send no longer empties the world (#146 LM-B03) */
            if (okDefault && (this.isLegendWorld || this.serverType === 'expandingland')) this.flushCellsData(true);
            return okDefault;
        },
    });
    window._lmCore_ws_spawn = true;
})();
