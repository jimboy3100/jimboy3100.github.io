// @ts-check
/* app-chat-upload.js — Delta chat, targeting, custom skin upload, and application.init.
 * Extracted from LMexpress/engine/ogario.v4.js application (readDeltaChatMessage..init).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection); /* before world-state.js: the object it fills */
    var application = /** @type {LmApplication} */ ((window.application = window.application || /** @type {LmApplication} */ (({}) as LmApplication)) as LmApplication);
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        readDeltaChatMessage(t) {
            if (defaultmapsettings.disableChat) {
                return;
            }

            if (!t || t.byteLength < 8) {
                return;
            }

            var offset = 1;
            var typeNum = t.getUint8(offset++);
            var msgType = typeNum === 1 ? 1 : typeNum === 2 ? 102 : typeNum;
            var userID = t.getUint16(offset, true);
            offset += 2;
            var playerID = t.getUint16(offset, true);
            offset += 2;
            var targetID = t.getUint16(offset, true);
            offset += 2;

            function readUTF16StringLength() {
                if (offset >= t.byteLength) {
                    return null;
                }

                var len = t.getUint8(offset++);
                var requiredBytes = len * 2;

                if (offset + requiredBytes > t.byteLength) {
                    return null;
                }

                var str = "";
                for (var i = 0; i < len; i++) {
                    str += String.fromCharCode(t.getUint16(offset, true));
                    offset += 2;
                }

                return str;
            }

            var nick = readUTF16StringLength();
            var text = readUTF16StringLength();

            if (nick === null || text === null) {
                console.warn("[Delta] Rejected malformed chat packet");
                return;
            }

            var time = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');

            if (
                this.isChatUserMuted(playerID) ||
                (
                    targetID !== 0 &&
                    targetID !== this.playerID &&
                    playerID !== this.playerID
                )
            ) {
                return;
            }

            var msg = nick + ': ' + text;
            /* Advert filter: the word must start at a word boundary and only the text is
             * checked. It hid ordinary lines ("Tom is tired" holds "m is ti", "bus en paris")
             * and every line from a player whose nick contains "misti". */
            var pattern = /(^|[^a-z])s[^a-z]*e[^a-z]*n[^a-z]*p[^a-z]*a/i;
            var pattern2 = /(^|[^a-z])m[^a-z]*i[^a-z]*s[^a-z]*t[^a-z]*i/i;

            if (pattern.test(text) || pattern2.test(text)) {
                return;
            }

            if (
                legendmod.integrity ||
                !LM.chatableServer ||
                (!legendmod.integrity && $("#clantag").val() !== "")
            ) {
                this.displayChatMessage(time, msgType, playerID, msg, null, null, !!this.lastSentClanTag && this.lastSentClanTag === $("#clantag").val());
            }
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
                    /* your own line (your relay id) is never nick-muted: a muted player may share your nick */
                    var _lmNickMuted = plId !== this.playerID && !!(this._lmMutedNicks && _lmSep > 0 && this._lmMutedNicks.has(msg.slice(0, _lmSep)));
                    if (!_lmNickMuted && !pattern.test(_lmTxt) && !pattern2.test(_lmTxt) && !msg.includes(pattern3)) {

                        if (legendmod.integrity || !LM.chatableServer) {
                            this.displayChatMessage(time, caseof, plId, msg, null, null, !!this.lastSentClanTag && this.lastSentClanTag === $("#clantag").val());
                        }
                        //else if (!legendmod.integrity && application.chatHistory[application.chatHistory.length-1].message != msg.split(': ')[1]){
                        else if (!legendmod.integrity && $("#clantag").val() !== "") {
                            this.displayChatMessage(time, caseof, plId, msg, null, null, !!this.lastSentClanTag && this.lastSentClanTag === $("#clantag").val());
                        }
                    } else {
                        //console.log('Blocked: ' + msg)
                    }
                }
            }
        },
        sendChatMessage(type, message) {
            if (!(Date.now() - this.lastMessageSentTime < 500 || 0 === message.length)) {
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
                        this.displayChatMessage(new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1'), type, this.playerID, fullMsg, null, currentNick, true); /* the sent type: a command (102) is shown as a command; null (no relay id yet) equals this.playerID there: an own line, no id tag */
                    } catch (eT) { }
                    return true;
                }
                /* All other servers: use chat relay websocket (shared with Delta) */
                else if (this.isSocketOpen()) {
                    var fullMessage = currentNick + ': ' + message;
                    var view = this.createView(10 + 2 * fullMessage.length);
                    view.setUint8(0, 100);
                    view.setUint8(1, type);
                    view.setUint32(2, /** @type {number} */ ((this.playerID) as number), true); /* null (no relay id yet) is written as 0 */
                    view.setUint32(6, 0, true);
                    for (var length = 0; length < fullMessage.length; length++) view.setUint16(10 + 2 * length, fullMessage.charCodeAt(length), true);

                    this.sendBuffer(view);
                    this.lastMessageSentTime = Date.now();
                    return true;
                }
            }
            return false; /* not sent: rate limit, empty, or no chat socket */
        },
        prepareCommand(command) {
            /* every %currentSector% of the command, not only the first */
            return command.split('%currentSector%').join(this.currentSector);
        },
        sendCommand(command) {
            var _lmCommandText = chatCommand['comm' + command];
            if (typeof _lmCommandText !== 'string' || !_lmCommandText.length) return false;
            var prepareCommand = this.prepareCommand(_lmCommandText);
            if (!prepareCommand.length || Date.now() - this.lastMessageSentTime < 500) return false;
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
        _lmAskedToast(type, message, title, options) {
            var N = window.LMNotifications;
            if (N && typeof N.showAlways === 'function') return N.showAlways.apply(N, arguments);
            return toastr[type].apply(toastr, Array.prototype.slice.call(arguments, 1));
        },
        muteChatUser(id) {
            if (id && !this.isChatUserMuted(id)) {
                var User = this.getChatUserNick(id);
                this.chatMutedUsers[id] = User;
                this.chatMutedUserIDs.push(id);
                /* relay players get a new id when they reconnect: remember the nick too */
                if (User) (this._lmMutedNicks || (this._lmMutedNicks = new Set())).add(User);
                /* the nick through a function: a nick with $& or $' is no replace pattern */
                var who = '<strong>' + this.escapeHTML(User) + '</strong>';
                this._lmAskedToast('error', textLanguage.userMuted.replace('%user%', function () { return who; }) + ' <button data-user-id=\"' + this.escapeHTML(id) + '\" class=\"btn btn-xs btn-green btn-unmute-user\">' + textLanguage.unmute + '</button>');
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
                    this._lmAskedToast('info', textLanguage.userUnmuted.replace("%user%", function () { return who; }));
                }
            }
        },
        isChatUserMuted(id) {
            /* null: our own id before the relay gave one, never muted */
            if (id != null && this.chatMutedUserIDs.indexOf(id) !== -1) {
                return true;
            }
            return false;
        },
        parseMessage(string) {
            var isImage = /\[img\](https?:\/\/i\.(?:imgur|hizliresim)\.com\/\w{6,8}\.(?:jpg|jpeg|png|gif)\??\d*)\[\/img\]/i;
            if (isImage.test(string)) return defaultmapsettings.showChatImages ? '<img src=\"' + /** @type {RegExpMatchArray} */ ((string.match(isImage)) as RegExpMatchArray)[1].replace('http:', 'https:') + '\" style=\"width:100%;border:none;\">' : '';
            var url = /\[yt\]([\w-]{11})\[\/yt\]/i;
            if (url.test(string)) return defaultmapsettings.showChatVideos ? '<iframe type=\"text/html\" width=\"100%\" height=\"auto\" src=\"https://www.youtube.com/embed/' + /** @type {RegExpMatchArray} */ ((string.match(url)) as RegExpMatchArray)[1] + '?vq=tiny\" loading=\"lazy\" frameborder=\"0\"></iframe>' : '';
            let escapedHtml = this.escapeHTML(string);
            if (defaultmapsettings.chatEmoticons) {
                escapedHtml = this.parseEmoticons(escapedHtml);
            }
            return escapedHtml;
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
        displayChatMessage(time, caseof, plId, msg, unnamed, srvName, teamCommand) {
            /** @type {string | null} */
            var mcolor: string | null = ""
            /* Replay Studio rebuilds: this packet's line is still in the chat box (lmReplayChatCut) */
            if (window._lmReplayQuiet === 2) return;
            /* a line of a replay packet: its session and packet, so seeking back can take it out again */
            var _lmRpS = window._lmRpAt >= 0 ? +window._lmRpSess || 0 : -1, _lmRpI = _lmRpS >= 0 ? +window._lmRpAt : -1;
            var _lmRpA = _lmRpS >= 0 ? ' data-lm-rp=\"' + _lmRpS + '\" data-lm-rpi=\"' + _lmRpI + '\"' : '';

            /* Provenance travels with the actual chat body in both UI modes, including
             * replay lines that are processed after replay playback has ended. */
            var _lmChatSource = _lmRpS >= 0 || window._lmReplayQuiet || (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) ? 'replay' : teamCommand === true ? 'team' : 'public';
            var _lmChatBodyAttr = ' data-lm-chat-source="' + _lmChatSource + '"';

            //mcolor = "blue";
            if (0 !== msg.length) {
                //console.log(msg);
                /* the server wrote this name (it is not parsed from the text, which cannot fake it):
                 * kept whole, also when it holds ": " */
                var _lmSrv = !!srvName && msg.indexOf(srvName + ': ') === 0;
                var a = _lmSrv ? String(srvName) : msg.split(': ', 1).toString();
                var n = this.parseMessage(msg.replace(a + ': ', ''));
                //coloredNicks
                if (defaultmapsettings.coloredNicks) {
                    if (legendmod.cellcolors[a]) {
                        mcolor = legendmod.cellcolors[a]
                    } else {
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
                    if ((101 === caseof || 102 === caseof) && window.LMEvents._has('chat')) {
                        window.LMEvents.emit('chat', { nick: String(rawNick).slice(0, 60), text: String(rawText).slice(0, 500), type: 102 === caseof ? 'command' : 'chat', own: plId == this.playerID });
                    }
                    var r = '';
                    /* optional dim #id before the nick: relay player ids only (not 0 / server lines, whose ids are made up per nick from 0x40000001) */
                    var _lmIdTag = defaultmapsettings.chatShowId && plId != null && +plId > 0 && +plId < 0x40000000 ? '<span class="lm-chat-id" style="opacity:.5;font-size:85%;font-weight:normal;">#' + (+plId) + '</span> ' : '';
                    if (0 != plId && plId != null && plId != this.playerID && (this.addChatUser(plId, a), r = '<a href=\"#\" data-user-id=\"' + this.escapeHTML(plId) + '\" class=\"mute-user ogicon-user-minus\"></a> '), a = this.escapeHTML(a), 101 === caseof) {

                        /* pushed first: the chat-box path returns early, so bubbles never appeared */
                        this.chatHistory.push({
                            'nick': rawNick,
                            'message': n.indexOf('<') !== -1 ? n : rawText,
                            'nickHtml': a,
                            'messageHtml': n,
                            'time': Date.now(),
                            /* no bubble: the sender's cells are not known */
                            'noBubble': _lmUnn,
                            'rp': _lmRpS,
                            'rpi': _lmRpI
                        });
                        this.chatHistory.length > window.chatLimit && this.chatHistory.shift();
                        /* highlight a line that mentions my nick (only a fixed class is added; the
                         * text stays escaped as before) */
                        var _lmOwnNick = String($('#nick').val() || '').trim().toLowerCase();
                        var _lmMention = _lmOwnNick.length >= 3 && plId != this.playerID && String(rawText).toLowerCase().indexOf(_lmOwnNick) !== -1;
                        /* optional desktop notification while the tab is in the background */
                        if (_lmMention && defaultmapsettings.mentionNotify && document.hidden && typeof Notification !== 'undefined' && !window._lmReplayQuiet &&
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
                        if (defaultmapsettings.showChatBox) return $('#chat-box').append('<div class=\"message' + (_lmMention ? ' lm-mention' : '') + '\"' + _lmRpA + '><span class=\"message-time\">[' + this.escapeHTML(time) + '] </span>' + r + _lmIdTag + '<span class=\"message-nick\" style = "color:' + mcolor + '">' + _lmNickOut(a) + ': </span><span class=\"message-text\"' + _lmChatBodyAttr + '>' + n + '</span></div>'),
                            /* keep the last 200 lines: the box was never trimmed and grew for the whole session */
                            $('#chat-box .message').slice(0, -200).remove(),
                            $('#chat-box').perfectScrollbar('update'),
                            /* stop(): one 500 ms animation was queued per message, so a burst scrolled for seconds */
                            (_lmAtBottom ? $('#chat-box').stop(true).animate({
                                'scrollTop': $('#chat-box').prop('scrollHeight')
                            }, 200) : 0),
                            void (defaultmapsettings.chatSounds && !defaultmapsettings.hideChat && plId != this.playerID && this.playSound(this.messageSound)); /* own messages: no sound */ /* hidden chat box: silent, like the popups */
                        /* the chat popups (the default chat) mark a mention too: only the chat box did */
                        defaultmapsettings.hideChat || ((function (to) { if (_lmMention && to && to.addClass) to.addClass('lm-mention'); })(toastr.success(_lmIdTag + '<span class=\"message-nick\" style = "color:' + mcolor + '">' + _lmNickOut(a) + ': </span><span class=\"message-text\"' + _lmChatBodyAttr + '>' + n + '</span>' + r)),
                            defaultmapsettings.chatSounds && plId != this.playerID && this.playSound(this.messageSound));
                        // this.chatHistory.length > 15 && this.chatHistory.shift();
                        window._lmTrimChatToasts && window._lmTrimChatToasts();
                    } else if (102 === caseof) {
                        this.commandHistory.push({
                            'nick': rawNick,
                            'message': n.indexOf('<') !== -1 ? n : rawText,
                            'nickHtml': a,
                            'messageHtml': n,
                            'time': Date.now(),
                            'rp': _lmRpS,
                            'rpi': _lmRpI
                        });
                        this.commandHistory.length > 15 && this.commandHistory.shift();
                        /* scroll only if the reader is already at the bottom (it pulled readers back down) */
                        var _lmBoxEl = document.getElementById('chat-box');
                        var _lmAtBottom = !_lmBoxEl || (_lmBoxEl.scrollHeight - _lmBoxEl.scrollTop - _lmBoxEl.clientHeight < 40);
                        if (defaultmapsettings.showChatBox) return $('#chat-box').append('<div class=\"message command\"' + _lmRpA + '><span class=\"command-time\">[' + this.escapeHTML(time) + '] </span>' + r + _lmIdTag + '<span class=\"command-nick\" style = "color:' + mcolor + '">' + _lmNickOut(a) + ': </span><span class=\"command-text\">' + n + '</span></div>'),
                            /* keep the last 200 lines: the box was never trimmed and grew for the whole session */
                            $('#chat-box .message').slice(0, -200).remove(),
                            $('#chat-box').perfectScrollbar('update'),
                            /* stop(): one 500 ms animation was queued per message, so a burst scrolled for seconds */
                            (_lmAtBottom ? $('#chat-box').stop(true).animate({
                                'scrollTop': $('#chat-box').prop('scrollHeight')
                            }, 200) : 0),
                            void (defaultmapsettings.chatSounds && !defaultmapsettings.hideChat && plId != this.playerID && this.playSound(this.commandSound));
                        defaultmapsettings.hideChat || (toastr.warning(_lmIdTag + '<span class=\"command-nick\" style = "color:' + mcolor + '">' + _lmNickOut(a) + ': </span><span class=\"command-text\">' + n + '</span>' + r),
                            defaultmapsettings.chatSounds && plId != this.playerID && this.playSound(this.commandSound));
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
        displayUserList(users, activeUser, html, isMute, o) {
            var text = '';
            if (Object.keys(users).length) {
                for (var user in text += '<ol class=\"user-list\">', users) users.hasOwnProperty(user) && (text += '<li><strong>' + this.escapeHTML(users[user]) + '</strong> <button data-user-id=\"' + this.escapeHTML(user) + '\" class=\"btn btn-xs ' + html + '\">' + isMute + '</button></li>');
                text += '</ol>';
            } else text += textLanguage.none;
            this._lmAskedToast(o, text, activeUser, {
                'closeButton': true,
                'tapToDismiss': false
            });
        },
        displayChatActiveUsers() {
            this.displayUserList(this.chatUsers, textLanguage.activeUsers, 'btn-red btn-mute-user', textLanguage.mute, 'info');
        },
        displayChatMutedUsers() {
            this.displayUserList(this.chatMutedUsers, textLanguage.mutedUsers, 'btn-green btn-unmute-user', textLanguage.unmute, 'error');
        },
        /* ─── §4.19 Sound System ─── */
        preloadChatSounds() {
            try { this.setMessageSound(); } catch (e) { console.warn('[LM AUDIO] Chat sound preparation failed:', e); }
            try { this.setCommandSound(); } catch (e) { console.warn('[LM AUDIO] Command sound preparation failed:', e); }
            try { this.setvirusSound(); } catch (e) { console.warn('[LM AUDIO] Virus sound preparation failed:', e); }
            try { this._lmLoadOptSounds(); } catch (e) { console.warn('[LM AUDIO] Optional sound preparation failed:', e); }
        },
        /* optional sounds (16 pieces, merge ready): loaded only when their option is on */
        _lmOptSoundUrls: {
            x16: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_02.mp3',
            non16: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification-close.mp3',
            mergeReady: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_01.mp3'
        },
        _lmOptSound(k) {
            var c = this._lmOptSoundCache || (this._lmOptSoundCache = {});
            if (!c[k] && this._lmOptSoundUrls[k]) c[k] = this.setSound(this._lmOptSoundUrls[k]);
            return c[k] || null;
        },
        _lmLoadOptSounds() {
            if (defaultmapsettings.x16Sound) this._lmOptSound('x16');
            if (defaultmapsettings.non16Sound) this._lmOptSound('non16');
            if (defaultmapsettings.hudMergeSound) this._lmOptSound('mergeReady');
        },
        setChatSoundsBtn() {
            if (defaultmapsettings.chatSounds) {
                $('.chat-sound-notifications').removeClass('ogicon-volume-mute2').addClass('ogicon-volume-high');
            } else {
                $('.chat-sound-notifications').removeClass('ogicon-volume-high').addClass('ogicon-volume-mute2');
            }
        },
        setMessageSound() {
            this.messageSound = this.setSound(defaultmapsettings.messageSound);
        },
        setCommandSound() {
            this.commandSound = this.setSound(defaultmapsettings.commandSound);
        },
        setvirusSound() {
            this.virusSoundurl = this.setSound(defaultmapsettings.virusSoundurl);
        },
        setSound(audioUrl) {
            if (!audioUrl || typeof audioUrl !== 'string') {
                return null;
            }
            var audioObj = new Audio();
            audioObj.crossOrigin = 'anonymous';

            if (audioUrl.startsWith('data:') || audioUrl.startsWith('blob:')) {
                audioObj.src = audioUrl;
                return audioObj;
            }

            if (window.LMSkinStorage) {
                window.LMSkinStorage.getAudio(audioUrl, /** @param {string | null | undefined} cachedData the stored data: URL (none: not stored) */ function (cachedData: string | null | undefined) {
                    /* an error page cached by an earlier version (data:text/html) is not a sound */
                    if (cachedData && !/^data:text\//i.test(String(cachedData))) {
                        audioObj.src = cachedData;
                    } else {
                        try {
                            fetch(audioUrl)
                                .then(function (res) {
                                    /* 404/5xx pages (and every half-typed URL in the settings box)
                                     * must not be cached as the sound forever */
                                    if (!res.ok) throw new Error('HTTP ' + res.status);
                                    return res.blob();
                                })
                                .then(function (blob) {
                                    if (blob.type && /^text\//i.test(blob.type)) {
                                        audioObj.src = audioUrl;
                                        return;
                                    }
                                    var reader = new FileReader();
                                    reader.onloadend = function () {
                                        if (reader.result) {
                                            audioObj.src = /** @type {string} */ ((reader.result) as string); /* readAsDataURL: a data: URL */
                                            if (window.LMSkinStorage) {
                                                window.LMSkinStorage.putAudio(audioUrl, reader.result);
                                            }
                                        }
                                    };
                                    reader.readAsDataURL(blob);
                                })
                                .catch(function () {
                                    audioObj.src = audioUrl;
                                });
                        } catch (e) {
                            audioObj.src = audioUrl;
                        }
                    }
                });
            } else {
                audioObj.src = audioUrl;
            }
            return audioObj;
        },
        /*            playSound(audio) {
                        //audio && audio.play && (audio.pause(), audio.currentTime = 0, audio.play());
                        //audio && audio.play && audio.play!==null && (audio.pause(), audio.currentTime = 0, audio.play());
                        audio.pause();
                        audio.currentTime = 0;
                        var nopromise = {
                            catch: new Function()
                        };
                        (audio.play() || nopromise).catch(function() {});
                    },
        */
        playSound(audio) {
            /* none from the packets Replay Studio handles again to rebuild (see lmReplayChatCut) */
            if (audio && audio.play && !window._lmReplayQuiet) {
                audio.pause();
                audio.currentTime = 0;
                /* sound mixer (ogario/modules/notifications.js): channel x master volume, all 1 by
                 * default; a chat sound that plays may also lower the video skins (option audioDucking,
                 * off by default). Without the module: the channel's volume x master (lmSoundVolume). */
                var _lmMix = window.LMNotifications, _lmCh = this._lmSoundChannel(audio);
                try {
                    var _lmVol = _lmMix && _lmMix.soundVolume ? _lmMix.soundVolume(_lmCh) : lmSoundVolume(this._lmSoundVolKeys[_lmCh] || '');
                    if (audio.volume !== _lmVol) audio.volume = _lmVol;
                } catch (eVol) { }
                //audio.play();
                var nopromise = {
                    catch: new Function()
                };
                var _lmPr = audio.play();
                (_lmPr || nopromise).catch(function () { });
                /* ducking of the video skins: only once the sound really plays and can be heard */
                if (_lmMix && _lmMix.duckPlayback) {
                    try { _lmMix.duckPlayback(audio, _lmCh, _lmPr); } catch (eDk) { }
                }
            }
        },
        /* the volume setting of each mixer channel (Settings > Sounds) */
        _lmSoundVolKeys: { chat: 'volChat', commands: 'volCommands', gameplay: 'volGameplay', notifications: 'volNotifications' },
        /* mixer channel of one of the mod's sounds; any other sound (scripts) counts as a notification */
        _lmSoundChannel(audio) {
            if (audio === this.messageSound) return 'chat';
            if (audio === this.commandSound) return 'commands';
            if (audio === this.virusSoundurl) return 'gameplay';
            var c = this._lmOptSoundCache;
            if (c) for (var k in c) if (c.hasOwnProperty(k) && c[k] === audio) return 'gameplay';
            return 'notifications';
        },
        /* ─── §4.20 Targeting & Spectator ─── */
        setFBIDs() {
            this.FacebookIDs = defaultmapsettings.FacebookIDs;
            return this.FacebookIDs;
        },
        setDebug() {
            if (/** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug) {
                /** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug = false
            } else {
                /** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug = true
            }
        },
        /* top bar buttons set-fullSpectator / set-ingameSpectator, as the hotkeys */
        setFullSpectator() {
            return this.setShowFullSpectator();
        },
        setIngameSpectator() {
            var wasFull = window.lmSpecMode === 'full';
            LM._lmSpecSetMode(window.lmSpecMode === 'ingame' ? 'off' : 'ingame');
            if (wasFull && typeof lmWorldDom === 'function') lmWorldDom('specStatus');
        },
        setTargeting() {
            if (this.targetID) {
                this.targeting = !this.targeting;
                ogario.targeting = this.targeting;
                this.setTargetingInfo();
            }
        },
        setTargetingInfo() {
            if (this.targeting) {
                $('#set-targeting').addClass('active');
                $('#target-status').show();
                if (this.targetStatus != 2) {
                    $('#target-summary').show();
                }
            } else {
                $('#set-targeting').removeClass('active');
                $('#target-summary, #target-status').hide();
            }
        },
        cancelTargeting() {
            this.setTargetStatus(0);
        },
        setPrivateMiniMap() {
            if (!this.targetID) {
                return;
            }
            this.privateMiniMap = !this.privateMiniMap;
            if (this.privateMiniMap) {
                $('#set-private-minimap').addClass('active');
            } else {
                $('#set-private-minimap').removeClass('active');
            }
        },
        setTarget(id) {
            const userId = this.checkPlayerID(id);
            if (userId !== null && this.teamPlayers[userId]) {
                const teamPlayer = this.teamPlayers[userId];
                var prevTargetId = this.targetID;
                this.targetID = /** @type {number} */ ((teamPlayer.id) as number); /* the relay's teammate ids are numbers (app-ppv7.js) */
                if (this.targetID !== prevTargetId) {
                    this._targetRequestedSkin = '';
                    this.targetLbgpi = (teamPlayer.lbgpi !== undefined && teamPlayer.lbgpi !== null) ? teamPlayer.lbgpi : undefined;
                }
                this.updateTarget(teamPlayer.nick, teamPlayer.skinURL, teamPlayer.x, teamPlayer.y, teamPlayer.mass, teamPlayer.color, teamPlayer.lbgpi);
                if (!teamPlayer.alive) {
                    this.setTargetStatus(2);
                    return;
                }
                this.setTargetStatus(1);
            } else {
                this.setTargetStatus(0);
            }
        },
        setTargetStatus(type) {
            switch (type) {
                case 0:
                    this.targetStatus = 0;
                    this.targetID = 0;
                    this.targetNick = '';
                    this.targetSkinURL = '';
                    this._targetRequestedSkin = '';
                    this.targetLbgpi = undefined;
                    this.targeting = false;
                    ogario.targeting = false;
                    this.privateMiniMap = false;
                    $('#target-skin, #target-nick, #target-summary').hide();
                    $("#target-hud").hide();
                    $('#target-status').show().text(textLanguage.targetNotSet);
                    $('#target-panel-hud a').removeClass('active'); //$('#target-status').show().text('[' + textLanguage.targetNotSet + ']'), $('#target-panel-hud a').removeClass('active');
                    break;
                case 1:
                    this.targetStatus = 1;
                    if (!this.targeting) {
                        this.targeting = true;
                        ogario.targeting = true;
                        /* the target HUD only with Show targeting on (Settings): a later target change showed it again */
                        if (defaultmapsettings.showTargeting) $("#target-hud").show();
                        this.setTargetingInfo();
                    }
                    $('#target-skin, #target-nick, #target-status, #target-summary').show();
                    break;
                case 2:
                    //this.targetStatus = 2, $('#target-summary').hide(), $("#target-hud").show(), $('#target-status').show().text('[' + textLanguage.targetDead + ']'), i.resetTargetPosition();
                    this.targetStatus = 2;
                    $('#target-summary').hide();
                    if (defaultmapsettings.showTargeting) $("#target-hud").show();
                    $('#target-status').show().text('[' + Languageletter369 + ']');
                    ogario.resetTargetPosition();
            }
        },
        changeTarget() {
            var targetId = this.checkPlayerID(this.targetID);
            var list = this.teamPlayers || [];
            var firstAlive = null;
            var nextAlive = null;
            for (var i = 0; i < list.length; i++) {
                var tp = list[i];
                if (!tp || !tp.alive) continue;
                if (firstAlive === null) firstAlive = i;
                if (targetId !== null && i > targetId) {
                    nextAlive = i;
                    break;
                }
            }
            var chosen = nextAlive !== null ? nextAlive : firstAlive;
            if (chosen !== null && list[chosen]) {
                this.setTarget(list[chosen].id);
            } else {
                this.setTargetStatus(0);
            }
        },

        /*
         * Update the selected teammate target HUD and target coordinates.
         *
         * This method was still called by setTarget() and
         * updateTeamPlayerPosition(), but its implementation had been removed.
         */
        updateTarget(
            nick,
            skinUrl,
            x,
            y,
            mass,
            color,
            lbgpi
        ) {
            var safeX =
                Number(x);

            var safeY =
                Number(y);

            var safeMass =
                Number(mass);

            if (
                !Number.isFinite(
                    safeX
                )
            ) {
                safeX =
                    0;
            }

            if (
                !Number.isFinite(
                    safeY
                )
            ) {
                safeY =
                    0;
            }

            if (
                !Number.isFinite(
                    safeMass
                ) ||
                safeMass < 0
            ) {
                safeMass =
                    0;
            }

            /*
             * Keep the targeting vector used by the game renderer and HUD.
             */
            if (
                ogario &&
                typeof ogario
                    .setTargetPosition ===
                    'function'
            ) {
                ogario.setTargetPosition(
                    safeX,
                    safeY
                );
            }

            var safeNick =
                nick == null
                    ? ''
                    : String(nick);

            if (
                this.targetNick !==
                safeNick
            ) {
                this.targetNick =
                    safeNick;

                $('#target-nick')
                    .html(
                        this.escapeHTML(
                            safeNick
                        )
                    );
            }

            var safeColor =
                color ||
                '#000000';

            $('#target-skin')
                .css(
                    'background-color',
                    safeColor
                );

            /*
             * Resolve whichever skin-cache representation is currently ready.
             */
            var cachedSkin = null;
            /* the key loadSkin keeps it under (ogario/skinresolver.js: another spelling or a
             * copy of the same file is cached under its canonical URL) */
            var skinKeyUrl = skinUrl && this._lmSkinCacheKey ? this._lmSkinCacheKey(skinUrl) : skinUrl;
            if (skinUrl && this.customSkinsCache && !(this.customSkinsCache[skinKeyUrl + '_cached2'] || this.customSkinsCache[skinKeyUrl + '_cached'] || this.customSkinsCache[/** @type {string} */ ((skinKeyUrl) as string)])) {
                try {
                    var _resKey = window.LMSkinResolver && typeof window.LMSkinResolver.key === 'function' ? window.LMSkinResolver.key(skinUrl) : '';
                    if (_resKey) skinKeyUrl = _resKey;
                } catch (eR) { }
            }

            if (skinUrl) {
                cachedSkin =
                    this.customSkinsCache[skinKeyUrl + '_cached2'] ||
                    this.customSkinsCache[skinKeyUrl + '_cached'] ||
                    this.customSkinsCache[/** @type {string} */ ((skinKeyUrl) as string)] ||
                    null;
            }
            var blankSkinUrl = 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png';
            var reqKey = /** @type {string} */ ((skinKeyUrl || skinUrl || '') as string);

            if (skinUrl && cachedSkin && !cachedSkin._failed) {
                var readySrc = /** @type {string} */ ((skinKeyUrl) as string);
                if ($('#target-skin img').attr('src') !== readySrc) {
                    $('#target-skin img').attr('src', readySrc);
                }
                if (typeof this._lmTouchSkin === 'function') this._lmTouchSkin(readySrc);
                this.targetSkinURL = skinUrl;
                this._targetRequestedSkin = '';
            } else if (skinUrl) {
                /* Track requested URL separately from targetSkinURL so position updates don't spam
                 * loadSkin or blank src mutations while loading/on cooldown; allow retry after backoff. */
                var pendingSet = this._pendingSkinLoads;
                var failedMap = this._failedSkinURLs;
                var isPending = !!(pendingSet && (pendingSet.has(reqKey) || pendingSet.has(skinUrl)));
                var failTime = failedMap ? (failedMap[reqKey] || failedMap[skinUrl]) : 0;
                var failRetries = (this._failedSkinRetries && (this._failedSkinRetries[reqKey] || this._failedSkinRetries[skinUrl])) || 0;
                var retryReady = !!(failTime && (Date.now() - failTime) >= Math.min(30000 * Math.pow(2, failRetries), 600000));
                if (!isPending && (this._targetRequestedSkin !== reqKey || retryReady) && (!failTime || retryReady)) {
                    this._targetRequestedSkin = reqKey;
                    if (typeof this.loadSkin === 'function') {
                        this.loadSkin(this.customSkinsCache, skinUrl);
                    }
                }
                if ($('#target-skin img').attr('src') !== blankSkinUrl) {
                    $('#target-skin img').attr('src', blankSkinUrl);
                }
                this.targetSkinURL = '';
            } else {
                if ($('#target-skin img').attr('src') !== blankSkinUrl) {
                    $('#target-skin img').attr('src', blankSkinUrl);
                }
                this.targetSkinURL = '';
                this._targetRequestedSkin = '';
            }

            $('#target-status')
                .text(
                    '[' +
                    this.shortMassFormat(
                        safeMass
                    ) +
                    ']'
                );

            var mapSector =
                this.calculateMapSector(
                    safeX,
                    safeY
                );

            var targetDistance =
                ogario &&
                Number.isFinite(
                    Number(
                        ogario
                            .targetDistance
                    )
                )
                    ? Number(
                        ogario
                            .targetDistance
                    )
                    : 0;

            var summaryHtml =
                textLanguage
                    .targetDistance +
                ': <span class="hud-main-color">' +
                targetDistance +
                ' [' +
                mapSector +
                ']</span>';

            if (
                ogario &&
                ogario.play
            ) {
                var playerMass =
                    Number(
                        ogario
                            .playerMass
                    );

                if (
                    !Number.isFinite(
                        playerMass
                    )
                ) {
                    playerMass =
                        0;
                }

                summaryHtml +=
                    ' | ' +
                    textLanguage
                        .targetMass +
                    ': <span class="hud-main-color">' +
                    this.shortMassFormat(
                        safeMass +
                        playerMass
                    ) +
                    '</span>';
            }

            /*
             * Preserve the optional source/quadrant information for callers
             * that supply lbgpi, without making it required.
             */
            if (
                lbgpi !==
                    undefined &&
                lbgpi !==
                    null
            ) {
                this.targetLbgpi =
                    lbgpi;
            }

            $('#target-summary')
                .html(
                    summaryHtml
                );

            if (
                this.targetStatus !==
                1
            ) {
                this.setTargetStatus(
                    1
                );
            }
        },

        // --- 1. STRICT PROTOCOL HANDLER (VER 4.4 - FINAL) ---
        writeVarint(value) {
            var v = (typeof value === 'number' && isFinite(value) && value >= 0) ? (value >>> 0) : 0;
            return encodeProtoVarint(v);
        },
        generateStrictFooter(name, colorHex) {
            var hex = typeof colorHex === 'string' ? colorHex.trim().replace(/^#/, '') : '';
            var colorInt = /^[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex, 16) : 14703104;
            const timestamp = 1766099274; // Matches your sniffer
            var rawName = typeof name === 'string' ? name.replace(/[^\x20-\x7E]/g, "").substring(0, 15) : "";
            if (rawName.trim() === "") rawName = "test";
            const safeName = _lmEscapeSkinXml(rawName);

            // BUILDING XML EXACTLY AS SNIFFED (DO NOT ADD EXTRA SPACES)
            const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
                '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
                '<plist version="1.0">\n' +
                '<dict>\n' +
                '\t<key>name</key>\n' +
                '\t<string>' + safeName + '</string>\n' +
                '\t<key>color</key>\n' +
                '\t<integer>' + colorInt + '</integer>\n' +
                '\t<key>indexedSubscriptions</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '\t<array/>\n' +
                '\t<key>creationDate</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '\t<integer>' + timestamp + '</integer>\n' +
                '</dict>\n' +
                '</plist>';

            let xmlBytes = typeof TextEncoder !== 'undefined'
                ? Array.from(new TextEncoder().encode(xml))
                : [];
            if (!xmlBytes.length && xml.length) {
                for (let i = 0; i < xml.length; i++) xmlBytes.push(xml.charCodeAt(i) & 0xFF);
            }

            const xmlLenVarint = this.writeVarint(xmlBytes.length);

            // Result is [Tag 18][Length][XML Data]
            let footerField = [18];
            footerField.push(...xmlLenVarint);
            footerField.push(...xmlBytes);
            return footerField; // This is a standard Array
        },
        /* ─── §4.20b Soft Purchase (DNA buy) ─── */
        softPurchase(purchaseId) {
            console.log("[LM] Soft Purchase — id: " + purchaseId);
            if (typeof window.lmAccountReady !== 'function' || !window.lmAccountReady()) {
                if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.login'));
                return false;
            }
            if (!purchaseId) {
                if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.noId'));
                return false;
            }
            if (window.mesega) {
                try {
                    var buffer = window.mesega.encode({
                        contentType: 1,
                        uncompressedData: {
                            type: 70,
                            softPurchaseRequestField: {
                                purchaseId: purchaseId
                            }
                        }
                    }).finish();

                    if (
                        window.core &&
                        typeof window.core.proxyMobileData === 'function' &&
                        window.core.proxyMobileData(buffer) === true
                    ) {
                        try {
                            console.log("%c[LM] SUCCESS: Sent soft purchase request (" + buffer.length + " bytes) for " + purchaseId, "color: #00FF00;");
                            if (window.toastr) {
                                window.toastr.info(_lmG1tag('game1.tag.server', 'game1.buy.sent', [_lmG1e(String(purchaseId).replace('com.miniclip.agar.io.', ''))]));
                            }
                        } catch (_) {}
                        return true;
                    } else {
                        if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.notConnected'));
                        return false;
                    }
                } catch (e) {
                    console.error("[LM] Protobuf encode error (soft purchase):", e);
                    try {
                        if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.encodeFailed', [_lmG1e(/** @type {Error} */ ((e) as Error).message)])); /* a thrown value, read like an Error */
                    } catch (_) {}
                    return false;
                }
            } else {
                if (window.toastr) window.toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.protocolRefresh'));
                return false;
            }
        },
        /* ─── §4.20c Protocol Automation Helpers ─── */
        claimGifts(giftIds) {
            if (!giftIds || !giftIds.length) return false;
            return this.sendProto(100, { claimGiftsRequestField: { giftIds: giftIds } });
        },
        brewPotion(slot) {
            return this.sendProto(122, { brewPotionForSlotRequestField: { slot: parseInt(/** @type {string} */ ((slot) as string), 10) } }); /* a number works too: parseInt reads its text */
        },
        openPotion(slot, isUserAction) {
            /* Read by the 125 not_ready handler. */
            window._lmLastPotionOpen = { slot: parseInt(/** @type {string} */ ((slot) as string), 10), at: Date.now() }; /* a number works too: parseInt reads its text */
            if (isUserAction === false) {
                window._userInitiatedPotionOpen = false;
            } else {
                window._userInitiatedPotionOpen = true;
            }
            return this.sendProto(124, { openPotionForSlotRequestField: { slot: parseInt(/** @type {string} */ ((slot) as string), 10) } });
        },
        activateTimedEvent(eventId) {
            console.log("[LM] Activate Timed Event: " + eventId);
            return this.sendProto(110, { activateTimedEventRequestField: { eventId: eventId } });
        },
        activateQuest(productId) {
            console.log("[LM] Activate Quest: " + productId);
            if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
            /* silent: it runs on its own from the wallet, also on every server change */
            return this.sendProto(114, { activateQuestRequestField: { productId: productId } });
        },
        activateBoost(productId) {
            console.log("[LM] Activate Boost: " + productId);
            if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
            toastr.info('<b>[' + _lmG1e(lmT('game1.tag.server')) + ']:</b> ' + _lmTH('activatingBoost', 'Activating boost...'));
            return this.sendProto(112, { activateBoostRequestField: { productId: productId } });
        },
        requestAdRewardToken() {
            console.log("[LM] Requesting Ad Reward Token...");
            return this.sendProto(185, { genericVideoAdRewardTokenRequestField: {} });
        },
        inspectUserStats(userId) {
            if (!userId) return false;
            console.log("[LM] Inspect User Stats for: " + userId);
            return this.sendProto(82, { userStatsRequestField: { userId: userId } });
        },
        sendGifts(giftIds) {
            if (!giftIds || !giftIds.length) return false;
            console.log("[LM] Send Gifts: " + giftIds);
            return this.sendProto(102, { sendGiftsField: { giftIds: giftIds } });
        },
        consumeGiftRequests(requestIds) {
            if (!requestIds || !requestIds.length) return false;
            console.log("[LM] Consume Gift Requests: " + requestIds);
            return this.sendProto(103, { consumeRequestsField: { requestIds: requestIds } });
        },
        requestGifts(giftIds) {
            if (!giftIds || !giftIds.length) return false;
            console.log("[LM] Request Gifts: " + giftIds);
            return this.sendProto(104, { requestGiftsField: { giftIds: giftIds } });
        },
        openPotionForProduct(productId) {
            if (!productId) return false;
            console.log("[LM] Open Potion for Product: " + productId);
            return this.sendProto(120, { openPotionForProductRequestField: { productId: productId } });
        },
        activateRewardLink(token) {
            if (!token) return false;
            console.log("[LM] Activate Reward Link: " + token);
            toastr.info(_lmG1tag('game1.tag.server', 'game1.buy.rewardLink'));
            return this.sendProto(183, { activateRewardLinkRequestField: { token: token } });
        },
        activateUserRewards(rewardsFor) {
            /* Official activate_user_rewards_request has one field, rewards_for
             * (1 = progressive_video); there are no reward ids. */
            var forValue = Number(rewardsFor) || 1;
            console.log("[LM] Activate User Rewards for:", forValue);
            return this.sendProto(117, { activateUserRewardsRequestField: { __for: forValue } });
        },
        requestLeaguesInfo(type) {
            var reqType = type || 1;
            window._leaguesRequestType = reqType; // Track: 1=current, 2=last week
            console.log("[LM] Request Leagues Info — type: " + reqType);
            var leaguesSent = this.sendProto(130, { userLeaguesInfoRequestField: { leagueRequestType: reqType } });
            /* Like the official LeaguesModel, the next 131 (or 22) answers the oldest
             * pending request; remember which week each one asked for. */
            if (leaguesSent) window._lmTakePendingLeagueRequest(0, reqType);
            return leaguesSent;
        },
        updateLeaguesPass(data) {
            console.log("[LM] Update Leagues Pass:", data);
            return this.sendProto(132, { userLeaguesPassUpdateField: data || {} });
        },
        sendFacebookInvite(friendIds) {
            if (!friendIds || !friendIds.length) return false;
            console.log("[LM] Send Facebook Invite to:", friendIds);
            /* official field: repeated string facebookIds = 1 (undeclared fields were dropped by encode) */
            return this.sendProto(146, { userPartyFacebookInviteField: { facebookIds: friendIds } });
        },
        requestFriendListUpdate() {
            /* 147 is server push only: the official client never sends it (it registers no
             * friend or party handler at all). Replay the last pushed list instead. */
            var cached = window._friendListData;
            if (cached) {
                try { document.dispatchEvent(new CustomEvent('friendListUpdate', { detail: cached })); } catch (e) { }
                return true;
            }
            console.log("[LM] No friend list pushed by the server yet (147)");
            return false;
        },
        sendAutomationUpdate(eventFinished) {
            console.log("[LM] Send Automation Update — eventFinished: " + eventFinished);
            return this.sendProto(160, { automationRequestUpdateField: { eventFinished: eventFinished || "" } });
        },
        sendActionCountersUpdate(counters) {
            console.log("[LM] Send Action Counters Update:", counters);
            return this.sendProto(170, { actionCountersUpdateField: counters || {} });
        },
        sendAbTestGroupsUpdate(groups) {
            console.log("[LM] Send A/B Test Groups Update:", groups);
            return this.sendProto(171, { userAbTestGroupsUpdateField: groups || {} });
        },
        /* ─── §4.20k Parse Plist XML Metadata ─── */
        parseSkinMeta(metaXmlString) {
            if (!metaXmlString) return null;
            try {
                /** @type {LmSkinMeta} */
                var metaObj: LmSkinMeta = {};
                var nameMatch = metaXmlString.match(/<key>name<\/key>\s*<string>(.*?)<\/string>/i);
                if (nameMatch) metaObj.name = nameMatch[1];

                var colorMatch = metaXmlString.match(/<key>color<\/key>\s*<integer>(\d+)<\/integer>/i);
                if (colorMatch) {
                    var colorInt = parseInt(colorMatch[1], 10);
                    metaObj.color = colorInt;
                    metaObj.colorHex = '#' + ('000000' + colorInt.toString(16)).slice(-6).toUpperCase();
                }

                var dateMatch = metaXmlString.match(/<key>creationDate<\/key>\s*<integer>(\d+)<\/integer>/i);
                if (dateMatch) {
                    var dateSec = parseInt(dateMatch[1], 10);
                    metaObj.creationDate = new Date(dateSec * 1000).toLocaleString();
                }

                return metaObj;
            } catch (e) {
                console.warn("[LM] Error parsing skin metadata plist:", e);
                return null;
            }
        },
        sendProto(type, payload) {
            /* Private rooms keep no economy: timed events (hourly bonus, daily quest, potion
             * skip-brew), boosts, quests and user rewards are not sent there (the room ignores them). */
            if ((type === 110 || type === 112 || type === 114 || type === 117) && window._lmInPrivateRoom && window._lmInPrivateRoom()) {
                console.log("[LM] Account request " + type + " not sent: private room (nothing is saved).");
                return false;
            }
            /* Account request on an official connection before the login was
             * confirmed: the server can drop the session (packet not authorized). */
            if (!window.lmAccountReady()) {
                console.warn("[LM] Account request " + type + " skipped: login not confirmed on this connection yet.");
                return false;
            }
            if (!window.mesega) {
                toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.protocol'));
                return false;
            }
            if (!window.core || !window.core.proxyMobileData) {
                toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.notConnected'));
                return false;
            }
            try {
                var buffer = window.mesega.encode({
                    contentType: 1,
                    uncompressedData: Object.assign({ type: type }, payload)
                }).finish();
                window.core.proxyMobileData(buffer);

                return true;
            } catch (e) {
                console.error("[LM] Protobuf encode error (type " + type + "):", e);
                toastr.error(_lmG1tag('game1.tag.error', 'game1.buy.encodeError', [_lmG1e(/** @type {Error} */ ((e) as Error).message)])); /* a thrown value, read like an Error */
                return false;
            }
        },
        /* ─── §4.21 Skin Upload (Autonomous — always uses mesega protobuf) ─── */
        uploadCustomSkin(imageUint8Array, skinName, skinColorHex) {
            console.log(
                "[LM] Upload Started. Name: " +
                skinName +
                " Image Size: " +
                (imageUint8Array ? imageUint8Array.length : 0) +
                " bytes"
            );

            /* ── Pre-flight: basic argument validation ── */
            if (
                !imageUint8Array ||
                !(imageUint8Array instanceof Uint8Array) ||
                !imageUint8Array.length
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.noData')
                );
                return false;
            }

            /*
             * The Agar.io game server drops the WebSocket (close 1006) when
             * one message is larger than about 32KB. Measured 2026-11-18:
             * 32,278 bytes accepted, 32,790 bytes cut. The exact packet size
             * is checked again below, before any token is bought.
             */
            var LM_AGAR_MAX_MESSAGE_BYTES = 32256;
            /* Expanding Land (LegendWorld) reads each frame into an 8192-byte buffer
             * and closes the socket for anything larger (net.c RECV_BUF_SIZE). */
            var _lmSkinServerName = "Agar.io";
            if (window.legendmod && window.legendmod.isLegendWorld) {
                LM_AGAR_MAX_MESSAGE_BYTES = 8100;
                _lmSkinServerName = "Expanding Land";
            }

            if (imageUint8Array.length > LM_AGAR_MAX_MESSAGE_BYTES) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.tooBig', [(imageUint8Array.length / 1024).toFixed(1), _lmSkinServerName, Math.floor(LM_AGAR_MAX_MESSAGE_BYTES / 1024)])
                );
                return false;
            }

            if (imageUint8Array.length < 33) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.tooSmall', [imageUint8Array.length])
                );
                return false;
            }

            /* ── PNG signature check ── */
            var pngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
            for (var si = 0; si < pngSignature.length; si++) {
                if (imageUint8Array[si] !== pngSignature[si]) {
                    console.error(
                        "[SKIN] Invalid PNG signature:",
                        Array.from(imageUint8Array.slice(0, 8))
                    );
                    toastr.error(
                        _lmG1tag('game1.tag.skin', 'game1.skin.notPng')
                    );
                    return false;
                }
            }

            /* ── IHDR validation (bytes 8–24 after 8-byte signature) ── */
            var ihdrView = new DataView(
                imageUint8Array.buffer,
                imageUint8Array.byteOffset,
                imageUint8Array.byteLength
            );

            /* First chunk must be IHDR: 4-byte length + "IHDR" */
            var ihdrChunkType = String.fromCharCode(
                imageUint8Array[12],
                imageUint8Array[13],
                imageUint8Array[14],
                imageUint8Array[15]
            );

            if (ihdrChunkType !== "IHDR") {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.firstChunk', [_lmG1e(ihdrChunkType)])
                );
                return false;
            }

            var pngWidth = ihdrView.getUint32(16, false);
            var pngHeight = ihdrView.getUint32(20, false);
            var pngBitDepth = imageUint8Array[24];
            var pngColorType = imageUint8Array[25];

            console.log(
                "[SKIN] IHDR: " + pngWidth + "x" + pngHeight +
                " bitDepth=" + pngBitDepth +
                " colorType=" + pngColorType
            );

            if (pngWidth !== 512 || pngHeight !== 512) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.size', [pngWidth + 'x' + pngHeight])
                );
                return false;
            }

            /*
             * PNG color type 3 = indexed/palette (PNG8).
             * The Agar.io server requires this exact type.
             */
            if (pngColorType !== 3) {
                var colorTypeName = {
                    0: "Greyscale",
                    2: "Truecolor (RGB)",
                    4: "Greyscale+Alpha",
                    6: "Truecolor+Alpha (RGBA)"
                }[pngColorType] || ("Unknown (" + pngColorType + ")");

                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.colorType', [colorTypeName])
                );
                return false;
            }

            if (
                pngBitDepth !== 1 &&
                pngBitDepth !== 2 &&
                pngBitDepth !== 4 &&
                pngBitDepth !== 8
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.bitDepth', [pngBitDepth])
                );
                return false;
            }

            /* ── Walk PNG chunks: validate PLTE, warn on tRNS ── */
            var paletteEntries = 0;
            var hasTRNS = false;
            var chunkOffset = 8; /* after 8-byte signature */

            while (chunkOffset + 12 <= imageUint8Array.length) {
                var chunkLen = ihdrView.getUint32(chunkOffset, false);
                var chunkType = String.fromCharCode(
                    imageUint8Array[chunkOffset + 4],
                    imageUint8Array[chunkOffset + 5],
                    imageUint8Array[chunkOffset + 6],
                    imageUint8Array[chunkOffset + 7]
                );

                if (chunkOffset + 12 + chunkLen > imageUint8Array.length) {
                    toastr.error(
                        _lmG1tag('game1.tag.skin', 'game1.skin.truncated', [_lmG1e(chunkType)])
                    );
                    return false;
                }

                if (chunkType === "PLTE") {
                    paletteEntries = chunkLen / 3;
                }

                if (chunkType === "tRNS") {
                    hasTRNS = true;
                }

                chunkOffset += 12 + chunkLen;

                if (chunkType === "IEND") {
                    break;
                }
            }

            if (paletteEntries < 1 || paletteEntries > 16) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.palette', [paletteEntries])
                );
                return false;
            }

            if (hasTRNS) {
                console.warn(
                    "[SKIN] PNG contains a tRNS (transparency) chunk. " +
                    "This may cause issues with the Agar.io server."
                );
            }

            /* ── Empty/uniform image check ── */
            /* Quick heuristic: if the compressed data is very small,
             * the image is likely all one color / empty. */
            if (imageUint8Array.length < 200) {
                console.warn(
                    "[SKIN] PNG file is suspiciously small (" +
                    imageUint8Array.length +
                    " bytes). Image may be empty."
                );
            }

            console.log(
                "[SKIN] PNG8 validated: 512x512, " +
                paletteEntries + " palette colors, " +
                "bitDepth=" + pngBitDepth +
                ", tRNS=" + hasTRNS +
                ", size=" + (imageUint8Array.length / 1024).toFixed(1) + "KB"
            );

            /* ── Protocol availability ── */
            if (!window.lmAccountReady()) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.loginUpload')
                );
                return false;
            }
            if (!window.mesega || !window.core || !window.core.proxyMobileData) {
                toastr.error(
                    _lmG1tag('game1.tag.error', 'game1.skin.noProtocol')
                );
                return false;
            }

            /*
             * ── Wallet/token purchase logic (fully autonomous) ──
             *
             * Uses LM's own tracked state:
             *   this.user.dna / this.user.coins — currency balance
             *   this.user.skinCreateTokens — standard skin token balance
             *   this.user.skinCreateVIPTokens — VIP skin token balance
             *   getAgarCustomSkinPurchaseId() — config-driven purchaseId
             *   getAgarSoftPurchaseInfo() — price/currency from config
             *   window.softPurchase() — sends opcode 70 and waits for opcode 71
             */
            var app = this;

            /*
             * Resolve the purchase ID through the full config chain:
             *
             *   Default Settings - Custom Skins
             *       → createUserSkinsPurchaseID
             *       → Wallet - Amount Variable Prices
             *           (skins_created counter selects first-skin vs normal)
             *       → final purchaseId
             *
             * Falls back to "1_create_skin_token" only if the config
             * chain is entirely unavailable.
             */
            var standardTokenPurchaseId =
                (
                    typeof window
                        .getAgarCustomSkinPurchaseId ===
                        'function' &&
                    window
                        .getAgarCustomSkinPurchaseId()
                ) ||
                "1_create_skin_token";

            console.log(
                "[LM SKIN] Resolved purchaseId: " +
                standardTokenPurchaseId
            );

            var indexedSubscriptions = [];

            var standardTokenBalance =
                Number(
                    app.user &&
                    app.user.skinCreateTokens
                ) || 0;

            var vipTokenBalance =
                Number(
                    app.user &&
                    app.user
                        .skinCreateVIPTokens
                ) || 0;

            var needsTokenPurchase =
                false;

            var configuredCost = 0;
            var configuredCurrency =
                "dna";

            /*
             * Purchase actually sent before the upload. Same order as the
             * official client: a weekly VIP token is used only while the
             * VIP subscription is active, and it is first converted into a
             * create_skin_token through its own soft purchase.
             */
            var tokenPurchaseId =
                standardTokenPurchaseId;

            var vipStatus =
                typeof window.getAgarVipStatus ===
                    'function'
                    ? window.getAgarVipStatus()
                    : null;

            var vipSubscriptionActive =
                !!(vipStatus && vipStatus.active === true);

            if (
                vipTokenBalance > 0 &&
                vipSubscriptionActive
            ) {
                indexedSubscriptions.push(
                    "vip_weekly"
                );

                needsTokenPurchase =
                    true;

                tokenPurchaseId =
                    "1_create_skin_token_for_vip_weekly";

                console.log(
                    "[LM SKIN] Converting a VIP skin token (" +
                    vipTokenBalance +
                    " available)."
                );
            } else if (
                standardTokenBalance > 0
            ) {
                console.log(
                    "[LM SKIN] Using existing skin creation token (" +
                    standardTokenBalance +
                    ")."
                );
            } else {
                needsTokenPurchase =
                    true;

                /*
                 * Look up the resolved purchaseId
                 * in Wallet - Soft Purchases via the
                 * indexed config, not the raw array.
                 */
                var spInfo =
                    (
                        typeof window
                            .getAgarSoftPurchaseInfo ===
                            'function'
                    )
                    ? window
                        .getAgarSoftPurchaseInfo(
                            standardTokenPurchaseId
                        )
                    : null;

                if (
                    spInfo &&
                    spInfo.currencyAmount
                ) {
                    configuredCost =
                        Number(
                            spInfo
                                .currencyAmount
                        ) || 0;

                    configuredCurrency =
                        String(
                            spInfo
                                .currencyProductId ||
                            "dna"
                        )
                            .trim()
                            .toLowerCase();
                }

                if (!configuredCost) {
                    console.warn(
                        "[LM SKIN] Soft-purchase config not found for '" +
                        standardTokenPurchaseId +
                        "'; purchase will proceed but balance check is skipped."
                    );
                }

                var currentBalance = 0;

                if (
                    configuredCurrency ===
                    "dna"
                ) {
                    currentBalance =
                        Number(
                            app.user &&
                            app.user.dna
                        ) || 0;
                } else if (
                    configuredCurrency ===
                    "coin"
                ) {
                    currentBalance =
                        Number(
                            app.user &&
                            app.user.coins
                        ) || 0;
                }

                if (
                    configuredCost > 0 &&
                    currentBalance <
                        configuredCost
                ) {
                    toastr.error(
                        _lmG1tag('game1.tag.skin', 'game1.skin.tokenCost', [configuredCost.toLocaleString(), _lmG1e(configuredCurrency.toUpperCase()), currentBalance.toLocaleString()])
                    );

                    console.error(
                        "[LM SKIN] Balance check failed:",
                        {
                            cost:
                                configuredCost,
                            currency:
                                configuredCurrency,
                            balance:
                                currentBalance
                        }
                    );

                    return false;
                }
            }

            /* ── Build the plist meta XML ── */
            var colorInt = parseInt(
                (skinColorHex || "#FFFF00").replace("#", ""),
                16
            );
            if (!Number.isFinite(colorInt)) {
                colorInt = 14703104;
            }

            var safeName = _lmEscapeSkinXml(
                String(skinName || "My Skin")
                    .replace(/[^\x20-\x7E]/g, "")
                    .substring(0, 15)
            );
            if (safeName.trim() === "") {
                safeName = "My Skin";
            }

            var subscriptionsXml = '<array/>';
            if (indexedSubscriptions.length) {
                subscriptionsXml =
                    '<array>\n' +
                    indexedSubscriptions
                        .map(function (item) {
                            return '      <string>' + _lmEscapeSkinXml(item) + '</string>';
                        })
                        .join('\n') +
                    '\n    </array>';
            }

            /*
             * XML plist meta — exact match of official plist.build() output.
             *
             * The official uses npm 'plist' which calls xmlbuilder.create('plist')
             * with doc.end({ pretty: true }).  Defaults: 2-space indent, \n newline.
             *
             * Structure:
             *   Level 0: <plist> (root)
             *   Level 1: <dict>  (2-space indent)
             *   Level 2: <key>, <string>, <integer>, <array/> (4-space indent)
             */
            var xmlMeta =
                '<?xml version="1.0" encoding="UTF-8"?>\n' +
                '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" ' +
                '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
                '<plist version="1.0">\n' +
                '  <dict>\n' +
                '    <key>name</key>\n' +
                '    <string>' + safeName + '</string>\n' +
                '    <key>color</key>\n' +
                '    <integer>' + colorInt + '</integer>\n' +
                '    <key>indexedSubscriptions</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '    ' + subscriptionsXml + '\n' +
                '    <key>creationDate</key>\n' + /* i18n-ok: Apple plist keys sent to the server */
                '    <integer>' + Math.round(Date.now() / 1000) +
                '</integer>\n' +
                '  </dict>\n' +
                '</plist>';

            /*
             * ── Exact message-size check (before any token purchase) ──
             * The sent message is opcode 102 + this protobuf buffer.
             */
            try {
                var uploadMessageBytes =
                    window.mesega
                        .encode({
                            contentType: 1,
                            uncompressedData: {
                                type: 150,
                                userSkinsCreateRequestField: {
                                    content: imageUint8Array,
                                    meta: xmlMeta
                                }
                            }
                        })
                        .finish().length + 1;
            } catch (sizeCheckError) {
                toastr.error(
                    _lmG1tag('game1.tag.error', 'game1.skin.encodeFailed', [_lmG1e(/** @type {Error} */ ((sizeCheckError) as Error).message) /* a thrown value, read like an Error */])
                );
                return false;
            }

            if (uploadMessageBytes > LM_AGAR_MAX_MESSAGE_BYTES) {
                toastr.error(
                    _lmG1tag('game1.tag.skin', 'game1.skin.uploadTooBig', [(uploadMessageBytes / 1024).toFixed(1), _lmSkinServerName, (LM_AGAR_MAX_MESSAGE_BYTES / 1024).toFixed(1)])
                );

                console.error(
                    "[LM SKIN] Upload message too large:",
                    {
                        messageBytes: uploadMessageBytes,
                        limit: LM_AGAR_MAX_MESSAGE_BYTES,
                        pngBytes: imageUint8Array.length,
                        metaLength: xmlMeta.length
                    }
                );

                return false;
            }

            /* ── Send opcode 150 through the active Agar.io protocol path ── */
            function sendSkinUpload() {
                if (
                    window
                        ._lmSkinCreatePending
                ) {
                    toastr.warning(
                        _lmG1tag('game1.tag.skin', 'game1.skin.uploadPending')
                    );

                    return false;
                }

                try {
                    var buffer =
                        window.mesega
                            .encode({
                                contentType:
                                    1,

                                uncompressedData:
                                    {
                                        type:
                                            150,

                                        userSkinsCreateRequestField:
                                            {
                                                content:
                                                    imageUint8Array,

                                                meta:
                                                    xmlMeta
                                            }
                                    }
                            })
                            .finish();

                    console.log(
                        "[LM SKIN] Opcode 150 buffer ready:",
                        {
                            totalBytes:
                                buffer.length,

                            pngBytes:
                                imageUint8Array
                                    .length,

                            metaLength:
                                xmlMeta.length,

                            first40:
                                Array.from(
                                    buffer.slice(
                                        0,
                                        40
                                    )
                                ),

                            pngSig:
                                Array.from(
                                    imageUint8Array
                                        .slice(
                                            0,
                                            8
                                        )
                                )
                        }
                    );

                    /** @type {{ createdAt: number, skinName: string, timeoutId: number | null }} */
                    var pendingUpload: { createdAt: number, skinName: string, timeoutId: number | null } = {
                        createdAt:
                            Date.now(),

                        skinName:
                            safeName,

                        timeoutId:
                            null
                    };

                    window
                        ._lmSkinCreatePending =
                        pendingUpload;

                    if (
                        typeof window
                            ._lmSetSkinUploadBusy ===
                            "function"
                    ) {
                        window
                            ._lmSetSkinUploadBusy( lmT('game1.skinUp.uploading') );
                    }

                    /*
                     * Send exactly once through the authenticated Agar.io
                     * mobile-protocol path.
                     *
                     * Do not replace WebSocket.prototype.send.
                     * Do not select an arbitrary cp5 socket.
                     * Do not resend the packet through a second transport.
                     */
                    window.core
                        .proxyMobileData(
                            buffer
                        );

                    pendingUpload.timeoutId =
                        setTimeout(
                            function () {
                                if (
                                    window
                                        ._lmSkinCreatePending !==
                                    pendingUpload
                                ) {
                                    return;
                                }

                                if (
                                    typeof window
                                        ._lmClearSkinCreatePending ===
                                        "function"
                                ) {
                                    window
                                        ._lmClearSkinCreatePending();
                                } else {
                                    window
                                        ._lmSkinCreatePending =
                                        null;
                                }

                                toastr.error(
                                    _lmG1tag('game1.tag.skin', 'game1.skin.noAnswer')
                                );

                                if (
                                    typeof window
                                        ._lmFinishSkinUploadUi ===
                                        "function"
                                ) {
                                    window
                                        ._lmFinishSkinUploadUi(
                                            false,
                                            lmT('game1.skinUp.timedOut')
                                        );
                                }
                            },
                            30000
                        );

                    console.log(
                        "[LM SKIN] Sent opcode 150: " +
                        buffer.length +
                        " bytes (" +
                        imageUint8Array
                            .length +
                        " PNG + " +
                        xmlMeta.length +
                        " meta)"
                    );

                    toastr.info(
                        _lmG1tag('game1.tag.server', 'game1.skin.sent')
                    );

                    return true;
                } catch (
                    encodeOrSendError
                ) {
                    if (
                        typeof window
                            ._lmClearSkinCreatePending ===
                            "function"
                    ) {
                        window
                            ._lmClearSkinCreatePending();
                    } else {
                        window
                            ._lmSkinCreatePending =
                            null;
                    }

                    console.error(
                        "[LM SKIN] Skin upload failed before completion:",
                        encodeOrSendError
                    );

                    toastr.error(
                        _lmG1tag('game1.tag.error', 'game1.skin.sendFailed', [_lmG1e(/** @type {Error} */ ((encodeOrSendError) as Error).message) /* a thrown value, read like an Error */])
                    );

                    if (
                        typeof window
                            ._lmFinishSkinUploadUi ===
                            "function"
                    ) {
                        window
                            ._lmFinishSkinUploadUi(
                                false,
                                lmT('game1.skinUp.notSent')
                            );
                    }

                    return false;
                }
            }

            /*
             * Do not guess that 500ms is enough.
             *
             * Opcode 150 is sent only after the matching opcode 71 confirms
             * that the skin-token soft-purchase was actually completed.
             */
            if (needsTokenPurchase) {
                if (
                    typeof window
                        ._lmHasPendingSoftPurchase ===
                        "function" &&
                    window
                        ._lmHasPendingSoftPurchase(
                            tokenPurchaseId
                        )
                ) {
                    toastr.warning(
                        _lmG1tag('game1.tag.skin', 'game1.skin.tokenPending')
                    );

                    return false;
                }

                if (
                    typeof window
                        ._lmSetSkinUploadBusy ===
                        "function"
                ) {
                    window
                        ._lmSetSkinUploadBusy(
                            lmT('game1.skinUp.buyingToken')
                        );
                }

                /*
                 * window.softPurchase registers the callbacks for the
                 * matching opcode 71 response. application.softPurchase
                 * only sends the request and would drop them.
                 */
                var purchaseSent =
                    window.softPurchase(
                        tokenPurchaseId,
                        {
                            kind:
                                "skin-token",

                            onSuccess:
                                /** @param {unknown} response the purchase reply */
                                function (
                                    response: unknown
                                ) {
                                    console.log(
                                        "[LM SKIN] Skin-token purchase confirmed:",
                                        response
                                    );

                                    toastr.success(
                                        _lmG1tag('game1.tag.server', 'game1.skin.tokenBought')
                                    );

                                    if (
                                        !sendSkinUpload() &&
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game1.skinUp.tokenNoUpload')
                                            );
                                    }
                                },

                            onFailure:
                                /** @param {unknown} resultCode */
                                function (
                                    resultCode: unknown
                                ) {
                                    console.error(
                                        "[LM SKIN] Skin-token purchase failed:",
                                        resultCode
                                    );

                                    if (
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game1.skinUp.tokenFailed')
                                            );
                                    }
                                },

                            onTimeout:
                                function () {
                                    toastr.error(
                                        _lmG1tag('game1.tag.skin', 'game1.skinUp.tokenTimedOut')
                                    );

                                    if (
                                        typeof window
                                            ._lmFinishSkinUploadUi ===
                                            "function"
                                    ) {
                                        window
                                            ._lmFinishSkinUploadUi(
                                                false,
                                                lmT('game1.skinUp.tokenTimedOut')
                                            );
                                    }
                                }
                        }
                    ) === true;

                if (!purchaseSent) {
                    if (
                        typeof window
                            ._lmFinishSkinUploadUi ===
                            "function"
                    ) {
                        window
                            ._lmFinishSkinUploadUi(
                                false,
                                lmT('game1.skinUp.tokenNoStart')
                            );
                    }

                    return false;
                }

                console.log(
                    "[LM SKIN] Waiting for opcode 71 before sending opcode 150:",
                    {
                        purchaseId:
                            tokenPurchaseId,
                        cost:
                            configuredCost,
                        currency:
                            configuredCurrency
                    }
                );

                return true;
            }

            return sendSkinUpload();
        },
        setupSkinUploadInterface() {
            /*
             * Keep only the uploader inside #specialShopModal.
             *
             * The deleted legacy uploader encoded the canvas using
             * canvas.toBlob("image/png"). That does not guarantee indexed
             * PNG8, while uploadCustomSkin() correctly requires color type 3.
             */
            $(".quick-custom-skin")
                .off(
                    "click.lmCustomSkinUploader"
                )
                .on(
                    "click.lmCustomSkinUploader",
                    /** @param {{ preventDefault(): void }} event the jQuery event */
                    function (event: { preventDefault(): void }) {
                        event.preventDefault();

                        /* the loaded shop opens on its upload tab; not loaded yet, BeforeSpecialDeals
                         * loads it (the upload needs login and a UID anyway: shop-uploader.js) */
                        if (
                            typeof window
                                .SpecialDeals ===
                                "function"
                        ) {
                            window
                                .SpecialDeals(
                                    "upload"
                                );
                        } else if (
                            typeof SpecialDeals ===
                                "function"
                        ) {
                            SpecialDeals(
                                "upload"
                            );
                        } else if (
                            typeof window
                                .BeforeSpecialDeals ===
                                "function"
                        ) {
                            window
                                .BeforeSpecialDeals(
                                    "upload"
                                );
                        } else {
                            toastr.error(
                                _lmG1tag('game1.tag.skin', 'game1.skin.noUploader')
                            );
                        }
                    }
                );
        },
        /* ─── §4.22 Init ─── */
        init() {
            if (this._lmAppInitState === 'starting' || this._lmAppInitState === 'complete') return;
            if (this._lmAppInitState === 'failed') throw new Error('[LM APP] Startup already failed; reload required');
            this._lmAppInitState = 'starting';
            try {
                this.loadSettings();
                this.loadProfiles();
                this.setLang();
                this.setMenu();
                this.setUI();
                try { this.setupSkinUploadInterface(); } catch (eUp) { console.warn('[LM APP] Skin uploader setup failed:', eUp); }
                if (Settings) {
                    Settings.setTheme();
                }
                this.setShowQuickMenu();
                /* the bots and Battle Royale buttons follow the game server (hidden until an agar.io connection) */
                this.syncQuickPanels();
                this.setShowSkinsPanel();
                this.setProfile();
                this.setMainButtons();
                this.setStreamMode();
                this.setHideSkinUrl();
                this.setMiniMap();
                this.setAutoResp();
                this.setDisableChat();
                this.setShowChatBox();
                this.setTop5();
                this.setTargetingHUD();
                /* a clock switched on before is shown again (nothing showed it on load) */
                if (defaultmapsettings.showTime) $('#time-hud').show();
                this.displayTime();
                this.setCenteredLb();
                //this.setNormalLb();
                this.setVanillaSkins();
                this.setTweenMaxEffect();
                this.displayStats();
                this.setBlockPopups();
                try { this.preloadChatSounds(); } catch (eSnd) { console.warn('[LM APP] Sound preparation failed:', eSnd); }
                try { this.setChatSoundsBtn(); } catch (eBtn) { console.warn('[LM APP] Sound button setup failed:', eBtn); }
                this.setFBIDs();
                if (defaultmapsettings.multiBoxShadow) {
                    this.setProfileboxShadow()
                }
                var app = this;
                /* Guard against interval stacking and roll back incomplete groups if timer registration throws */
                if (!app._lmIntervalsSet) {
                    /** @type {ReturnType<typeof setInterval>[]} */
                    var acquired: ReturnType<typeof setInterval>[] = [];
                    try {
                        acquired.push(setInterval(function () {
                            /* hidden tab: nothing to see; the next visible tick recomputes sector/position */
                            if (document.hidden) return;
                            /* minimap switched off: it was still drawn 30x/s; only keep the sector
                             * (team chat %currentSector%, quadrant replies) up to date */
                            if (!defaultmapsettings.showMiniMap) {
                                if (ogario.mapOffsetFixed) { var _lmSecP = typeof window.lmPlayerPoint === 'function' ? window.lmPlayerPoint(false, false, app._lmSecPt || (app._lmSecPt = {})) : null; /* the controlled player, not the camera (a centred multibox frame) */ app.currentSector = app.calculateMapSector(_lmSecP ? _lmSecP.x : ogario.playerX, _lmSecP ? _lmSecP.y : ogario.playerY, true); }
                                return;
                            }
                            app.drawMiniMap();
                        }, 33));
                        acquired.push(setInterval(function () {
                            if (typeof repeatSendingSpecialSkins === "function") {
                                repeatSendingSpecialSkins();
                            }
                        }, 10000));
                        acquired.push(setInterval(function () {
                            app.updateTeamPlayers();
                            //application.sendSocket3Position(); // DO NOT SEND SECONDARY SOCKET POSITION
                        }, this.updateInterval));
                        app._lmIntervalsSet = true;
                    } catch (eTimers) {
                        acquired.forEach(function (id) { clearInterval(id); });
                        throw eTimers;
                    }
                }
                this._lmAppInitState = 'complete';
            } catch (eInit) {
                this._lmAppInitState = 'failed';
                throw eInit;
            }
        }
    });
    Object.defineProperty(application, 'user', {
        get: function () {
            return (window.legendmod && window.legendmod.user) ? window.legendmod.user : (this._user || (this._user = { coins: 0, dna: 0, trophy: 0, boosts: {}, rushBoosts: {}, skins: {}, skinPieces: {}, potions: {}, potionsStatus: {}, skipBrew: {} }));
        },
        set: function (val) {
            if (window.legendmod) window.legendmod.user = val;
            this._user = val;
        },
        configurable: true,
        enumerable: true
    });

    /** @param {unknown} value */
    function _lmEscapeSkinXml(value: unknown) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&apos;");
    }

    window._lmCore_app_chat_upload = true;
})();
