// @ts-check
/* ws-spawn.js — Spawn: sendNick and sendNick2.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-actions.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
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
                /* the main player spawns: a unit chosen before takes no focus from it (lmMbChoicesEnd) */
                if (typeof lmMbChoicesEnd === 'function') lmMbChoicesEnd();
            }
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
                var encoded = window.unescape(window.encodeURIComponent(nick));
                var gv = this.createView(3 + encoded.length + 1); // opcode + tabID + nick + null
                gv.setUint8(0, 0); // opcode 0
                gv.setUint16(1, this.garixTabID1 || 0, true);
                for (var gi = 0; gi < encoded.length; gi++) {
                    gv.setUint8(3 + gi, encoded.charCodeAt(gi));
                }
                gv.setUint8(3 + encoded.length, 0); // null terminator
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
                var skinPrefix =
                    _getSkinPrefix();


                nick =
                    skinPrefix +
                    window.unescape(
                        window.encodeURIComponent(
                            self.playerNick
                        )
                    );


                var view =
                    self.createView(
                        1 +
                        nick.length +
                        1 +
                        token.length +
                        1
                    );


                var pos =
                    1;


                for (
                    let length = 0;
                    length < nick.length;
                    length++,
                    pos++
                ) {
                    view.setUint8(
                        pos,
                        /** @type {number} */ ((nick.codePointAt(
                            length
                        )) as number)
                    );
                }


                /*
                 * Null separator between nickname and token.
                 */
                pos++;


                for (
                    let length = 0;
                    length < token.length;
                    length++,
                    pos++
                ) {
                    view.setUint8(
                        pos,
                        /** @type {number} */ ((token.codePointAt(
                            length
                        )) as number)
                    );
                }


                /*
                 * Expanding Land still needs its old-cell flush BEFORE
                 * requesting a new life.
                 *
                 * But DO NOT start the join visual effect here.
                 */
                if ((typeof self.isSocketOpen === 'function' && !self.isSocketOpen()) ||
                    (self.connectionOpened && self.connectionIntegrity && !self.clientKey) ||
                    (self._lmConnState && self._lmConnState !== 'practice' && typeof self._lmConnIs === 'function' && !self._lmConnIs('live') && self.connectionOpened !== true)) {
                    return false;
                }
                if (
                    _isElTokenHost()
                ) {
                    self.flushCellsData(
                        true
                    );
                }


                /*
                 * Only transmit the request.
                 *
                 * The visible join effect will start later from
                 * application.onPlayerSpawn().
                 */
                return self.sendMessage(
                    view
                ) === true;
            };


            var sendSpawnPrivateServer =
                function () {
                    var token =
                        '0';


                    var skinPrefix =
                        _getSkinPrefix();


                    nick =
                        skinPrefix +
                        window.unescape(
                            window.encodeURIComponent(
                                self.playerNick
                            )
                        );


                    var view =
                        self.createView(
                            1 +
                            nick.length +
                            1 +
                            token.length +
                            1
                        );


                    var pos =
                        1;


                    for (
                        let length = 0;
                        length < nick.length;
                        length++,
                        pos++
                    ) {
                        view.setUint8(
                            pos,
                            /** @type {number} */ ((nick.codePointAt(
                                length
                            )) as number)
                        );
                    }


                    /*
                     * Null separator between nickname and token.
                     */
                    pos++;


                    for (
                        let length = 0;
                        length < token.length;
                        length++,
                        pos++
                    ) {
                        view.setUint8(
                            pos,
                            /** @type {number} */ ((token.codePointAt(
                                length
                            )) as number)
                        );
                    }


                    if ((typeof self.isSocketOpen === 'function' && !self.isSocketOpen()) ||
                        (self.connectionOpened && self.connectionIntegrity && !self.clientKey) ||
                        (self._lmConnState && self._lmConnState !== 'practice' && typeof self._lmConnIs === 'function' && !self._lmConnIs('live') && self.connectionOpened !== true)) {
                        return false;
                    }
                    if (
                        _isElTokenHost()
                    ) {
                        self.flushCellsData(
                            true
                        );
                    }


                    /*
                     * Again: request only.
                     *
                     * Do NOT trigger the visual entrance until the server
                     * confirms the player cell.
                     */
                    return self.sendMessage(
                        view
                    ) === true;
                };

            var dispatched = !LM.integrity ? sendSpawnPrivateServer() : sendSpawn('0');
            if (dispatched !== true) {
                var waiting = (typeof this.isSocketOpen === 'function' && !this.isSocketOpen()) ||
                    (this.connectionIntegrity && !this.clientKey) ||
                    (typeof this._lmSpawnReady === 'function' && !this._lmSpawnReady());
                this._lmLastSpawnDispatch = waiting ? { kind: 'waiting-ready' } : { kind: 'refused', reason: 'send-failed' };
                return false;
            }
            this._lmLastSpawnDispatch = { kind: 'sent' };
            /*
            if (!grecaptcha.onceLoad || grecaptcha.v2mode) {
                //first time need recaptcha v2
                requestCaptchaV3();
                grecaptcha.onceLoad = true;
                //grecaptcha.reset();
                grecaptcha.execute(0, {
                    'action': 'play'
                }).then(function() {
                    sendSpawn();
                    grecaptcha.reset();
                });
            } else {
                //next times need recaptcha v3
                //grecaptcha.reset();
                grecaptcha.execute(0, {
                    'action': 'play'
                }).then(function() {
                    sendSpawn();
                    grecaptcha.reset();
                });
            }
*/
            /* Retry only on the same socket, while still not playing and with no
             * newer spawn or spectate request. Outside Expanding Land resend the normal
             * spawn (nick\0 token\0): sendNick2 builds '<skin>nick' with no terminator or token. */
            var _lmRetrySocket = this.socket;
            var _lmRetrySeq = this._lmSpawnRetrySeq = (this._lmSpawnRetrySeq || 0) + 1;
            setTimeout(function () {
                if (!window.cookieCaptchaOK && LM.integrity) {
                    if (self.socket !== _lmRetrySocket || !self.isSocketOpen() || ogario.play || self._lmSpawnRetrySeq !== _lmRetrySeq) return;
                    if (typeof self._lmSpawnReady === 'function' && !self._lmSpawnReady()) return;
                    if (window.MultiPending) return;
                    /* a captcha the server asked for holds the request: no second spawn under it */
                    if (self._lmQuickAuthDone) return;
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
            this.playerNick = nick,
                nick = window.unescape(window.encodeURIComponent(nick));
            window.Bufferdata = nick;
            // Imsolo/Agar2: extended spawn = [0x00][nick\0][skin\0][uuid\0][partyCode\0]
            if (this.serverType === 'imsolo' || this.serverType === 'agar2') {
                var skinName = ogarcopythelb.skinURL || '';
                skinName = window.unescape(window.encodeURIComponent(skinName));
                var uuid = ''; // Guest mode — no Agar2 auth UUID
                var partyCode = '';
                if ($('#party-token').length && $('#party-token').val()) {
                    partyCode = $('#party-token').val().substring(0, 7); // max 7 chars
                }
                // Calculate total buffer size: opcode + nick + \0 + skin + \0 + uuid + \0 + partyCode + \0
                var totalLen = 1 + nick.length + 1 + skinName.length + 1 + uuid.length + 1 + partyCode.length + 1;
                var view = this.createView(totalLen);
                var pos = 0;
                view.setUint8(pos++, 0); // opcode 0x00
                for (var i = 0; i < nick.length; i++) view.setUint8(pos++, nick.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < skinName.length; i++) view.setUint8(pos++, skinName.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < uuid.length; i++) view.setUint8(pos++, uuid.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                for (var i = 0; i < partyCode.length; i++) view.setUint8(pos++, partyCode.charCodeAt(i));
                view.setUint8(pos++, 0); // null terminator
                var okIm = this.sendMessage(view) === true;
                this._lmLastSpawnDispatch = okIm ? { kind: 'sent' } : { kind: 'refused', reason: 'send-failed' };
                console.log('%c[MultiProto]%c Spawn sent: nick=%s skin=%s party=%s', 'color:#3f3', 'color:inherit', nick, skinName, partyCode);
                return okIm;
            }
            // Default (agar.io / Expanding Land / other): <skin>nick format
            if (this.isLegendWorld || this.serverType === 'expandingland') {
                this.flushCellsData(true);
            }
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
            var joinStr = skinForJoin ? ('<' + skinForJoin + '>' + nick) : nick;
            var view = this.createView(1 + joinStr.length);
            view.setUint8(0, 0);
            for (var length = 0; length < joinStr.length; length++) view.setUint8(length + 1, joinStr.charCodeAt(length));
            var okDefault = this.sendMessage(view) === true;
            this._lmLastSpawnDispatch = okDefault ? { kind: 'sent' } : { kind: 'refused', reason: 'send-failed' };
            return okDefault;
        },
    });
    window._lmCore_ws_spawn = true;
})();
