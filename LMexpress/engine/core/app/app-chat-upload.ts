// @ts-check
/* app-chat-upload.js — Delta and Legend chat: protocols, users, muting, display. Its other owners load
 * right after it (#80 E2): app-audio, app-targeting, app-skin-upload (skin upload, account requests,
 * application.init, the application.user accessor).
 */
(function () {
    var LM = window.legendmod; /* made by lib-guard.js; world-state.js fills it */
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        _lmChatScope(): string {
            var app = this;
            var st = window.ogarioWS && typeof window.ogarioWS.getRelayState === 'function' ? window.ogarioWS.getRelayState() : null;
            var at = window.LMAgarTool && typeof window.LMAgarTool.status === 'function' ? window.LMAgarTool.status() : null;
            var ovh = window.LMOvh && typeof window.LMOvh.status === 'function' ? window.LMOvh.status() : null;
            var lm = window.legendmod;
            return JSON.stringify([lm && lm._connectSeq || 0, lm && lm.ws, app.lastSentClanTag, app.lastSentPartyToken,
                st && st.roomRev, st && st.mode, st && st.deltaID, st && st.agileID, st && st.agileGen,
                at && at.id, at && at.room, ovh && ovh.id, ovh && ovh.room]);
        },

        _lmChatRepeatKey(caseof: number, plId: LmChatUserId | null, nick: string, text: string): string {
            var idS = plId == null ? '' : String(plId), nickS = String(nick || ''), textS = String(text || '');
            return caseof + ':' + idS.length + ':' + idS + ':' + nickS.length + ':' + nickS + ':' + textS;
        },
        readChatMessage(t) {
            /* a short packet threw a RangeError on getUint32(6) */
            if (!t || t.byteLength < 10) return;
            if (!defaultmapsettings.disableChat) {
                var time = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
                var caseof = t.getUint8(1); //caseof 101 or 102
                var plId = t.getUint32(2, true);
                var o = t.getUint32(6, true);
                if (!(this.isChatUserMuted(plId) || 0 !== o && o !== this.playerID && plId !== this.playerID)) { //not for those
                    for (var msg = '', n = 10; n + 1 < t.byteLength; n += 2) { /* odd length: no half character read */
                        var r = t.getUint16(n, true);
                        if (0 === r) break;
                        msg += String.fromCharCode(r);
                    }
                    /* same advert filter as above: word boundary, message text only */
                    var pattern = /(^|[^a-z])s[^a-z]*e[^a-z]*n[^a-z]*p[^a-z]*a/i;
                    var pattern2 = /(^|[^a-z])m[^a-z]*i[^a-z]*s[^a-z]*t[^a-z]*i/i;
                    var pattern3 = "𝕊𝕖𝕟𝕡𝕒.𝕚𝕠";
                    var _lmSep = msg.indexOf(': ');
                    var _lmTxt = _lmSep >= 0 ? msg.slice(_lmSep + 2) : msg;
                    //var pattern = /.*(s).*e.*n.*p.*a.*/i;
                    //var pattern2 = /.*(m).*i.*s.*t.*i.*/i;
                    //var pattern = /.*(s|5).*e.*n.*p.*a.*/i;
                    var _lmNickMuted = _lmSep > 0 && this.isChatNickMuted(plId, msg.slice(0, _lmSep));
                    if (!_lmNickMuted && !pattern.test(_lmTxt) && !pattern2.test(_lmTxt) && !msg.includes(pattern3)) {

                        if (legendmod.integrity || !LM.chatableServer) {
                            /* Expanding Land before the server's first chat 99 (chatableServer): the relay's echo of
                             * our own line is shown here, so the server's 99 echo of its chat 99 copy is not shown
                             * again (_lmElOwnChatEcho 'shown'; it made a second line, or ×2) */
                            var _lmQ = LM.isLegendWorld && plId == this.playerID ? this._lmElSentChat : null;
                            for (var _lmQi = 0; _lmQ && _lmQi < _lmQ.length; _lmQi++) {
                                var _lmQe = _lmQ[_lmQi];
                                if (!_lmQe.team && !_lmQe.shown && _lmQe.socket === LM.socket && msg.slice(-(_lmQe.text.length + 2)) === ': ' + _lmQe.text) { _lmQe.shown = true; break; }
                            }
                            this.displayChatMessage(time, caseof, plId, msg, null, null, !!this.lastSentClanTag && this.lastSentClanTag === $("#clantag").val(), false, !o && plId !== this.playerID && legendmod.integrity ? 1 : 0, plId);
                        }
                        //else if (!legendmod.integrity && application.chatHistory[application.chatHistory.length-1].message != msg.split(': ')[1]){
                        else if (!legendmod.integrity && $("#clantag").val() !== "") {
                            this.displayChatMessage(time, caseof, plId, msg, null, null, !!this.lastSentClanTag && this.lastSentClanTag === $("#clantag").val(), false, !o && plId !== this.playerID && legendmod.integrity ? 1 : 0, plId);
                        }
                    } else {
                        //console.log('Blocked: ' + msg)
                    }
                }
            }
        },
        sendChatMessage(type, message) {
            if (typeof message !== 'string') return false;
            if (!this._lmSendingTranslated && type === 101) {
                /* "/fr text" (_lmSendTranslated): no chat path (the checks of the send below) is not sent,
                 * so the caller keeps the text and warns instead of a line lost after the translation */
                var _chatApp = this;
                var _lmTrSent = this._lmSendTranslated(message, function () {
                    return !!((_lmElTeamChat(LM) && legendmod.isSocketOpen()) || _chatApp._lmRelayOpen(_chatApp.socket));
                }, function (line) { return !!_chatApp.sendChatMessage(type, line); });
                if (_lmTrSent !== null) return _lmTrSent;
            }
            /* the 500 ms window; a wall clock set back since the last line does not block chat until it caught up */
            var _lmSince = Date.now() - this.lastMessageSentTime;
            if (!((_lmSince >= 0 && _lmSince < 500) || 0 === message.length)) {
                var activeNick = ogarcopythelb.nick || 'Unnamed';
                if (window.multiboxPlayerEnabled && typeof profiles !== 'undefined' && profiles) {
                    /* the profile of the controlled unit's slot (lmMbProfileIdx, as spect.js); a unit
                     * not found counts as P2 (the second profile) */
                    var pIdx = lmMbProfileIdx(getActiveSpect(window.multiboxPlayerEnabled) || /** @type {LmMbUnit} */ (({}) as LmMbUnit)); /* no unit: an object without slotId, which lmMbSlotOf reads as slot 2 */
                    if (profiles[pIdx] && profiles[pIdx].nick) {
                        activeNick = profiles[pIdx].nick;
                    }
                }
                var currentNick = activeNick;
                /* Expanding Land + has clan tag → send via game server opcode 202 (0xCA)
                 * instead of relay socket. Server broadcasts to same-tag teammates.
                 * Teams mode without a tag: the server sends it to your own team.
                 * Format: [202][u8 type][UTF-16LE message] */
                if (_lmElTeamChat(LM) && legendmod.isSocketOpen()) {
                    if (this.lmLegendChatTooSoon()) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.slowDown2s'));
                        return false;
                    }
                    var fullMsg = currentNick + ': ' + message;
                    var teamView = legendmod.createView(2 + 2 * fullMsg.length + 2);
                    teamView.setUint8(0, 202); // opcode 0xCA
                    teamView.setUint8(1, type); // 101=party chat, 102=command
                    for (var ti = 0; ti < fullMsg.length; ti++) {
                        teamView.setUint16(2 + 2 * ti, fullMsg.charCodeAt(ti), true);
                    }
                    teamView.setUint16(2 + 2 * fullMsg.length, 0, true); // null term
                    if (legendmod.sendMessage(teamView) === false) return false;
                    var sentAt = Date.now();
                    this._lmLegendChatLast = sentAt;
                    this.lastMessageSentTime = sentAt;
                    /* the server sends team chat to the team mates only, not back to the sender
                     * (teams_chat_recipient): show it here as our own line, like a team mate's line.
                     * Remembered so an echo from a server that does send it back is not shown twice. */
                    var _lmSentT = this._lmElSentChat || (this._lmElSentChat = []);
                    _lmSentT.push({ text: fullMsg, at: sentAt, socket: legendmod.socket, team: true });
                    if (_lmSentT.length > 8) _lmSentT.shift();
                    try {
                        this.displayChatMessage(new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1'), type, this.playerID, fullMsg, null, currentNick, true, true); /* the sent type: a command (102) is shown as a command; null (no relay id yet) equals this.playerID there: an own line, no id tag */
                    } catch (eT) { }
                    return true;
                }
                /* All other servers: use chat relay websocket (shared with Delta). The relay wrapper
                 * (standby-server) says it is open while its socket reconnects and drops the line:
                 * it counts as sent only when it can go out (_lmRelayOpen) */
                else if (this._lmRelayOpen(this.socket)) {
                    var fullMessage = currentNick + ': ' + message;
                    var view = this.createView(10 + 2 * fullMessage.length);
                    view.setUint8(0, 100);
                    view.setUint8(1, type);
                    view.setUint32(2, /** @type {number} */ ((this.playerID) as number), true); /* null (no relay id yet) is written as 0 */
                    view.setUint32(6, 0, true);
                    for (var length = 0; length < fullMessage.length; length++) view.setUint16(10 + 2 * length, fullMessage.charCodeAt(length), true);

                    if (this.sendBuffer(view) === false) return false;
                    this.lastMessageSentTime = Date.now();
                    /* #237 review 7696426429 R237-05: the relay wrapper sent the line to some of the relays its readers
                     * need, then one failed: it went out (no automatic resend, the typed text goes), and the player
                     * knows some teammates may not have it. #237 review 7701309747 R237-06: the warning only presents
                     * the outcome; a failing toast or translation must not turn the committed send into an exception
                     * (the caller then clears the input and records the history line, as for any sent line) */
                    var _lmRw = window.ogarioWS;
                    try {
                        if (_lmRw && this.socket === _lmRw && typeof _lmRw.chatSendPartial === 'function' && _lmRw.chatSendPartial()) {
                            toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.partialSent'));
                        }
                    } catch (eW) { }
                    return true;
                }
            }
            return false; /* not sent: rate limit, empty, or no chat socket */
        },
        prepareCommand(command) {
            /* every %currentSector% of the command, not only the first */
            return command.split('%currentSector%').join(this.currentSector);
        },
        /* A received team command arrives in the sender's language. When its text is the default text of
         * a command in any of the 16 languages (LMi18n.variants, the sender's %currentSector% filled in),
         * it is shown in this player's language with the same sector; a customised command and any other
         * text stay as they came. Sending is unchanged. The table is built once per language. */
        lmLocalCommand(text) {
            var I = window.LMi18n;
            if (typeof text !== 'string' || !text || !I || typeof I.variants !== 'function') return text;
            var tab = this._lmCmdTable;
            if (!tab || tab.lang !== I.lang()) {
                tab = this._lmCmdTable = { lang: I.lang(), rows: [] };
                for (var id in chatCommand) {
                    if (!/^comm\d+$/.test(id)) continue;
                    var key = 'settings.' + id, all = I.variants(key), own = I.has(key) ? I.t(key) : '';
                    if (!own || !all.length) continue;
                    var texts: { text: string; re: RegExp | null }[] = [];
                    for (var k = 0; k < all.length; k++) {
                        var parts = all[k].split('%currentSector%');
                        texts.push({
                            text: all[k],
                            re: parts.length > 1 ? new RegExp('^' + parts.map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('([A-Za-z0-9]{0,4})') + '$') : null
                        });
                    }
                    tab.rows.push({ own: own, texts: texts });
                }
            }
            var r: number, t: number, m: RegExpExecArray | null = null, hit: LmCommandTable['rows'][number] | null = null, sector = '';
            /* already this language's default of some command: as it came */
            for (r = 0; r < tab.rows.length; r++) {
                if (tab.rows[r].own === text) return text;
            }
            for (r = 0; r < tab.rows.length && !hit; r++) {
                for (t = 0; t < tab.rows[r].texts.length; t++) {
                    var e = tab.rows[r].texts[t];
                    if (e.re ? (m = e.re.exec(text)) : e.text === text) {
                        hit = tab.rows[r];
                        sector = e.re && m ? m[1] || '' : '';
                        break;
                    }
                }
            }
            return hit ? hit.own.split('%currentSector%').join(sector) : text;
        },
        sendCommand(command) {
            var _lmCommandText = chatCommand['comm' + command];
            if (typeof _lmCommandText !== 'string' || !_lmCommandText.length) return false;
            var prepareCommand = this.prepareCommand(_lmCommandText);
            var _lmSince = Date.now() - this.lastMessageSentTime; /* negative: a wall clock set back, not too soon */
            if (!prepareCommand.length || (_lmSince >= 0 && _lmSince < 500)) return false;
            /* Expanding Land drops chat within 2 s and restarts its window even for dropped
             * messages: a command hotkey made the next typed message vanish silently */
            if (LM.isLegendWorld && this.lmLegendChatTooSoon()) {
                toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.slowDown2s'));
                return false;
            }
            var sentRelay = !!this.sendChatMessage(102, prepareCommand);

            var tagOff = $("#clantag").val() === "" && !(typeof ogarcopythelb === 'object' && ogarcopythelb && ogarcopythelb.clanTag);
            var sentGame = false;
            if (!LM.integrity && LM.serverType !== 'sigmally' && LM.serverType !== 'senpa' && tagOff && !_lmElTeamChat(LM) && (!legendmod.isSocketOpen || legendmod.isSocketOpen())) { /* EL with a stored tag (or in Teams) goes through team chat 202 (sendChatMessage); Sigmally/Senpa have no chat 99 */
                var view = application.buildChat99View(prepareCommand);
                sentGame = legendmod.sendMessage(view) !== false;
                if (sentGame) {
                    var _sentNow = Date.now();
                    this.lastMessageSentTime = _sentNow;
                    if (LM.isLegendWorld) this._lmLegendChatLast = _sentNow;
                } else if (LM.isLegendWorld && this._lmElSentChat && this._lmElSentChat.length) {
                    var _lastEcho = this._lmElSentChat[this._lmElSentChat.length - 1];
                    if (_lastEcho && _lastEcho.text === prepareCommand && !_lastEcho.team) this._lmElSentChat.pop();
                }
            }
            return !!(sentRelay || sentGame);
        },
        addChatUser(id, name) {
            this.chatUsers[id] = name;
            /* chatUsers is rebuilt every second from alive teammates; keep a bounded
             * persistent copy so muting someone later still knows their nick. */
            var nicks = this._lmChatNicks || (this._lmChatNicks = new Map());
            nicks.delete(id);
            nicks.set(id, name);
            if (nicks.size > 300) nicks.delete(nicks.keys().next().value);
        },
        /* stable chat id per nick for game-server chat (opcode 99 carries no player id) */
        serverChatUserId(nick) {
            var ids = this._lmSrvChatIds || (this._lmSrvChatIds = new Map());
            nick = String(nick || '');
            if (this._lmMutedSrvIds && this._lmMutedSrvIds.has(nick)) {
                var mutedId = /** @type {number} */ ((this._lmMutedSrvIds.get(nick)) as number);
                if (this.isChatUserMuted(mutedId)) return mutedId;
                this._lmMutedSrvIds.delete(nick);
            }
            if (ids.has(nick)) {
                var existing = /** @type {number} */ ((ids.get(nick)) as number);
                ids.delete(nick);
                ids.set(nick, existing);
                return existing;
            }
            while (ids.size >= 1000) {
                var oldest = ids.entries().next().value;
                if (!oldest) break;
                ids.delete(oldest[0]);
                if (this.isChatUserMuted(oldest[1])) {
                    (this._lmMutedSrvIds || (this._lmMutedSrvIds = new Map())).set(oldest[0], oldest[1]);
                }
            }
            this._lmSrvChatNext = (this._lmSrvChatNext || 0x40000000) + 1;
            ids.set(nick, this._lmSrvChatNext);
            return this._lmSrvChatNext;
        },
        getChatUserNick(id) {
            if (this.chatUsers.hasOwnProperty(id)) {
                return this.chatUsers[id];
            }
            if (this._lmChatNicks && this._lmChatNicks.has(id)) {
                return /** @type {string} */ ((this._lmChatNicks.get(id)) as string); /* has() checked it */
            }
            return '';
        },
        /* the answer to the player's own click (user lists, mute / unmute): shown also when the
         * Notification centre mutes its category (LMNotifications.showAlways) */
        _lmAskedToast(type, _message, _title, _options) {
            var N = window.LMNotifications;
            if (N && typeof N.showAlways === 'function') return N.showAlways.apply(N, arguments);
            return toastr[type].apply(toastr, Array.prototype.slice.call(arguments, 1) as Parameters<LmToastrShow>);
        },
        muteChatUser(id) {
            if (id && !this.isChatUserMuted(id)) {
                var User = this.getChatUserNick(id);
                this.chatMutedUsers[id] = User;
                this.chatMutedUserIDs.push(id);
                /* relay players get a new id when they reconnect: remember the nick too */
                if (User) (this._lmMutedNicks || (this._lmMutedNicks = new Set())).add(User);
                if (window._lmHooks) window._lmHooks.emit('chatMuteChanged', { id: id, nick: String(User || ''), muted: true });
                /* the nick through a function: a nick with $& or $' is no replace pattern */
                var who = '<strong>' + this.escapeHTML(User) + '</strong>';
                this._lmAskedToast('error', textLanguage['userMuted'].replace('%user%', function () { return who; }) + ' <button data-user-id=\"' + this.escapeHTML(id) + '\" class=\"btn btn-xs btn-green btn-unmute-user\">' + textLanguage['unmute'] + '</button>', '', { lmPrivate: 'chat' });
            }
        },
        unmuteChatUser(id) {
            if (id) {
                var User = this.chatMutedUserIDs.indexOf(id);
                if (-1 != User) {
                    var nick = this.chatMutedUsers[id];
                    var who = '<strong>' + this.escapeHTML(nick) + '</strong>';
                    this.chatMutedUserIDs.splice(User, 1);
                    delete this.chatMutedUsers[id];
                    if (this._lmMutedNicks && nick) {
                        var nickStillMuted = false;
                        for (var mi = 0; mi < this.chatMutedUserIDs.length; mi++) {
                            if (this.chatMutedUsers[this.chatMutedUserIDs[mi]] === nick) {
                                nickStillMuted = true;
                                break;
                            }
                        }
                        if (!nickStillMuted) this._lmMutedNicks.delete(nick);
                    }
                    if (this._lmMutedSrvIds && nick && this._lmMutedSrvIds.get(nick) === id) {
                        this._lmMutedSrvIds.delete(nick);
                    }
                    if (window._lmHooks) window._lmHooks.emit('chatMuteChanged', { id: id, nick: String(nick || ''), muted: false });
                    this._lmAskedToast('info', textLanguage['userUnmuted'].replace("%user%", function () { return who; }), '', { lmPrivate: 'chat' });
                }
            }
        },
        /* the chat id a mute / unmute button carries (data-user-id): a relay or game-server chat id is a
         * number, an AgarTool player's is its text id ('at:' + id, modules/agartool.js), which parseInt
         * made NaN: muting or unmuting an AgarTool player did nothing */
        chatUserIdOf(attr) {
            var s = String(attr == null ? '' : attr);
            return /^\d+$/.test(s) ? parseInt(s, 10) : s;
        },
        isChatUserMuted(id) {
            /* null: our own id before the relay gave one, never muted */
            if (id != null && this.chatMutedUserIDs.indexOf(id) !== -1) {
                return true;
            }
            return false;
        },
        /* a line under a nick muted by muteChatUser: relay, Delta and AgarTool players get a new id
         * when they reconnect, so the id alone let them through again. Your own line (your relay
         * id) is never nick-muted: a muted player may share your nick. */
        isChatNickMuted(id, nick) {
            return id !== this.playerID && !!nick && !!(this._lmMutedNicks && this._lmMutedNicks.has(nick));
        },
        /* Dispose any embedded media iframes inside removed/hidden chat toasts or rows (#193 SH-R03). */
        _lmDisposeChatMedia(root) {
            if (!root) return;
            var items = typeof (root as { length?: number }).length === 'number' && !('nodeType' in (root as object))
                ? Array.prototype.slice.call(root as ArrayLike<unknown>)
                : [root];
            for (var ri = 0; ri < items.length; ri++) {
                var node = items[ri] as Element | null | undefined;
                if (!node) continue;
                var frames: ArrayLike<Element> = node.tagName && String(node.tagName).toUpperCase() === 'IFRAME'
                    ? [node]
                    : typeof node.querySelectorAll === 'function' ? node.querySelectorAll('iframe') : [];
                for (var fi = 0; fi < frames.length; fi++) {
                    var fr = frames[fi] as HTMLIFrameElement;
                    try { fr.setAttribute('src', 'about:blank'); fr.src = 'about:blank'; } catch (_eSrc) { }
                    try { if (fr.parentNode) fr.parentNode.removeChild(fr); } catch (_eRm) { }
                }
            }
        },
        /* #193 SH-V01: chat videos or pictures switched off take the ones already shown away at once (chat
         * box, history, popups): a video's player is disposed (it stops) with its box, a picture is
         * removed; the text of the lines stays. The history parses such lines again when it opens
         * (displayChatHistory), so it does not bring them back. */
        _lmHideChatMedia(kind) {
            if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') return;
            var roots = ['messages', 'chat-box', 'toast-container'];
            for (var ri = 0; ri < roots.length; ri++) {
                var root = document.getElementById(roots[ri]!);
                if (!root || typeof root.querySelectorAll !== 'function') continue;
                var items = root.querySelectorAll(kind === 'video' ? '.lm-chat-yt-box' : 'img.lm-chat-img');
                for (var ii = 0; ii < items.length; ii++) {
                    var el = items[ii] as Element;
                    if (kind === 'video' && typeof this._lmDisposeChatMedia === 'function') this._lmDisposeChatMedia(el);
                    try { if (el.parentNode) el.parentNode.removeChild(el); } catch (_eRm) { }
                }
            }
        },
        parseMessage(string) {
            /* a picture of the image hosts players share skins from: Imgur and Hizliresim
             * (i.<host>.com/<id>.<ext>), ImgBB (i.ibb.co/<id>/<name>.<ext>) and Postimages
             * (i.postimg.cc/<id>/<name>.<ext>), also webp; the text around it stays */
            var isImage = /\[img\](https?:\/\/(?:i\.(?:imgur|hizliresim)\.com\/\w{5,12}|i\.(?:ibb\.co|postimg\.cc)\/\w{5,12}\/[\w.-]{1,120})\.(?:jpg|jpeg|png|gif|webp)\??\d*)\[\/img\]/i;
            var imgM = string.match(isImage);
            if (imgM && imgM.index !== undefined) {
                var imgBefore = string.slice(0, imgM.index), imgAfter = string.slice(imgM.index + imgM[0].length);
                var imgText = (imgBefore ? this._lmChatText(imgBefore) : '');
                if (!defaultmapsettings.showChatImages) {
                    /* pictures off: only the text around it (nothing when there is none) */
                    return imgText + (imgBefore && imgAfter ? ' ' : '') + (imgAfter ? this._lmChatText(imgAfter) : '');
                }
                var imgSrc = /** @type {string} */ ((imgM[1]) as string).replace('http:', 'https:');
                var imgTag;
                /* imgurProxy: an Imgur picture through the skin resolver's proxy (kind 'proxy'), Imgur
                 * itself when the proxy fails (_lmChatImgFallback); off: the picture's own URL as before */
                var imgPv = defaultmapsettings.imgurProxy ? _lmSkinRes().resolve(imgSrc) : null;
                if (imgPv && imgPv.kind === 'proxy' && imgPv.cands[0]) {
                    this._lmChatImgFallback();
                    imgTag = '<img src=\"' + this.escapeHTML(imgPv.cands[0]) + '\" data-lm-fallback-src=\"' + this.escapeHTML(imgSrc) + '\" style=\"width:100%;border:none;\" class=\"lm-chat-img\">';
                } else {
                    imgTag = '<img src=\"' + this.escapeHTML(imgSrc) + '\" style=\"width:100%;border:none;\" class=\"lm-chat-img\">';
                }
                return imgText + imgTag + (imgAfter ? this._lmChatText(imgAfter) : '');
            }
            var url = /\[yt\]([\w-]{11})\[\/yt\]/i;
            var ytM = string.match(url);
            if (ytM && ytM.index !== undefined) {
                var ytBefore = string.slice(0, ytM.index), ytAfter = string.slice(ytM.index + ytM[0].length);
                var ytText = ytBefore ? this._lmChatText(ytBefore) : '';
                if (!defaultmapsettings.showChatVideos) {
                    var ytSep = ytBefore && ytAfter && !/\s$/.test(ytBefore) && !/^\s/.test(ytAfter) ? ' ' : '';
                    return ytText + ytSep + (ytAfter ? this._lmChatText(ytAfter) : '');
                }
                var vid = ytM[1]!;
                /* the embed only (the player has its own YouTube link); this src never autoplays: the chat
                 * history shows it again (displayChatHistory). A new live line autoplays muted (_lmYtAutoplay).
                 * #193 SH-V03: enablejsapi and this page's origin (origin only, as the referrer policy sends it)
                 * let the player report an error to _lmYtWatch, which then shows the Watch on YouTube link */
                var ytOrigin = typeof location !== 'undefined' && location && /^https?:\/\/[^\/\s"]+$/.test(String(location.origin))
                    ? '&amp;origin=' + encodeURIComponent(String(location.origin)) : '';
                if (typeof this._lmYtWatch === 'function') this._lmYtWatch();
                var ytTag = '<span class="lm-chat-yt-box">' +
                    '<span class="lm-chat-yt-wrap">' +
                    '<iframe width="100%" height="150" src="https://www.youtube.com/embed/' + this.escapeHTML(vid) + '?rel=0&amp;playsinline=1&amp;enablejsapi=1' + ytOrigin + '" ' +
                    'title="YouTube video player" referrerpolicy="strict-origin-when-cross-origin" ' +
                    'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
                    'allowfullscreen loading="lazy" frameborder="0"></iframe></span>' +
                    '</span>';
                return ytText + ytTag + (ytAfter ? this._lmChatText(ytAfter) : '');
            }
            return this._lmChatText(string);
        },
        /* a new live chat line (displayChatMessage, never the history or a replay): its YouTube embed
         * autoplays with sound once the page has had a user gesture, muted before that. One
         * autoplaying video at a time: the embed that autoplayed before goes back to its plain src (it
         * stops and shows its cover), unless it is the element in focus (the user clicked into it).
         * #193 SH-V02 (owner 2026-12-12): one playing video. A player the user clicked into
         * (data-lm-yt-user, set by _lmYtWatch when the focus goes into it, or here while it has the
         * focus) is left alone only while the user is in it; once the user clicked away, the next video
         * stops it as well: its src is set again without autoplay (setting the src reloads the player).
         * The chat teardown (_lmDisposeChatMedia, _lmHideChatMedia) still disposes of every chat player. */
        _lmYtAutoplay(html) {
            var embedSrc = /src="(https:\/\/www\.youtube\.com\/embed\/[\w-]{11}\?rel=0&amp;playsinline=1)((?:&amp;[\w-]+=[^"&]*)*)"/;
            if (typeof html !== 'string' || !embedSrc.test(html)) return html;
            /* #193 SH-V04: a player the user is in now is kept, and then the new line does not autoplay
             * (one playing video); the next video after the user left it stops it */
            var keptUser = false;
            if (typeof document !== 'undefined' && document && typeof document.querySelectorAll === 'function') {
                var prev = document.querySelectorAll('iframe[data-lm-yt-auto], iframe[data-lm-yt-user]');
                for (var pi = 0; pi < prev.length; pi++) {
                    var pf = prev[pi] as HTMLIFrameElement;
                    try {
                        if (document.activeElement === pf) {
                            /* the user is in it now: kept, and still tracked for the next video */
                            pf.setAttribute('data-lm-yt-user', '1');
                            keptUser = true;
                            continue;
                        }
                        pf.removeAttribute('data-lm-yt-auto');
                        pf.removeAttribute('data-lm-yt-user');
                        pf.setAttribute('src', String(pf.getAttribute('src') || '').replace(/&autoplay=1&mute=[01]/, ''));
                    } catch (_eYt) { }
                }
            }
            if (keptUser) return html;
            /* owner 2026-12-13: with sound by default. Browsers allow autoplay with sound once the page has had
             * a click, tap or key (navigator.userActivation, always so after Play); before that, or where the
             * browser cannot tell, the embed still autoplays muted (the player's own button unmutes) */
            var ua = typeof navigator !== 'undefined' && navigator ? navigator.userActivation : undefined;
            var ytMute = ua && ua.hasBeenActive === true ? '0' : '1';
            return html.replace(embedSrc, 'src="$1&amp;autoplay=1&amp;mute=' + ytMute + '$2" data-lm-yt-auto="1"');
        },
        /* #193 SH-V02 / SH-V03: the chat players' one watcher, added with the first chat video (once).
         * - focus: a focus that goes into a chat player (the window blurs, the player is the active
         *   element) marks it data-lm-yt-user, so a later video stops it after the user left it.
         * - errors: each load of a chat player (enablejsapi) is asked for its events ("listening", the
         *   player API's handshake) at most 10 times, 1 s apart, until it answers. An onError from it
         *   (private, deleted, not embeddable, configuration error) or no answer at all after the last
         *   try (the embed was refused or blocked) shows the Watch on YouTube link (_lmYtFallback).
         *   A reload or a removed player ends its tries (generation per load); nothing waits on it.
         * - #193 SH-V05: a message counts only for the player's current load: its id must be the id this
         *   load's handshake sent (the player API's widget protocol echoes it). Only onReady or
         *   initialDelivery (the player's answer to the handshake) end the tries, and then a link of an
         *   earlier failed load goes; onError shows the link; other events and messages without the
         *   current id (an earlier load, none) change nothing. */
        _lmYtWatch() {
            if (this._lmYtWatchOn || typeof document === 'undefined' || !document || typeof document.addEventListener !== 'function' ||
                typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return;
            this._lmYtWatchOn = true;
            var self = this;
            var YT_ORIGIN = 'https://www.youtube.com', TRIES = 10, STEP_MS = 1000;
            var seq = 0;
            var genOf = new WeakMap<Element, number>();
            /* the chat players that loaded and did not answer yet (one entry per player) */
            var pending: Array<{ frame: HTMLIFrameElement; gen: number; tries: number }> = [];
            var isChatYt = function (el: unknown): el is HTMLIFrameElement {
                var f = el as HTMLIFrameElement | null;
                return !!f && typeof f.tagName === 'string' && f.tagName.toUpperCase() === 'IFRAME' && typeof f.closest === 'function' &&
                    !!f.closest('.lm-chat-yt-box') && /^https:\/\/www\.youtube\.com\/embed\/[\w-]{11}\?/.test(String(f.getAttribute('src') || ''));
            };
            var drop = function (frame: Element) {
                for (var di = pending.length - 1; di >= 0; di--) if (pending[di]!.frame === frame) pending.splice(di, 1);
            };
            var tick = function (entry: { frame: HTMLIFrameElement; gen: number; tries: number }) {
                if (pending.indexOf(entry) === -1) return;
                var f = entry.frame;
                if (f.isConnected === false || genOf.get(f) !== entry.gen) { drop(f); return; }
                if (entry.tries >= TRIES) { drop(f); self._lmYtFallback(f); return; }
                entry.tries++;
                try { if (f.contentWindow) f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: entry.gen, channel: 'widget' }), YT_ORIGIN); } catch (_ePm) { }
                setTimeout(function () { tick(entry); }, STEP_MS);
            };
            /* load does not bubble: captured on the document */
            document.addEventListener('load', function (e) {
                var f = e.target;
                if (!isChatYt(f)) return;
                var gen = ++seq;
                genOf.set(f, gen);
                drop(f);
                var entry = { frame: f, gen: gen, tries: 0 };
                pending.push(entry);
                tick(entry);
            }, true);
            window.addEventListener('message', function (e) {
                if (e.origin !== YT_ORIGIN || typeof e.data !== 'string' || e.data.charAt(0) !== '{') return;
                var isErr = e.data.indexOf('"onError"') !== -1;
                /* the playing players' updates: nothing to do */
                if (!isErr && !pending.length) return;
                var msg: { event?: unknown; id?: unknown } | null = null;
                try { msg = JSON.parse(e.data) as { event?: unknown; id?: unknown }; } catch (_eJ) { return; }
                if (!msg || typeof msg.event !== 'string') return;
                var isReady = msg.event === 'onReady' || msg.event === 'initialDelivery';
                if (!isReady && msg.event !== 'onError') return;
                var found: HTMLIFrameElement | null = null;
                for (var qi = 0; qi < pending.length && !found; qi++) if (pending[qi]!.frame.contentWindow === e.source) found = pending[qi]!.frame;
                if (!found && msg.event === 'onError' && typeof document.querySelectorAll === 'function') {
                    var all = document.querySelectorAll('.lm-chat-yt-box iframe');
                    for (var ai = 0; ai < all.length && !found; ai++) if ((all[ai] as HTMLIFrameElement).contentWindow === e.source) found = all[ai] as HTMLIFrameElement;
                }
                if (!found || typeof msg.id !== 'number' || genOf.get(found) !== msg.id) return;
                drop(found);
                if (msg.event === 'onError') { self._lmYtFallback(found); return; }
                /* answered: a link left by an earlier failed load of this player goes */
                var okBox = typeof found.closest === 'function' ? found.closest('.lm-chat-yt-box') : null;
                var oldLink = okBox && typeof okBox.querySelector === 'function' ? okBox.querySelector('.lm-chat-yt-fallback') : null;
                if (oldLink && oldLink.parentNode) oldLink.parentNode.removeChild(oldLink);
            });
            window.addEventListener('blur', function () {
                setTimeout(function () {
                    var a = document.activeElement;
                    if (isChatYt(a)) a.setAttribute('data-lm-yt-user', '1');
                }, 0);
            });
        },
        /* #193 SH-V03 (owner 2026-12-12): a chat player whose embed failed gets one Watch on YouTube link
         * under it, to the same video (the id the embed was built from), in a new tab without a referrer.
         * Only when chat videos are on and Streamer Mode is off; the link goes with the player's box. */
        _lmYtFallback(frame) {
            if (!frame || !defaultmapsettings.showChatVideos || typeof window.lmT !== 'function') return;
            var streamer = window.LM && window.LM.ui && window.LM.ui.streamer;
            if (streamer && typeof streamer.isActive === 'function' && streamer.isActive()) return;
            var m = /^https:\/\/www\.youtube\.com\/embed\/([\w-]{11})\?/.exec(String(frame.getAttribute('src') || ''));
            var box = typeof frame.closest === 'function' ? frame.closest('.lm-chat-yt-box') : null;
            if (!m || !box || box.querySelector('.lm-chat-yt-fallback')) return;
            var link = document.createElement('a');
            link.className = 'lm-chat-yt-fallback';
            link.href = 'https://www.youtube.com/watch?v=' + m[1];
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.setAttribute('data-i18n', 'modules.chat.ytWatch');
            link.textContent = window.lmT('modules.chat.ytWatch');
            box.appendChild(link);
        },
        /* chat text as HTML: escaped (escapeHTML), with emoticons when they are on; its links, party
         * links/codes and server addresses clickable (LM.chat.linkify, chat-embeds.js) when that is loaded */
        _lmChatText(string) {
            var self = this;
            var plain = function (s: string) {
                let escapedHtml = self.escapeHTML(s);
                if (defaultmapsettings.chatEmoticons) {
                    escapedHtml = self.parseEmoticons(escapedHtml);
                }
                return escapedHtml;
            };
            var lmChat = window.LM && window.LM.chat;
            return lmChat && typeof lmChat.linkify === 'function' ? lmChat.linkify(string, plain) : plain(string);
        },
        /* a chat picture shown through the Imgur proxy goes back to its own URL (data-lm-fallback-src)
         * when the proxy fails: one capture listener on the document (error events do not bubble),
         * added with the first such picture */
        _lmChatImgFallback() {
            if (this._lmChatImgFb) return;
            this._lmChatImgFb = true;
            document.addEventListener('error', function (e) {
                var img = e.target;
                if (!(img instanceof HTMLImageElement)) return;
                var orig = img.getAttribute('data-lm-fallback-src');
                if (!orig) return;
                img.removeAttribute('data-lm-fallback-src');
                img.src = orig;
            }, true);
        },
        parseEmoticons(string) {
            /*return String(string).replace(/\&lt\;3/g, '<3').replace(/(O\:\)|3\:\)|8\=\)|\:\)|\;\)|\=\)|\:D|X\-D|\=D|\:\(|\;\(|\:P|\;P|\:\*|\$\)|\<3|\:o|\(\:\||\:\||\:\\|\:\@|\|\-\)|\^\_\^|\-\_\-|\$\_\$|\(poop\)|\(fuck\)|\(clap\)|\(ok\)|\(victory\)|\(y\)|\(n\))/g, function(string) {
                return '<img src=\"https://www.legendmod.ml/LMexpress/assets/icons/emoticons/' + d[string] + '\" alt=\"' + string + '\" class=\"emoticon\">';
            });*/
            //return String(string).replace(/\&lt\;3/g, '<3').replace(/?/g, '? Legend Clan').replace(/(O\:\)|3\:\)|8\=\)|\:\)|\;\)|\=\)|\:D|X\-D|\=D|\:\(|\;\(|\:P|\;P|\:\*|\$\)|\<3|\:o|\(\:\||\:\||\:\\|\:\@|\|\-\)|\^\_\^|\-\_\-|\$\_\$|\(poop\)|\(fuck\)|\(clap\)|\(ok\)|\(victory\)|\(y\)|\(n\)|\(angry\)|\(clown\)|\(crazy\)|\(devil\)|\(devil2\)|\(fb\)|\(google\)|\(ghost\)|\(heel\)|\(kiss\)|\(lipstick\)|\(rage\)|\(teacher\)|\(together\)|\(toothy\)|\(evil\)|\(baby\)|\(wow\))/g, function(string) {
            /* entities from escapeHTML (&quot; &#39; &#x2F; ...) are matched first and kept, so a typed ") is not
             * cut into '&quot' + ;) ; patterns without a picture ((rage), (evil)) stay text instead of a broken img */
            return String(string).replace(/\&lt\;3/g, '<3').replace(/(&(?:#x?[0-9a-fA-F]+|[a-zA-Z]+);|O\:\)|3\:\)|8\=\)|\:\)|\;\)|\=\)|\:D|X\-D|\=D|\:\(|\;\(|\:P|\;P|\:\*|\$\)|\<3|\:o|\(\:\||\:\||\:\\|\:\@|\|\-\)|\^\_\^|\-\_\-|\$\_\$|\(poop\)|\(fuck\)|\(clap\)|\(ok\)|\(victory\)|\(y\)|\(n\)|\(angry\)|\(clown\)|\(crazy\)|\(devil\)|\(devil2\)|\(fb\)|\(google\)|\(ghost\)|\(heel\)|\(kiss\)|\(lipstick\)|\(rage\)|\(teacher\)|\(together\)|\(toothy\)|\(evil\)|\(baby\)|\(wow\))/g, function (string) {
                //console.log(d[string]);
                if (string.charAt(0) === '&' || !emoticonicons.hasOwnProperty(string)) return string;
                return '<img src=\"https://www.legendmod.ml/LMexpress/assets/icons/emoticons/' + /** @type {Record<string, string>} the code looks the matched text up */ ((emoticonicons) as Record<string, string>)[string] + '\" alt=\"' + string + '\" class=\"emoticon\">';
            });

        },
        /* unnamed: the label of an Expanding Land guest with no nick (_lmElChatSender), else empty.
         * srvName: the sender name from the Expanding Land chat packet's own name field, else empty */
        displayChatMessage(time, caseof, plId, msg, unnamed, srvName, teamCommand, localOwn, route, peer) {
            /** @type {string | null} */
            var mcolor: string | null = ""
            if (this._lmRenderingAgileMedia && defaultmapsettings.disableChat) return;
            /* Replay Studio rebuilds: this packet's line is still in the chat box (lmReplayChatCut) */
            if (window._lmReplayQuiet === 2) return;
            /* a line of a replay packet: its session and packet, so seeking back can take it out again */
            var _lmRpS = window._lmRpAt >= 0 ? +window._lmRpSess || 0 : -1, _lmRpI = _lmRpS >= 0 ? +window._lmRpAt : -1;

            /* Provenance travels with the actual chat body in both UI modes, including
             * replay lines that are processed after replay playback has ended. */
            var _lmChatSource = _lmRpS >= 0 || window._lmReplayQuiet || (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) ? 'replay' : teamCommand === true ? 'team' : 'public';
            var _lmRpA = _lmRpS >= 0 ? ' data-lm-rp="' + Number(_lmRpS) + '" data-lm-rpi="' + Number(_lmRpI) + '"' : '';
            var _lmChatBodyAttr = ' data-lm-chat-source="' + _lmChatSource + '"';

            //mcolor = "blue";
            if (0 !== msg.length) {
                //console.log(msg);
                /* the server wrote this name (it is not parsed from the text, which cannot fake it):
                 * kept whole, also when it holds ": " */
                var _lmSrv = !!srvName && msg.indexOf(srvName + ': ') === 0;
                var a = _lmSrv ? String(srvName) : msg.split(': ', 1).toString();
                /* a command in the sender's language: in ours when it is a default command text (#141) */
                if (102 === caseof && msg.indexOf(a + ': ') === 0 && typeof this.lmLocalCommand === 'function') {
                    var _lmCmdIn = msg.slice(a.length + 2), _lmCmdOut = this.lmLocalCommand(_lmCmdIn);
                    if (_lmCmdOut !== _lmCmdIn) msg = a + ': ' + _lmCmdOut;
                }
                var n = this.parseMessage(msg.replace(a + ': ', ''));
                //coloredNicks
                if (defaultmapsettings.coloredNicks) {
                    if (legendmod.cellcolors[a]) {
                        mcolor = legendmod.cellcolors[a]
                    } else if (Array.isArray(application.teamPlayers)) {
                        application.teamPlayers.forEach((found) => {
                            if (found.nick === a) {
                                mcolor = found.color
                            }
                        })
                    }
                }
                //
                /* Attribute boundary: only a CSS colour token, never markup or extra declarations.
                 * Relay colours are checked upstream, but cached/profile colours may have other sources. */
                if (typeof mcolor !== "string" || /[^#a-zA-Z0-9(),.%\s-]/.test(mcolor)) mcolor = "";
                /* The [SERVER]/[ADMIN]/[MOD] prefixes counted toward the 15-character nick limit,
                 * so official messages from longer names were dropped: measure the nick alone. */
                var _lmBaseNick = a, _lmPre = ['[ADMIN] ', '[MOD] ', '[SERVER] ', '[SERVER]'], _lmCut = true;
                while (_lmCut) {
                    _lmCut = false;
                    for (var _lmPi = 0; _lmPi < _lmPre.length; _lmPi++) {
                        if (_lmBaseNick.indexOf(_lmPre[_lmPi]) === 0) { _lmBaseNick = _lmBaseNick.slice(_lmPre[_lmPi].length); _lmCut = true; }
                    }
                }
                /* the label is ours, not a nick: the nick length limit does not drop it */
                var _lmUnn = !!unnamed && a === unnamed;
                /* The 15-character limit (agar.io's nick length) drops lines whose "nick" no client
                 * could have sent: relay lines are plain "nick: text", so a longer one is a made-up
                 * name or a line without a nick. Expanding Land sends a logged-in player without a
                 * nick under the account name, which can be longer: shown, the name cut short on
                 * screen only (full in the text, the tooltip, the mute list and for the bubbles). */
                var _lmLong = fancyCount2(_lmBaseNick) > 15;
                var _lmNickOut = /** @param {string} h the escaped nick */ function (h: string) {
                    return _lmSrv && _lmLong ? '<span class=\"lm-chat-longnick\" title=\"' + h + '\" style=\"display:inline-block;max-width:11em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom;\">' + h + '</span>' : h;
                };
                if (!(0 === a.length || (!_lmUnn && !_lmSrv && _lmLong) || 0 === n.length)) {
                    //if (!(0 == a.length || a.length > 15 || 0 == n.length)) {
                    /* History entries feed the canvas chat bubbles (plain text, matched to the
                     * raw cell nick): store the raw nick, and the raw text unless the parsed
                     * message is markup (image/video/emoticons, which the bubbles skip).
                     * nickHtml/messageHtml are the escaped versions for HTML insertion. */
                    var rawNick = a;
                    var rawText = msg.replace(a + ': ', '');
                    /* Only the existing built-in emoticon images may become Unicode
                     * on-cell reactions. Other HTML, media and hidden attachments remain
                     * in the chat panel only. No new transport or image loads. */
                    var cellReaction = '';
                    if (defaultmapsettings.chatEmoticons && n.includes('class="emoticon"') &&
                        typeof this._lmChatText === 'function' && n === this._lmChatText(rawText)) {
                        var reactionTags = /<img src="https:\/\/www\.legendmod\.ml\/LMexpress\/assets\/icons\/emoticons\/[^"]+" alt="([^"]*)" class="emoticon">/g;
                        var tags = Array.from(n.matchAll(reactionTags));
                        if (tags.length && !n.replace(reactionTags, '').includes('<')) {
                            var at = 0, reaction = '', valid = true;
                            for (var tag of tags) {
                                var token = tag[1]!, pos = rawText.indexOf(token, at);
                                if (pos < 0) { valid = false; break; }
                                var glyph = token;
                                switch (token) {
                                    case ':)': case '=)': glyph = '\u{1F642}'; break;
                                    case ':D': case '=D': case 'X-D': glyph = '\u{1F604}'; break;
                                    case ';)': glyph = '\u{1F609}'; break;
                                    case ':(': case ';(': glyph = '\u{1F641}'; break;
                                    case ':P': case ';P': glyph = '\u{1F61B}'; break;
                                    case '<3': glyph = '\u2764\uFE0F'; break;
                                    case '(clap)': glyph = '\u{1F44F}'; break;
                                    case '(ok)': glyph = '\u{1F44C}'; break;
                                    case '(y)': glyph = '\u{1F44D}'; break;
                                    case '(n)': glyph = '\u{1F44E}'; break;
                                }
                                reaction += rawText.slice(at, pos) + glyph;
                                at = pos + token.length;
                            }
                            if (valid) cellReaction = reaction + rawText.slice(at);
                        }
                    }
                    if (_lmChatSource !== 'replay' && (101 === caseof || 102 === caseof) &&
                        window.LM && window.LM.chat && typeof window.LM.chat.isLegacyProtocolMessage === 'function' &&
                        window.LM.chat.isLegacyProtocolMessage(rawText)) {
                        if (typeof window.LM.chat.handleCommand === 'function') {
                            try { window.LM.chat.handleCommand(rawText, rawNick, null, _lmChatSource === 'team'); } catch (eLc) { }
                        }
                        return;
                    }
                    /* the Delta copy of an Agile picture or video (chat-embeds.js pairs them): also in a
                     * room without a clan tag, where the line is public (media need no tag; #229 F6) */
                    if (_lmChatSource !== 'replay' && 101 === caseof && !this._lmRenderingAgileMedia &&
                        /^\[(?:img|yt)\][\s\S]+\[\/(?:img|yt)\]$/i.test(String(rawText || '').trim()) &&
                        window.LM && window.LM.chat) {
                        var _lmMediaBody = String(rawText || '').trim();
                        if (typeof window.LM.chat.consumeAgileMediaSeen === 'function' &&
                            window.LM.chat.consumeAgileMediaSeen(rawNick, _lmMediaBody)) {
                            return;
                        }
                        if (typeof window.LM.chat.markAgileMediaSeen === 'function') {
                            window.LM.chat.markAgileMediaSeen(rawNick, _lmMediaBody);
                        }
                    }
                    // #299: pair different transport copies of one send, not
                    // same-route repeats. Never infer identity from text alone.
                    var repeatId = plId;
                    if (caseof === 101 && _lmChatSource !== 'replay' && !localOwn &&
                        (route === 1 || route === 2 || route === 4)) {
                        var atId = route === 2 && typeof plId === 'string' && plId.startsWith('at:') ? plId : '';
                        var mapped = typeof peer === 'number' && Number.isInteger(peer) && peer > 0 && peer < 0x40000000 && peer !== this.playerID ? peer : 0;
                        if (mapped || atId) {
                            var scope = this._lmChatScope();
                            var copies = this._lmChatCopies || (this._lmChatCopies = new Map<string, { at: number; routes: number; peer: number; atId: string }[]>());
                            if (this._lmChatCopyScope !== scope) { copies.clear(); this._lmChatCopyScope = scope; }
                            var key = JSON.stringify([rawNick, rawText]), now = Date.now();
                            var pending = (copies.get(key) || []).filter(r => now >= r.at && now - r.at <= 1500);
                            var atRelay = window.LMAgarTool;
                            // An AgarTool message may arrive before its alias update.
                            // Recheck the exact retained member, not the nickname alone.
                            var copy = mapped ? pending.find(r => !(r.routes & route) &&
                                (r.peer === mapped || (!r.peer && !!r.atId && !!atRelay && typeof atRelay.chatPeer === 'function' &&
                                    atRelay.chatPeer(r.atId, rawNick) === mapped))) : undefined;
                            if (copy) {
                                // A late alias can name the first displayed group now.
                                // Do not merge two groups that were already displayed independently.
                                if (!copy.peer && copy.atId && this._lmChatRepeats && this._lmChatRepeatScope === scope) {
                                    var oldKey = this._lmChatRepeatKey(caseof, copy.atId, rawNick, rawText),
                                        newKey = this._lmChatRepeatKey(caseof, mapped, rawNick, rawText);
                                    var oldGroup = this._lmChatRepeats.get(oldKey);
                                    if (oldGroup && !this._lmChatRepeats.has(newKey)) {
                                        this._lmChatRepeats.delete(oldKey);
                                        this._lmChatRepeats.set(newKey, oldGroup);
                                    }
                                }
                                copy.routes |= route;
                                copy.peer = mapped;
                            }
                            else pending.push({ at: now, routes: route, peer: mapped, atId: atId });
                            copies.delete(key);
                            if (copies.size >= 200) { var oldest = copies.keys().next().value; if (oldest !== undefined) copies.delete(oldest); }
                            copies.set(key, pending.slice(-8));
                            if (copy) return;
                            if (mapped) repeatId = mapped;
                        }
                    }
                    if ((101 === caseof || 102 === caseof) && window.LMEvents._has('chat')) {
                        window.LMEvents.emit('chat', { nick: String(rawNick).slice(0, 60), text: String(rawText).slice(0, 500), type: 102 === caseof ? 'command' : 'chat', own: plId == this.playerID });
                    }
                    /* The on-cell text is bounded and wrapped once at receipt (and a bubble's
                     * translation the same way: translateBubble). The original
                     * message and HTML remain unchanged in the chat history. */
                    var _lmCellWrap = /** @param {string} s */ function (s: string): string {
                        var cellText = s.replace(/\s+/g, ' ').trim();
                        if (cellText.length > 32) {
                            var chars = Array.from(cellText.slice(0, 256));
                            if (chars.length > 32) {
                                var cut = 32;
                                for (var j = 31; j >= 20; j--) {
                                    if (/\s/.test(chars[j]!)) { cut = j; break; }
                                }
                                var second = chars.slice(cut).join('').trim();
                                var tail = Array.from(second);
                                if (tail.length > 32) second = tail.slice(0, 31).join('') + '\u2026';
                                cellText = chars.slice(0, cut).join('').trim() + '\n' + second;
                            }
                        }
                        return cellText;
                    };
                    var cellText = _lmCellWrap(cellReaction || rawText);
                    var r = '';
                    /* optional dim #id before the nick: relay player ids only (not 0 / server lines, whose ids are made up per nick from 0x40000001) */
                    var _lmIdTag = defaultmapsettings.chatShowId && plId != null && +plId > 0 && +plId < 0x40000000 ? '<span class="lm-chat-id" style="opacity:.5;font-size:85%;font-weight:normal;">#' + (+plId) + '</span> ' : '';
                    /* the same line again from the same sender: its first line counts it (×N), nothing new is shown */
                    var _lmRep = 101 === caseof || 102 === caseof ? this._lmChatRepeat(caseof, repeatId, rawNick, rawText, _lmChatSource === 'replay') : null;
                    if (0 != plId && plId != null && plId != this.playerID && (this.addChatUser(plId, a), r = '<a href=\"#\" data-user-id=\"' + this.escapeHTML(plId) + '\" class=\"mute-user ogicon-user-minus\"></a> '), _lmRep && _lmRep.count > 1) return;
                    /* Only accepted, non-repeated incoming team lines can be spoken.
                     * The optional voice module owns synthesis and its mobile/privacy gates. */
                    if (window.LM_IS_MOBILE && _lmChatSource === 'team' &&
                        (101 === caseof || 102 === caseof) && plId != null && plId != this.playerID &&
                        !defaultmapsettings.disableChat) {
                        var voice = window.LM && window.LM.voice;
                        if (voice && voice.readTeamMessage && !this.isChatUserMuted(plId) &&
                            !this.isChatNickMuted(plId, rawNick)) voice.readTeamMessage(rawNick, rawText);
                    }
                    /* the chat links (_lmChatText) are not markup for the bubbles: a line or a command with
                     * a link keeps its bubble, in its raw text */
                    var _lmNoLinks = /** @param {string} h */ function (h: string) { return h.indexOf('lm-chat-link') === -1 ? h : h.replace(/<a class="lm-chat-link[^>]*>|<\/a>/g, ''); };
                    if (a = this.escapeHTML(a), 101 === caseof) {
                        var _lmNPlain = _lmNoLinks(n);
                        var _lmLegacyCmdM = _lmChatSource === 'team' ? /^\[(DosAttack|DosFight|DosRun)\]([^,\[\]]+),([^,\[\]]+)\[\/\1\]$/.exec(String(rawText || '').trim()) : null;
                        var _lmSkipLegacyCmdSound = !!_lmLegacyCmdM && _lmLegacyCmdM[2]!.trim() !== '' && _lmLegacyCmdM[3]!.trim() !== '' &&
                            Number.isFinite(Number(_lmLegacyCmdM[2])) && Number.isFinite(Number(_lmLegacyCmdM[3]));

                        /* pushed first: the chat-box path returns early, so bubbles never appeared */
                        this.chatHistory.push({
                            'nick': rawNick,
                            'message': cellReaction ? rawText : _lmNPlain.indexOf('<') !== -1 ? n : rawText,
                            'cellText': cellText,
                            'ownCellChat': _lmChatSource !== 'replay' && (localOwn === true || (plId != null && this.playerID != null && Number(plId) > 0 && Number(plId) < 0x40000000 && plId === this.playerID)),
                            /* #270 CHAT-04: the sender is known by id (a relay player id, or a line this client sent): Show my own chat then
                             * goes by ownCellChat, not by the nick (another player with the same nick keeps his bubble) */
                            'senderKnown': _lmChatSource !== 'replay' && (localOwn === true || (plId != null && Number(plId) > 0 && Number(plId) < 0x40000000)),
                            'nickHtml': a,
                            'messageHtml': n,
                            'rawText': rawText,
                            'time': Date.now(),
                            /* no bubble: the sender's cells are not known, or a chat picture was taken
                             * out with pictures off (its raw text kept the [img] link; a shown picture
                             * has no bubble either) */
                            'noBubble': _lmUnn || (!cellReaction && (_lmNPlain.indexOf('<') !== -1 || (typeof this._lmChatText === 'function' && _lmNPlain !== _lmNoLinks(this._lmChatText(rawText))))),
                            'rp': _lmRpS,
                            'rpi': _lmRpI
                        });
                        if (_lmRep) _lmRep.line = this.chatHistory[this.chatHistory.length - 1] || null;
                        /* Translate chat bubbles on cells (translateChatBubbles, off by default): the bubble of
                         * another player's line shows its translation once it is there (chat-translation.js
                         * translateBubble, the chat box's one translation per text); never an own line (by
                         * sender id or nick, as the bubble lookup), a cell reaction or a line without a bubble */
                        var _lmTrLine = this.chatHistory[this.chatHistory.length - 1];
                        if (defaultmapsettings.translateChatBubbles && _lmTrLine && !_lmTrLine.noBubble && !cellReaction &&
                            _lmTrLine.ownCellChat !== true && localOwn !== true && plId !== null && plId != this.playerID &&
                            rawNick !== this.lastSentNick && rawNick !== String($('#nick').val() || '') &&
                            window.LM && window.LM.i18n && typeof window.LM.i18n.translateBubble === 'function') {
                            window.LM.i18n.translateBubble(_lmTrLine, rawText, _lmCellWrap);
                        }
                        this.chatHistory.length > window.chatLimit && this.chatHistory.shift();
                        /* highlight a line that mentions my nick (only a fixed class is added; the
                         * text stays escaped as before) */
                        var _lmOwnNick = String($('#nick').val() || '').trim().toLowerCase();
                        var _lmMention = _lmOwnNick.length >= 3 && plId != this.playerID && String(rawText).toLowerCase().indexOf(_lmOwnNick) !== -1;
                        /* Streamer Mode (#195): no desktop notification and no video started from a line while it hides the chat */
                        var _lmStreamerUi = window.LM && window.LM.ui && window.LM.ui.streamer, _lmStreamerOn = !!(_lmStreamerUi && _lmStreamerUi.isActive());
                        /* optional desktop notification while the tab is in the background */
                        if (_lmMention && !_lmStreamerOn && defaultmapsettings.mentionNotify && document.hidden && typeof Notification !== 'undefined' && !window._lmReplayQuiet &&
                            Notification.permission === 'granted' && Date.now() - (this._lmMentionNotifAt || 0) > 5000) {
                            this._lmMentionNotifAt = Date.now();
                            try { new Notification(String(rawNick).slice(0, 40), { body: String(rawText).slice(0, 120), tag: 'lm-mention' }); } catch (eN) { }
                        }
                        if (_lmMention && !document.getElementById('lm-mention-css')) {
                            var _lmMcss = document.createElement('style');
                            _lmMcss.id = 'lm-mention-css';
                            _lmMcss.textContent = '#chat-box .message.lm-mention{background:rgba(255,210,0,.14);border-left:3px solid #ffd200;padding-left:3px}' +
                                '#toast-container>.toast.lm-mention{box-shadow:inset 3px 0 0 #ffd200}';
                            document.head.appendChild(_lmMcss);
                        }
                        /* scroll only if the reader is already at the bottom (it pulled readers back down) */
                        var _lmBoxEl = document.getElementById('chat-box');
                        var _lmAtBottom = !_lmBoxEl || (_lmBoxEl.scrollHeight - _lmBoxEl.scrollTop - _lmBoxEl.clientHeight < 40);
                        /* the shown line of a new live video autoplays muted (_lmYtAutoplay); the history keeps n.
                         * #270 CHAT-01: only a chat on screen (Hide chat hides the chat box as well as the popups):
                         * a line kept in the hidden chat box does not start its video */
                        var _lmNLive = !_lmStreamerOn && _lmChatSource !== 'replay' && !window._lmReplayQuiet && !(defaultmapsettings.hideChat || defaultmapsettings.disableChat) && typeof this._lmYtAutoplay === 'function' ? this._lmYtAutoplay(n) : n;
                        var _lmMsgRowHtml = '<div class=\"message' + (_lmMention ? ' lm-mention' : '') + '\"' + _lmRpA + '><span class=\"message-time\">[' + this.escapeHTML(time) + '] </span>' + r + _lmIdTag + '<span class=\"message-nick\" style = "color:' + this.escapeHTML(mcolor) + '">' + _lmNickOut(a) + ': </span><span class=\"message-text\"' + _lmChatBodyAttr + '>' + _lmNLive + '</span></div>';
                        /* #266 FX-CHAT-01: the shown line (its chat box row or popup) goes to the chat owner once
                         * (chat-embeds.js lineShown: MSGCOMMANDS / MSGNICK, the chat box translation); its Legend
                         * Mod codes were handled above, before anything was shown */
                        var _lmShown = function (row: Element | null) {
                            var chatOwner = window.LM && window.LM.chat;
                            if (row && chatOwner && typeof chatOwner.lineShown === 'function') chatOwner.lineShown(row, rawNick, _lmChatSource);
                        };
                        if (defaultmapsettings.showChatBox) return $('#chat-box').append(_lmMsgRowHtml),
                            /* the row a repeat of this line counts on */
                            (_lmRep && (_lmRep.row = _lmBoxEl ? _lmBoxEl.lastElementChild : null)),
                            _lmShown(_lmBoxEl ? _lmBoxEl.lastElementChild : null),
                            /* keep the last 200 lines: the box was never trimmed and grew for the whole session */
                            (function () {
                                var drop = $('#chat-box .message').slice(0, -200);
                                if (typeof application._lmDisposeChatMedia === 'function') application._lmDisposeChatMedia(drop);
                                drop.remove();
                            })(),
                            $('#chat-box').perfectScrollbar('update'),
                            /* stop(): one 500 ms animation was queued per message, so a burst scrolled for seconds */
                            (_lmAtBottom ? $('#chat-box').stop(true).animate({
                                'scrollTop': $('#chat-box').prop('scrollHeight')
                            }, 200) : 0),
                            void (defaultmapsettings.chatSounds && !(defaultmapsettings.hideChat || defaultmapsettings.disableChat) && !_lmSkipLegacyCmdSound && this.playSound(this.messageSound)); /* hidden chat box: silent, like the popups */
                        /* the chat popups (the default chat) mark a mention too: only the chat box did */
                        (defaultmapsettings.hideChat || defaultmapsettings.disableChat) || ((function (to) { if (_lmRep) _lmRep.toast = to && to[0] ? to[0] : null; if (_lmMention && to && to.addClass) to.addClass('lm-mention'); _lmShown(to && to[0] ? to[0] : null); })(window.toastr && typeof window.toastr.success === 'function' ? toastr.success(_lmIdTag + '<span class=\"message-nick\" style = "color:' + mcolor + '">' + _lmNickOut(a) + ': </span><span class=\"message-text\"' + _lmChatBodyAttr + '>' + _lmNLive + '</span>' + r, '', { lmPrivate: _lmMention ? 'mention' : 'chat' }) : null),
                            defaultmapsettings.chatSounds && !_lmSkipLegacyCmdSound && this.playSound(this.messageSound));
                        // this.chatHistory.length > 15 && this.chatHistory.shift();
                        window._lmTrimChatToasts && window._lmTrimChatToasts();
                    } else if (102 === caseof) {
                        var _lmCPlain = _lmNoLinks(n);
                        this.commandHistory.push({
                            'nick': rawNick,
                            /* a link only: the raw text (the command bubbles draw this text as it is, so
                             * the link markup was shown over the sender's cell) */
                            'message': cellReaction ? rawText : _lmCPlain.indexOf('<') !== -1 ? n : rawText,
                            'cellText': cellText,
                            'ownCellChat': _lmChatSource !== 'replay' && (localOwn === true || (plId != null && this.playerID != null && Number(plId) > 0 && Number(plId) < 0x40000000 && plId === this.playerID)),
                            /* #270 CHAT-04: the sender is known by id (a relay player id, or a line this client sent): Show my own chat then
                             * goes by ownCellChat, not by the nick (another player with the same nick keeps his bubble) */
                            'senderKnown': _lmChatSource !== 'replay' && (localOwn === true || (plId != null && Number(plId) > 0 && Number(plId) < 0x40000000)),
                            'command': true,
                            /* Only the team channel and complete command phrases get urgency,
                             * not arbitrary mentions in regular chat. */
                            'urgent': _lmChatSource === 'team' && /^(?:Need backup at [A-Za-z0-9]{1,4}!|Enemy spotted at [A-Za-z0-9]{1,4}!|Help!|Run!|Danger!)$/i.test(rawText),
                            'nickHtml': a,
                            'messageHtml': n,
                            'time': Date.now(),
                            /* markup (an emoticon picture, a chat picture or video): no bubble, as a chat
                             * line with one has none (the bubble drew the <img> markup as text) */
                            'noBubble': !cellReaction && _lmCPlain.indexOf('<') !== -1,
                            'rp': _lmRpS,
                            'rpi': _lmRpI
                        });
                        if (_lmRep) _lmRep.line = this.commandHistory[this.commandHistory.length - 1] || null;
                        this.commandHistory.length > 15 && this.commandHistory.shift();
                        /* scroll only if the reader is already at the bottom (it pulled readers back down) */
                        var _lmBoxEl = document.getElementById('chat-box');
                        var _lmAtBottom = !_lmBoxEl || (_lmBoxEl.scrollHeight - _lmBoxEl.scrollTop - _lmBoxEl.clientHeight < 40);
                        /* #266 FX-UI-23: the legacy OGARio relay server's own notices, decided where the line comes in
                         * (observers of the chat box and the popups rewrote them after display): "old version" shows
                         * Legend Mod's notice in its line and, with its popup, as an error popup; the server's welcome
                         * shows that notice in its line and no popup */
                        var _lmOgOld = rawText.indexOf('You are using an old version of OGARio by') !== -1;
                        var _lmOgHi = !_lmOgOld && rawText.indexOf('Welcome! You are connected to the OGARio') !== -1;
                        var _lmCmdShown = _lmOgOld || rawText.indexOf('Welcome! You are connected to the OGARio by szymy server. Have a nice mass!') !== -1 ? this.escapeHTML(String(Premadeletter0)) : n;
                        var _lmCmdRowHtml = '<div class=\"message command\"' + _lmRpA + '><span class=\"command-time\">[' + this.escapeHTML(time) + '] </span>' + r + _lmIdTag + '<span class=\"command-nick\" style = "color:' + this.escapeHTML(mcolor) + '">' + _lmNickOut(a) + ': </span><span class=\"command-text\">' + _lmCmdShown + '</span></div>';
                        /* Directional team alerts: a teammate's command sounds from its side (its relay position,
                         * _lmTeammateAlertPos; the centre when it is not known or the setting is off) */
                        var _lmAlertPos = plId != null && plId != this.playerID && _lmChatSource !== 'replay' && typeof this._lmTeammateAlertPos === 'function' ? this._lmTeammateAlertPos(plId) : null;
                        var _lmAlertX = _lmAlertPos ? _lmAlertPos.x : undefined, _lmAlertY = _lmAlertPos ? _lmAlertPos.y : undefined;
                        if (defaultmapsettings.teammatePingSound && !(defaultmapsettings.hideChat || defaultmapsettings.disableChat) && plId != null && plId != this.playerID &&
                            !window._lmReplayQuiet && _lmChatSource !== 'replay' && typeof this._lmPlayAudioCue === 'function') {
                            this._lmPlayAudioCue('ping', _lmAlertX, _lmAlertY, { channel: 'commands', family: 'ping', priority: 65, cooldownMs: 400, dedupKey: 'ping:' + String(plId), teamAlert: true });
                        }
                        if (defaultmapsettings.showChatBox) return $('#chat-box').append(_lmCmdRowHtml),
                            /* the row a repeat of this command counts on */
                            (_lmRep && (_lmRep.row = _lmBoxEl ? _lmBoxEl.lastElementChild : null)),
                            /* keep the last 200 lines: the box was never trimmed and grew for the whole session */
                            (function () {
                                var drop = $('#chat-box .message').slice(0, -200);
                                if (typeof application._lmDisposeChatMedia === 'function') application._lmDisposeChatMedia(drop);
                                drop.remove();
                            })(),
                            $('#chat-box').perfectScrollbar('update'),
                            /* stop(): one 500 ms animation was queued per message, so a burst scrolled for seconds */
                            (_lmAtBottom ? $('#chat-box').stop(true).animate({
                                'scrollTop': $('#chat-box').prop('scrollHeight')
                            }, 200) : 0),
                            void (defaultmapsettings.chatSounds && !(defaultmapsettings.hideChat || defaultmapsettings.disableChat) && this.playSound(this.commandSound, _lmAlertX, _lmAlertY, { teamAlert: true }));
                        (defaultmapsettings.hideChat || defaultmapsettings.disableChat) || ((function (to) { if (_lmRep) _lmRep.toast = to && to[0] ? to[0] : null; })(!_lmOgHi && window.toastr && typeof window.toastr.warning === 'function' ? toastr.warning(_lmIdTag + '<span class=\"command-nick\" style = "color:' + mcolor + '">' + _lmNickOut(a) + ': </span><span class=\"command-text\">' + n + '</span>' + r, '', { lmPrivate: 'chat' }) : null),
                            (_lmOgOld && window.toastr && typeof window.toastr.error === 'function' && toastr.error(Premadeletter0)),
                            defaultmapsettings.chatSounds && this.playSound(this.commandSound, _lmAlertX, _lmAlertY, { teamAlert: true }));
                        window._lmTrimChatToasts && window._lmTrimChatToasts();
                    } else {
                        /* Other message types: always treat the remote text as plain text. */
                        $('#messages').append($('<li>').text(msg));
                        /* the last 200 lines, as #chat-box: only clearChatHistory emptied the list */
                        $('#messages li').slice(0, -200).remove();
                    }
                }
            }
        },
        /* Repeated chat lines. The same text again from the same sender (same chat or command type) within
         * 30 s of its previous repeat belongs to that line's group, also with other lines in between: the
         * group's first line (its history entry, chat box row and popup while it is on screen) shows ×N, and
         * the repeat adds no line, popup, sound or bubble; once that line has left the screen, the repeat is a
         * new line again. The counter only changes the text: the popup keeps
         * its animation and time on screen. Replayed lines are never grouped (Replay seeking cuts them by
         * packet). Returns the group (count 1: a new line, which the caller shows and links), or null. */
        _lmChatRepeat(caseof, plId, nick, text, replay) {
            if (replay) return null;
            var now = Date.now(), groups = this._lmChatRepeats || (this._lmChatRepeats = new Map<string, LmChatRepeat>());
            var scope = this._lmChatScope();
            if (this._lmChatRepeatScope !== scope) {
                groups.clear();
                this._lmChatRepeatScope = scope;
            }
            var key = this._lmChatRepeatKey(caseof, plId, nick, text);
            var g = groups.get(key);
            /* a group whose line was shown (row or popup) but is no longer on screen (the popup closed
             * or was trimmed, the box dropped the row): the repeat was counted on nothing and never
             * seen, so it starts a new line instead */
            if (g && (g.row || g.toast) && !(g.row && g.row.isConnected) && !(g.toast && g.toast.isConnected)) g = undefined;
            if (g && now >= g.at && now - g.at <= 30000) {
                g.count++;
                g.at = now;
                groups.delete(key);
                groups.set(key, g);
                if (g.line) g.line.count = g.count;
                var hosts = [g.row, g.toast];
                for (var i = 0; i < hosts.length; i++) {
                    var el = hosts[i];
                    if (!el || !el.isConnected) continue;
                    var mark = el.querySelector('.lm-chat-repeat');
                    if (!mark) {
                        mark = document.createElement('span');
                        mark.className = 'lm-chat-repeat';
                        (mark as HTMLElement).style.cssText = 'margin-left:.35em;opacity:.8;font-weight:bold;';
                        var body = el.querySelector('.message-text, .command-text');
                        if (body) body.insertAdjacentElement('afterend', mark); else el.appendChild(mark);
                    }
                    mark.textContent = '×' + g.count;
                }
                return g;
            }
            groups.delete(key);
            /* Strict O(1) bounded LRU capacity: evict oldest entry instead of O(N) scans under flood */
            while (groups.size >= 200) {
                var oldestKey = groups.keys().next().value;
                if (oldestKey === undefined) break;
                groups.delete(oldestKey);
            }
            g = { count: 1, at: now, line: null, row: null, toast: null };
            groups.set(key, g);
            return g;
        },
        displayUserList(users, activeUser, html, isMute, o) {
            var text = '';
            if (Object.keys(users).length) {
                for (var user in text += '<ol class=\"user-list\">', users) users.hasOwnProperty(user) && (text += '<li><strong>' + this.escapeHTML(users[user]) + '</strong> <button data-user-id=\"' + this.escapeHTML(user) + '\" class=\"btn btn-xs ' + html + '\">' + isMute + '</button></li>');
                text += '</ol>';
            } else text += textLanguage['none'];
            this._lmAskedToast(o, text, activeUser, {
                'closeButton': true,
                'tapToDismiss': false,
                /* player names: held while Streamer Mode is on (notifications.js) */
                'lmPrivate': 'chat'
            });
        },
        displayChatActiveUsers() {
            this.displayUserList(this.chatUsers, textLanguage['activeUsers'], 'btn-red btn-mute-user', textLanguage['mute'], 'info');
        },
        displayChatMutedUsers() {
            this.displayUserList(this.chatMutedUsers, textLanguage['mutedUsers'], 'btn-green btn-unmute-user', textLanguage['unmute'], 'error');
        },
    });
    window._lmCore_app_chat_upload = true;
})();
