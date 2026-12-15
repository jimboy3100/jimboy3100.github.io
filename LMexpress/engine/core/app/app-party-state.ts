// @ts-check
/* app-party-state.js — The party and the session data flush and resync (setParty .. flushChatData).
 * Moved unchanged out of LMexpress/engine/core/app/app-skins.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-cell-style.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* the party box (#party-token) as text ('' without the box): the world core's spawn reads it
         * (ws-spawn.js, the Imsolo / Agar2 party code) instead of the page */
        get partyInput() {
            var v = $('#party-token').length ? $('#party-token').val() : '';
            return typeof v === 'string' ? v : '';
        },
        /* ─── §4.11 Party System ─── */
        setParty() {
            let value: string | string[] = $('#party-token').val(); /* the token, then its parts split at # */
            var gmVal = $('#gamemode').val();
            /* Teams while the Expanding Land socket said so; the application's copy first, then
             * legendmod's (lmSetGameMode, world-state.js: its gameModeChange sees both) */
            var gmMode = _lmElTeamsActive(ogario) ? ':teams' : gmVal;
            lmSetGameMode.copy(gmMode, 'app', this);
            /* a Private list entry (5001, 10020, ...): the application's copy keeps the entry, legendmod
             * keeps the mode the list, the launch link or the server gave it (':party' for
             * party.delt.io, ':expandingland' from the Expanding Land beacon), not the raw number (#229 F12).
             * An ImSolo entry (6-10) gives legendmod its raw number, as on 2026-12-11 (6618586cc, #231) */
            if (gmMode !== gmVal || !/^\d+$/.test(String(gmVal)) || (+gmVal >= 6 && +gmVal <= 10)) lmSetGameMode(gmMode, 'party');
            /* the Battle Royale button and HUD follow the mode */
            this.syncQuickPanels();
            if (this.gameMode !== ':party' || !value) {
                return;
            }
            let newValue = value as string;
            if (value.indexOf('#') !== -1) {
                value = (value as string).split('#');
                newValue = value[1];
            }
            /* the party of the game server's address (createServerToken: agar.io's party_id) is the party we
             * are in; other text in the box is a draft until a join connects with it (#146
             * LM-CONCEPT-PARTY-01 / RA-13-04: an official server with an empty authoritative party
             * (this._lmWsParty === '') also rejects a half-typed box draft without flushing skins/chat/target) */
            var _wsHostM = /^(?:[a-z]+:\/\/)?([^/:?#]+)/i.exec(String(this.ws || ''));
            var _isOfficialPartyHost = _wsHostM ? /(?:^|\.)(?:agar\.io|agario\.miniclippt\.com)$/i.test(_wsHostM[1]) : false;
            if ((this._lmWsParty || (_isOfficialPartyHost && this._lmWsParty === '')) && newValue !== this._lmWsParty) {
                return;
            }
            if (this.partyToken !== newValue) {
                this.partyToken = newValue;
                this.flushSkinsMap();
                this.flushChatData();
                this.cancelTargeting();
            }
        },
        createParty() {
            $('#create-party-btn').click();
        },
        joinParty() {
            const value = $('#party-token').val();
            if (!value) {
                return;
            }
            $('#pre-join-party-btn').click();
            $('.party-token').val(value);
            $('#join-party-btn').click();
        },
        leaveParty() {
            $('#party-token, .party-token').val('');
            $('#leave-party-btn').click();
        },
        closeParty() {
            $('#party-token, .party-token').val('');
            $('.party-icon-back').click();
        },
        /* keepSkins: a replay's world reset (lmReplayResetWorld) keeps the skins map: it holds the
         * recording's skins (Replay Studio applySkins) and is not the live recording's to save */
        /** @param {boolean} [keepSkins] */
        flushData(keepSkins?: boolean) {
            this.flushPartyData();
            if (!keepSkins) this.flushSkinsMap();
            this.flushChatData();
            this.cancelTargeting();
            /* the life ends here without a death (lost, #232 ARCH-03): a death handled before is no
             * longer this life's record, so a replay seek that plays it again handles it again */
            this._lmDeathOf = null;
            ogario.play = false;
            ogario.playerColor = null;
            /* #253 ROOT-A02-10: P1's life state (app-life-events.ts) */
            if (typeof this._lmP1LifeTo === 'function') this._lmP1LifeTo('lobby', 'end');
        },
        /* LM-R01 (#136 DEP-03): what the team relay alone gave: its roster and parties, the sent-data
         * cache, the chat users by relay id and a teammate target. A relay connect resets only this;
         * the game's life (ogario.play), the player colour and the server's skins map stay the game
         * connection's (a relay down when Play resumed a living P1 made it look dead). */
        _lmRelayFlush() {
            this.flushPartyData();
            this.flushChatData();
            this.cancelTargeting();
        },
        /* #266 FX-CHAT-05 (#267): one sent-state record per relay socket: what it was sent of nick, tag, skin,
         * colour and tokens (opcodes 10-16), which sendPlayerData does not send again. A new socket, and each
         * open of one (open: the relay onopen, also the relay wrapper's own reopen of its inner socket, which
         * replays no cache for us: _lmOpenOwner), starts a new record: it holds nothing yet, so an empty value
         * need not go out. forget (flushPartyData: a server change while the socket stays): the relay still
         * holds what it was sent before, so each goes out once even when it is equal or empty now (an emptied
         * party token, nick, skin or colour was never sent and the relay kept the old one). The application's
         * lastSent* names read and write this record (app-core.js). */
        /** @param {boolean} [open] */
        _lmRelaySent(open?: boolean): LmRelaySentState {
            var rec = this._lmSentRec;
            if (rec && !open && rec.socket === this.socket) return rec;
            var empty = function (): Record<LmLastSentKey, string | null> {
                return {
                    lastSentNick: '', lastSentClanTag: null, lastSentSkinURL: '',
                    lastSentCustomColor: '', lastSentPartyToken: '', lastSentServerToken: ''
                };
            };
            var held = empty();
            var unsure: Partial<Record<LmLastSentKey, boolean>> = {};
            return (this._lmSentRec = {
                socket: this.socket,
                held: held,
                needs: function (name, value) { return held[name] === null || held[name] !== value || unsure[name] === true; },
                mark: function (name, value) { held[name] = value; unsure[name] = false; },
                forget: function () {
                    var none = empty();
                    for (var k in none) {
                        var key = k as LmLastSentKey;
                        held[key] = none[key];
                        unsure[key] = true;
                    }
                }
            });
        },
        /* #266 FX-CHAT-03: what the team list (top5) gives, built where the list is built (updateTeamPlayers) or
         * emptied (flushPartyData, flushSkinsMap), so it never belongs to an older list: the teammates' nicks with
         * their Multibox players' (#255; window.teammatenicks and teammatelegendmodnicks: autoplay and scripts read
         * them), their Set for the per-cell teammate check, and the skins teammates' cells draw (the row's skin) */
        _lmTeamDerivedSync() {
            var top5 = this.top5 || [], nicks: string[] = [], app = this;
            for (var i = 0; i < top5.length; i++) {
                /* a teammate without a nick names no one: with one, every unnamed row of the board was a teammate's */
                if (top5[i]!.nick) nicks.push(top5[i]!.nick);
                var slots = top5[i]!._lmSlots;
                for (var s = 1; slots && s < slots.length; s++) {
                    if (slots[s]!.nick && nicks.indexOf(slots[s]!.nick) < 0) nicks.push(slots[s]!.nick);
                }
            }
            window.teammatelegendmodnicks = nicks;
            window.teammatenicks = nicks;
            window._lmTeammateNickSet = new Set(nicks);
            if (top5.length) window._lmTeamSkins = lmTeamSkinMap(top5, function (u) { return app.checkSkinURL(u); }, window._lmBlankSkins);
            else delete window._lmTeamSkins;
        },
        flushPartyData() {
            this.teamPlayers = [];
            /* the old relay roster's rows and what they gave (nicks, their Set, skins): a player of such a nick on
             * the new server was marked a teammate until the next list (#255 R20) */
            this.top5 = [];
            this._lmTeamDerivedSync();
            /* their multibox players (#141 item 12) and whether our last position block had any */
            this._lmTeamUnits = [];
            this._lmTeamUnitsSent = false;
            this._lmTeamUnitsSent2 = false;
            this.parties = [];
            this._lmRelaySent().forget();
            this._lmMetaSentKey = null;
        },
        flushCells() {
            this.cells = {};
        },
        /* Send opcode 206 to the Expanding Land server requesting a full view resync.
         * Called when the tab becomes visible after being backgrounded. The server
         * responds with ClearAll + fresh ADD packets for all visible cells. */
        sendResyncRequest(): boolean {
            if (!legendmod.isSocketOpen || !legendmod.isSocketOpen()) return false;
            /* 206 exists only on Expanding Land; agar.io and the other servers never get it. */
            if (!_isExpandingLandClient(legendmod)) return false;
            try {
                var view = legendmod.createView(1);
                view.setUint8(0, 206); /* 0xCE = resync request */
                return legendmod.sendMessage(view) === true;

            } catch (e) { /* ignore if socket not ready */ }
            return false;
        },
        flushSkinsMap() {
            //
            //this.lastIP = localStorage.getItem("lastIP");
            //if (RecordedArenasSpecifications[this.lastIP]) window.RecordedArenasSpecifications[this.lastIP].push(this.customSkinsMap)
            //
            //if (window.temporaryRecordedProtocol2 && RecordedArenasSpecifications[window.temporaryRecordedProtocol2]) window.RecordedArenasSpecifications[window.temporaryRecordedProtocol2].push(JSON.stringify(this.customSkinsMap))
            if (window.temporaryRecordedProtocol && RecordedArenasSpecifications[window.temporaryRecordedProtocol]) window.RecordedArenasSpecifications[window.temporaryRecordedProtocol].push(JSON.stringify(this.customSkinsMap))
            this.customSkinsMap = Object.create(null);
            this.vanillaSkinKeys = Object.create(null);
            this.top5 = [];
            this._lmTeamDerivedSync();
            /* the last skin seen per name (vanillaskins) is this server's too: it grew by every name
             * of every server and gave name-only lookups (ghost cells) a skin from an earlier server */
            this.nickSkinSeen = Object.create(null);
            this._lmNickSkinSeenN = 0;
        },
        flushChatData() {
            this.chatUsers = {};
        },
    });
    window._lmCore_app_party_state = true;
})();
