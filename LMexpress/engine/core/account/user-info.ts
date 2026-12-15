// @ts-check
/* user-info.js: the account profile and stats (displayStats, updateUserInfo, renderUserInfoPanel, agarExp).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = window.application;

    window._lmMergeDescriptors(LM, {

        /**
         * @param {{ _lmAllTimeScoreExact?: string, _lmMassConsumedExact?: string, allTimeScore?: number | { toNumber?: () => number }, massConsumed?: number | { toNumber?: () => number }, gamesPlayed?: number | string, highestMass?: number | string, longestTimeAlive?: number | string, mostCellsEaten?: number | string } | null | undefined} s
         */
        displayStats(s: { _lmAllTimeScoreExact?: string, _lmMassConsumedExact?: string, allTimeScore?: number | { toNumber?: () => number }, massConsumed?: number | { toNumber?: () => number }, gamesPlayed?: number | string, highestMass?: number | string, longestTimeAlive?: number | string, mostCellsEaten?: number | string } | null | undefined) {
            if (!s) s = {}; /* guard: protobuf may not decode userStats */
            /* allTimeScore and massConsumed are uint64 → protobuf.js returns Long objects (or exact decimal strings above 2^53). */
            var numOf = function (v: unknown): number {
                return v != null && typeof v === 'object' && typeof (v as { toNumber?: () => number }).toNumber === 'function'
                    ? (v as { toNumber: () => number }).toNumber() : Number(v);
            };
            var exactScore: unknown = s._lmAllTimeScoreExact ?? s.allTimeScore;
            if (exactScore == null && window.application && window.application.user && window.application.user['stats']) {
                var cached = window.application.user['stats'] as { allTimeScore?: unknown; _lmAllTimeScoreExact?: string };
                exactScore = cached._lmAllTimeScoreExact ?? cached.allTimeScore;
            }
            var util = window.lmUtil;
            var exact = util && typeof util.averageUint64 === 'function' ? util.averageUint64(exactScore, 1) : undefined;
            var rawAllTimeScore = exactScore == null ? null : numOf(exactScore);

            /* Only update LMscore when we have a real positive allTimeScore.
             * rawAllTimeScore === 0 means the server sent no data or a new account —
             * do NOT overwrite a previously known score. */
            if (exact !== undefined) {
                if (exact !== null && exact !== '0') {
                    window._lastAllTimeScoreExact = exact;
                    window._lastAllTimeScore = Number(exact);
                    var xp = util!.averageUint64(exact, 2000000);
                    if (xp !== null) window.lmIdentitySet({ LMscore: Number(xp) }, 'user-info stats');
                }
            } else if (rawAllTimeScore !== null && !isNaN(rawAllTimeScore) && rawAllTimeScore > 0) {
                window._lastAllTimeScore = rawAllTimeScore;
                window.lmIdentitySet({ LMscore: Math.trunc(rawAllTimeScore / 2000000) }, 'user-info stats');
            }

            var allTimeScore: number | string = exact === undefined ? window._lastAllTimeScore || 0 :
                (window._lastAllTimeScoreExact ?? (exact === null ? (exactScore == null ? '0' : '\u2014') : exact));
            var lmScoreVal = window.LMscore || 0;
            var massInput: unknown = s._lmMassConsumedExact ?? s.massConsumed;
            var mass = util && typeof util.averageUint64 === 'function' ? util.averageUint64(massInput, 1) : undefined;
            var massConsumed: number | string = mass === undefined ? (numOf(massInput) || 0) :
                (mass === null ? (massInput == null ? '0' : '\u2014') : mass);
            var gamesPlayed = Number(s.gamesPlayed) || 0;
            var highestMass = Number(s.highestMass) || 0;
            var longestTimeAlive = Number(s.longestTimeAlive) || 0;
            var mostCellsEaten = Number(s.mostCellsEaten) || 0;
            /* Official "Average mass reached": allTimeScore / gamesPlayed; a dash without games. */
            var exactAvg = window.lmUtil && typeof window.lmUtil.averageUint64 === 'function' ? window.lmUtil.averageUint64(exactScore, s.gamesPlayed) : undefined;
            var _lmAvgMass = exactAvg === undefined ? ((gamesPlayed > 0 && rawAllTimeScore !== null && !isNaN(rawAllTimeScore)) ? Math.floor(rawAllTimeScore / gamesPlayed) : '\u2014') : exactAvg === null ? '\u2014' : exactAvg;

            if (lmScoreVal > 40) {
                PremiumUsersLMscore();
            }

            /* Delegate to the shared updater so the progress bar and star stay in sync */
            window.updateLegendXpPanel();

            this._lmStatsView = { allTimeScore: allTimeScore, gamesPlayed: gamesPlayed, avgMass: _lmAvgMass, highestMass: highestMass,
                longestTimeAlive: longestTimeAlive, massConsumed: massConsumed, mostCellsEaten: mostCellsEaten };
            this._lmRenderStats();
        },
        /* #204: a profile number in the chosen language (lmUtil.fmtCount: grouped, every digit of a
         * uint64 decimal string kept, a dash stays a dash); as it is on a page whose lmUtil is older */
        _lmFmtCount(v: unknown, fd?: number): string {
            var u = window.lmUtil;
            return u && typeof u.fmtCount === 'function' ? u.fmtCount(v, fd) : String(v);
        },
        /* the account stats of the last displayStats (#stats-content), also again after a language
         * change: presentation only, the values and the score math stay in displayStats */
        _lmRenderStats() {
            var v = this._lmStatsView;
            if (!v) return;
            var f = this._lmFmtCount;
            /* seconds -> "1h 05m 09s" (was "0.083 H"); on Expanding Land the total, many hours grouped */
            var lta = Math.max(0, Math.floor(v.longestTimeAlive));
            var ltaText = (lta >= 3600 ? f(Math.floor(lta / 3600)) + 'h ' : '') + ('0' + Math.floor(lta % 3600 / 60)).slice(-2) + 'm ' + ('0' + lta % 60).slice(-2) + 's';
            $("#stats-content").html(`
<span data-i18n="game2.stAllTime">${lmT('game2.stAllTime')}</span> : ${f(v.allTimeScore)}<br/>
<span data-i18n="game2.stGames">${lmT('game2.stGames')}</span> : ${f(v.gamesPlayed)}<br/>
<span data-i18n="avgMass">${_lmTH('avgMass', '')}</span> : ${f(v.avgMass)}<br/>
<span data-i18n="game2.stHighest">${lmT('game2.stHighest')}</span> : ${f(v.highestMass)}<br/>
<span data-i18n="game2.stLongest">${lmT('game2.stLongest')}</span> : ${ltaText}<br/>
<span data-i18n="game2.stConsumed">${lmT('game2.stConsumed')}</span> : ${f(v.massConsumed)}<br/>
<span data-i18n="game2.stMostCells">${lmT('game2.stMostCells')}</span> : ${f(v.mostCellsEaten)}
      `)
            /* owner 2026-12-13: a server join logs out and in again quietly (the server-switch cleanup), and the
             * logout removes the Daily Challenges entry (_lmBadgesReset) while the stats stay open: the entry is
             * made again with the new account's stats when it is missing from open stats */
            var us = document.getElementById('user-stats');
            if (us && (us.offsetWidth > 0 || us.offsetHeight > 0) && !document.getElementById('lm-daily-challenges') && typeof window._lmLiveTrophiesProfile === 'function') window._lmLiveTrophiesProfile();
        },
        /** @param {{ level?: number | string, xp?: number | string, userId?: string, realmInfo?: { realmId?: string | undefined, avatarUrl?: string | undefined } | null, displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined} i */
        updateUserInfo(i: { level?: number | string, xp?: number | string, userId?: string, realmInfo?: { realmId?: string | undefined, avatarUrl?: string | undefined } | null, displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined) {
            if (!i) i = {}; /* guard: protobuf may not decode userInfo */
            var level = Number(i.level) || (this.user && this.user.level) || window.agarioLEVEL || 1;
            var xp = (i.xp !== undefined && i.xp !== null) ? Number(i.xp) : ((this.user && this.user.xp) || window.agarioXP || 0);
            var gcEntry = window.getAgarXpEntry
                ? window.getAgarXpEntry(level)
                : null;
            /*
             * The config value for THIS level wins. The cached user.nextLevelXp is
             * seeded with 1000 (or the previous level's value) at login, which made
             * the bar show e.g. 2000% for a level-30 player.
             */
            var nextLevelXp =
                (gcEntry && gcEntry['xpToNextLevel'] > 0
                    ? gcEntry['xpToNextLevel']
                    : 0)
                || (this.user && this.user.level === level && this.user.nextLevelXp)
                || this.agarExp(level);
            var exp = level >= 150 ? 100 : (nextLevelXp > 0 ? ~~(xp * 100 / nextLevelXp) : 0);

            if (this.user) {
                this.user.level =
                    level;

                this.user.xp =
                    xp;

                this.user.nextLevelXp =
                    nextLevelXp;

                this.user.actionCounters =
                    i.actionCounters;

                /*
                 * Keep the actual account identity on the shared user model.
                 *
                 * window.agarioID remains a realm/social ID and must never be
                 * treated as the display name.
                 */
                if (i.userId) {
                    this.user.userId =
                        String(
                            i.userId
                        ).trim();
                }

                if (i.displayName) {
                    this.user['displayName'] =
                        String(
                            i.displayName
                        ).trim();

                    this.user['name'] =
                        this.user['displayName'];
                }

                if (i.latestCountryCode) {
                    this.user['country'] =
                        String(
                            i.latestCountryCode
                        ).trim()
                        .toLowerCase();

                    this.user['countryCode'] =
                        this.user['country'];
                }

                if (
                    i.realmInfo &&
                    i.realmInfo.avatarUrl
                ) {
                    this.user['picture'] =
                        i.realmInfo
                            .avatarUrl;

                    this.user['avatarUrl'] =
                        i.realmInfo
                            .avatarUrl;
                }
            }

            /*
             * Store the real display name in the dedicated profile-name
             * variable. Do not store it in window.agarioID.
             */
            if (i.displayName) {
                window.lmIdentitySet({ agarioProfileName: String(i.displayName).trim() }, 'user-info');

                /* Populate userfirstname/userlastname from the server-confirmed
                 * display name when they aren't already set (e.g. Discord login,
                 * or any provider that doesn't go through doFB/doGl). */
                /* a blocked storage throws (it ended this update): as nothing stored (inline: ogario.v4.js can
                 * load this file before utils/_namespace.js) */
                var storedFirstName: string | null = null;
                try { storedFirstName = localStorage.getItem('userfirstname'); } catch (e) { }
                if (!storedFirstName) {
                    var _dnParts = window.agarioProfileName.split(/\s+/);
                    try { localStorage.setItem('userfirstname', _dnParts[0] || ''); } catch (e) {}
                    try { localStorage.setItem('userlastname', _dnParts.slice(1).join(' ') || ''); } catch (e) {}
                }
            }
            window.lmIdentitySet({ agarioLEVEL: level, agarioXP: xp, agarioNextXP: nextLevelXp }, 'user-info');

            window.updateOfficialXpPanel(level, exp);

            /* LW: Extract UID and social ID from decoded protobuf userInfo.
             * Server sends userId="provider$UUID" (e.g. "discord$abc-123-def").
             * This is the clean parsed path — no raw text splitting needed. */
            if (
                (
                    LM.isLegendWorld ||
                    this.serverType === 'expandingland'
                ) &&
                i.userId
            ) {
                var parts = i.userId.split('$');
                if (parts.length >= 2) {
                    window.lmIdentitySet({ expandingLandUID: parts[1].substr(0, 36) }, 'user-info');
                    $("#UserProfileUUID1").val(
                        window.expandingLandUID
                    );
                    console.log(
                        '[LW 102] Expanding Land UID from protobuf:',
                        window.expandingLandUID
                    );
                }
                /* realmInfo.realmId (field 2) is the social ID; realmInfo has no userId field. */
                if (i.realmInfo && i.realmInfo.realmId) {
                    window.lmIdentitySet({ agarioID: i.realmInfo.realmId }, 'user-info');
                    try { localStorage.setItem("agarioID", window.agarioID); } catch (e) { }
                    console.log('[LW 102] Social ID from protobuf:', window.agarioID);
                }
                /* Profile picture from realmInfo.avatarUrl */
                if (i.realmInfo && i.realmInfo.avatarUrl) {
                    window.googlePic = i.realmInfo.avatarUrl;
                    var pics = /** @type {NodeListOf<HTMLImageElement>} */ ((document.querySelectorAll('.agario-profile-picture')) as NodeListOf<HTMLImageElement>);
                    for (var pi = 0; pi < pics.length; pi++) pics[pi].src = i.realmInfo.avatarUrl;
                }
                /*
                 * Display name is separate from realmInfo.userId.
                 */
                if (i.displayName) {
                    window.lmIdentitySet({ agarioProfileName: String(i.displayName).trim() }, 'user-info');

                    var profileName =
                        document.querySelector(
                            '.agario-profile-name'
                        );

                    if (profileName) {
                        profileName.textContent =
                            window
                                .agarioProfileName;
                    }
                }
            }

            this.renderUserInfoPanel(i);
        },
        /* #user-info text; also repainted when opcode 170 pushes new action counters. */
        /** @param {{ displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined} i */
        renderUserInfoPanel(i: { displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined) {
            if (!i) i = {};
            this._lmUserInfoView = i;
            var f = this._lmFmtCount;
            /* Null-safe access to actionCounters (protobuf may not decode nested submessage) */
            var ac = i.actionCounters || {};
            var potions = Number(ac.potionsObtained) || 0;
            var quests = Number(ac.questsCompleted) || 0;
            var skins = Number(ac.skinsCreated) || 0;
            /* uint32 accountAge: the official web client never shows it, so its unit is not
             * documented. Expanding Land sends seconds (seconds/86400 = days). A value no larger
             * than the days since agar.io launched (2015-04-28) cannot be an account older than
             * ~75 minutes in seconds, so read it as days unless the account is new. */
            var accountAgeRaw = Math.max(0, Number(i.accountAge) || 0);
            var accountAgeMaxDays = Math.ceil((Date.now() - Date.UTC(2015, 3, 28)) / 86400000);
            /* #254 BGI-R30: on Expanding Land it is seconds whatever its size (an hour, 3600, read as 3600 days) */
            var accountAgeSecs = this.isLegendWorld === true || this.serverType === 'expandingland';
            var accountAge = (!accountAgeSecs && accountAgeRaw > 0 && accountAgeRaw <= accountAgeMaxDays && !i.isNewUser)
                ? Math.floor(accountAgeRaw)
                : ~~(accountAgeRaw / 3600 / 24);
            /* server strings: escape before .html() */
            var country = application.escapeHTML(String(i.latestCountryCode || lmT('game2.na')));
            var gameName = application.escapeHTML(String(i.displayName || lmT('game2.player')));
            /* #204: a year or more as years with one decimal, floored (3959 d: "10.8 years"); days until the
             * years reach 1.0 (365 d is 0.99: days, 366 d: 1.0 years). The exact days: its tooltip, its
             * accessible name, and on a tap, click or Enter the button shows them in place (again: the years) */
            var ageDays = lmT('game2.uiDays', [f(accountAge)]);
            var ageYears = Math.floor(accountAge / 365.2425 * 10) / 10;
            var ageText = ageYears >= 1
                ? (function () {
                    var yrs = lmT('game2.uiYears', [f(ageYears, 1)]);
                    return '<button type="button" class="lm-age" aria-pressed="false" title="' + application.escapeHTML(ageDays) + '" aria-label="' +
                        application.escapeHTML(yrs + ' (' + ageDays + ')') + '" data-lm-alt="' + application.escapeHTML(ageDays) +
                        '" style="background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;cursor:pointer;text-decoration:underline dotted;">' + yrs + '</button>';
                })()
                : ageDays;

            $("#user-info").html(
                '<span data-i18n="game2.uiAccountAge">' + lmT('game2.uiAccountAge') + '</span> : ' + ageText + '<br/>' +
                '<span data-i18n="game2.uiPotions">' + lmT('game2.uiPotions') + '</span> : ' + f(potions) + '<br/>' +
                '<span data-i18n="game2.uiQuests">' + lmT('game2.uiQuests') + '</span> : ' + f(quests) + '<br/>' +
                '<span data-i18n="game2.uiSkins">' + lmT('game2.uiSkins') + '</span> : ' + f(skins) + '<br/>' +
                '<span data-i18n="game2.uiCountry">' + lmT('game2.uiCountry') + '</span> : ' + country + '<br/>' +
                '<span data-i18n="game2.uiGameName">' + lmT('game2.uiGameName') + '</span> : ' + gameName + '<br/>'
            )
        },
        /* ── LW: Agar.io-style login success notification ──────────── */
        /* Called after confirmed protobuf type-11 login response from server.
         * Styled to visually match agar.io's native blue notification panel.
         * Uses only server-confirmed data (provider, displayName). */
        /*
         * LEGACY FALLBACK — Hardcoded XP formula.
         *
         * Prefer getAgarXpEntry(level).xpToNextLevel from
         * GameConfiguration when available. This method is
         * retained only for offline/config-unavailable scenarios.
         */
        /** @param {number} q */
        agarExp(q: number) {
            var i = 0,
                exp = 0;
            for (i = 1; i <= q; i++) {
                exp += i * 100;
            }
            exp -= 500;
            if (q <= 4) {
                exp = q === 1 ? 50 : q === 2 ? 125 : q === 3 ? 250 : 500;
            }
            return exp
        }
    });
    /* #204: another language writes the last stats and account info again with its number grouping
     * (the labels follow by data-i18n; nothing is recomputed, stored or sent). A panel the logout
     * emptied (master-oauth.js continuelogout) stays empty. */
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
        var filled = function (id: string) { var el = document.getElementById(id); return !!(el && el.innerHTML.trim()); };
        try { if (filled('stats-content')) LM._lmRenderStats(); } catch (e) { }
        try { if (LM._lmUserInfoView && filled('user-info')) LM.renderUserInfoPanel(LM._lmUserInfoView); } catch (e) { }
    });
    /* #204: the account age button (renderUserInfoPanel): years <-> exact days, one handler for every panel */
    /* (inside an if: the tests' rebuild of the engine reads the merge call's end as the last 4-space close) */
    var _lmDoc = typeof $ === 'function' ? $(document) : null;
    if (_lmDoc && typeof _lmDoc.on === 'function') _lmDoc.on('click', '#user-info .lm-age', /** @this {HTMLElement} */ function (this: HTMLElement) {
        var alt = this.getAttribute('data-lm-alt') || '';
        this.setAttribute('data-lm-alt', this.textContent || '');
        this.textContent = alt;
        this.setAttribute('aria-pressed', this.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    });
    window._lmCore_user_info = true;
})();
