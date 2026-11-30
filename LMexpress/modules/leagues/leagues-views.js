// @ts-check
/* Legend Mod — Weekly Leagues secondary views: More Prizes, Last Week Results,
 * and World Information modals (extracted from LMexpress/lm_extended_ui.js L2837-3809).
 *
 * Exposes on LM.leagues and window.*:
 *   showMorePrizesModal, showLastWeekResultsModal,
 *   _renderLastWeekNoResults, _renderLastWeekContent,
 *   showLeaguesInfoModal, _switchLeaguesInfoTab
 *
 * Depends on: LM namespace (_namespace.js),
 *             LM.theme.getModalTheme & LM.ui.ensureModalCSS (modal-chrome.js),
 *             _lmUR / _lmUE (i18n), leagues-core.js, leagues-modal.js
 */
(function () {
    'use strict';
    if (window._lmLeaguesViewsLoaded) return;
    window._lmLeaguesViewsLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM = window.LM || {});
    LM.leagues = LM.leagues || {};

    /* ---- tiny 1-line bridges ------------------------------------------- */
    function getTheme() { return (LM.theme && typeof LM.theme.getModalTheme === 'function') ? LM.theme.getModalTheme() : (typeof window.getShopTheme === 'function' ? window.getShopTheme() : (function (ds) { return { mc: ds.menuMainColor || '#01d9cc', pc: ds.menuPanelColor || '#00243e', pc2: ds.menuPanelColor2 || '#002f52', tc: ds.menuTextColor || '#ffffff', tc2: ds.menuTextColor2 || '#8096a7', b1: ds.btn1Color || '#018cf6', b2: ds.btn2Color || '#00b9e8', btc: ds.menuBtnTextColor || '#ffffff' }; })(window.defaultSettings || {})); }
    function injectStyles() { return (LM.ui && typeof LM.ui.ensureModalCSS === 'function') ? LM.ui.ensureModalCSS() : (typeof window._lmEnsureModalCSS === 'function' ? window._lmEnsureModalCSS() : undefined); }
    /** @param {string} k @param {LmShopI18nVars} [v] @returns {string} */
    function _lmUR(k, v) { return typeof window._lmUR === 'function' ? window._lmUR(k, v) : (typeof window.lmT === 'function' ? window.lmT(k, v) : String(k)); }
    /** @param {string} k @param {LmShopI18nVars} [v] @returns {string} */
    function _lmUE(k, v) { return typeof window._lmUE === 'function' ? window._lmUE(k, v) : String(_lmUR(k, v)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    /** @param {unknown} [tabType] 1..4 (default: the open tab) @returns {boolean} */
    function showMorePrizesModal(tabType) {
        injectStyles();

        var theme = getTheme();
        var currentTab = Number(
            tabType ||
            window.currentLeagueTab ||
            1
        );

        if (
            currentTab !== 1 &&
            currentTab !== 2 &&
            currentTab !== 3 &&
            currentTab !== 4
        ) {
            currentTab = 1;
        }

        /*
         * Follow the original Agar.io prize path:
         *
         *   current response
         *     -> exact weekly userTier
         *     -> selected category
         *     -> records length or 100
         *     -> official MiniclipAPI.getLeaguesPrizes()
         */
        var resolvedPrizeData =
            window._resolveOfficialLeaguePrizeData(
                currentTab,
                window.currentLeaguesResponse
            );

        if (!resolvedPrizeData.ok) {
            var reasonText;

            switch (
                resolvedPrizeData.reason
            ) {
                case 'api-unavailable':
                    reasonText =
                        _lmUE('lmx.ui.prizeApiUnavailable');
                    break;

                case 'tier-unavailable':
                    reasonText =
                        _lmUE('lmx.ui.prizeTierUnavailable');
                    break;

                case 'lookup-failed':
                    reasonText =
                        _lmUE('lmx.ui.prizeLookupFailed');
                    break;

                case 'empty':
                    reasonText =
                        _lmUE('lmx.ui.prizeEmpty');
                    break;

                default:
                    reasonText =
                        _lmUE('lmx.ui.prizeFailed');
                    break;
            }

            /* an expected state (no prize data for this league), told by the toast below: not an error */
            console.warn(
                '[LM LEAGUES] More Prizes unavailable:',
                resolvedPrizeData
            );

            if (window.toastr) {
                toastr.error(
                    '<b>[' + _lmUE('lmx.ui.tagLeagues') + ']:</b> ' +
                    reasonText
                );
            }

            return false;
        }

        var api =
            resolvedPrizeData.api;

        var officialUser =
            resolvedPrizeData.user;

        /*
         * Keep this object only for compatibility with the existing
         * title-building code below. Its ID is the exact weekly tier
         * supplied by Agar.io (else the leagueName of the player's My League
         * row), not a level-derived approximation.
         */
        var weeklyTierName =
            resolvedPrizeData.userTier ||
            (window._leagueCurrentUserIdentity && window._leagueCurrentUserIdentity.leagueName) ||
            '';

        var officialTier =
            weeklyTierName
                ? {
                    id:
                        weeklyTierName
                }
                : null;

        var officialLeague =
            resolvedPrizeData.league;

        var participantCount =
            resolvedPrizeData.total;

        var officialPrizes =
            resolvedPrizeData.prizes;

        /*
         * Copy only fields returned by Agar.io's official API.
         * No generated quantities or manually resolved rewards.
         */
        var prizes =
            officialPrizes
                .map(/** @param {LmLeaguePrize | null} prize */ function(prize) {
                    if (!prize) {
                        return null;
                    }

                    var price =
                        Number(prize.price);

                    if (
                        !Number.isFinite(price)
                    ) {
                        return null;
                    }

                    var currency =
                        String(
                            prize.currency || ''
                        ).toLowerCase();

                    if (
                        currency !== 'coin' &&
                        currency !== 'dna'
                    ) {
                        console.warn(
                            '[LM LEAGUES] Unknown official prize currency:',
                            prize
                        );
                    }

                    return {
                        place:
                            String(
                                prize.place || ''
                            ),

                        price:
                            price,

                        currency:
                            currency,

                        positionFrom:
                            Number(
                                prize.positionFrom
                            ),

                        positionTo:
                            Number(
                                prize.positionTo
                            )
                    };
                })
                .filter(Boolean);

        if (prizes.length === 0) {
            if (window.toastr) {
                toastr.error(
                    '<b>[' + _lmUE('lmx.ui.tagLeagues') + ']:</b> ' + _lmUE('lmx.ui.prizeInvalid')
                );
            }

            return false;
        }

        var userCountry =
            (
                officialUser &&
                (
                    officialUser.country ||
                    officialUser.countryCode
                )
            ) ||
            (
                window.application &&
                window.application.user &&
                window.application.user.country
            ) ||
            'us';

        var safeCountry =
            window._escapeLeagueHtmlText(
                String(userCountry)
            ).toUpperCase();

        var officialTierId =
            officialTier &&
            officialTier.id
                ? String(
                    officialTier.id
                ).trim()
                : '';

        var tierTitle =
            officialTierId
                ? officialTierId
                    .replace(/_/g, ' ')
                    .trim()
                : '';
        /* the tier id comes from Agar.io (gold_league, silver...): its name stays, the word League is translated */
        tierTitle = tierTitle.replace(/\s*\bleague$/i, '');
        tierTitle = tierTitle
            ? _lmUR('lmx.ui.tierLeague', [tierTitle.charAt(0).toUpperCase() + tierTitle.slice(1)])
            : _lmUR('lmx.ui.myLeague');

        var title;

        switch (currentTab) {
            case 2:
                title =
                    _lmUR('lmx.ui.countryLeague', [safeCountry]);
                break;

            case 3:
                title =
                    _lmUR('lmx.ui.worldLeague');
                break;

            case 4:
                title =
                    _lmUR('lmx.ui.friendsLeague');
                break;

            case 1:
            default:
                title =
                    tierTitle;
                break;
        }

        var gradient;

        switch (currentTab) {
            case 2:
                gradient =
                    'linear-gradient(135deg, #7b1fa2 0%, #4527a0 100%)';
                break;

            case 3:
                gradient =
                    'linear-gradient(135deg, #1565c0 0%, #0277bd 100%)';
                break;

            case 4:
                gradient =
                    'linear-gradient(135deg, #1976d2 0%, #0288d1 100%)';
                break;

            case 1:
            default:
                gradient =
                    'linear-gradient(135deg, #d32f2f 0%, #7b1fa2 100%)';
                break;
        }

        var oldModal =
            document.getElementById(
                'lm-prizes-modal'
            );

        if (oldModal) {
            oldModal.remove();
        }

        var modal =
            document.createElement('div');

        modal.id =
            'lm-prizes-modal';

        modal.className =
            'lm-modal-overlay';

        modal.style.zIndex =
            '1000000';

        modal.addEventListener(
            'click',
            function(event) {
                if (event.target === modal) {
                    modal.remove();
                }
            }
        );

        var rowsHtml = '';

        prizes.forEach(/** @param {LmLeaguePrize} prize */ function(prize) {
            var safePlace =
                window._escapeLeagueHtmlText(
                    prize.place
                );

            var safePrice =
                window._escapeLeagueHtmlText(
                    prize.price.toLocaleString()
                );

            /*
             * Use the same sprite classes as the original Agar.io
             * More Prizes component.
             */
            var currencyHtml = '';

            if (prize.currency === 'coin') {
                currencyHtml =
                    '<i class="Coins_S sprite-common coins"></i>';
            } else if (
                prize.currency === 'dna'
            ) {
                currencyHtml =
                    '<i class="DNA_S sprite-common dna"></i>';
            }

            rowsHtml +=
                '<div style="' +
                    'display:flex;' +
                    'align-items:center;' +
                    'justify-content:space-between;' +
                    'padding:12px 20px;' +
                    'margin-bottom:6px;' +
                    'border-radius:var(--lm-radius,6px);' +
                    'background:rgba(255,255,255,0.05);' +
                    'border:1px solid rgba(255,255,255,0.08);' +
                '">' +
                    '<div style="' +
                        'font-weight:800;' +
                        'font-size:14px;' +
                        'color:' +
                            theme.tc +
                        ';' +
                        'min-width:160px;' +
                    '">' +
                        safePlace +
                    '</div>' +

                    '<div style="' +
                        'font-weight:800;' +
                        'font-size:16px;' +
                        'color:#ffd700;' +
                        'display:flex;' +
                        'align-items:center;' +
                        'gap:6px;' +
                    '">' +
                        '<span>' +
                            safePrice +
                        '</span>' +
                        currencyHtml +
                    '</div>' +
                '</div>';
        });

        modal.innerHTML =
            '<div class="lm-modal-container" style="' +
                'background:' + // i18n-ok: CSS, not text
                    theme.pc +
                ';' +
                'width:480px;' +
            '">' +

                '<div class="lm-modal-header" style="' +
                    'background:' + // i18n-ok: CSS, not text
                        gradient +
                    ';' +
                    'padding:14px 20px;' +
                    'border-bottom:1px solid rgba(255,255,255,0.15);' +
                '">' +
                    '<div style="' +
                        'width:100%;' +
                        'text-align:center;' +
                        'position:relative;' +
                    '">' +
                        '<span style="' +
                            'font-size:17px;' +
                            'font-weight:900;' +
                            'color:#fff;' +
                            'text-transform:uppercase;' +
                            'letter-spacing:1px;' +
                            'text-shadow:0 2px 4px rgba(0,0,0,0.5);' +
                        '">' +
                            window._escapeLeagueHtmlText(
                                title
                            ) +
                        '</span>' +

                        '<button ' +
                            'type="button" ' +
                            'aria-label="' + _lmUE('close') + '" ' +
                            'class="lm-modal-close" ' +
                            'style="' +
                                'position:absolute;' +
                                'right:0;' +
                                'top:-4px;' +
                                'color:#fff;' +
                            '"' +
                        '>&times;</button>' +
                    '</div>' +
                '</div>' +

                '<div class="lm-modal-body" style="' +
                    'padding:20px;' +
                    'max-height:420px;' +
                    'overflow-y:auto;' +
                '">' +
                    '<div style="' +
                        'text-align:center;' +
                        'margin-bottom:16px;' +
                    '">' +
                        '<span class="list-prizes-icon sprite"></span>' +
                        '<div style="' +
                            'font-size:16px;' +
                            'font-weight:800;' +
                            'color:' +
                                theme.tc +
                            ';' +
                        '">' +
                            _lmUE('lmx.ui.prizes') +
                        '</div>' +
                    '</div>' +

                    rowsHtml +
                '</div>' +

                '<div style="' +
                    'padding:12px 20px;' +
                    'text-align:center;' +
                    'background:' +
                        theme.pc2 +
                    ';' +
                    'border-top:1px solid rgba(255,255,255,0.1);' +
                '">' +
                    '<button ' +
                        'type="button" ' +
                        'class="btn lm-prizes-close-button" ' +
                        'style="' +
                            'background:' +
                                theme.b1 +
                            ';' +
                            'color:' +
                                theme.btc +
                            ';' +
                            'font-weight:800;' +
                            'padding:8px 24px;' +
                            'border-radius:var(--lm-radius,6px);' +
                            'border:none;' +
                            'cursor:pointer;' +
                        '"' +
                    '>' +
                        _lmUE('close') +
                    '</button>' +
                '</div>' +
            '</div>';

        /* the markup above has it */
        /** @type {Element} */ (modal
            .querySelector(
                '.lm-modal-close'
            ))
            .addEventListener(
                'click',
                function() {
                    modal.remove();
                }
            );

        /* the markup above has it */
        /** @type {Element} */ (modal
            .querySelector(
                '.lm-prizes-close-button'
            ))
            .addEventListener(
                'click',
                function() {
                    modal.remove();
                }
            );

        document.body.appendChild(
            modal
        );

        console.log(
            '[LM LEAGUES] Rendered official Agar.io prizes:',
            {
                league:
                    officialLeague,

                participantCount:
                    participantCount,

                prizes:
                    prizes
            }
        );

        return true;
    }

    /** @param {unknown} [tabType] 1..4 (default: the open tab) */
    function showLastWeekResultsModal(tabType) {
        injectStyles();
        var requestedLastWeekTab = Number(
            tabType || window.currentLeagueTab || 1
        );
        window._lastWeekLeagueTab =
            requestedLastWeekTab === 2 ||
            requestedLastWeekTab === 3 ||
            requestedLastWeekTab === 4
                ? requestedLastWeekTab
                : 1;
        var t = getTheme();
        var userLevel = (window.application && window.application.user && window.application.user.level) || 101;
        var myTier = window.getLeagueTierFromLevel(userLevel);

        var old = document.getElementById('lm-lastweek-modal');
        if (old) old.remove();

        // Start a new Last Week modal generation.
        window._lastWeekModalToken =
            (window._lastWeekModalToken || 0) + 1;
        var lastWeekRequestToken = window._lastWeekModalToken;
        if (window._lastWeekTimeoutTimer) {
            clearTimeout(window._lastWeekTimeoutTimer);
            window._lastWeekTimeoutTimer = null;
        }

        var modal = document.createElement('div');
        modal.id = 'lm-lastweek-modal';
        modal.className = 'lm-modal-overlay';
        modal.style.zIndex = '1000000';
        modal.addEventListener('click', function(e) { if (e.target === modal) modal.remove(); });

        var title = _lmUE('lmx.ui.weeklyResults');
        var gradient = myTier ? myTier.gradient : 'linear-gradient(135deg, #d32f2f 0%, #7b1fa2 100%)';

        modal.innerHTML = `
            <div class="lm-modal-container" style="background: ${t.pc}; width: 520px;">
                <div class="lm-modal-header" style="background: ${gradient}; padding: 14px 20px; border-bottom: 1px solid rgba(255,255,255,0.15);">
                    <div style="width: 100%; text-align: center; position: relative;">
                        <span style="font-size: 17px; font-weight: 900; color: #fff; text-transform: uppercase; letter-spacing: 1px; text-shadow: 0 2px 4px rgba(0,0,0,0.5);">${title}</span>
                        <button type="button" aria-label="${_lmUE('close')}" class="lm-modal-close" style="position: absolute; right: 0; top: -4px; color: #fff;" onclick="document.getElementById('lm-lastweek-modal').remove();">&times;</button>
                    </div>
                </div>

                <div id="lm-lastweek-content" class="lm-modal-body" style="padding: 20px; min-height: 200px; display: flex; align-items: center; justify-content: center;">
                    <div data-loading="true" style="text-align: center; color: ${t.tc2}; font-size: 14px;">
                        <div style="font-size: 24px; margin-bottom: 10px;">⏳</div>
                        ${_lmUE('lmx.ui.loadingLastWeek')}
                    </div>
                </div>

                <div style="padding: 12px 20px; text-align: center; background: ${t.pc2}; border-top: 1px solid rgba(255,255,255,0.1);">
                    <button class="btn" onclick="document.getElementById('lm-lastweek-modal').remove();" style="background: ${t.b1}; color: ${t.btc}; font-weight: 800; padding: 8px 24px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('close')}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        // Check if we already have cached last week data
        if (window.lastWeekLeaguesResponse) {
            window._renderLastWeekContent(window.lastWeekLeaguesResponse);
            // Refresh in the background (e.g. after the weekly reset); the
            // leaguesInfoUpdate listener re-renders this modal when it lands.
            try {
                window._lmSendLeaguesRequest(2);
            } catch (lastWeekRefreshError) {}
        } else {
            // Request last week data from server (type=2).
            var lastWeekRequestWasSent = false;
            var lastWeekRequestDelayMs = 0;
            try {
                lastWeekRequestDelayMs = window._lmSendLeaguesRequest(2);
                lastWeekRequestWasSent = lastWeekRequestDelayMs >= 0;
            } catch (lastWeekRequestError) {
                console.warn(
                    '[LM] Last Week leagues request failed:',
                    lastWeekRequestError
                );
                lastWeekRequestWasSent = false;
            }

            if (
                window._lastWeekModalToken !== lastWeekRequestToken
            ) {
                return;
            }

            // A synchronously dispatched accepted response already rendered.
            if (window.lastWeekLeaguesResponse) {
                return;
            }

            if (!lastWeekRequestWasSent) {
                var failedContentArea = document.getElementById(
                    'lm-lastweek-content'
                );
                if (failedContentArea) {
                    failedContentArea.innerHTML = `
                        <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 15px; font-weight: 600; line-height: 1.6;">
                            <div style="font-size: 24px; margin-bottom: 10px;">⚠️</div>
                            ${_lmUE('lmx.ui.lastWeekRequestFailed')}
                        </div>
                    `;
                }
                return;
            }

            /*
             * A timeout is not an empty official response.
             * Keep transport failure separate from the genuine Agar.io
             * "no results last week" state.
             */
            window._lastWeekTimeoutTimer = setTimeout(function() {
                if (
                    window._lastWeekModalToken !== lastWeekRequestToken
                ) {
                    return;
                }

                window._lastWeekTimeoutTimer = null;

                var contentArea = document.getElementById(
                    'lm-lastweek-content'
                );

                if (
                    contentArea &&
                    contentArea.querySelector('[data-loading]')
                ) {
                    contentArea.innerHTML = `
                        <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 15px; font-weight: 600; line-height: 1.6;">
                            <div style="font-size: 24px; margin-bottom: 10px;">⚠️</div>
                            ${_lmUE('lmx.ui.weeklyResultsFailed')}
                            <div style="margin-top: 14px;"><button class="btn" onclick="window.showLastWeekResultsModal(window._lastWeekLeagueTab);" style="background: ${t.b1}; color: ${t.btc}; font-weight: 800; padding: 6px 20px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('retry')}</button></div>
                        </div>
                    `;
                }
            }, 5000 + lastWeekRequestDelayMs);
        }
    }

    // Helper: render "no results" message matching original agar.io
    function _renderLastWeekNoResults() {
        var t = getTheme();
        var contentArea = document.getElementById('lm-lastweek-content');
        if (!contentArea) return;
        contentArea.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 15px; font-weight: 600; line-height: 1.6;">
                ${_lmUR('lmx.ui.noTrophiesLastWeek')}
            </div>
        `;
    }

    // Helper: render real last week data into the modal
    /** @param {LmLeagueResponse | null | undefined} data the last week response */
    function _renderLastWeekContent(data) {
        var t = getTheme();
        var contentArea = document.getElementById('lm-lastweek-content');
        if (!contentArea) return;

        data = data || {};

        var entries = [];
        var hasLastWeekRequestType =
            data.leagueRequestType !== undefined &&
            data.leagueRequestType !== null;

        var lastWeekResponseRequestType =
            Number(data.leagueRequestType);

        if (
            hasLastWeekRequestType &&
            lastWeekResponseRequestType !== 2
        ) {
            console.warn(
                '[LM] Refusing non-last-week response in Weekly Results:',
                data.leagueRequestType
            );
            return;
        }

        /*
         * Match original Agar.io:
         * show the global no-results state only when every last-week
         * leaderboard category is empty.
         */
        var leagueEntries =
            Array.isArray(data.league) ? data.league : [];

        var friendsEntries =
            Array.isArray(data.friends) ? data.friends : [];

        var countryEntries =
            Array.isArray(data.country) ? data.country : [];

        var worldEntries =
            Array.isArray(data.world) ? data.world : [];

        var totalLastWeekResults =
            leagueEntries.length +
            friendsEntries.length +
            countryEntries.length +
            worldEntries.length;

        if (hasLastWeekRequestType && totalLastWeekResults === 0) {
            window._renderLastWeekNoResults();
            return;
        }

        var selectedLastWeekTab = Number(
            window._lastWeekLeagueTab ||
            window.currentLeagueTab ||
            1
        );

        if (
            selectedLastWeekTab !== 2 &&
            selectedLastWeekTab !== 3 &&
            selectedLastWeekTab !== 4
        ) {
            selectedLastWeekTab = 1;
        }

        var selectedOfficialEntries =
            selectedLastWeekTab === 2
                ? countryEntries
                : (
                    selectedLastWeekTab === 3
                        ? worldEntries
                        : (
                            selectedLastWeekTab === 4
                                ? friendsEntries
                                : leagueEntries
                        )
                );

        entries = selectedOfficialEntries.map(/** @param {LmLeagueEntry | null} entry @param {number} index */ function(entry, index) {
            if (!entry) {
                return null;
            }

            var officialUserId =
                entry.userId || '';

            return {
                displayName:
                    entry.displayName ||
                    '',

                userId:
                    officialUserId,

                id:
                    officialUserId,

                uid:
                    officialUserId,

                isUser:
                    entry.isUser === true,

                isCurrentUser:
                    entry.isCurrentUser ===
                    true,

                level:
                    entry.level,

                country:
                    entry.countryCode ||
                    'us',

                icon:
                    typeof window
                        ._normalizeLeagueAvatarUrl ===
                        'function'
                        ? window
                            ._normalizeLeagueAvatarUrl(
                                entry.avatarUrl
                            )
                        : (
                            typeof entry.avatarUrl ===
                                'string' &&
                            entry.avatarUrl.trim()
                                ? entry.avatarUrl.trim()
                                : 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png'
                        ),

                rank:
                    entry.rank !== undefined
                        ? entry.rank
                        : index + 1,

                score:
                    entry.trophies !== undefined
                        ? entry.trophies
                        : 0,

                leagueName:
                    entry.leagueName ||
                    ''
            };
        }).filter(Boolean);

        /*
         * At least one category has results, but the selected category
         * is empty. This is not the global "you earned no trophies"
         * condition.
         */
        if (entries.length === 0) {
            contentArea.innerHTML = `
                <div style="text-align: center; padding: 40px 20px; color: ${t.tc2}; font-size: 15px; font-weight: 600; line-height: 1.6;">
                    ${_lmUE('lmx.ui.noResultsForBoard')}
                </div>
            `;
            return;
        }

        var currentUser = (window.application && window.application.user) || {};
        var currentUserName = currentUser.displayName || window.agarioProfileName || _lmUR('lmx.ui.you');

        var html = '';
        var validCount = 0;

        entries.forEach(/** @param {LmLeagueEntry | null} entry @param {number} idx */ function(entry, idx) {
            if (!entry || (!entry.displayName && !entry.id && !entry.uid)) return;
            validCount++;
            var rankNum = entry.rank || validCount;
            var isUser = window._isLeagueCurrentUser(
                entry,
                currentUserName,
                (
                    hasLastWeekRequestType &&
                    lastWeekResponseRequestType === 2
                )
            );

            var name = entry.displayName || entry.id || _lmUR('lmx.ui.playerN', [rankNum]);
            var score = entry.score !== undefined ? entry.score.toLocaleString() : (entry.winnings !== undefined ? entry.winnings.toLocaleString() : (entry.trophies !== undefined ? entry.trophies.toLocaleString() : '0'));
            var icon =
                typeof window._normalizeLeagueAvatarUrl ===
                'function'
                    ? window._normalizeLeagueAvatarUrl(
                        entry.icon || entry.avatar
                    )
                    : 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png';
            var country =
                window._normalizeLeagueCountryCode(
                    entry.country ||
                    entry.countryCode
                );
            var level = entry.level || 100;

            var rankBadge = '';
            if (rankNum === 1) {
                rankBadge = '<div style="width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #ffd700, #ff8f00); color: #000; font-weight: 900; font-size: 13px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(255,215,0,0.4);">1</div>';
            } else if (rankNum === 2) {
                rankBadge = '<div style="width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #e0e0e0, #757575); color: #000; font-weight: 900; font-size: 13px; display: flex; align-items: center; justify-content: center;">2</div>';
            } else if (rankNum === 3) {
                rankBadge = '<div style="width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #ff8a65, #d84315); color: #fff; font-weight: 900; font-size: 13px; display: flex; align-items: center; justify-content: center;">3</div>';
            } else {
                rankBadge = '<div style="padding: 3px 8px; border-radius:var(--lm-radius,6px); background: ' + t.b1 + '; color: ' + t.btc + '; font-weight: 800; font-size: 12px;">#' + window._escapeLeagueHtmlText(String(rankNum)) + '</div>';
            }

            var rowBg = isUser ? 'background: rgba(0, 230, 118, 0.15); border: 2px solid #00e676;' : 'background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06);';

            html += '<div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; margin-bottom: 6px; border-radius:var(--lm-radius,6px); ' + rowBg + '">';
            html += '<div style="width: 60px;">' + rankBadge + '</div>';
            html += '<div style="flex: 1; display: flex; align-items: center; gap: 10px;">';
            html += '<img src="' + icon + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width: 30px; height: 30px; border-radius: 50%; object-fit: cover; border: 1px solid rgba(255,255,255,0.2);" onerror="this.onerror=null; this.src=\'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png\';">';
            html += '<span style="background: #00e676; color: #000; font-size: 10px; font-weight: 900; border-radius: 50%; width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center;">' + window._escapeLeagueHtmlText(String(level)) + '</span>';
            html += '<span class="country-icon flag-icon flag-icon-' + country + '" style="border-radius:var(--lm-radius-s,4px);"></span>';
            html += '<span style="font-weight: 700; color: ' + (isUser ? '#00e676' : t.tc) + '; font-size: 13px;">' + window._escapeLeagueHtmlText(name) + '</span>';
            html += '</div>';
            html += '<div style="width: 100px; text-align: right; font-weight: 800; color: ' + (isUser ? '#00e676' : t.tc) + '; font-size: 13px; display: flex; align-items: center; justify-content: flex-end; gap: 6px;">' + window._escapeLeagueHtmlText(String(score)) + ' <i class="fa fa-trophy" style="color: ' + t.mc + ';"></i></div>';
            html += '</div>';
        });

        contentArea.style.display = 'block';
        contentArea.style.maxHeight = '420px';
        contentArea.style.overflowY = 'auto';
        contentArea.innerHTML = html;
    }

    // Leagues Information "?" modal — matches original agar.io "World Information" popup
    function showLeaguesInfoModal() {
        injectStyles();
        var t = getTheme();

        var old = document.getElementById('lm-leaguesinfo-modal');
        if (old) old.remove();

        var modal = document.createElement('div');
        modal.id = 'lm-leaguesinfo-modal';
        modal.className = 'lm-modal-overlay';
        modal.style.zIndex = '1000000';
        modal.addEventListener('click', function(e) { if (e.target === modal) modal.remove(); });

        modal.innerHTML = `
            <div class="lm-modal-container" style="background: ${t.pc}; width: 480px;">
                <div class="lm-modal-header" style="background: ${t.pc2}; padding: 14px 20px; border-bottom: 1px solid rgba(255,255,255,0.1);">
                    <div style="width: 100%; text-align: center; position: relative;">
                        <span style="font-size: 17px; font-weight: 900; color: ${t.tc};">${_lmUE('lmx.ui.worldInformation')}</span>
                        <button type="button" aria-label="${_lmUE('close')}" class="lm-modal-close" style="position: absolute; right: 0; top: -4px; color: ${t.tc};" onclick="document.getElementById('lm-leaguesinfo-modal').remove();">&times;</button>
                    </div>
                </div>

                <div style="display: flex; padding: 12px 20px 0 20px; gap: 8px;">
                    <button id="lm-info-tab-rules" onclick="window._switchLeaguesInfoTab('rules')" style="flex: 1; padding: 10px; border-radius:var(--lm-radius,6px); font-weight: 800; font-size: 14px; cursor: pointer; border: 2px solid ${t.b1}; background: ${t.b1}; color: ${t.btc};">${_lmUE('lmx.ui.rules')}</button>
                    <button id="lm-info-tab-trophies" onclick="window._switchLeaguesInfoTab('trophies')" style="flex: 1; padding: 10px; border-radius:var(--lm-radius,6px); font-weight: 800; font-size: 14px; cursor: pointer; border: 2px solid ${t.b2}; background: transparent; color: ${t.tc};">${_lmUE('lmx.ui.trophies')}</button>
                </div>

                <div id="lm-info-content" class="lm-modal-body" style="padding: 24px 30px; min-height: 180px; text-align: center;">
                </div>

                <div style="padding: 12px 20px; text-align: center; background: ${t.pc2}; border-top: 1px solid rgba(255,255,255,0.1);">
                    <button class="btn" onclick="document.getElementById('lm-leaguesinfo-modal').remove();" style="background: ${t.b1}; color: ${t.btc}; font-weight: 800; padding: 8px 24px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('close')}</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        window._switchLeaguesInfoTab('rules');
    }

    /** @param {string} tab 'rules' or 'trophies' */
    function _switchLeaguesInfoTab(tab) {
        var t = getTheme();
        var content = document.getElementById('lm-info-content');
        var rulesBtn = document.getElementById('lm-info-tab-rules');
        var trophiesBtn = document.getElementById('lm-info-tab-trophies');
        if (!content || !rulesBtn || !trophiesBtn) return;

        if (tab === 'rules') {
            rulesBtn.style.background = t.b1;
            rulesBtn.style.color = t.btc;
            rulesBtn.style.borderColor = t.b1;
            trophiesBtn.style.background = 'transparent';
            trophiesBtn.style.color = t.tc;
            trophiesBtn.style.borderColor = t.b2;

            content.innerHTML = '<div style="color: ' + t.tc + '; font-size: 14px; line-height: 1.8; font-weight: 600;">' +
                _lmUR('lmx.ui.rulesText') +
                '</div>';
        } else {
            trophiesBtn.style.background = t.b1;
            trophiesBtn.style.color = t.btc;
            trophiesBtn.style.borderColor = t.b1;
            rulesBtn.style.background = 'transparent';
            rulesBtn.style.color = t.tc;
            rulesBtn.style.borderColor = t.b2;

            content.innerHTML = '<div style="color: ' + t.tc + '; font-size: 14px; line-height: 1.8; font-weight: 600;">' +
                _lmUR('lmx.ui.trophiesText') +
                '<div style="display: flex; align-items: center; justify-content: center; gap: 20px; margin-top: 20px;">' +
                '<div style="font-size: 48px;">🧪</div>' +
                '<div style="font-size: 32px; color: ' + t.mc + ';">➤</div>' +
                '<div style="font-size: 48px;">🏆</div>' +
                '</div>' +
                '</div>';
        }
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.leagues.showMorePrizesModal      = showMorePrizesModal;
    LM.leagues.showLastWeekResultsModal = showLastWeekResultsModal;
    LM.leagues._renderLastWeekNoResults = _renderLastWeekNoResults;
    LM.leagues._renderLastWeekContent   = _renderLastWeekContent;
    LM.leagues.showLeaguesInfoModal     = showLeaguesInfoModal;
    LM.leagues._switchLeaguesInfoTab    = _switchLeaguesInfoTab;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, Function>} */
    var globals = {
        showMorePrizesModal:      showMorePrizesModal,
        showLastWeekResultsModal: showLastWeekResultsModal,
        _renderLastWeekNoResults: _renderLastWeekNoResults,
        _renderLastWeekContent:   _renderLastWeekContent,
        showLeaguesInfoModal:     showLeaguesInfoModal,
        _switchLeaguesInfoTab:    _switchLeaguesInfoTab
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window[name] === 'undefined') {
            window[name] = globals[name];
        }
    });
})();
