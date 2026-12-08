// @ts-check
/* app-chat-state.js — The chat UI and the send entry (displayChatHistory .. enterChatMessage).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-hud.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        /*
                    setTop5limit(t) {
                        t && (this['top5limit'] = t);
                    },
                    setTop5limit(canCreateDiscussions) {
                        if (canCreateDiscussions) {
                            this["top5limit"] = canCreateDiscussions;
                        }
                    }, */

        displayChatHistory(on) {
            if (on) {
                this.clearChatHistory(true);
                for (let length = 0; length < this.chatHistory.length; length++) {
                    var he = this.chatHistory[length];
                    var heNick = he.nickHtml != null ? he.nickHtml : this.escapeHTML(String(he.nick || ''));
                    var heMsg = he.messageHtml != null ? he.messageHtml : this.escapeHTML(String(he.message || ''));
                    $('#messages').append('<li><span class="message-nick">' + heNick + ': </span><span class="message-text">' + heMsg + '</span></li>');
                }
                return;
            }
            this.clearChatHistory(false);
        },
        clearChatHistory(on) {
            $('#messages').empty();
            if (this._lmChatRepeats) this._lmChatRepeats.clear();
            if (on) {
                toastr.clear();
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
        setDisableChat() {
            lmSettingSet('hideChat', defaultmapsettings.disableChat, 'disableChat', false);
            this.setHideChat();
        },
        hideChat() {
            lmSettingSet('hideChat', !defaultmapsettings.hideChat, 'hotkey', false);
            this.setHideChat();
            this.displayChatInfo(!defaultmapsettings.hideChat, 'hideChatMsg');
        },
        setHideChat() {
            if (defaultmapsettings.hideChat) {
                $('#message-box').hide();
            }
            this.setShowChatBox();
        },
        setShowChatBox() {
            if (!defaultmapsettings.hideChat && defaultmapsettings.showChatBox) {
                $('#chat-box').show();
            } else {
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
         * 'team' for a team line (202), which is already shown when it is sent */
        _lmElOwnChatEcho(text, socket) {
            var q = this._lmElSentChat;
            if (!q || !q.length || !socket) return false;
            var now = Date.now();
            for (var i = 0; i < q.length; i++) {
                if (now - q[i].at > 5000 || q[i].socket !== socket) { q.splice(i--, 1); continue; }
                if (q[i].text === text) { var _lmTeam = q[i].team; q.splice(i, 1); return _lmTeam ? 'team' : true; }
            }
            return false;
        },
        lmLegendChatTooSoon() {
            return !!(LM.isLegendWorld && this._lmLegendChatLast && Date.now() - this._lmLegendChatLast < 2100);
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
        enterChatMessage() {
            var messageBox = $('#message-box');
            var message = $('#message');
            if (messageBox.is(':visible')) {
                /* spaces only: nothing to send (it sent "Nick:    " and used the rate window) */
                const value = (message.val() as string).trim();
                if (value.length) {

                    /* Expanding Land drops chat (99/202) sent within 2 s of the previous
                     * attempt and restarts its window even for dropped messages. Keep the
                     * text and tell the user instead of sending a message that is lost. */
                    if (this.lmLegendChatTooSoon()) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.slowDown2s'));
                        return;
                    }
                    /* sendChatMessage drops messages within 500 ms of the previous one: keep
                     * the text instead of clearing it (and do not send the opcode 99 copy). */
                    if (Date.now() - this.lastMessageSentTime < 500) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.slowDown'));
                        return;
                    }

                    var sent99 = false;
                    //
                    //if (LM.ws.includes("imsolo.pro") && $("#clantag").val() === ""){
                    if (!LM.integrity && LM.serverType !== 'sigmally' && LM.serverType !== 'senpa' && $("#clantag").val() === "" && !_lmElTeamChat(LM)) { /* EL with a stored tag (or in Teams) goes through team chat 202 (sendChatMessage); Sigmally/Senpa have no chat 99 */
                        var view = application.buildChat99View(value);
                        /* only a line that went out counts (as sendCommand): a closed game socket (or
                         * delt.io, which takes no chat 99) cleared the typed text with no warning and
                         * started Expanding Land's 2 s window */
                        sent99 = legendmod.sendMessage(view) !== false;
                        if (sent99) {
                            if (LM.isLegendWorld) this._lmLegendChatLast = Date.now();
                        } else if (LM.isLegendWorld && this._lmElSentChat && this._lmElSentChat.length) {
                            /* no echo comes for a line that was not sent (buildChat99View remembered it) */
                            var _lastEcho = this._lmElSentChat[this._lmElSentChat.length - 1];
                            if (_lastEcho && _lastEcho.text === value && !_lastEcho.team) this._lmElSentChat.pop();
                        }
                    }
                    //

                    /* AgarTool team (LMexpress/modules/agartool.js): the line goes to AgarTool's server too.
                     * Sent after the relay, which shows our own line; else AgarTool's echo shows it. */
                    var sentRelay = this.sendChatMessage(101, value);
                    var sentAT = !!(window.LMAgarTool && window.LMAgarTool.sendChat(value, sentRelay || sent99));
                    if (!sentRelay && !sent99 && !sentAT) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.notConnected'));
                        return;
                    }
                    /* Up/Down in an empty chat box recalls these; the last 100 are kept across reloads
                     * (_lmSentHistory / _lmSentHistSave) */
                    var _lmSh = typeof this._lmSentHistory === 'function' ? this._lmSentHistory() : (this._lmSentHist || (this._lmSentHist = []));
                    if (_lmSh[_lmSh.length - 1] !== value) _lmSh.push(value);
                    if (_lmSh.length > 100) _lmSh.splice(0, _lmSh.length - 100);
                    if (typeof this._lmSentHistSave === 'function') this._lmSentHistSave();
                    this._lmSentIdx = null;
                    message.blur();
                    messageBox.hide();
                } else {
                    message.blur();
                    messageBox.hide();
                }
                message.val('');
            } else {
                messageBox.show();
                message.focus();
                message.val('');
            }
        },
    });
    window._lmCore_app_chat_state = true;
})();
