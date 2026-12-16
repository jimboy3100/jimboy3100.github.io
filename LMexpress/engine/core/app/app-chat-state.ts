// @ts-check
/* app-chat-state.js — The chat UI and the send entry (displayChatHistory .. enterChatMessage, lmSendChatLine).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-hud.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {

        displayChatHistory(on) {
            if (on) {
                this.clearChatHistory(true);
                for (let length = 0; length < this.chatHistory.length; length++) {
                    var he = this.chatHistory[length];
                    var heNick = he.nickHtml != null ? he.nickHtml : this.escapeHTML(String(he.nick || ''));
                    var heMsg = he.messageHtml != null ? he.messageHtml : this.escapeHTML(String(he.message || ''));
                    /* #193 SH-V01: a line with a video or picture is parsed again with the media settings of
                     * now (switched off: its text only), not shown with the markup made when it came.
                     * #193 SH-V06: also a line that came while they were off (its text was kept, the
                     * shortcode is in its raw text): switched on again, its media show. A line of a picture
                     * or video only that came while they were off was never kept (nothing to show). */
                    if (he.rawText != null && typeof this.parseMessage === 'function' &&
                        (/lm-chat-yt-box|lm-chat-img/.test(heMsg) || /\[(img|yt)\][^\[]+\[\/\1\]/i.test(String(he.rawText)))) {
                        heMsg = this.parseMessage(String(he.rawText));
                    }
                    $('#messages').append('<li><span class="message-nick">' + heNick + ': </span><span class="message-text">' + heMsg + '</span></li>');
                }
                return;
            }
            this.clearChatHistory(false);
        },
        clearChatHistory(on) {
            if (typeof this._lmDisposeChatMedia === 'function') {
                this._lmDisposeChatMedia(document.getElementById('messages'));
            }
            $('#messages').empty();
            if (this._lmChatRepeats) this._lmChatRepeats.clear();
            if (on) {
                /* #270 CHAT-05: only the chat's own popups (a line with a nick, as _lmTrimChatToasts tells them); the
                 * other notices stay */
                var chatToasts = $('#toast-container > .toast').filter(function (this: HTMLElement) { return $(this).find('.message-nick, .command-nick').length > 0; });
                if (typeof this._lmDisposeChatMedia === 'function') {
                    this._lmDisposeChatMedia(chatToasts);
                    this._lmDisposeChatMedia(document.getElementById('chat-box'));
                }
                chatToasts.remove();
                if (defaultmapsettings.showChatBox) {
                    $('#chat-box .message').remove();
                    this.chatHistory.length = 0;
                }
            }
        },
        displayChatInfo(on, info) {
            if (on) {
                toastr.info(textLanguage[info + 'A']);
            } else {
                toastr.error(textLanguage[info + 'B']);
            }
        },
        /* #270 CHAT-02: Disable chat hides the chat while it is on and gives back the Hide chat choice the player had
         * before it (kept in memory: after a reload it ends shown, as before); the Hide chat key pressed meanwhile is
         * that choice, and the chat stays hidden until Disable chat goes off */
        setDisableChat() {
            if (defaultmapsettings.disableChat) {
                /* #276 A7-LIFE-03: the player's choice (saved), not a value another owner forces now (a Replay Cinematic
                 * mask): Disable chat off wrote the forced true back as the player's */
                if (this._lmHideChatPref == null) this._lmHideChatPref = !!lmSetting('hideChat').saved();
                lmSettingSet('hideChat', true, 'disableChat', false);
            } else {
                var was = this._lmHideChatPref;
                this._lmHideChatPref = null;
                lmSettingSet('hideChat', was === true, 'disableChat', false);
            }
            this.setHideChat();
        },
        hideChat() {
            if (defaultmapsettings.disableChat) {
                this._lmHideChatPref = !this._lmHideChatPref;
                this.displayChatInfo(!this._lmHideChatPref, 'hideChatMsg');
                return;
            }
            /* #276 A7-LIFE-02: the press turns the player's choice (saved), not the value a mask forces now (a Replay
             * Cinematic mask kept it true: the press wrote true again and again) */
            var hideNext = !lmSetting('hideChat').saved();
            lmSettingSet('hideChat', hideNext, 'hotkey', false);
            this.setHideChat();
            this.displayChatInfo(!hideNext, 'hideChatMsg');
        },
        setHideChat() {
            if (defaultmapsettings.hideChat || defaultmapsettings.disableChat) {
                $('#message-box').hide();
                if (typeof this._lmDisposeChatMedia === 'function') {
                    this._lmDisposeChatMedia(document.getElementById('toast-container'));
                    this._lmDisposeChatMedia(document.getElementById('chat-box'));
                }
            }
            this.setShowChatBox();
        },
        setShowChatBox() {
            if (!defaultmapsettings.hideChat && !defaultmapsettings.disableChat && defaultmapsettings.showChatBox) {
                $('#chat-box').show();
            } else {
                if (typeof this._lmDisposeChatMedia === 'function') {
                    this._lmDisposeChatMedia(document.getElementById('chat-box'));
                }
                $('#chat-box').hide();
            }
        },
        /*
         * Opcode 99 chat packet. Expanding Land guesses the encoding from the first
         * code unit (UTF-16 only if its high byte is 0), so non-Latin-1 text sent as
         * UTF-16 was decoded as garbage there: send UTF-8 to Expanding Land. Other
         * private servers keep UTF-16LE.
         */
        buildChat99View(text) {
            var view;
            if (LM.isLegendWorld) {
                /* every caller sends this view on LM's socket right away: Expanding Land echoes it
                 * back as opcode 99 under the server's name with no sender id, so remember what this
                 * socket sent to know that echo as our own line (_lmElOwnChatEcho) */
                var _lmSent = application._lmElSentChat || (application._lmElSentChat = []);
                _lmSent.push({ text: String(text), at: Date.now(), socket: LM.socket });
                if (_lmSent.length > 8) _lmSent.shift();
                var bytes = new TextEncoder().encode(text);
                view = application.createView(3 + bytes.length);
                view.setUint8(0, 99);
                view.setUint8(1, 0);
                for (var i = 0; i < bytes.length; i++) view.setUint8(2 + i, bytes[i]);
                view.setUint8(2 + bytes.length, 0);
                return view;
            }
            view = application.createView(4 + 2 * text.length);
            view.setUint8(0, 99);
            view.setUint8(1, 0);
            for (var length = 0; length < text.length; length++) {
                view.setUint16(2 + length * 2, text.charCodeAt(length), true);
            }
            view.setUint16(2 + text.length * 2, 0, true);
            return view;
        },
        /* true once for the echo of a line this socket sent in the last 5 s (same text); the
         * echo then counts as our own line: no sound, mute button or mention.
         * 'shown' for a line already shown: a team line (202) when it is sent, a chat 99 line by the
         * relay's echo (readChatMessage, before the server's first chat 99: chatableServer) */
        _lmElOwnChatEcho(text, socket) {
            var q = this._lmElSentChat;
            if (!q || !q.length || !socket) return false;
            var now = Date.now();
            for (var i = 0; i < q.length; i++) {
                if (now - q[i].at > 5000 || q[i].socket !== socket) { q.splice(i--, 1); continue; }
                if (q[i].text === text) { var _lmShown = q[i].team || q[i].shown; q.splice(i, 1); return _lmShown ? 'shown' : true; }
            }
            return false;
        },
        lmLegendChatTooSoon() {
            if (!(LM.isLegendWorld && this._lmLegendChatLast)) return false;
            /* a wall clock set back since the last line is not too soon: it blocked chat until the clock caught up */
            var since = Date.now() - this._lmLegendChatLast;
            return since >= 0 && since < 2100;
        },
        /* The chat lines you sent (oldest first, at most 100), for Up/Down in the chat box: read once from
         * localStorage lmChatSentHist (only strings, the newest 100 kept), then kept in _lmSentHist */
        _lmSentHistory(): string[] {
            if (this._lmSentHist) return this._lmSentHist;
            var saved = window.lmUtil && typeof window.lmUtil.lsGetJson === 'function' ? window.lmUtil.lsGetJson('lmChatSentHist') : null;
            var list: string[] = [];
            var arr: readonly unknown[] = Array.isArray(saved) ? saved : [];
            for (var i = 0; i < arr.length; i++) {
                var line = arr[i];
                if (typeof line === 'string' && line) list.push(line);
            }
            return (this._lmSentHist = list.slice(-100));
        },
        /* writes _lmSentHist to localStorage lmChatSentHist (a full or blocked storage keeps the list in memory) */
        _lmSentHistSave(): void {
            if (this._lmSentHist && window.lmUtil && typeof window.lmUtil.lsSetJson === 'function') window.lmUtil.lsSetJson('lmChatSentHist', this._lmSentHist);
        },
        /* "/fr text" (i18n/chat-translation.js parseOutgoing), for every sender of chat lines (the chat box's
         * enterChatMessage, sendChatMessage, LMEvents sendChat): every copy of the line is the translation,
         * given to send (with _lmSendingTranslated set: sendChatMessage does not translate it again) once it
         * settles (within 8 s), on the connection it was sent on only: one that connected elsewhere or
         * reconnected meanwhile sends it nowhere. A line sent meanwhile started the 500 ms or Expanding Land's
         * 2 s window, which dropped the translation without a word: it waits for them (once, at most 2.1 s).
         * A translation not sent then warns "not connected".
         * Who gets the line is read when it is typed and again when it goes out (#146 LM-CHAT-TR-01): the tag
         * box (chat 99 only without a tag), Expanding Land team chat, the relay room (the tag, party and
         * server it was sent) and AgarTool's room. One that changed meanwhile sends it nowhere, with a
         * warning (a line typed for the team went to the public chat 99 after the tag was emptied); the
         * typed line stays in Up's history.
         * null: not a translated line; false: nothing to send or no chat path (open()): not sent; true: on its way */
        _lmSendTranslated(value: string, open: () => boolean, send: (line: string) => boolean): boolean | null {
            var i18n = window.LM && window.LM.i18n;
            var tr = i18n && typeof i18n.parseOutgoing === 'function' && typeof i18n.translateOutgoing === 'function' ? i18n.parseOutgoing(value) : null;
            if (!tr || !i18n || !i18n.translateOutgoing) return null;
            if (!tr.body || !open()) return false;
            var app = this, body = tr.body, seq = legendmod._connectSeq || 0;
            var mbAtStart = window.multiboxPlayerEnabled;
            var unitAtStart = mbAtStart && typeof getActiveSpect === 'function' ? getActiveSpect(mbAtStart) : null;
            var unitEpoch = unitAtStart ? unitAtStart.slotEpoch : null;
            var unitGeneration = unitAtStart ? unitAtStart.connectionGeneration : null;
            var unitSocket = unitAtStart ? unitAtStart.socket : null;
            var senderStillOwned = function (): boolean {
                if (window.multiboxPlayerEnabled !== mbAtStart) return false;
                if (!mbAtStart) return true;
                var current = typeof getActiveSpect === 'function' ? getActiveSpect(mbAtStart) : null;
                return !!current && current === unitAtStart &&
                    current.slotEpoch === unitEpoch &&
                    current.connectionGeneration === unitGeneration &&
                    current.socket === unitSocket;
            };
            var senderSnap = function (): string {
                var mb = window.multiboxPlayerEnabled;
                if (mb) {
                    var u = typeof getActiveSpect === 'function' ? getActiveSpect(mb) : null;
                    var pIdx = typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx(u || /** @type {LmMbUnit} */ (({}) as LmMbUnit)) : -1;
                    var pn = typeof profiles !== 'undefined' && profiles && pIdx >= 0 && profiles[pIdx] ? String(profiles[pIdx].nick || '') : '';
                    var slot = u && typeof lmMbSlotOf === 'function' ? lmMbSlotOf(u) : -1;
                    return JSON.stringify([slot, pIdx, pn]);
                }
                return JSON.stringify([-1, -1, typeof ogarcopythelb !== 'undefined' && ogarcopythelb ? String(ogarcopythelb.nick || '') : '']);
            };
            var relayOpen0 = typeof app._lmRelayOpen === 'function' ? !!app._lmRelayOpen(app.socket) : false;
            var relaySock0 = app.socket || null;
            var mainOpen0 = !!(legendmod && typeof legendmod.isSocketOpen === 'function' && legendmod.isSocketOpen());
            var mainSock0 = legendmod && legendmod.socket ? legendmod.socket : null;
            var route = function (): string {
                var at = window.LMAgarTool && typeof window.LMAgarTool.status === 'function' ? window.LMAgarTool.status() : null;
                var ovh = window.LMOvh && typeof window.LMOvh.status === 'function' ? window.LMOvh.status() : null;
                var relayOpenNow = typeof app._lmRelayOpen === 'function' ? !!app._lmRelayOpen(app.socket) : false;
                var mainOpenNow = !!(legendmod && typeof legendmod.isSocketOpen === 'function' && legendmod.isSocketOpen());
                return JSON.stringify([String($('#clantag').val() || ''), !!_lmElTeamChat(LM), app.lastSentClanTag, app.lastSentPartyToken,
                    app.lastSentServerToken, at && at.ready ? String(at.room || '') : '', ovh && ovh.ready ? String(ovh.room || '') : '',
                    relayOpenNow, relayOpenNow && relayOpen0 ? (app.socket || null) === relaySock0 : relayOpenNow === relayOpen0,
                    mainOpenNow, mainOpenNow && mainOpen0 ? (legendmod && legendmod.socket ? legendmod.socket : null) === mainSock0 : mainOpenNow === mainOpen0,
                    senderSnap()]);
            };
            var route0 = route();
            i18n.translateOutgoing(tr.lang, body).then(function (translated) {
                var line = translated || body;
                /* the rest of a window when the line goes out; none after a wall clock set back (it waited the whole jump) */
                var waitLeft = function () {
                    var now = Date.now();
                    var left = function (at: number, win: number) { var since = now - at; return since >= 0 && since < win ? win - since : 0; };
                    return Math.max(left(app.lastMessageSentTime || 0, 500), LM.isLegendWorld && app._lmLegendChatLast ? left(app._lmLegendChatLast, 2100) : 0);
                };
                /* another line went out while this one waited (two translations settled together): it waits
                 * again, judged when it goes out (#265 CRIT-CHAT-QUEUE); a few times at most */
                var rewaits = 0;
                var go = function () {
                    var again = waitLeft();
                    if (again > 0 && rewaits++ < 4) { setTimeout(go, again + 1); return; }
                    var ok = false;
                    if ((legendmod._connectSeq || 0) === seq) {
                        if (!senderStillOwned() || route() !== route0) {
                            toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.routeChanged'));
                            return;
                        }
                        app._lmSendingTranslated = true;
                        try { ok = send(line); } finally { app._lmSendingTranslated = false; }
                    }
                    if (!ok) toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.notConnected'));
                };
                var wait = waitLeft();
                if (wait > 0) setTimeout(go, wait + 1); else go();
            });
            return true;
        },
        enterChatMessage() {
            /* Streamer Mode (#195) hides the chat box: Enter neither opens it nor sends what is typed in it */
            var streamer = window.LM && window.LM.ui && window.LM.ui.streamer;
            if (streamer && streamer.isActive()) { streamer.notice('chat'); return; }
            var messageBox = $('#message-box');
            var message = $('#message');
            if (messageBox.is(':visible')) {
                /* spaces only: nothing to send (it sent "Nick:    " and used the rate window) */
                const value = (message.val() as string).trim();
                if (value.length) {

                    var finishSent = () => {
                        /* Up/Down in an empty chat box recalls these; the last 100 are kept across reloads
                         * (_lmSentHistory / _lmSentHistSave) */
                        var _lmSh = typeof this._lmSentHistory === 'function' ? this._lmSentHistory() : (this._lmSentHist || (this._lmSentHist = []));
                        if (_lmSh[_lmSh.length - 1] !== value) _lmSh.push(value);
                        if (_lmSh.length > 100) _lmSh.splice(0, _lmSh.length - 100);
                        if (typeof this._lmSentHistSave === 'function') this._lmSentHistSave();
                        this._lmSentIdx = null;
                        message.blur();
                        messageBox.hide();
                        message.val('');
                    };

                    if (this.lmSendChatLine(value)) finishSent();
                } else {
                    message.blur();
                    messageBox.hide();
                    message.val('');
                }
            } else {
                messageBox.show();
                message.focus();
                message.val('');
            }
        },
        /* the one sender of a chat line, typed into the chat box (enterChatMessage) or dictated
         * (modules/voice/voice-chat.js): invites, the 2 s and 500 ms windows, chat 99 with the stored
         * clan tag and Expanding Land's echo, relay or team chat, AgarTool and "/fr" translation.
         * Warns and returns false when the line was not sent (the chat box then keeps its text); quiet
         * (a script's line, LMEvents.api.sendChat) only returns false. */
        lmSendChatLine(value, quiet?: boolean) {
            var warn = function (key: string) { if (!quiet) toastr.warning(_lmG1tag('game1.tag.chat', key)); };
            /* Structured invites ([tag], [url], [yut], [discord], [srv]) route via Agile op 47
             * instead of public chat 99 / AgarTool / relay normal-chat fan-out */
            var _lmInv = window.LM && window.LM.chat && typeof window.LM.chat.parseInvite === 'function'
                ? window.LM.chat.parseInvite(value) : null;
            if (_lmInv && window.LM.chat && typeof window.LM.chat.sendInvite === 'function') {
                return !!window.LM.chat.sendInvite(_lmInv.tag, _lmInv.payload);
            }

            /* Expanding Land drops chat (99/202) sent within 2 s of the previous
             * attempt and restarts its window even for dropped messages. Keep the
             * text and tell the user instead of sending a message that is lost. */
            if (this.lmLegendChatTooSoon()) {
                warn('game1.chat.slowDown2s');
                return false;
            }
            /* sendChatMessage drops messages within 500 ms of the previous one: keep
             * the text instead of clearing it (and do not send the opcode 99 copy). */
            var _lmSince = Date.now() - this.lastMessageSentTime;
            if (_lmSince >= 0 && _lmSince < 500) {
                warn('game1.chat.slowDown');
                return false;
            }

            var app = this;
            /* EL with a stored tag (or in Teams) goes through team chat 202 (sendChatMessage); Sigmally/Senpa have no chat 99 */
            var use99 = function () { return !LM.integrity && LM.serverType !== 'sigmally' && LM.serverType !== 'senpa' && $("#clantag").val() === "" && !_lmElTeamChat(LM); };
            /* every copy of a line: chat 99 to the game server, the relay or team chat (sendChatMessage)
             * and AgarTool; true when one went out */
            var sendLine = function (text: string): boolean {
                var sent99 = false;
                //if (LM.ws.includes("imsolo.pro") && $("#clantag").val() === ""){
                if (use99()) {
                    var view = application.buildChat99View(text);
                    /* only a line that went out counts (as sendCommand): a closed game socket (or
                     * delt.io, which takes no chat 99) cleared the typed text with no warning and
                     * started Expanding Land's 2 s window */
                    sent99 = legendmod.sendMessage(view) !== false;
                    if (sent99) {
                        if (LM.isLegendWorld) app._lmLegendChatLast = Date.now();
                    } else if (LM.isLegendWorld && app._lmElSentChat && app._lmElSentChat.length) {
                        /* no echo comes for a line that was not sent (buildChat99View remembered it) */
                        var _lastEcho = app._lmElSentChat[app._lmElSentChat.length - 1];
                        if (_lastEcho && _lastEcho.text === text && !_lastEcho.team) app._lmElSentChat.pop();
                    }
                }
                /* AgarTool team (LMexpress/modules/agartool.js): the line goes to AgarTool's server too.
                 * Sent after the relay, which shows our own line; else AgarTool's echo shows it. */
                var sentRelay = app.sendChatMessage(101, text);
                var sentAT = !!(window.LMAgarTool && window.LMAgarTool.sendChat(text, sentRelay || sent99));
                /* Agarbot.ovh team (LMexpress/modules/ovh.js): the same, after AgarTool, whose echo then shows it */
                var sentOvh = !!(window.LMOvh && window.LMOvh.sendChat(text, sentRelay || sent99 || sentAT));
                /* every line that went out starts the 500 ms window, also one only the game server's
                 * chat 99 (or AgarTool or Agarbot.ovh) took: sendChatMessage sets it only for the relay's copy */
                var sent = !!(sentRelay || sent99 || sentAT || sentOvh);
                if (sent) app.lastMessageSentTime = Date.now();
                return sent;
            };
            /* "/fr text" (_lmSendTranslated): every copy is the translation; the game server's chat 99
             * and AgarTool got the typed "/fr text". No chat path open: the text stays */
            var _lmTrSent = this._lmSendTranslated(value, function () {
                var _lmAt = window.LMAgarTool && typeof window.LMAgarTool.status === 'function' ? window.LMAgarTool.status() : null;
                var _lmOvh = window.LMOvh && typeof window.LMOvh.status === 'function' ? window.LMOvh.status() : null;
                return !!((use99() && legendmod.isSocketOpen()) || (_lmElTeamChat(LM) && legendmod.isSocketOpen()) || app._lmRelayOpen(app.socket) || (_lmAt && _lmAt.ready && _lmAt.room) || (_lmOvh && _lmOvh.ready && _lmOvh.room));
            }, sendLine);
            if (_lmTrSent === false) {
                warn('game1.chat.notConnected');
                return false;
            }
            if (_lmTrSent === null && !sendLine(value)) {
                warn('game1.chat.notConnected');
                return false;
            }
            return true;
        },
    });
    window._lmCore_app_chat_state = true;
})();
