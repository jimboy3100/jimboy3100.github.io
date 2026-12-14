// @ts-check
/* leaderboard.js — Leaderboard rendering, predicted ghosts, and ghost row refresh.
 * Extracted from LMexpress/engine/core/world/economy-handlers.js.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = window.application;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        handleLeaderboard() {
            var _tLb = performance.now();
            if (this === window.legendmod) this._lmFullMapCrowdCheck();
            /* the bots panel's "On this server" count, only while that panel is open (no timer) */
            if (this === window.legendmod && window._lmBotsServerPlayersRefresh) window._lmBotsServerPlayersRefresh();
            if (this === window.legendmod && defaultmapsettings.fakeDetector && window.LM && window.LM.ui && typeof window.LM.ui.recordFakeLeaderboard === 'function') {
                window.LM.ui.recordFakeLeaderboard(this.leaderboard, this.ws || undefined);
            }
            if (window.LMEvents._has('leaderboard')) {
                var _lmEvLb = [];
                for (var _lmEvI = 0; _lmEvI < this.leaderboard.length && _lmEvI < 100; _lmEvI++) _lmEvLb.push({ nick: String(this.leaderboard[_lmEvI].nick || '').slice(0, 60), pos: _lmEvI + 1 });
                window.LMEvents.emit('leaderboard', { position: ~~this.playerPosition, entries: _lmEvLb });
            }
            /*                for (var t = '', e = '', i = 0; i < this.leaderboard.length && defaultmapsettings.leaderboardlimit != i; i++) {
                                var s = '<span>';
                                'isPlayer' === this.leaderboard[i].id ? s = '<span class=\"me\">' : ogarcopythelb.clanTag.length && 0 == this.leaderboard[i].nick.indexOf(ogarcopythelb.clanTag) && (s = '<span class=\"teammate\">'), t += s + (i + 1) + '. ' + application.escapeHTML(this.leaderboard[i].nick) + '</span>';
                            } */
            window.teammatenicks = [];
            window.teammatelegendmodnicks = [];
            if (application.top5) {
                for (var i = 0; i < application.top5.length; i++) {
                    /* a teammate without a nick names no one: with one, every unnamed row of the board
                     * was shown (and kept from the bot count) as a teammate's */
                    if (application.top5[i].nick) window.teammatelegendmodnicks.push(application.top5[i].nick);
                    /* #255: a teammate's Multibox players share his one row; their nicks are teammates' too */
                    var lmSlots = application.top5[i]._lmSlots;
                    for (var si = 1; lmSlots && si < lmSlots.length; si++) {
                        if (lmSlots[si]!.nick && window.teammatelegendmodnicks.indexOf(lmSlots[si]!.nick) < 0) window.teammatelegendmodnicks.push(lmSlots[si]!.nick);
                    }
                }
            }
            window.teammatenicks = window.teammatelegendmodnicks;
            /* Set copy for the per-cell, per-frame teammate check; the array stays for its other readers */
            window._lmTeammateNickSet = new Set(window.teammatenicks);
            /* teammates' cells draw the skin their team list row shows (application.teamSkinUrl) */
            window._lmTeamSkins = lmTeamSkinMap(application.top5, function (u) { return application.checkSkinURL(u); }, window._lmBlankSkins);
            let text = '';
            let teamText = '';

            this.playerPositionMulti = null;
            /* the one bot rule of the fold and the footer counter: a nick on more than 2 rows is a bot
             * group; rows without a nick (agar.io sends '' for unnamed players, often several real
             * players at once) only above 10 rows */
            var _lmLbBotGroup = function (nick: unknown, rows: number): boolean { return rows > (nick === '' ? 10 : 2); };
            /* optional: a nick seen 3+ times (bots, same rule as the bot counter) is listed once
             * as "name x N"; own, teammate and friend rows are never collapsed */
            /* rows of our multibox units, from each unit's own leaderboard (lmMbLeaderboardRows; was
             * any row with player 2's profile nick, and one unit at most) */
            var _lmMbRows = this._lmMbLbRows || (this._lmMbLbRows = []);
            if (LM.multiBoxPlayerExists) lmMbLeaderboardRows(this.leaderboard, _lmMbRows);
            else _lmMbRows.length = 0;
            /* LB-R16: _lmBotOwn counts a nick's never-collapsed rows (own, multibox unit, teammate,
             * friend: the name loop's rule), so "xN" shows only the rows the collapsed line stands
             * for; the 3+ threshold still counts every row (same rule as the bot counter) */
            var _lmBotCnt: Record<string, number> | null = null, _lmBotOwn: Record<string, number> | null = null, _lmBotSeen: Record<string, number> | null = null, _lmLbHidden: Record<number, number> | null = null;
            if (defaultmapsettings.lbHideBots) {
                _lmBotCnt = Object.create(null) as Record<string, number>; _lmBotOwn = Object.create(null) as Record<string, number>; _lmBotSeen = Object.create(null) as Record<string, number>; _lmLbHidden = Object.create(null);
                for (var _lmBi = 0; _lmBi < this.leaderboard.length; _lmBi++) {
                    var _lmBe = this.leaderboard[_lmBi];
                    var _lmBk = '#' + _lmBe.nick;
                    _lmBotCnt[_lmBk] = (_lmBotCnt[_lmBk] || 0) + 1;
                    if (_lmBe.id === 'isPlayer' || (_lmMbRows.length && _lmMbRows.indexOf(_lmBi) >= 0) ||
                        (ogarcopythelb.clanTag.length && window.teammatenicks.includes(_lmBe.nick)) || _lmBe.isFriend) {
                        _lmBotOwn[_lmBk] = (_lmBotOwn[_lmBk] || 0) + 1;
                    }
                }
            }
            /* LB-R16: same stop as the data column (_lmBuildLbGhostData): row < limit */
            for (var temp = 0; temp < this.leaderboard.length && temp < defaultmapsettings.leaderboardlimit; temp++) {
                var html = '<span>';
                if (this.leaderboard[temp].id === 'isPlayer') {
                    html = '<span class=\"me\">';
                } else if (_lmMbRows.length && _lmMbRows.indexOf(temp) >= 0) {
                    html = '<span class=\"me\">';
                } else {
                    if (ogarcopythelb.clanTag.length && window.teammatenicks.includes(this.leaderboard[temp].nick)) {
                        html = '<span class=\"teammate\">';
                    } else if (this.leaderboard[temp].isFriend) {
                        html = '<span class=\"teammate\">';
                    }

                }
                var _lmBotSuffix = '';
                if (_lmBotCnt && html === '<span>') {
                    var _lmBk2 = '#' + this.leaderboard[temp].nick;
                    if (_lmLbBotGroup(this.leaderboard[temp].nick, _lmBotCnt[_lmBk2])) {
                        if (_lmBotSeen![_lmBk2]) { _lmLbHidden![temp] = 1; continue; }
                        _lmBotSeen![_lmBk2] = 1;
                        var _lmBotN = _lmBotCnt[_lmBk2] - (_lmBotOwn![_lmBk2] || 0); /* LB-R16 */
                        if (_lmBotN > 1) _lmBotSuffix = ' <span class="top5-mass-color">\u00d7' + _lmBotN + '</span>';
                    }
                }
                /* <bdi>: a name's right-to-left text or direction marks stay inside the name (rank and bot count keep their place) */
                teamText += html + (temp + 1) + '. <bdi>' + application.escapeHTML(this.leaderboard[temp].nick) + '</bdi>' + _lmBotSuffix + '</span>';
            }
            /* own rows past the shown limit, in rank order: the main player's (playerPosition is
             * 1-based) and each unit's (0-based rows, shown as +1); playerPositionMulti = the first unit row.
             * A row is an extra row exactly when it is not visible: 0-based row >= limit (the name loop
             * shows row < limit), so a fractional limit never lists the own row twice */
            this.playerPositionMulti = _lmMbRows.length ? _lmMbRows[0] : null;
            var _lmLbLimit = defaultmapsettings.leaderboardlimit, _lmMainPos = this.playerPosition > 0 && this.playerPosition - 1 >= _lmLbLimit ? this.playerPosition : 0;
            /* LB-R12: collect the extra row indexes (in name-column order) so the data
             * column can produce corresponding entries for owned players beyond the limit. */
            var _lmLbExtra = null, _lmLbNoRows = false;
            for (var _lmMr = 0; _lmMr < _lmMbRows.length; _lmMr++) {
                var _lmRow = _lmMbRows[_lmMr];
                if (_lmRow < _lmLbLimit || _lmRow + 1 === this.playerPosition) continue;
                if (_lmMainPos && _lmMainPos < _lmRow + 1) {
                    teamText += '<span class=\"me\">' + _lmMainPos + '. <bdi>' + application.escapeHTML(this.playerNick) + '</bdi></span>';
                    if (!_lmLbExtra) _lmLbExtra = [];
                    _lmLbExtra.push(this.playerPosition - 1); /* 0-based row index */
                    _lmMainPos = 0;
                }
                teamText += '<span class=\"me\">' + (_lmRow + 1) + '. <bdi>' + application.escapeHTML(this.leaderboard[_lmRow].nick) + '</bdi></span>';
                if (!_lmLbExtra) _lmLbExtra = [];
                _lmLbExtra.push(_lmRow);
            }
            if (_lmMainPos) {
                teamText += '<span class=\"me\">' + _lmMainPos + '. <bdi>' + application.escapeHTML(this.playerNick) + '</bdi></span>';
                if (!_lmLbExtra) _lmLbExtra = [];
                _lmLbExtra.push(this.playerPosition - 1);
            }


            // Expanding Land: Use server-sent player/bot counts (opcode 203)
            // Only active when currently connected to Expanding Land
            if (LM.isLegendWorld && typeof ogario.elPlayerCount !== 'undefined' && ogario.elPlayerCount !== null) {
                var _elFoot = '';
                var _elBots = +(ogario.elBotCount || 0) || 0;
                if (defaultmapsettings.showLbTotal !== false) _elFoot += Languageletter313 + ': ' + ogario.elPlayerCount;
                if (defaultmapsettings.showLbBots !== false) {
                    _elFoot += (_elFoot ? ' ' : '') + lmT('game2.bots') + ': ' + _elBots;
                }
                if (_elFoot) teamText += '<span class="me">' + _elFoot + '</span>';
            }
            // Standard Agar.io or non-Expanding Land servers
            else if (legendmod.gameMode != ":battleroyale" && LM.ws) {
                if (LM.integrity) {
                    let counter = 0;
                    let key = "nick";
                    let counterNicks = 0;
                    var botcounter = 0;
                    var howmanytypesofbots = 0;
                    var ArrayLeaderboardCount = findOcc(legendmod.leaderboard, key);
                    /* Rebuild every update so bot groups that left do not linger. */
                    legendmod.botNicks = [];
                    ArrayLeaderboardCount.forEach((element) => {

                        botcounter = element.occurrence;
                        if (_lmLbBotGroup(element['nick'], botcounter)) {
                            counterNicks += botcounter;
                            howmanytypesofbots++;
                            legendmod.botNicks[counter] = element;
                            counter++;
                        }
                    });
                    if (botcounter === 0) legendmod.botNicks = [];
                    /* everyone on the board minus the bot groups: counting distinct names made two
                     * players with the same name one player (the server list counts the same way) */
                    var totalRealPlayers = legendmod.leaderboard.length - counterNicks;
                    var _lbFoot = '';
                    if (counterNicks > 0) {
                        if (defaultmapsettings.showLbTotal !== false) _lbFoot += Languageletter313 + ': ' + totalRealPlayers;
                        if (defaultmapsettings.showLbBots !== false) {
                            _lbFoot += (_lbFoot ? ' ' : '') + lmT('game2.bots') + ': ' + counterNicks;
                        }
                        if (_lbFoot) teamText += '<span class="me">' + _lbFoot + '</span>';
                    }
                    else if (defaultmapsettings.showLbTotal !== false) {
                        teamText += '<span class="me">' + Premadeletter130 + ': ' + this.leaderboard.length + '</span>';
                    }

                    if (defaultmapsettings.FBTracking && legendmod.friends && legendmod.friends > 0) {
                        teamText += '<span class="teammate">' + lmT('game2.friends') + ': ' + legendmod.friends + '</span>';
                    }
                } else if (defaultmapsettings.showLbTotal !== false) {
                    teamText += '<span class="me">' + Premadeletter130 + ': ' + this.leaderboard.length + '</span>';
                }
            } else if (legendmod.gameMode === ":battleroyale") {
                /* LB-R16: battle royale drops every name row (incl. the LB-R12 extra rows), so
                 * the data column has no rows either (_lmLbNoRows, also honoured on opcode 69) */
                teamText = '<span>';
                _lmLbExtra = null;
                _lmLbNoRows = true;
                /* shrinkTime is in ms (server time): shown only while the zone still shrinks */
                /* AP-04: the server's clock from the opcode-242 monotonic anchor (lmNativeServerNow);
                 * without one of this connection (replay, private servers, an old anchor) the
                 * wall-clock estimate as before */
                var _lmBrNow = legendmod.battleRoyale.shrinkTime && typeof lmNativeServerNow === 'function' ? lmNativeServerNow(legendmod, performance.now()) : null;
                if (_lmBrNow === null) _lmBrNow = Date.now() - (legendmod.serverTimeDiff || 0);
                var _lmBrLeft = legendmod.battleRoyale.shrinkTime ? ~~((legendmod.battleRoyale.shrinkTime - _lmBrNow) / 1000) : 0;
                if (_lmBrLeft > 0) {
                    teamText += '<span>' + lmT('game2.shrinkTime') + ': ' + _lmBrLeft + '</span>';
                }
                teamText += '<span class="me">' + Languageletter313 + ': ' + legendmod.battleRoyale.players + '</span>';
                teamText += '</span>';
            }
            if (defaultmapsettings.showLbData && !_lmLbNoRows) {
                text = this._lmBuildLbGhostData(_lmLbHidden, _lmLbExtra);
            }
            /* Save the visible-row projection so _lmRefreshLbGhostData can reuse it
             * without reconstructing it (LB-R01: the original hides own/teammate/friend
             * rows; a separate reconstruction would mis-align the data column).
             * LB-R12: also save the extra owned-player rows beyond the limit. */
            this._lmLbHidden = _lmLbHidden;
            this._lmLbExtra = _lmLbExtra;
            this._lmLbNoRows = _lmLbNoRows; /* LB-R16 */
            this._lmLbHiddenSeq = this._connectSeq || 0;
            /* optional: toast when you move up 1-3 places while playing (bigger jumps are
             * respawns, multibox swaps or server changes, not passes) */
            if (defaultmapsettings.lbPassToast) {
                var _lmLbPos = this.play ? (this.playerPosition | 0) : 0;
                /* the previous position counts only on the same connection: another server or a
                 * reconnect (_connectSeq) starts again, like the director's lbGate */
                var _lmLbSeq = this._connectSeq || 0;
                var _lmLbPrev = this._lmPrevLbSeq === _lmLbSeq ? this._lmPrevLbPos | 0 : 0;
                if (_lmLbPos > 0 && _lmLbPrev > 0 && _lmLbPos < _lmLbPrev && _lmLbPrev - _lmLbPos <= 3 && window.toastr) {
                    var _lmLbBelow = this.leaderboard[_lmLbPos];
                    toastr.info('\u25B2 #' + _lmLbPos + (_lmLbBelow && _lmLbBelow.nick ? ' (' + application.escapeHTML(_lmLbBelow.nick) + ')' : ''));
                }
                this._lmPrevLbPos = _lmLbPos;
                this._lmPrevLbSeq = _lmLbSeq;
            } else this._lmPrevLbPos = 0;
            application.displayLeaderboard(teamText, text);
            if (this._lmSpecLb != null) this._lmSpecLbCheck();
            //application['displayPartyBots']();




            ///////////////// establish core.registerSkin
            var cSkinReg = window.customskinsname != null && window.customskinsarray ? window.customskinsarray[window.customskinsname] : null; /* the entry the test read */
            if (window.customskinsname != null && cSkinReg && cSkinReg.customskinsurl != null) {
                var cSkinUrl = cSkinReg.customskinsurl, cSkinAnim = cSkinReg.customskinanimated;
                application.cacheCustomSkin(window.customskinsname, '#000000', cSkinUrl);
                application.loadSkin(application.customSkinsCache, cSkinUrl, cSkinAnim === true || cSkinAnim === 'animatedSkins' || cSkinAnim === 'fbSkin' ? cSkinAnim : false); /* loadSkin and its jobs compare the flag with === only: another value (VidMod's 3, none) acts as false, as in core-init's load */
                window.customskinsname = null;
            }
            //if ($("#ao2t-capture").length && $("#ao2t-capture").hasClass("connected")) { //if existed and connected and visible
            /* Copy instead of aliasing: the map-rotation handler flips ghostCells and
             * predictedGhostCells separately, so shared objects were flipped twice. */
            this._lmRefreshPredictedGhosts();
            if (window.clientProfiler) window.clientProfiler.recordLeaderboard(performance.now() - _tLb);
        },
        /* Build the ghost-dependent mass/sector text for the leaderboard data column.
         * Separated from handleLeaderboard so opcode 69 can refresh it independently.
         * Returns the HTML string for the data column.
         * LB-R02: expired ghost data produces blank rows.
         * LB-R03/R04/R10: the list's size, its connection and a board cut short are
         * lmGhostRowLevel's checks (through lmGhostObsAtRow).
         * LB-R06: always produces one entry per visible board row.
         * LB-R07: an entry needs both a mass and a place.
         * LB-R12: also produces entries for owned-player rows beyond the limit.
         * LB-R17: every entry (visible rows, then the extra rows, one loop) is read by
         * lmGhostObsAtRow, the one reading of a row's observation (identity: lmGhostAtRow;
         * the list's connection and size: lmGhostRowLevel). Shown: a resolved ghost
         * (clickable), or an approximate one ("~", not clickable) only where the list's own
         * evidence narrows that ghost to two players and this row is one of them
         * (LM_OBS_NEAR); never the list's ghost of the row's rank by the rank alone. */
        /**
         * @param {Record<number, number | boolean> | boolean[] | null | undefined} _lmLbHidden
         * @param {number[] | null | undefined} _lmLbExtra
         */
        _lmBuildLbGhostData(_lmLbHidden: Record<number, number | boolean> | boolean[] | null | undefined, _lmLbExtra: number[] | null | undefined) {
            var text = '';
            if (!this.leaderboard) return text;
            /* LB-R02: expired ghost data should not be shown at all.
             * LB-R13: an empty/missing or expired ghost list still emits one placeholder
             * per visible row (same row rule as below) so the data column stays aligned
             * with the name column; _lmNoG forces the placeholder branch. */
            var _lmNoG = !this.ghostCells || !this.ghostCells.length || lmGhostListExpired(this, Date.now());
            /* LB-R06: always one data position per visible board row (row < limit, the name
             * column's stop), then one per LB-R12 extra row */
            var _lmLbN = this.leaderboard.length, _lmLbVis = 0, _lmLbEn = _lmLbExtra ? _lmLbExtra.length : 0;
            while (_lmLbVis < _lmLbN && _lmLbVis < defaultmapsettings.leaderboardlimit) _lmLbVis++;
            /* LB-R17: one observation, reused for every row (no allocation per row) */
            var _lmOb = this._lmLbObs || (this._lmLbObs = { at: -1, gi: -1, mass: null, x: null, y: null, status: 0 });
            for (var _lmLi = 0; _lmLi < _lmLbVis + _lmLbEn; _lmLi++) {
                var l2ngth = _lmLi < _lmLbVis ? _lmLi : (/** @type {number[]} */ (((_lmLbExtra)) as number[]))[_lmLi - _lmLbVis];
                if (_lmLi < _lmLbVis && _lmLbHidden && _lmLbHidden[l2ngth]) continue; /* row collapsed (lbHideBots) */
                var _lmSt = LM_OBS_UNAVAILABLE;
                if (!_lmNoG) _lmSt = lmGhostObsAtRow(this, l2ngth, _lmOb, true).status; /* LB-R13 */
                /* LB-R07: an entry needs a mass (0 is one) and a place */
                if ((_lmSt !== LM_OBS_RESOLVED && _lmSt !== LM_OBS_NEAR) || _lmOb.mass === null) {
                    text += '<span class=\"lb-data\">&nbsp;</span>'; continue;
                }
                if (_lmSt === LM_OBS_NEAR) {
                    /* approximate: visible but not clickable, slightly dimmed */
                    text += '<span class=\"lb-data\" style=\"opacity:0.75;cursor:default;\">';
                    text += '<span class=\"top5-mass-color\">[~' + application.shortMassFormat(_lmOb.mass) + ']</span>';
                } else {
                    text += '<span class=\"lb-data\" id= "' + 'leaderboardtargeting' + l2ngth + '" style="pointer-events: auto;" onclick="window.legendmod.targetingLead(' + l2ngth + ');">';
                    text += '<span class=\"top5-mass-color\">[' + application.shortMassFormat(_lmOb.mass) + ']</span>';
                }
                if (defaultmapsettings.showLbSectors !== false) {
                    text += '<span class=\"hud-main-color\">[' + application.calculateMapSector(Number(_lmOb.x) + legendmod.mapOffsetX, Number(_lmOb.y) + legendmod.mapOffsetY) + ']</span>';
                }
                text += '</span>';
            }
            return text;
        },
        /* Refresh only the ghost-dependent data column of the leaderboard.
         * Called from opcode 69 so newly available ghost data shows immediately
         * without re-running the full handleLeaderboard.
         * LB-R01: reuses the hidden-row projection saved by handleLeaderboard
         * instead of reconstructing it (the original protects own/teammate/friend
         * rows; a separate reconstruction would mis-align the data column). */
        _lmRefreshLbGhostData() {
            /* LB-R01: reuse the last handleLeaderboard's hidden map if it belongs
             * to the current connection; otherwise null (no rows hidden). */
            var _lmLbHidden = null, _lmLbExtra = null, _lmLbNoRows = false;
            if ((this._lmLbHiddenSeq || 0) === (this._connectSeq || 0)) {
                if (this._lmLbHidden) _lmLbHidden = this._lmLbHidden;
                if (this._lmLbExtra) _lmLbExtra = this._lmLbExtra;
                _lmLbNoRows = !!this._lmLbNoRows; /* LB-R16: battle royale shows no name rows */
            }
            if (defaultmapsettings.showLbData) {
                var data = _lmLbNoRows ? '' : this._lmBuildLbGhostData(_lmLbHidden, _lmLbExtra);
                application.displayLeaderboardData(data);
            }
            /* LB-R08: refresh predictedGhostCells independently of showLbData */
            this._lmRefreshPredictedGhosts();
            /* LB-R18: blank the column once this list expires, even when no packet comes again */
            this._lmLbGhostExpiryArm();
        },
        /* LB-R18: the data column and predictedGhostCells are rebuilt only by opcode 49
         * (handleLeaderboard) and opcode 69 (_lmRefreshLbGhostData); when both stop (a stalled
         * connection), an expired list (lmGhostListExpired) stayed on screen. One pending timer
         * per instance (_lmLbExpT, armed for connection _lmLbExpSeq), armed here only while none
         * is pending: a fresh list starts no timer of its own, the pending one moves itself to the
         * newest list's deadline when it fires (_lmLbGhostExpiryFire). Only a list that can expire
         * (an agar.io list: time and rawX) and has not yet; an expired one is already blank. */
        _lmLbGhostExpiryArm() {
            if (this !== window.legendmod) return;
            var seq = this._connectSeq || 0;
            if (this._lmLbExpT) {
                if (this._lmLbExpSeq === seq) return;
                clearTimeout(this._lmLbExpT);
                this._lmLbExpT = null;
            }
            var gc = this.ghostCells, now = Date.now();
            if (!(this.ghostCellsTime > 0) || !gc || !gc[0] || gc[0].rawX === undefined || lmGhostListExpired(this, now)) return;
            var ms = this.ghostCellsTime + LM_GHOST_LIST_MAX_AGE + 50 - now;
            if (!this._lmLbExpFn) {
                /* one callback per instance; resolves the method when it runs (a reloaded handler) */
                var self = this;
                this._lmLbExpFn = function () { self._lmLbGhostExpiryFire(); };
            }
            this._lmLbExpSeq = seq;
            this._lmLbExpT = setTimeout(this._lmLbExpFn, ms < 16 ? 16 : ms);
        },
        /* LB-R18: the list's deadline passed. Another connection: nothing (connect() cleared the
         * board, its own lists arm again). A fresh list came meanwhile: wait for its deadline.
         * Otherwise (expired, or emptied by a closed socket's flushCellsData) rebuild once: one
         * placeholder per row, predictedGhostCells cleared; that rebuild arms nothing. */
        _lmLbGhostExpiryFire() {
            this._lmLbExpT = null;
            if ((this._connectSeq || 0) !== this._lmLbExpSeq) return;
            var gc = this.ghostCells;
            if (gc && gc.length && !lmGhostListExpired(this, Date.now())) {
                this._lmLbGhostExpiryArm();
                return;
            }
            this._lmRefreshLbGhostData();
        },
        /* LB-R08: build predictedGhostCells from the current ghost list.
         * Each copy names the ghost's player only as the list's rows do (lmGhostRowOf /
         * lmGhostName): the current board's row of its rank was another player's once
         * ranks moved. Not known: no nick. Approximate rank-based identities are never
         * assigned (only strict identity). Called from handleLeaderboard and from
         * _lmRefreshLbGhostData (opcode 69). */
        _lmRefreshPredictedGhosts() {
            if (!legendmod.ghostCells) return;
            /* LB-R11: expired ghost observations should not populate the teamboard.
             * Clear the array so the teamboard falls back to its own position data. */
            if (lmGhostListExpired(legendmod, Date.now())) {
                window.predictedGhostCells.length = 0;
                return;
            }
            for (var e = 0; e < legendmod.ghostCells.length; e++) {
                var _lmPg = window.predictedGhostCells[e] = Object.assign({}, legendmod.ghostCells[e]);
                var _lmPgRow = lmGhostRowOf(legendmod, e), _lmPgName = lmGhostName(legendmod, e);
                if (_lmPgRow) {
                    _lmPg.id = _lmPgRow.id;
                    _lmPg.nick = _lmPgRow.nick;
                    _lmPg.isFriend = _lmPgRow.isFriend;
                } else if (_lmPgName !== null) {
                    _lmPg.id = _lmPg.cid;
                    _lmPg.nick = _lmPgName;
                }
            }
            /* Drop entries beyond the current ghost count (or from the previous server). */
            window.predictedGhostCells.length = legendmod.ghostCells.length;
        }
    });
    window._lmCore_leaderboard = true;
})();
