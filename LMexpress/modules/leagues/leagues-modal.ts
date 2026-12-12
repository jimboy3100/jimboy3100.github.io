// @ts-check
/* Legend Mod — Weekly Leagues modal controller, renderer, request queue,
 * and opcode-131 / opcode-102 listeners (extracted from LMexpress/lm_extended_ui.js L1825-2836).
 *
 * Exposes on LM.leagues and window.*:
 *   renderLeaguesContent, _hasRenderableCurrentLeagueRows,
 *   _hasUsableCurrentLeaguesCache, _renderCurrentLeaguesRequestState,
 *   _leaguesNoDataMessage, retryCurrentLeaguesRequest,
 *   _lmLastLeaguesRequestAt, _lmSendLeaguesRequest,
 *   _startCurrentLeaguesRequest, switchLeagueTab, showLeaguesModal
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             LM.theme.getModalTheme & LM.ui.ensureModalCSS (modal-chrome.js),
 *             _lmUR / _lmUE (i18n), leagues-core.js, leagues-views.js
 */
(function () {
    'use strict';
    if (window._lmLeaguesModalLoaded) return;
    window._lmLeaguesModalLoaded = true;
    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.leagues present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { leagues: window.LM.leagues || {} });
    /* Canonical owners (modal-chrome.js loads before leagues-modal.js in lm_extended_ui.js) */
    if (!LM.theme || !LM.theme.getModalTheme || !LM.ui || !LM.ui.ensureModalCSS) throw new Error('leagues-modal.js: theme/modal-chrome.js loads first');
    var getTheme = LM.theme.getModalTheme;
    var injectStyles = LM.ui.ensureModalCSS;
    var _lmUR = window._lmUR;
    var _lmUE = window._lmUE;
    /* 1 my league, 2 country, 3 world, 4 friends (default: the open tab) */
    function renderLeaguesContent(tabType: number | undefined, data: LmLeagueResponse | null | undefined) {
        data = data || {};
        var contentArea = document.getElementById('lm-leagues-content-area');
        if (!contentArea) return;
        var t = getTheme();
        tabType =  ((tabType || window.currentLeagueTab || 1) as number); /* || 1: never empty */
        var userCountry =
            window._normalizeLeagueCountryCode(
                window.application &&
                window.application.user &&
                window.application.user['country']
            );
        var userLevel = (window.application && window.application.user && window.application.user.level) || 101;
        var myTier = window.getLeagueTierFromLevel(userLevel);
        /*
         * Always resolve identity from data.league before rendering whichever
         * tab is currently selected (an other response type keeps the identity).
         *
         * Country, World and Friends may display different players, but they
         * are forbidden from changing who the logged-in user is.
         */
        var leagueIdentity =
            window._captureLeagueCurrentUserIdentity(
                data
            );
        /*
         * Use only prizes resolved by Agar.io's own API.
         * Do not read rewardAmount or display invented quantities.
         */
        var officialHeaderPrizeData =
            window._resolveOfficialLeaguePrizeData(
                tabType,
                data
            );
        var _getOfficialPrizeSummary =
            function() {
                if (
                    !officialHeaderPrizeData.ok
                ) {
                    return '—';
                }
                return officialHeaderPrizeData
                    .prizes
                    .slice(0, 3)
                    .map(
                        function(
                            prize: LmLeaguePrize,
                            index: number
                        ) {
                            var quantity =
                                Number(
                                    prize.price
                                );
                            if (
                                !Number.isFinite(
                                    quantity
                                )
                            ) {
                                return null;
                            }
                            var currency =
                                String(
                                    prize.currency ||
                                    ''
                                ).toLowerCase();
                            var currencyHtml =
                                '';
                            if (
                                currency ===
                                'coin'
                            ) {
                                currencyHtml =
                                    ' <i class="Coins_S sprite-common coins"></i>';
                            } else if (
                                currency ===
                                'dna'
                            ) {
                                currencyHtml =
                                    ' <i class="DNA_S sprite-common dna"></i>';
                            }
                            return (
                                index +
                                1 +
                                '. ' +
                                window
                                    ._escapeLeagueHtmlText(
                                        quantity
                                            .toLocaleString()
                                    ) +
                                currencyHtml
                            );
                        }
                    )
                    .filter(Boolean)
                    .join(
                        ' &nbsp; '
                    ) || '—';
            };
        /*
         * The weekly tier stays fixed for the week while the level changes: Agar.io's own value, else
         * the leagueName of the player's My League row (the official API is not loaded on LM pages);
         * the level tier only when neither is known.
         */
        var weeklyTierName =
            String(
                officialHeaderPrizeData.userTier ||
                (leagueIdentity && leagueIdentity.leagueName) ||
                ''
            ).trim();
        var weeklyTier =
            weeklyTierName && typeof LM.leagues.getLeagueTierFromName === 'function'
                ? LM.leagues.getLeagueTierFromName(weeklyTierName)
                : null;
        var officialTierTitle =
            weeklyTierName;
        if (officialTierTitle) {
            officialTierTitle =
                officialTierTitle
                    .replace(/_/g, ' ')
                    .trim();
            /* the tier name comes from Agar.io; the word League is translated */
            officialTierTitle = officialTierTitle.replace(/\s*\bleague$/i, '');
            officialTierTitle = officialTierTitle
                ? _lmUR('lmx.ui.tierLeague', [officialTierTitle.charAt(0).toUpperCase() + officialTierTitle.slice(1)])
                : '';
        }
        var officialPrizeSummary =
            _getOfficialPrizeSummary();
        var headerConfig: Record<string, { title: unknown, gradient: unknown, icon: string, prizes: unknown }> = {
            1: {
                title:
                    officialTierTitle ||
                    data.leagueName ||
                    myTier.name,
                gradient:
                    (weeklyTier || myTier).gradient,
                icon:
                    '⭐',
                prizes:
                    officialPrizeSummary
            },
            2: {
                title:
                    _lmUR('lmx.ui.countryTab', [userCountry.toUpperCase()]),
                gradient:
                    'linear-gradient(135deg, #7b1fa2 0%, #4527a0 100%)',
                icon:
                    '<span class="flag-icon flag-icon-' +
                    userCountry
                        .toLowerCase() +
                    '" style="border-radius:var(--lm-radius-s,4px);"></span>',
                prizes:
                    officialPrizeSummary
            },
            3: {
                title:
                    _lmUR('lmx.ui.world'),
                gradient:
                    'linear-gradient(135deg, #1565c0 0%, #0277bd 100%)',
                icon:
                    '🌎',
                prizes:
                    officialPrizeSummary
            },
            4: {
                title:
                    _lmUR('friends'),
                gradient:
                    'linear-gradient(135deg, #1976d2 0%, #0288d1 100%)',
                icon:
                    '👥',
                prizes:
                    officialPrizeSummary
            }
        };
        var cfg = headerConfig[tabType] || headerConfig[1];
        var html = '';
        // Top Banner Card
        html += `
            <div style="background: ${cfg.gradient}; border-radius:var(--lm-radius,6px); padding: 14px 18px; margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 4px 15px rgba(0,0,0,0.3); color: #fff;">
                <div style="display: flex; align-items: center; gap: 14px;">
                    <div style="font-size: 32px; background: rgba(255,255,255,0.15); width: 50px; height: 50px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 0 10px rgba(0,0,0,0.2);">
                        ${cfg.icon}
                    </div>
                    <div>
                        <div style="font-size: 18px; font-weight: 800; text-shadow: 0 1px 3px rgba(0,0,0,0.4);">${window._escapeLeagueHtmlText(cfg.title)}</div>
                        <div style="font-size: 12px; opacity: 0.9; margin-top: 2px;">${_lmUE('lmx.ui.weeklyLeague')}</div>
                    </div>
                </div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div style="background: rgba(0,0,0,0.3); padding: 6px 12px; border-radius:var(--lm-radius,6px); border: 1px solid rgba(255,255,255,0.2); font-size: 11px; text-align: center;">
                        <div style="opacity: 0.8; margin-bottom: 2px;">${_lmUE('lmx.ui.top3Prizes')}</div>
                        <div style="font-weight: 800; color: #ffd700;">${cfg.prizes}</div>
                    </div>
                    <button class="btn" onclick="window.showMorePrizesModal(${tabType});" style="background: ${t.b2}; color: ${t.btc}; font-weight: 800; font-size: 11px; padding: 6px 10px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('lmx.ui.morePrizes')}</button>
                    <button class="btn" onclick="window.showLastWeekResultsModal(${tabType});" style="background: ${t.b1}; color: ${t.btc}; font-weight: 800; font-size: 11px; padding: 6px 10px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('lmx.ui.lastWeekResults')}</button>
                    <button class="btn" onclick="window.showLeaguesInfoModal();" style="background: rgba(255,255,255,0.2); color: #fff; font-weight: 900; font-size: 15px; width: 30px; height: 30px; padding: 0; border-radius: 50%; border: 2px solid rgba(255,255,255,0.4); cursor: pointer; display: flex; align-items: center; justify-content: center; line-height: 1;">?</button>
                </div>
            </div>
        `;
        // Table Header
        html += `
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 16px; margin-bottom: 6px; font-size: 11px; font-weight: 800; color: ${t.tc2}; text-transform: uppercase; letter-spacing: 0.5px;">
                <div style="width: 70px;">${_lmUE('lmx.ui.colRank')}</div>
                <div style="flex: 1;">${_lmUE('lmx.ui.colName')}</div>
                <div style="width: 140px; text-align: right;">${_lmUE('lmx.ui.colWeeklyWinnings')}</div>
            </div>
            <div id="lm-leagues-list-container">
        `;
        // Select and normalize official league rows without falling back to stale legacy data.
        var entries =
            null;
        var isOfficialResponse =
            Number(
                data.leagueRequestType
            ) === 1;
        /* the identity was resolved from data.league at the top (leagueIdentity) */
        if (isOfficialResponse) {
            var officialEntries;
            switch (Number(tabType)) {
                case 2:
                    officialEntries =
                        Array.isArray(data.country)
                            ? data.country
                            : [];
                    break;
                case 3:
                    officialEntries =
                        Array.isArray(data.world)
                            ? data.world
                            : [];
                    break;
                case 4:
                    officialEntries =
                        Array.isArray(data.friends)
                            ? data.friends
                            : [];
                    break;
                case 1:
                default:
                    officialEntries =
                        Array.isArray(data.league)
                            ? data.league
                            : [];
                    break;
            }
            entries =
                officialEntries
                    .map(
                        function(
                            entry: LmLeagueEntry | null,
                            index: number
                        ) {
                            if (!entry) {
                                return null;
                            }
                            var officialUserId =
                                entry.userId ||
                                entry.uid ||
                                entry.id ||
                                '';
                            return {
                                displayName:
                                    entry.displayName ||
                                    entry.name ||
                                    '',
                                userId:
                                    officialUserId,
                                id:
                                    officialUserId,
                                uid:
                                    officialUserId,
                                level:
                                    entry.level,
                                country:
                                    entry.countryCode ||
                                    entry.country ||
                                    'us',
                                countryCode:
                                    entry.countryCode ||
                                    entry.country ||
                                    'us',
                                icon:
                                    window
                                        ._normalizeLeagueAvatarUrl(
                                            entry.avatarUrl ||
                                            entry.icon ||
                                            entry.avatar
                                        ),
                                rank:
                                    entry.rank !==
                                        undefined
                                        ? entry.rank
                                        : index + 1,
                                score:
                                    entry.trophies !==
                                        undefined
                                        ? entry.trophies
                                        : (
                                            entry.score !==
                                                undefined
                                                ? entry.score
                                                : 0
                                        ),
                                leagueName:
                                    entry.leagueName ||
                                    '',
                                /*
                                 * Retain markers for diagnostics and My League
                                 * capture, but _isLeagueCurrentUser() does not
                                 * blindly trust them in other tabs.
                                 */
                                isUser:
                                    entry.isUser ===
                                    true,
                                isCurrentUser:
                                    entry.isCurrentUser ===
                                    true
                            };
                        }
                    )
                    .filter(Boolean);
        } else if (
            data.leagueEntries &&
            data.leagueEntries.length
        ) {
            entries = data.leagueEntries;
        } else if (
            window.RecordPlayers &&
            window.RecordPlayers.length
        ) {
            entries = window.RecordPlayers;
        }
        var currentUser =
            (
                window.application &&
                window.application.user
            ) ||
            {};
        var frozenLeagueIdentity: Partial<LmLeagueIdentity> =
            window
                ._leagueCurrentUserIdentity ||
            {};
        var currentUserName =
            frozenLeagueIdentity
                .displayName ||
            currentUser['displayName'] ||
            currentUser['name'] ||
            window.agarioProfileName ||
            _lmUR('lmx.ui.you');
        var currentUserLevel =
            frozenLeagueIdentity
                .level ||
            currentUser.level ||
            userLevel;
        var currentUserAvatar =
            window
                ._normalizeLeagueAvatarUrl(
                    frozenLeagueIdentity
                        .avatarUrl ||
                    currentUser['picture'] ||
                    currentUser['avatarUrl'] ||
                    ''
                );
        var currentUserCountry =
            window
                ._normalizeLeagueCountryCode(
                    frozenLeagueIdentity
                        .countryCode ||
                    currentUser['country'] ||
                    currentUser['countryCode'] ||
                    userCountry
                );
        var currentUserRank = (data && data.userPosition !== undefined) ? ('#' + data.userPosition) : '?';
        var currentUserScore = (data && data.userScore !== undefined) ? data.userScore : ((data && data.userWinnings !== undefined) ? data.userWinnings : 0);
        var validCount = 0;
        var userFoundInList = false;
        if (entries && entries.length) {
            entries.forEach( function(entry: LmLeagueEntry | null, _idx: number) {
                if (!entry || (!entry.displayName && !entry.id && !entry.uid)) return;
                validCount++;
                var rankNum = entry.rank || validCount;
                var isUser = window._isLeagueCurrentUser(
                    entry,
                    currentUserName,
                    isOfficialResponse
                );
                if (isUser) userFoundInList = true;
                var rankBadge = '';
                if (rankNum === 1) {
                    rankBadge = `<div style="width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #ffd700, #ff8f00); color: #000; font-weight: 900; font-size: 13px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(255,215,0,0.4);">1</div>`;
                } else if (rankNum === 2) {
                    rankBadge = `<div style="width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #e0e0e0, #757575); color: #000; font-weight: 900; font-size: 13px; display: flex; align-items: center; justify-content: center;">2</div>`;
                } else if (rankNum === 3) {
                    rankBadge = `<div style="width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #ff8a65, #d84315); color: #fff; font-weight: 900; font-size: 13px; display: flex; align-items: center; justify-content: center;">3</div>`;
                } else {
                    rankBadge = `<div style="padding: 3px 8px; border-radius:var(--lm-radius,6px); background: ${t.b1}; color: ${t.btc}; font-weight: 800; font-size: 12px;">#${window._escapeLeagueHtmlText(String(rankNum))}</div>`;
                }
                var name = entry.displayName || entry.id || _lmUR('lmx.ui.playerN', [rankNum]);
                var score = entry.score != null ? entry.score.toLocaleString() : (entry.winnings != null ? entry.winnings.toLocaleString() : '0');
                var icon = window._normalizeLeagueAvatarUrl(
                    entry.icon || entry.avatar
                );
                var country =
                    window._normalizeLeagueCountryCode(
                        entry.country
                    );
                var level = entry.level || 100;
                var rowBg = isUser ? 'background: rgba(0, 230, 118, 0.15); border: 2px solid #00e676;' : 'background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06);';
                html += `
                    <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; margin-bottom: 6px; border-radius:var(--lm-radius,6px); ${rowBg} transition: transform 0.15s;">
                        <div style="width: 70px;">${rankBadge}</div>
                        <div style="flex: 1; display: flex; align-items: center; gap: 10px;">
                            <img src="${window._escapeLeagueHtmlText(icon)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 1px solid rgba(255,255,255,0.2);" onerror="this.onerror=null; this.src='https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png';">
                            <span style="background: #00e676; color: #000; font-size: 10px; font-weight: 900; border-radius: 50%; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #fff;">${window._escapeLeagueHtmlText(String(level))}</span>
                            <span class="country-icon flag-icon flag-icon-${country}" style="border-radius:var(--lm-radius-s,4px);"></span>
                            <span style="font-weight: 700; color: ${isUser ? '#00e676' : t.tc}; font-size: 13px;">${isUser ? _lmUE('lmx.ui.nameYou', [name]) : window._escapeLeagueHtmlText(name)}</span>
                        </div>
                        <div style="width: 140px; text-align: right; font-weight: 800; color: ${t.tc}; font-size: 13px; display: flex; align-items: center; justify-content: flex-end; gap: 6px;">
                            ${window._escapeLeagueHtmlText(String(score))} <i class="fa fa-trophy" style="color: ${t.mc};"></i>
                        </div>
                    </div>
                `;
            });
        } else if (isOfficialResponse) {
            // Valid official response received, but the selected leaderboard is empty.
            html += `
                <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 14px; font-weight: 600;">
                    <div style="font-size: 24px; margin-bottom: 10px;">🏆</div>
                    ${_lmUE('lmx.ui.noPlayersYet')}
                </div>
            `;
        } else {
            // No server response yet — preserve the loading state.
            html += `
                <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 14px; font-weight: 600;">
                    <div style="font-size: 24px; margin-bottom: 10px;">⏳</div>
                    ${_lmUE('lmx.ui.pleaseWait')}
                </div>
            `;
        }
        // Show the user's own position at the bottom when they are not in the visible list.
        var hasUserSummary =
            data &&
            data.userPosition !== undefined &&
            (
                data.userScore !== undefined ||
                data.userWinnings !== undefined
            );
        if (!userFoundInList && hasUserSummary) {
            html += `
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; margin-top: 10px; border-radius:var(--lm-radius,6px); background: rgba(0, 230, 118, 0.15); border: 2px solid #00e676; box-shadow: 0 0 12px rgba(0,230,118,0.2);">
                    <div style="width: 70px;">
                        <div style="padding: 4px 8px; border-radius:var(--lm-radius,6px); background: #00e676; color: #000; font-weight: 900; font-size: 12px; text-align: center;">${window._escapeLeagueHtmlText(String(currentUserRank))}</div>
                    </div>
                    <div style="flex: 1; display: flex; align-items: center; gap: 10px;">
                        <img src="${window._escapeLeagueHtmlText(currentUserAvatar)}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 1px solid #00e676;" onerror="this.src='https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png'">
                        <span style="background: #00e676; color: #000; font-size: 10px; font-weight: 900; border-radius: 50%; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #fff;">${window._escapeLeagueHtmlText(String(currentUserLevel))}</span>
                        <span class="country-icon flag-icon flag-icon-${currentUserCountry.toLowerCase()}" style="border-radius:var(--lm-radius-s,4px);"></span>
                        <span style="font-weight: 800; color: #00e676; font-size: 14px;">${_lmUE('lmx.ui.nameYou', [currentUserName])}</span>
                    </div>
                    <div style="width: 140px; text-align: right; font-weight: 800; color: #00e676; font-size: 14px; display: flex; align-items: center; justify-content: flex-end; gap: 6px;">
                        ${window._escapeLeagueHtmlText(String(currentUserScore))} <i class="fa fa-trophy" style="color: ${t.mc};"></i>
                    </div>
                </div>
            `;
        }
        html += `</div>`;
        contentArea.innerHTML = html;
    }
    function _hasRenderableCurrentLeagueRows(rows: ArrayLike<LmLeagueEntry | null> | null | undefined): boolean {
        if (!rows || !rows.length) return false;
        for (var rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            var row = rows[rowIndex];
            if (
                row &&
                (
                    row.displayName ||
                    row.id ||
                    row.uid
                )
            ) {
                return true;
            }
        }
        return false;
    }
    function _hasUsableCurrentLeaguesCache() {
        var cachedResponse = window.lastLeaguesResponse;
        if (
            cachedResponse &&
            Number(cachedResponse.leagueRequestType) === 1
        ) {
            return true;
        }
        if (
            cachedResponse &&
            window._hasRenderableCurrentLeagueRows(
                cachedResponse.leagueEntries
            )
        ) {
            return true;
        }
        return window._hasRenderableCurrentLeagueRows(
            window.RecordPlayers
        );
    }
    /* HTML */
    function _renderCurrentLeaguesRequestState(icon: string, message: string, withRetry?: boolean) {
        var listContainer = document.getElementById(
            'lm-leagues-list-container'
        );
        if (!listContainer) return;
        var t = getTheme();
        var retryHtml = withRetry
            ? `<div style="margin-top: 14px;"><button class="btn" onclick="window.retryCurrentLeaguesRequest();" style="background: ${t.b1}; color: ${t.btc}; font-weight: 800; padding: 6px 20px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('retry')}</button></div>`
            : '';
        listContainer.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 14px; font-weight: 600;">
                <div style="font-size: 24px; margin-bottom: 10px;">${icon}</div>
                ${message}
                ${retryHtml}
            </div>
        `;
    }
    /*
     * The official client opens Leagues only when the login response carried
     * userLeaguesInfo (field 19); name that when a request gets no data.
     */
    /* HTML */
    function _leaguesNoDataMessage(message: string): string {
        if (window._lmLoginHasLeaguesInfo === false) {
            return message + '<br><span style="font-size: 12px; font-weight: 500;">' + _lmUE('lmx.ui.leaguesNotEnabled') + '</span>';
        }
        return message;
    }
    /*
     * Retry button of the failure/timeout states: a failed or unanswered
     * request is not retried by switching tabs (the state is no longer idle),
     * so start a new request for the open modal here.
     */
    function retryCurrentLeaguesRequest() {
        if (!document.getElementById('lm-leagues-modal')) return;
        if (window._leaguesRequestState === 'loading') return;
        if (window._leaguesTimeoutTimer) {
            clearTimeout(window._leaguesTimeoutTimer);
            window._leaguesTimeoutTimer = null;
        }
        window._leaguesRequestState = 'idle';
        window._renderCurrentLeaguesRequestState('⏳', _lmUE('lmx.ui.pleaseWait'));
        window._startCurrentLeaguesRequest();
    }
    /*
     * The Expanding Land server answers at most one opcode-130 request per
     * 5 s per connection (current and last week share that cooldown) and
     * sends nothing when throttled. Send now when allowed, otherwise delay
     * the send to the end of the cooldown. Returns the delay in ms (0 = sent
     * now), or -1 when an immediate send failed.
     */
    if (window._lmLastLeaguesRequestAt === undefined) {
        window._lmLastLeaguesRequestAt = 0;
    }
    var delayedLeagueTimers: Record<number, { timer: number, matches: () => boolean }> = {};
    /* the time of the last request really sent (window._lmLastLeaguesRequestAt also holds reservations) */
    var lastLeaguesSentAt = 0;
    function captureLeagueContext() {
        var game = window.legendmod;
        var socket = game && game.socket;
        var generation = game && game._connectSeq;
        var uid = window.agarioUID;
        return function () {
            var current = window.legendmod;
            return window.agarioUID === uid && current === game &&
                (!current || (current.socket === socket && current._connectSeq === generation));
        };
    }
    function resetLeagueUI() {
        Object.keys(delayedLeagueTimers).forEach(function (key) {
            clearTimeout(delayedLeagueTimers[Number(key)].timer);
        });
        delayedLeagueTimers = {};
        window._lmLeaguesPending = {};
        if (window._leaguesTimeoutTimer) clearTimeout(window._leaguesTimeoutTimer);
        if (window._lastWeekTimeoutTimer) clearTimeout(window._lastWeekTimeoutTimer);
        if (window._lmLeaguesResetTimer) clearInterval(window._lmLeaguesResetTimer);
        window._leaguesTimeoutTimer = null;
        window._lastWeekTimeoutTimer = null;
        window._lmLeaguesResetTimer = null;
        window._leaguesModalToken = (window._leaguesModalToken || 0) + 1;
        window._lastWeekModalToken = (window._lastWeekModalToken || 0) + 1;
        window._leaguesRequestState = 'idle';
        ['lm-leagues-modal', 'lm-lastweek-modal'].forEach(function (id) {
            var modal = document.getElementById(id);
            if (modal) modal.remove();
        });
    }
    document.addEventListener('accountDomainRuntimeReset', resetLeagueUI);
    document.addEventListener('logout', resetLeagueUI);
    /* 1 current week, 2 last week */
    function _lmSendLeaguesRequest(requestType: number): number {
        var cooldownMs = 5100;
        function send() {
            var sent = false;
            if (typeof window.requestLeaguesInfo === 'function') {
                sent = window.requestLeaguesInfo(requestType) === true;
            } else if (
                window.application &&
                typeof window.application.requestLeaguesInfo === 'function'
            ) {
                sent = window.application.requestLeaguesInfo(requestType) === true;
            } else if (
                requestType === 1 &&
                typeof window.userLeaguesInfoRequest === 'function'
            ) {
                sent = window.userLeaguesInfoRequest() !== false;
            }
            /* a send never moves the slot back before a later reservation (the other week's queued
             * request): the next request queues after both (#146 LM-LEAGUE-QUEUE-COOLDOWN) */
            if (sent) {
                lastLeaguesSentAt = Date.now();
                window._lmLastLeaguesRequestAt = Math.max(window._lmLastLeaguesRequestAt, lastLeaguesSentAt);
            }
            return sent;
        }
        var now = Date.now();
        /* One queued send per request type: reopening the modal reuses it. Queuing
         * more used to hit the clock-jump cap below and fire two requests inside
         * the server's cooldown (one was silently dropped). */
        var pending = window._lmLeaguesPending || (window._lmLeaguesPending = {});
        if (pending[requestType]) {
            var existing = delayedLeagueTimers[requestType];
            if (existing && existing.matches()) {
                return Math.max(1, pending[requestType] - now);
            }
            /* Reopening after a connection/account change must not reuse a
             * request which would be discarded when its old callback fires. */
            if (existing) clearTimeout(existing.timer);
            delete delayedLeagueTimers[requestType];
            delete pending[requestType];
        }
        var waitMs = window._lmLastLeaguesRequestAt + cooldownMs - now;
        if (waitMs <= 0) {
            return send() ? 0 : -1;
        }
        // With at most one queued send per type the wait stays under 3 cooldowns;
        // a longer wait means the clock jumped back.
        if (waitMs > 3 * cooldownMs) waitMs = cooldownMs;
        // Reserve the slot so a second queued request waits for this one.
        window._lmLastLeaguesRequestAt = now + waitMs;
        pending[requestType] = now + waitMs;
        var queued = { timer: 0, matches: captureLeagueContext() };
        queued.timer = setTimeout(function() {
            if (delayedLeagueTimers[requestType] !== queued || window._lmLeaguesPending !== pending) return;
            delete delayedLeagueTimers[requestType];
            delete pending[requestType];
            if (!queued.matches()) return;
            /* No queued request should outlive the UI that requested that week. */
            if (!document.getElementById(requestType === 2 ? 'lm-lastweek-modal' : 'lm-leagues-modal')) return;
            /* timers that fired late together (a background tab): the second waits out the cooldown */
            var sinceSent = Date.now() - lastLeaguesSentAt;
            if (sinceSent >= 0 && sinceSent < cooldownMs) {
                window._lmLastLeaguesRequestAt = Math.max(window._lmLastLeaguesRequestAt, lastLeaguesSentAt);
                _lmSendLeaguesRequest(requestType);
                return;
            }
            try {
                send();
            } catch (delayedLeaguesRequestError) {
                console.warn(
                    '[LM] Delayed leagues request failed:',
                    delayedLeaguesRequestError
                );
            }
        }, waitMs);
        delayedLeagueTimers[requestType] = queued;
        return waitMs;
    }
    function _startCurrentLeaguesRequest() {
        if (
            !document.getElementById('lm-leagues-modal') ||
            window._leaguesRequestState !== 'idle'
        ) {
            return;
        }
        var requestToken = window._leaguesModalToken;
        window._leaguesRequestState = 'loading';
        var requestWasSent = false;
        var requestDelayMs = 0;
        try {
            requestDelayMs = window._lmSendLeaguesRequest(1);
            requestWasSent = requestDelayMs >= 0;
        } catch (currentLeaguesRequestError) {
            console.warn(
                '[LM] Current-week leagues request failed:',
                currentLeaguesRequestError
            );
            requestWasSent = false;
        }
        if (
            window._leaguesModalToken !== requestToken ||
            window._leaguesRequestState === 'success'
        ) {
            return;
        }
        if (!requestWasSent) {
            window._leaguesRequestState = 'failure';
            if (!window._hasUsableCurrentLeaguesCache()) {
                window._renderCurrentLeaguesRequestState(
                    '⚠️',
                    _lmUE('lmx.ui.lbRequestFailed'),
                    true
                );
            }
            return;
        }
        if (!window._hasUsableCurrentLeaguesCache()) {
            window._leaguesTimeoutTimer = setTimeout(function() {
                if (
                    window._leaguesModalToken !== requestToken ||
                    window._leaguesRequestState !== 'loading'
                ) {
                    return;
                }
                window._leaguesTimeoutTimer = null;
                window._leaguesRequestState = 'timeout';
                if (!window._hasUsableCurrentLeaguesCache()) {
                    window._renderCurrentLeaguesRequestState(
                        '⏱️',
                        window._leaguesNoDataMessage(_lmUE('lmx.ui.lbTimedOut')),
                        true
                    );
                }
            }, 5000 + requestDelayMs);
        }
    }
    /* 1..4 */
    function switchLeagueTab(tabType: unknown) {
        var normalizedTab = Number(tabType);
        if (
            normalizedTab !== 1 &&
            normalizedTab !== 2 &&
            normalizedTab !== 3 &&
            normalizedTab !== 4
        ) {
            normalizedTab = 1;
        }
        window.currentLeagueTab = normalizedTab;
        LM.leagues.currentLeagueTab = normalizedTab;
        var t = getTheme();
        // Update tab button styles
        $('.lm-tab-btn').removeClass('active').css({
            background: 'rgba(255,255,255,0.06)',
            color: t.tc2,
            border: '1px solid rgba(255,255,255,0.1)'
        });
        $('#lm-tab-' + normalizedTab).addClass('active').css({
            background: t.b1,
            color: t.btc,
            border: '1px solid ' + t.mc
        });
        /*
         * All four tabs belong to the same opcode-131 response.
         *
         * Reuse the exact accepted response. Do not launch another network
         * request merely because the visible category changed.
         */
        var cachedLeagueResponse =
            window.currentLeaguesResponse ||
            window.lastLeaguesResponse ||
            {};
        window.renderLeaguesContent(
            normalizedTab,
            cachedLeagueResponse
        );
        if (
            !window
                ._hasUsableCurrentLeaguesCache()
        ) {
            if (
                window._leaguesRequestState ===
                'failure'
            ) {
                window
                    ._renderCurrentLeaguesRequestState(
                        '⚠️',
                        _lmUE('lmx.ui.lbRequestFailed'),
                        true
                    );
            } else if (
                window._leaguesRequestState ===
                'timeout'
            ) {
                window
                    ._renderCurrentLeaguesRequestState(
                        '⏱️',
                        window._leaguesNoDataMessage(_lmUE('lmx.ui.lbTimedOut')),
                        true
                    );
            }
            /*
             * Request only when no accepted current-week response exists.
             */
            window
                ._startCurrentLeaguesRequest();
        }
    }
    function showLeaguesModal() {
        injectStyles();
        var t = getTheme();
        var old = document.getElementById('lm-leagues-modal');
        if (old) old.remove();
        /* the Country tab's flag: the player's, as the Country banner (renderLeaguesContent); it was
         * always the US flag */
        var tabCountry = window._normalizeLeagueCountryCode(
            window.application && window.application.user && window.application.user['country']);
        var modal = document.createElement('div');
        modal.id = 'lm-leagues-modal';
        modal.className = 'lm-modal-overlay';
        modal.innerHTML = `
            <div class="lm-modal-container" style="background: ${t.pc}; width: 680px;">
                <div class="lm-modal-header" style="background: ${t.pc2}; padding: 12px 20px; border-bottom: 1px solid rgba(255,255,255,0.1);">
                    <div style="width: 100%; text-align: center; position: relative;">
                        <span style="font-size: 18px; font-weight: 800; color: ${t.mc}; text-transform: uppercase; letter-spacing: 1px;">${_lmUE('leaderboards')}</span>
                        <div id="lm-leagues-reset" style="display: none; font-size: 11px; font-weight: 600; color: ${t.tc2}; margin-top: 2px;"></div>
                        <button type="button" aria-label="${_lmUE('close')}" class="lm-modal-close" style="position: absolute; right: 0; top: -4px;" onclick="document.getElementById('lm-leagues-modal').remove();">&times;</button>
                    </div>
                </div>
                <div class="lm-modal-body" style="padding: 16px;">
                    <!-- 3 Leaderboard Tabs -->
                    <div style="display: flex; gap: 8px; margin-bottom: 14px;">
                        <button id="lm-tab-1" class="lm-tab-btn ${window.currentLeagueTab === 1 ? 'active' : ''}" onclick="window.switchLeagueTab(1);" style="flex: 1; padding: 8px 12px; border-radius:var(--lm-radius,6px); font-weight: 700; font-size: 12px; cursor: pointer; background: ${window.currentLeagueTab === 1 ? t.b1 : 'rgba(255,255,255,0.06)'}; color: ${window.currentLeagueTab === 1 ? t.btc : t.tc2}; border: 1px solid ${window.currentLeagueTab === 1 ? t.mc : 'rgba(255,255,255,0.1)'};">
                            ⭐ ${_lmUE('lmx.ui.myLeague')}
                        </button>
                        <button id="lm-tab-4" class="lm-tab-btn ${window.currentLeagueTab === 4 ? 'active' : ''}" onclick="window.switchLeagueTab(4);" style="flex: 1; padding: 8px 12px; border-radius:var(--lm-radius,6px); font-weight: 700; font-size: 12px; cursor: pointer; background: ${window.currentLeagueTab === 4 ? t.b1 : 'rgba(255,255,255,0.06)'}; color: ${window.currentLeagueTab === 4 ? t.btc : t.tc2}; border: 1px solid ${window.currentLeagueTab === 4 ? t.mc : 'rgba(255,255,255,0.1)'};">
                            👥 ${_lmUE('friends')}
                        </button>
                        <button id="lm-tab-2" class="lm-tab-btn ${window.currentLeagueTab === 2 ? 'active' : ''}" onclick="window.switchLeagueTab(2);" style="flex: 1; padding: 8px 12px; border-radius:var(--lm-radius,6px); font-weight: 700; font-size: 12px; cursor: pointer; background: ${window.currentLeagueTab === 2 ? t.b1 : 'rgba(255,255,255,0.06)'}; color: ${window.currentLeagueTab === 2 ? t.btc : t.tc2}; border: 1px solid ${window.currentLeagueTab === 2 ? t.mc : 'rgba(255,255,255,0.1)'};">
                            <span class="flag-icon flag-icon-${tabCountry.toLowerCase()}" style="border-radius:var(--lm-radius-s,4px);"></span> ${_lmUE('lmx.ui.country')}
                        </button>
                        <button id="lm-tab-3" class="lm-tab-btn ${window.currentLeagueTab === 3 ? 'active' : ''}" onclick="window.switchLeagueTab(3);" style="flex: 1; padding: 8px 12px; border-radius:var(--lm-radius,6px); font-weight: 700; font-size: 12px; cursor: pointer; background: ${window.currentLeagueTab === 3 ? t.b1 : 'rgba(255,255,255,0.06)'}; color: ${window.currentLeagueTab === 3 ? t.btc : t.tc2}; border: 1px solid ${window.currentLeagueTab === 3 ? t.mc : 'rgba(255,255,255,0.1)'};">
                            🌎 ${_lmUE('lmx.ui.world')}
                        </button>
                    </div>
                    <!-- Dynamic Leaderboard Content Container -->
                    <div id="lm-leagues-content-area"></div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        /* League reset countdown (official "Resets in"): one 1 s timer while this window is open. */
        if (window._lmLeaguesResetTimer) clearInterval(window._lmLeaguesResetTimer);
        var resetTick = function () {
            if (document.getElementById('lm-leagues-modal') !== modal) {
                if (window._lmLeaguesResetTimer === resetTimer) {
                    clearInterval(resetTimer);
                    window._lmLeaguesResetTimer = null;
                }
                return;
            }
            var el = document.getElementById('lm-leagues-reset');
            if (!el) return;
            var secs = Math.floor(((Number(window._lmLeaguesResetAt) || 0) - Date.now()) / 1000);
            var span = '';
            if (secs >= 86400) span = _lmUR('lmx.ui.durDH', [Math.floor(secs / 86400), Math.floor(secs % 86400 / 3600)]);
            else if (secs >= 3600) span = _lmUR('lmx.ui.durHM', [Math.floor(secs / 3600), Math.floor(secs % 3600 / 60)]);
            else if (secs > 0) span = _lmUR('lmx.ui.durM', [Math.ceil(secs / 60)]);
            var txt = span ? _lmUR('leaguesResetsIn').replace('{t}', span) : '';
            if (el.textContent !== txt) el.textContent = txt;
            el.style.display = txt ? '' : 'none';
        };
        var resetTimer = setInterval(resetTick, 1000);
        window._lmLeaguesResetTimer = resetTimer;
        resetTick();
        // Start a new current-week request generation for this modal.
        window._leaguesModalToken =
            (window._leaguesModalToken || 0) + 1;
        if (window._leaguesTimeoutTimer) {
            clearTimeout(window._leaguesTimeoutTimer);
            window._leaguesTimeoutTimer = null;
        }
        window._leaguesRequestState = 'idle';
        // Load cached data and start exactly one background request.
        window.switchLeagueTab(window.currentLeagueTab || 1);
        /*
         * switchLeagueTab requests only when nothing is cached. Refresh the
         * cached current week once per open as well, so trophies and rank
         * earned since the first response are shown (the cache stays visible
         * meanwhile; no-op when a request already started above).
         */
        window._startCurrentLeaguesRequest();
    }
    // Listen to leagues update event and render real player data matching Agar.io UI
    document.addEventListener('leaguesInfoUpdate', function(e) {
        var detail: LmLeaguesInfoDetail = e.detail || {}; /* typed by DocumentEventMap (developers/types/dom-events.d.ts) */
        if (detail.isLastWeek) {
            var acceptedLastWeekResponse =
                Number(detail.leagueRequestType) === 2 ||
                window._hasRenderableCurrentLeagueRows(
                    detail.leagueEntries
                );
            if (!acceptedLastWeekResponse) {
                return;
            }
            if (window._lastWeekTimeoutTimer) {
                clearTimeout(window._lastWeekTimeoutTimer);
                window._lastWeekTimeoutTimer = null;
            }
            // Last week response — update last week modal if open
            window.lastWeekLeaguesResponse = detail;
            if (document.getElementById('lm-lastweek-modal')) {
                window._renderLastWeekContent(detail);
            }
        } else {
            var acceptedCurrentResponse =
                Number(detail.leagueRequestType) === 1 ||
                window._hasRenderableCurrentLeagueRows(
                    detail.leagueEntries
                );
            if (!acceptedCurrentResponse) {
                return;
            }
            if (window._leaguesTimeoutTimer) {
                clearTimeout(window._leaguesTimeoutTimer);
                window._leaguesTimeoutTimer = null;
            }
            window._leaguesRequestState = 'success';
            /*
             * Preserve one exact accepted opcode-131 response for every tab.
             */
            window.currentLeaguesResponse =
                detail;
            window.lmIdentitySet({ lastLeaguesResponse: detail }, 'leagues-modal');
            /*
             * Resolve and freeze the user from My League before rendering the
             * currently selected category.
             */
            try {
                window
                    ._captureLeagueCurrentUserIdentity(
                        detail
                    );
                window.renderLeaguesContent(
                    window.currentLeagueTab ||
                        1,
                    detail
                );
            } catch (leaguesRenderError) {
                console.warn(
                    '[LM LEAGUES] Could not render the leaderboard:',
                    leaguesRenderError
                );
                window._renderCurrentLeaguesRequestState(
                    '⚠️',
                    _lmUE('lmx.ui.lbDisplayFailed'),
                    true
                );
            }
        }
    });
    /*
     * Opcode-102 type 22 (no proper response) answering a leagues request:
     * the official client resolves its pending 130 request with no data.
     * Fail the pending request now instead of waiting for the timeout.
     */
    document.addEventListener('noProperResponse', function(e) {
        var detail =  ((e) as CustomEvent<{ leagueRequestType?: unknown } | null>).detail || {}; /* a CustomEvent from the packet handler */
        /* only a 22 that answered a pending leagues request (ogario fills leagueRequestType) */
        if (!detail.leagueRequestType) return;
        if (Number(detail.leagueRequestType) === 2) {
            if (!window._lastWeekTimeoutTimer) return;
            clearTimeout(window._lastWeekTimeoutTimer);
            window._lastWeekTimeoutTimer = null;
            var lastWeekArea = document.getElementById('lm-lastweek-content');
            if (lastWeekArea && lastWeekArea.querySelector('[data-loading]')) {
                var lt = getTheme();
                lastWeekArea.innerHTML = `
                    <div style="text-align: center; padding: 40px 20px; color: ${lt.tc2}; font-size: 15px; font-weight: 600; line-height: 1.6;">
                        <div style="font-size: 24px; margin-bottom: 10px;">⚠️</div>
                        ${_lmUE('lmx.ui.noWeeklyResults')}
                        <div style="margin-top: 14px;"><button class="btn" onclick="window.showLastWeekResultsModal(window._lastWeekLeagueTab);" style="background: ${lt.b1}; color: ${lt.btc}; font-weight: 800; padding: 6px 20px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('retry')}</button></div>
                    </div>
                `;
            }
            return;
        }
        if (window._leaguesRequestState !== 'loading') return;
        if (window._leaguesTimeoutTimer) {
            clearTimeout(window._leaguesTimeoutTimer);
            window._leaguesTimeoutTimer = null;
        }
        window._leaguesRequestState = 'failure';
        if (!window._hasUsableCurrentLeaguesCache()) {
            window._renderCurrentLeaguesRequestState(
                '⚠️',
                window._leaguesNoDataMessage(_lmUE('lmx.ui.lbNoData')),
                true
            );
        }
    });
    /* ---- namespace registration ---------------------------------------- */
    LM.leagues.renderLeaguesContent             = renderLeaguesContent;
    LM.leagues._hasRenderableCurrentLeagueRows  = _hasRenderableCurrentLeagueRows;
    LM.leagues._hasUsableCurrentLeaguesCache    = _hasUsableCurrentLeaguesCache;
    LM.leagues._renderCurrentLeaguesRequestState = _renderCurrentLeaguesRequestState;
    LM.leagues._leaguesNoDataMessage            = _leaguesNoDataMessage;
    LM.leagues.retryCurrentLeaguesRequest       = retryCurrentLeaguesRequest;
    LM.leagues._lmSendLeaguesRequest            = _lmSendLeaguesRequest;
    LM.leagues._startCurrentLeaguesRequest      = _startCurrentLeaguesRequest;
    LM.leagues.switchLeagueTab                  = switchLeagueTab;
    LM.leagues.showLeaguesModal                 = showLeaguesModal;
    /* ---- backward-compat window globals -------------------------------- */
    var globals: Record<string, (...args: never[]) => unknown> = {
        renderLeaguesContent:             renderLeaguesContent,
        _hasRenderableCurrentLeagueRows:  _hasRenderableCurrentLeagueRows,
        _hasUsableCurrentLeaguesCache:    _hasUsableCurrentLeaguesCache,
        _renderCurrentLeaguesRequestState: _renderCurrentLeaguesRequestState,
        _leaguesNoDataMessage:            _leaguesNoDataMessage,
        retryCurrentLeaguesRequest:       retryCurrentLeaguesRequest,
        _lmSendLeaguesRequest:            _lmSendLeaguesRequest,
        _startCurrentLeaguesRequest:      _startCurrentLeaguesRequest,
        switchLeagueTab:                  switchLeagueTab,
        showLeaguesModal:                 showLeaguesModal
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') {
            window.lmWinSet(name, globals[name]);
        }
    });
})();
