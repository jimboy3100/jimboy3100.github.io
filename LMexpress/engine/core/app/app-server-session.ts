// @ts-check
/* app-server-session.js — Server tokens, replay joins and the game server connection (getWS .. gameServerJoin)
 * with their private replay state (replayJoinSeq, _lmPendingReplay: one closure) and the server codec.
 * Moved unchanged out of LMexpress/engine/core/app/app-skins.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-party-state.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var replayJoinSeq = 0;
    /* ticket: Replay Studio's join ticket (RP-PENDING; undefined: untagged); _lmReplayOffer: see offerReplayTicket */
    var _lmPendingReplay: { seq: number, token: string, acceptedGen: number | null, ticket: unknown } | null = null;
    var _lmReplayOffer: { token: string, ticket: unknown } | null = null;

    window._lmMergeDescriptors(application, {
        /* ─── §4.12 WebSocket Management ─── */
        getWS(ws) {
            if (ws) {
                this.ws = ws;
                var _wsHost = typeof _lmAddrParts === 'function'
                    ? _lmAddrParts(ws).host
                    : (/^[a-z]+:\/\/([^/:?#]+)/i.exec(String(ws)) || ['', ''])[1].toLowerCase();
                if (_wsHost === 'imsolo.pro.replay') {
                    var _curSeq = window.legendmod ? (window.legendmod._connectSeq || 0) : 0;
                    if (_lmPendingReplay && _lmPendingReplay.seq === replayJoinSeq && _lmPendingReplay.acceptedGen === null) {
                        _lmPendingReplay.acceptedGen = _curSeq;
                    } else if (_lmPendingReplay && _lmPendingReplay.acceptedGen !== _curSeq) {
                        replayJoinSeq++;
                        _lmPendingReplay = null;
                    }
                } else {
                    replayJoinSeq++;
                    _lmPendingReplay = null;
                    window.replayToken = null;
                }
                this.createServerToken();
                this.updateServerInfo();
                //if (-1 === this.ws.indexOf('agar.io')) {
                if (-1 === this.ws.indexOf('agario.miniclippt')) { //2024
                    // fix disconnect?
                    //this.closeConnection();
                }
            }
        },
        recreateWS(token) {
            var joinSeq = ++replayJoinSeq;
            _lmPendingReplay = null;
            window.replayToken = null;
            var offer = _lmReplayOffer;
            _lmReplayOffer = null;
            if (!token) return null;
            //const serverFormat30072024 = /web-arenas-live-v25-0-(.+)\.agario\.miniclippt\.com\/(\d+-\d+-\d+-\d+)/            // 30/8/2024 
            this.tokenNeedToBtoa = false
            var text = null;
            var isReplayReq = /^replay(?:\^|$)/i.test(token) ||
                (typeof _lmAddrParts === 'function'
                    ? _lmAddrParts(token).host === 'imsolo.pro.replay'
                    : /^(?:wss?:\/\/)?imsolo\.pro\.replay(?:[:/?#]|$)/i.test(token));
            if (isReplayReq) {
                $('#region').val("Private")
                master.setRegion("Private");
                deleteGamemode(true);
                /* deleteGamemode(true) connects the selected Private server at once (its #gamemode
                 * change handler); that getWS counted as a newer join, and the timer below never
                 * started the playback. This join is the newest one again (#74 gate 7) */
                joinSeq = ++replayJoinSeq;
                text = "wss://imsolo.pro.replay:2000"
                //core.connect("wss://imsolo.pro.replay:2000")
                window.replayToken = token
                /** @type {string | undefined} */
                var specialReplay: string | undefined
                if (/^replay\^/i.test(token)) {
                    specialReplay = token.slice(token.indexOf('^') + 1)
                }
                var replayReq = { seq: joinSeq, token: token, acceptedGen: /** @type {number | null} */ ((null) as number | null), ticket: offer && offer.token === token ? offer.ticket : undefined };
                _lmPendingReplay = replayReq;

                setTimeout(function () {
                    if (joinSeq !== replayJoinSeq) return;
                    /* the player joined a real server or disconnected within these 500 ms: keep its token, no playback */
                    var lm = window.legendmod;
                    var isReplayWs = !!(lm && lm.ws && (typeof _lmAddrParts === 'function'
                        ? _lmAddrParts(lm.ws).host === 'imsolo.pro.replay'
                        : /^(?:wss?:\/\/)?imsolo\.pro\.replay(?:[:/?#]|$)/i.test(String(lm.ws))));
                    var connLost = !!(lm && (lm._lmConnState === 'idle' || lm._lmConnState === 'closing'));
                    var genMismatch = !!(replayReq.acceptedGen !== null && lm && (lm._connectSeq || 0) !== replayReq.acceptedGen);
                    if (!isReplayWs || connLost || genMismatch) {
                        if (window.replayToken === token) window.replayToken = null;
                        if (_lmPendingReplay === replayReq) _lmPendingReplay = null;
                        return;
                    }
                    if (_lmPendingReplay === replayReq) _lmPendingReplay = null;
                    $('#server-token').val(token)
                    if (window.replayToken === token) window.replayToken = null
                    //console.log("replay")
                    /* undefined (a plain replay token) is handled by playReplayLM's own check (temp && ...) */
                    playReplayLM(/** @type {string} */ ((specialReplay) as string), undefined, replayReq.ticket)

                }, 500);
                //return null
            }
            else {
                var decoded = decodeLiveAddress(token);
                this.tokenNeedToBtoa = decoded.needBtoa;
                return decoded.ws;
            }
            return text;
        },
        /* RP-PENDING: the one preparing ticket (_lmReplayOffer), offered by Replay Studio just before it joins
         * token, taken by the next recreateWS before its synchronous Private switch (#74 gate 7: its getWS
         * drops the pending request, never the offer) */
        offerReplayTicket(token, ticket) {
            _lmReplayOffer = { token: String(token), ticket: ticket };
        },
        /* RP-PENDING: the replay join of this ticket (none given: any, core.disconnect) is not wanted any
         * more: its request (the 500 ms timer plays nothing) and its offer go, at once */
        cancelReplayJoin(ticket) {
            var any = ticket === undefined;
            if (_lmPendingReplay && (any || _lmPendingReplay.ticket === ticket)) {
                replayJoinSeq++;
                _lmPendingReplay = null;
                if (window.replayToken && /^replay/i.test(String(window.replayToken))) window.replayToken = null;
            }
            if (_lmReplayOffer && (any || _lmReplayOffer.ticket === ticket)) _lmReplayOffer = null;
        },
        createServerToken() {
            this.tokenNeedToBtoa = false;
            var identity = deriveServerIdentity(this.ws, window._lmIsRoomUrl);
            this.tokenNeedToBtoa = identity.needBtoa;
            if ('serverIP' in identity) this.serverIP = /** @type {string} */ ((identity.serverIP) as string);
            if ('serverArena' in identity) this.serverArena = /** @type {string} */ ((identity.serverArena) as string);
            var text = identity.text;
            /* the party of the address (agar.io's party_id) before and after: a change on the same server
             * (arena) is a new party, whose roster, chat users, target, skins and relay data are not the old
             * one's (#146 LM-CONCEPT-PARTY-03: they stayed; LM-CONCEPT-PARTY-02: leaving the party on the same
             * server never told the relay the empty party). _lmWsParty: setParty keeps it (a draft in the box
             * is no party) */
            var prevWsParty = this._lmWsParty || '';
            var sameServer = !!text && this.serverToken === text;
            if (text) {
                if (this.serverToken !== text) {
                    this.serverToken = text;
                    /* death markers belong to the previous server (and its coordinate frame) */
                    this.deathLocations = []; this.lastDeath = -1;
                    /* skin downloads still waiting were for the previous server's players */
                    if (window._skinLoadQueue && window._skinLoadQueue.dropQueued) window._skinLoadQueue.dropQueued();
                    if (window.LMEvents._has('serverChange')) window.LMEvents.emit('serverChange', { host: _lmHostOnly(this.ws) });
                    this.flushData();
                    this.flushCells();
                }
                this.partyToken = '';
                const matchPartyId = this.ws.match(/party_id=([A-Z0-9]{6})/);
                if (matchPartyId) {
                    this.partyToken = matchPartyId[1];
                    changeUrl();
                }
                this._lmWsParty = matchPartyId ? matchPartyId[1] : '';
                if (sameServer && this._lmWsParty !== prevWsParty) {
                    /* the relay's own data (roster, parties, the sent-data cache: the new party, an empty one
                     * too, goes out again), chat users and target; the world's cells and the game's life stay */
                    this._lmRelayFlush();
                    this.flushSkinsMap();
                    /* #228: the team room (server token, clan tag) stays and the relay sends no new roster for it:
                     * the Agile-only teammates the relay wrapper shows come back to the emptied list */
                    var relay = this.socket;
                    if (relay && typeof relay.replayAgileOnlyPeers === 'function') relay.replayAgileOnlyPeers();
                }
            } else {
                this.serverToken = '';
                this.partyToken = '';
                this._lmWsParty = '';
            }
        },
        updateServerInfo() {
            /* A box the player is typing in keeps the typing: a reconnect (or any other connect)
             * meanwhile wrote the current server there, and the rest of the typed address went
             * after it (wss://ffa.legendmod.ml:8080gendmod.ml/el-teams). */
            /* private room: the box shows the room without its spent single-use ticket (?t=), as the token */
            _lmSetTokenBox('#server-ws', window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws) ? String(this.ws).split('?')[0] : this.ws);
            _lmSetTokenBox('#server-token', this.serverToken);
            _lmSetTokenBox('#party-token, .party-token', this.partyToken);
            /* Notify LMexpress callers that server-token is now populated */
            $(document).trigger('lm:serverTokenReady', [this.serverToken]);
        },
        gameServerConnect(ws) {
            if (!ws) {
                return;
            }
            /* a private room address (#server-connect): its ticket is single use, the room window
             * asks the broker for a new one (as gameServerJoin) */
            if (window._lmIsRoomUrl && window._lmIsRoomUrl(ws) && typeof window._lmRoomOpen === 'function') {
                var _lmRoomWs = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(ws);
                window._lmRoomOpen('join', _lmRoomWs ? _lmRoomWs[1] : undefined);
                return;
            }
            ws = this.gameServerAddress(ws);
            this.skipServerData = true
            /* the typed address is joined: the box shows this server's token again */
            _lmTokenBoxDone('#server-ws, #server-token');
            /* A server the user picked (token, ?sip= link, IP, quick respawn) wins over a
             * findServer / party getToken reply or delayed auto-reconnect still pending in
             * master: those would otherwise move the player to another arena. */
            var _lmMaster = window.master;
            if (_lmMaster && typeof _lmMaster.connectionGeneration === 'number') {
                _lmMaster.connectionGeneration++;
                _lmMaster.curValidFindServer++;
                clearTimeout(_lmMaster.findServerTimer);
                _lmMaster.findServerTimer = null;
                /* AUTH-REALM11: a join the user asked for starts a new realm episode (tries, toast);
                 * core.connect's supersede skips it for the address master.ws already names, and a
                 * refusal there stopped at once without a word (the toast had been shown) */
                if (typeof _lmMaster._lmResetRealmRecovery === 'function') _lmMaster._lmResetRealmRecovery(true);
            }
            window.core && window.core.connect && window.core.connect(ws);
        },
        /* the WebSocket URL of a server address typed without its scheme (gameServerConnect, World
         * Spectate): localhost and 127.0.0.1 get ws://, every other host wss://; a ws:// or wss:// URL
         * stays as it is (new WebSocket('ffa.legendmod.ml:8080') throws: its scheme is the host name) */
        gameServerAddress(ws) {
            if (ws.indexOf('ws://') !== 0 && ws.indexOf('wss://') !== 0) {
                if (ws === 'localhost') {
                    ws = 'ws://localhost:8080'; //localhost without port defaults to 8080
                } else if (ws.indexOf('localhost') === 0 || ws.indexOf('127.0.0.1') === 0) {
                    ws = 'ws://' + ws;
                } else {
                    ws = 'wss://' + ws;
                }
            }
            return ws;
        },
        gameServerReconnect() {

            /*if (window.MC && window.MC.reconnect) {
                window.MC.reconnect();
                return;
            }*/
            //if ()
            /* private room: the used ticket cannot reconnect, the room window asks for a new one */
            if (window._lmIsRoomUrl && window._lmIsRoomUrl(legendmod.ws) && typeof window._lmRoomOpen === 'function') {
                window._lmRoomOpen('rejoin');
                return;
            }
            if (!legendmod.integrity) {
                /* "Private room" (5003) has no server: hop past it */
                var _lmNextGm = $('#gamemode option:selected').next();
                if (_lmNextGm.is('option[value="5003"]')) _lmNextGm = _lmNextGm.next();
                if (_lmNextGm.length > 0) {
                    _lmNextGm.prop('selected', 'selected').change();
                } else {
                    $('#gamemode option:first').prop('selected', 'selected').change();
                }
                //$('#gamemode option[value=34]').prop('selected', 'selected').change();
            } else if (legendmod.integrity) {
                /* AUTH-REALM11: the Reconnect button starts a new realm episode, as Play does after a stop */
                if (window.master && typeof window.master._lmResetRealmRecovery === 'function') window.master._lmResetRealmRecovery(true);
                if (window.master && window.master.reconnect) window.master.reconnect();
            }
        },
        gameServerJoin(token) {
            /* a private room token: the room window asks the broker for a ticket */
            var _lmRoomTk = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(String(token || ''));
            if (_lmRoomTk && typeof window._lmRoomOpen === 'function') { window._lmRoomOpen('join', _lmRoomTk[1]); return; }
            const ws = this.recreateWS(token);
            if (ws) {
                this.skipServerData = true;
                this.gameServerConnect(ws);
            }
        }
    });

    /* lm-server-codec:begin */
    /** Convert a non-replay server token without changing application or connection state.
     * @param {string} token @returns {{ ws: string | null, needBtoa: boolean }} */
    function decodeLiveAddress(token: string): { ws: string | null, needBtoa: boolean } {
        var text = null, needBtoa = false;
        if (/^[a-zA-Z0-9=+\/]{12,}$/.test(token)) {
            var atobToken = token;
            if (!text && atobToken.search(/agar\.io/) === -1) {
                text = 'wss://' + atobToken;
                return { ws: text, needBtoa: needBtoa };
            }
            if (/[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}:[0-9]{1,4}/.test(atobToken)) {
                text = 'wss://ip-' + atobToken.replace(/\./g, '-').replace(':', '.agar.io:');
            }
        }
        /* an arena token is base36 of the packed region + IP, at most 7 characters (below 36^7,
         * createServerToken pads it to 7): a longer bare name ('localhost') is a host below */
        else if (!text && /^[a-z0-9]{5,7}$/.test(token)) {
            const parts = fromLong(parseInt(token, 36));
            const server = parts.slice(1, 5).join('-');
            const region = awsRegions[parts[0]];
            text = `wss://web-arenas-live-v25-0.agario.miniclippt.com/${region}/${server}`; // 30/8/2024
        } else if (!/^wss?:\/\//i.test(token)) {
            needBtoa = true;
            if (token === 'localhost') {
                text = 'ws://localhost:8080'; //localhost without port defaults to 8080
            } else if (token.indexOf('localhost') === 0 || token.indexOf('127.0.0.1') === 0) {
                text = 'ws://' + token; //localhost with port or 127.0.0.1
            } else {
                text = 'wss://' + token; //private servers
            }
        } else {
            needBtoa = true;
            text = token.replace(/^wss?:\/\//i, function (scheme) { return scheme.toLowerCase(); }); //private servers
        }
        return { ws: text, needBtoa: needBtoa };
    }

    /** Derive the existing token representation without flushing any world or replay state.
     * @param {string} ws @param {((url: string) => boolean) | undefined} isRoomUrl
     * @returns {{ text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string }} */
    function deriveServerIdentity(ws: string, isRoomUrl: ((url: string) => boolean) | undefined): { text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string } {
        /** @type {{ text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string }} */
        var result: { text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string } = { text: null, needBtoa: false };
        /* Official markers in a private path or routing query do not classify its host.
         * Keep the existing codec's scheme-less private token and room ticket rule. */
        var authority = /^wss?:\/\/([^/?#]+)(.*)$/i.exec(ws);
        if (authority) {
            var host = authority[1].replace(/:\d+$/, '').toLowerCase();
            if (!/(?:^|\.)(?:agar\.io|agario\.miniclippt\.com)$/.test(host)) {
                var endpoint = authority[1] + authority[2];
                if (isRoomUrl && isRoomUrl(ws)) endpoint = endpoint.split('?')[0];
                return { text: endpoint, needBtoa: true, serverIP: endpoint };
            }
        }
        var matchOld = ws.match(/ip-\d+/);
        var matchNew = ws.match(/live-arena-([\w\d]+(\.tech)?)\.agar\.io/);
        var matchNew2 = ws.match(/livec-arena-([\w\d]+(\.tech)?)\.agar\.io\:[\w\d]+/); //original private servers
        var matchNew3 = ws.includes('agario.miniclippt.com'); //original agario servers 2024
        const serverFormat30072024 = ws.match(/web-arenas-live-v25-0\.agario\.miniclippt\.com\/(.+)\/(\d+-\d+-\d+-\d+)/); // 30/8/2024
        var text = null;
        if (matchOld) {
            matchOld = ws.replace('.agar.io', '').replace(/-/g, '.').match(/[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}:[0-9]{1,4}/);
            if (matchOld) {
                result.serverIP = matchOld[0];
                text = result.serverIP;
            }
        }
        if (ws.search(/wss?:\/\//) > -1 && ws.search(/agar\.io/) === -1 && ws.search(/agario/) === -1) {
            /* the search above found wss?:// */
            text = /** @type {RegExpMatchArray} */ ((ws.match(/wss?:\/\/(.+)/)) as RegExpMatchArray)[1];
            /* private room: the ticket (?t=) differs per player and join; the room is the same for all */
            if (isRoomUrl && isRoomUrl(ws)) text = text.split('?')[0];
            result.needBtoa = true;
            result.serverIP = text;
        }
        if (!text && serverFormat30072024) {
            const [, region, ip] = serverFormat30072024;
            const regionIndex = awsRegions.indexOf(region);
            if (regionIndex >= 0 && regionIndex <= ranges[0]) {
                const arr = [regionIndex].concat(ip.split('-').map((n) => parseInt(n, 10)));
                result.serverArena = toLong(arr).toString(36).padStart(7, '0');
            } else {
                /* The packed token has room for region indices 0-10 only: a later or
                 * unknown region decoded to another region/IP. Share the arena URL
                 * itself, which recreateWS (also in older versions) opens as is. */
                result.serverArena = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/' + region + '/' + ip;
            }
            text = result.serverArena;
        }
        if (!text && matchNew3) {
            result.serverArena = ws.split('/')[3];
            text = result.serverArena;
        }
        if (!text && matchNew) {
            result.serverArena = matchNew[1];
            text = result.serverArena;
        }
        if (!text && matchNew2) {
            result.serverArena = matchNew2[0];
            text = result.serverArena;
        }
        result.text = text;
        return result;
    }
    /* lm-server-codec:end */
    /* the same identity for the windows that name a server by its token (the fake detector's rows,
     * modules/ui/hud-logs.js), so they name it as the address bar and the Join box do */
    window._lmServerIdentity = deriveServerIdentity;

    window._lmCore_app_server_session = true;
})();
