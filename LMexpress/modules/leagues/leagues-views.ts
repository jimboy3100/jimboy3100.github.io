// @ts-check
/* Legend Mod — Weekly Leagues secondary views: More Prizes, Last Week Results,
 * and League Information modals (extracted from LMexpress/lm_extended_ui.js L2837-3809).
 *
 * Exposes on LM.leagues and window.*:
 *   showMorePrizesModal, showLastWeekResultsModal,
 *   _renderLastWeekNoResults, _renderLastWeekContent, _renderLastWeekStatus,
 *   showLeaguesInfoModal, _switchLeaguesInfoTab
 *
 * #227: the windows open and close through leagues-modal.js's _openLeagueDialog (a dialog with its
 * title, focus kept inside and given back, Esc and backdrop); the rows are the one board projection of
 * leagues-core.js (_projectLeagueBoard / _leagueRowsHtml) and the prizes its validated schedule.
 *
 * Depends on: LM namespace (_namespace.js),
 *             LM.theme.getModalTheme & LM.ui.ensureModalCSS (modal-chrome.js),
 *             _lmUR / _lmUE (i18n), leagues-core.js, leagues-modal.js (at call time)
 */
(function () {
    'use strict';
    if (window._lmLeaguesViewsLoaded) return;
    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.leagues present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { leagues: window.LM.leagues || {} });
    /* Canonical owners (modal-chrome.js loads before leagues-views.js in lm_extended_ui.js); #227 L7-01: the
     * loaded flag only after them */
    if (!LM.theme || !LM.theme.getModalTheme || !LM.ui || !LM.ui.ensureModalCSS || !LM.ui.closeModalOverlay) throw new Error('leagues-views.js: theme/modal-chrome.js loads first');
    var closeOverlay = LM.ui.closeModalOverlay;
    window._lmLeaguesViewsLoaded = true;
    var getTheme = LM.theme.getModalTheme;
    var injectStyles = LM.ui.ensureModalCSS;
    var _lmUR = window._lmUR;
    var _lmUE = window._lmUE;
    var RESPONSE_MS = 5000;
    var TAB_GRADIENTS: Record<number, string> = {
        2: 'linear-gradient(135deg, #7b1fa2 0%, #4527a0 100%)',
        3: 'linear-gradient(135deg, #1565c0 0%, #0277bd 100%)',
        4: 'linear-gradient(135deg, #1976d2 0%, #0288d1 100%)'
    };
    function tabOf(value: unknown): number {
        var n = Number(value);
        return n === 2 || n === 3 || n === 4 ? n : 1;
    }
    /* the board's scope, said in the window (#227 L5-08: last week's window did not say which board) */
    function scopeLabel(tab: number): string {
        return tab === 2 ? _lmUR('lmx.ui.country') : (tab === 3 ? _lmUR('lmx.ui.world') : (tab === 4 ? _lmUR('friends') : _lmUR('lmx.ui.myLeague')));
    }
    /* the header colours: a tab's own, or the neutral ones for My League (#227 L1-04: the account level
     * picked a tier gradient that was not the weekly tier) */
    function headerGradient(tab: number): string {
        return TAB_GRADIENTS[tab] || window.getLeagueTierFromLevel(null).gradient || 'linear-gradient(135deg, #37474f 0%, #263238 100%)';
    }
    /* the window shell: title (labelled), body, a Close button; opened through _openLeagueDialog */
    function openWindow(id: string, title: string, subtitle: string, gradient: string, bodyId: string, bodyHtml: string, onClose?: () => void): HTMLElement {
        injectStyles();
        window._ensureLeagueCSS();
        var t = getTheme();
        /* an open one closes through the one close route (modal-chrome.js, #232 ARCH-05): its close callback once */
        closeOverlay(document.getElementById(id), 'owner', true);
        var modal = document.createElement('div');
        modal.id = id;
        modal.className = 'lm-modal-overlay';
        modal.style.zIndex = '1000000';
        /* #227 L6-02/03: the shared surface; the body scrolls in the window's own height (no 420px cap) */
        modal.innerHTML =
            '<div class="lm-modal-container lm-lg-box" style="width:520px;">' +
                '<div class="lm-modal-header" style="background:' + gradient + ';">' + // i18n-ok: CSS, not text
                    '<div class="lm-lg-head-row">' +
                        '<div style="min-width:0;">' +
                            '<h2 id="' + id + '-title" class="lm-lg-title" tabindex="-1" style="color:#fff;">' + window._escapeLeagueHtmlText(title) + '</h2>' +
                            (subtitle ? '<div class="lm-lg-sub" style="color:rgba(255,255,255,0.85);">' + window._escapeLeagueHtmlText(subtitle) + '</div>' : '') +
                        '</div>' +
                        '<button type="button" aria-label="' + _lmUE('close') + '" title="' + _lmUE('close') + '" class="lm-modal-close" data-lm-close="1" style="color:#fff;">&times;</button>' +
                    '</div>' +
                '</div>' +
                '<div id="' + bodyId + '" class="lm-modal-body" style="padding:16px;">' + bodyHtml + '</div>' +
                '<div class="lm-modal-footer" style="padding:12px 20px;text-align:center;">' +
                    '<button type="button" class="btn lm-lg-btn" data-lm-close="1" style="background:' + t.b1 + ';color:' + t.btc + ';padding:8px 24px;">' + _lmUE('close') + '</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(modal);
        window._openLeagueDialog(modal, onClose);
        var heading = document.getElementById(id + '-title');
        if (heading) { try { heading.focus({ preventScroll: true }); } catch (focusError) { } }
        return modal;
    }
    function noteHtml(icon: string, messageHtml: string, retryCall?: string): string {
        var t = getTheme();
        return '<div class="lm-lg-note" role="status" style="color:' + t.tc2 + ';">' +
            (icon ? '<div style="font-size:24px;margin-bottom:10px;" aria-hidden="true">' + icon + '</div>' : '') +
            messageHtml +
            (retryCall ? '<div style="margin-top:14px;"><button type="button" class="btn lm-lg-btn" onclick="' + retryCall + '" style="background:' + t.b1 + ';color:' + t.btc + ';">' + _lmUE('retry') + '</button></div>' : '') +
            '</div>';
    }
    /* 1..4 (default: the open tab) */
    function showMorePrizesModal(tabType?: unknown): boolean {
        var currentTab = tabOf(tabType || window.currentLeagueTab || 1);
        /*
         * Follow the original Agar.io prize path:
         *   current response -> exact weekly userTier -> selected category -> records length or 100
         *   -> official MiniclipAPI.getLeaguesPrizes(), validated (_normalizeLeaguePrizeSchedule)
         */
        var resolvedPrizeData = window._resolveOfficialLeaguePrizeData(currentTab, window.currentLeaguesResponse);
        var weeklyTierName = String(resolvedPrizeData.userTier || '').replace(/_/g, ' ').trim().replace(/\s*\bleague$/i, '');
        /* the tier name comes from Agar.io (gold_league, silver...): its name stays, the word League is translated */
        var tierTitle = weeklyTierName
            ? _lmUR('lmx.ui.tierLeague', [weeklyTierName.charAt(0).toUpperCase() + weeklyTierName.slice(1)])
            : _lmUR('lmx.ui.myLeague');
        var appUser = (window.application && window.application.user) || {};
        var country = window._normalizeLeagueCountryCode(appUser['country'] || appUser['countryCode']);
        var title = currentTab === 2
            ? (country ? _lmUR('lmx.ui.countryLeague', [country.toUpperCase()]) : _lmUR('lmx.ui.country'))
            : (currentTab === 3 ? _lmUR('lmx.ui.worldLeague') : (currentTab === 4 ? _lmUR('lmx.ui.friendsLeague') : tierTitle));
        var t = getTheme();
        var bodyHtml = '';
        if (!resolvedPrizeData.ok) {
            var reasonKey = 'lmx.ui.prizeFailed';
            switch (resolvedPrizeData.reason) {
                case 'api-unavailable': reasonKey = 'lmx.ui.prizeApiUnavailable'; break;
                case 'tier-unavailable': reasonKey = 'lmx.ui.prizeTierUnavailable'; break;
                case 'lookup-failed': reasonKey = 'lmx.ui.prizeLookupFailed'; break;
                case 'empty': reasonKey = 'lmx.ui.prizeEmpty'; break;
                case 'invalid': case 'unsupported': reasonKey = 'lmx.ui.prizeInvalid'; break;
            }
            /* an expected state (no prize data for this league): its reason only, not the API object
             * or the board rows (#227 L5-11); said in the window, not only in a passing toast (L5-01) */
            console.warn('[LM LEAGUES] More Prizes unavailable:', resolvedPrizeData.reason, resolvedPrizeData.league || '');
            bodyHtml = noteHtml('🎁', _lmUE(reasonKey));
        } else {
            var rowsHtml = '';
            (resolvedPrizeData.prizes as LmLeaguePrizeRow[]).forEach(function (prize) {
                rowsHtml += '<div class="lm-lg-row" role="listitem" style="grid-template-columns:minmax(0,1fr) auto;">' +
                    '<div style="font-weight:800;color:' + t.tc + ';">' + window._escapeLeagueHtmlText(prize.place) + '</div>' +
                    '<div class="lm-lg-score" style="color:#ffd700;font-size:15px;"><bdi dir="ltr">' +
                        window._escapeLeagueHtmlText(prize.price.toLocaleString()) + '</bdi> ' + window._leagueCurrencyHtml(prize.currency) +
                    '</div>' +
                '</div>';
            });
            bodyHtml =
                '<div style="text-align:center;margin-bottom:14px;">' +
                    '<span class="list-prizes-icon sprite" aria-hidden="true"></span>' +
                    '<div style="font-size:16px;font-weight:800;color:' + t.tc + ';">' + _lmUE('lmx.ui.prizes') + '</div>' +
                '</div>' +
                '<div role="list">' + rowsHtml + '</div>';
        }
        openWindow('lm-prizes-modal', title, currentTab === 1 ? '' : scopeLabel(currentTab), headerGradient(currentTab), 'lm-prizes-content', bodyHtml);
        return resolvedPrizeData.ok;
    }
    /*
     * The Last week window's status line (#227 R01/R04), apart from its rows: rows shown (a cached or a new
     * response) stay, and the line says Updating, a failed refresh (with Retry) or that the weekly reset has
     * passed since they came (with Retry; no request is sent by itself). With no rows shown yet, a failure
     * replaces the waiting note (failKey, with Retry). window._lastWeekRequestState: loading, success,
     * failure, timeout, received (#227 R08: no failure line). The line is rewritten only when its text changes (the reset tick calls this each second).
     */
    var lastWeekShownResetAt = -1; /* -1: no rows shown in the open window; else the reset deadline known when shown */
    var lastWeekLine = '';
    var RETRY_LAST_WEEK = 'window.showLastWeekResultsModal(window._lastWeekLeagueTab);';
    function _renderLastWeekStatus(failKey?: string) {
        var area = document.getElementById('lm-lastweek-content');
        var line = document.getElementById('lm-lastweek-status');
        if (!area || !line) return;
        var state = window._lastWeekRequestState;
        var failed = state === 'failure' || state === 'timeout';
        var html = '';
        if (lastWeekShownResetAt < 0) {
            if (failed && failKey) area.innerHTML = noteHtml('⚠️', _lmUE(failKey), RETRY_LAST_WEEK);
        } else {
            var t = getTheme();
            var stale = lastWeekShownResetAt > 0 && Date.now() >= lastWeekShownResetAt;
            var text = failed ? _lmUE('lmx.ui.lbRefreshFailed') : (stale ? _lmUE('lmx.ui.lbStaleReset') : (state === 'loading' ? _lmUE('lmx.ui.lbUpdating') : ''));
            html = text + (failed || stale
                ? ' <button type="button" class="btn lm-lg-btn" onclick="' + RETRY_LAST_WEEK + '" style="background:' + t.b1 + ';color:' + t.btc + ';">' + _lmUE('retry') + '</button>'
                : '');
        }
        if (html !== lastWeekLine || line.innerHTML !== html) {
            lastWeekLine = html;
            line.innerHTML = html;
        }
    }
    /* rows (or the no-results note) are now shown in the open window */
    function lastWeekShown() {
        lastWeekShownResetAt = Number(window._lmLeaguesResetAt) || 0;
        _renderLastWeekStatus();
    }
    /* 1..4 (default: the open tab) */
    function showLastWeekResultsModal(tabType?: unknown) {
        var lastWeekTab = tabOf(tabType || window.currentLeagueTab || 1);
        window._lastWeekLeagueTab = lastWeekTab;
        // Start a new Last Week modal generation.
        window._lastWeekModalToken = (window._lastWeekModalToken || 0) + 1;
        var lastWeekRequestToken = window._lastWeekModalToken;
        if (window._lastWeekTimeoutTimer) {
            clearTimeout(window._lastWeekTimeoutTimer);
            window._lastWeekTimeoutTimer = null;
        }
        var t = getTheme();
        lastWeekShownResetAt = -1;
        lastWeekLine = '';
        window._lastWeekRequestState = 'loading';
        openWindow('lm-lastweek-modal', _lmUR('lmx.ui.weeklyResults'), scopeLabel(lastWeekTab), headerGradient(lastWeekTab), 'lm-lastweek-body',
            '<div id="lm-lastweek-status" class="lm-lg-status" role="status" aria-live="polite" style="color:' + t.tc2 + ';"></div>' +
            '<div id="lm-lastweek-content">' +
                '<div data-loading="true" class="lm-lg-note" role="status" style="color:' + t.tc2 + ';">' +
                    '<div style="font-size:24px;margin-bottom:10px;" aria-hidden="true">⏳</div>' + _lmUE('lmx.ui.loadingLastWeek') +
                '</div>' +
            '</div>',
            function () {
                /* closing ends this generation's waiting (its answer is still stored when it comes) */
                if (window._lastWeekModalToken === lastWeekRequestToken) window._lastWeekModalToken++;
                if (window._lastWeekTimeoutTimer) clearTimeout(window._lastWeekTimeoutTimer);
                window._lastWeekTimeoutTimer = null;
            });
        /* #227 L3-06/07: the cache of this account and of this week only (one from before the passed
         * reset is two weeks old) */
        var cached = window._hasUsableLastWeekCache();
        if (cached) window._renderLastWeekContent(window.lastWeekLeaguesResponse);
        var heldSnap = window.lastWeekLeaguesResponse;
        /* #227 R01: a failed refresh is said with the cached rows kept (it was silent with a cache) */
        function fail(kind: string, messageKey: string) {
            window._lastWeekRequestState = kind;
            _renderLastWeekStatus(messageKey);
        }
        /* refresh in the background with a cache too; the leaguesInfoUpdate listener re-renders this window.
         * #227 L3-02, L2-08: the answer is waited for from the real send; a refused send offers Retry */
        function onSent(sent: boolean, sentAt: number) {
            if (window._lastWeekModalToken !== lastWeekRequestToken || !document.getElementById('lm-lastweek-modal')) return;
            if (!sent) {
                fail('failure', 'lmx.ui.lastWeekRequestFailed');
                return;
            }
            if (window._lastWeekTimeoutTimer) clearTimeout(window._lastWeekTimeoutTimer);
            /* A timeout is not an empty official response: transport failure stays separate from the
             * genuine Agar.io "no results last week" state. */
            window._lastWeekTimeoutTimer = setTimeout(function () {
                if (window._lastWeekModalToken !== lastWeekRequestToken) return;
                window._lastWeekTimeoutTimer = null;
                /* #227 R08: a checked last-week snapshot came meanwhile that could not be confirmed as this
                 * request's answer (an unrequested refresh): its rows are shown as received, not as a failure */
                if (window.lastWeekLeaguesResponse !== heldSnap && window._hasUsableLastWeekCache()) {
                    window._lastWeekRequestState = 'received';
                    _renderLastWeekStatus();
                    return;
                }
                fail('timeout', 'lmx.ui.weeklyResultsFailed');
            }, Math.max(0, sentAt + RESPONSE_MS - Date.now()));
        }
        try {
            window._lmSendLeaguesRequest(2, onSent);
        } catch (lastWeekRequestError) {
            console.warn('[LM] Last Week leagues request failed:', lastWeekRequestError);
            onSent(false, Date.now());
        }
    }
    /* every last-week board came empty: said neutrally (#227 L6-09: it named a reason the response does not give) */
    function _renderLastWeekNoResults() {
        var contentArea = document.getElementById('lm-lastweek-content');
        if (!contentArea) return;
        contentArea.innerHTML = noteHtml('', _lmUE('lmx.ui.noPreviousResults'));
        lastWeekShown();
    }
    /* the last week response, rendered with the one board projection of the selected scope */
    function _renderLastWeekContent(data: LmLeagueResponse | null | undefined) {
        var contentArea = document.getElementById('lm-lastweek-content');
        if (!contentArea) return;
        data = data || {};
        /* #227 L5-07: only a typed last-week response (untyped rows were accepted as last week) */
        if (Number(data.leagueRequestType) !== 2) {
            console.warn('[LM] Refusing non-last-week response in Weekly Results:', data.leagueRequestType);
            return;
        }
        /* Match original Agar.io: the global no-results state only when every last-week board is empty. */
        var boards = [data.league, data.country, data.world, data.friends];
        var total = 0;
        boards.forEach(function (rows) { if (Array.isArray(rows)) total += rows.length; });
        if (total === 0) {
            window._renderLastWeekNoResults();
            return;
        }
        var tab = tabOf(window._lastWeekLeagueTab || window.currentLeagueTab || 1);
        var board = window._projectLeagueBoard(tab === 2 ? data.country : (tab === 3 ? data.world : (tab === 4 ? data.friends : data.league)));
        if (board.state === 'rows') {
            contentArea.innerHTML = '<div role="list">' + window._leagueRowsHtml(board) + '</div>';
        } else if (board.state === 'invalid') {
            contentArea.innerHTML = noteHtml('', _lmUE('lmx.ui.lbRowsUnreadable'));
        } else {
            /* another board has results, this one is empty: not the global no-results state */
            contentArea.innerHTML = noteHtml('', _lmUE('lmx.ui.noResultsForBoard'));
        }
        lastWeekShown();
    }
    // Leagues Information "?" modal (the original agar.io information popup: rules and trophies)
    function showLeaguesInfoModal() {
        var t = getTheme();
        function tabButton(id: string, key: string, active: boolean): string {
            return '<button type="button" id="' + id + '" class="lm-lg-btn" aria-pressed="' + active + '" onclick="window._switchLeaguesInfoTab(\'' +
                (id === 'lm-info-tab-rules' ? 'rules' : 'trophies') + '\')" style="flex:1;padding:10px;font-size:14px;border:2px solid ' + t.b1 + ';">' + _lmUE(key) + '</button>';
        }
        /* #227 L5-10, L6-14: titled League Information (it said World Information) */
        openWindow('lm-leaguesinfo-modal', _lmUR('lmx.ui.leagueInformation'), '', 'none', 'lm-info-body',
            '<div style="display:flex;gap:8px;margin-bottom:12px;">' +
                tabButton('lm-info-tab-rules', 'lmx.ui.rules', true) +
                tabButton('lm-info-tab-trophies', 'lmx.ui.trophies', false) +
            '</div>' +
            '<div id="lm-info-content" style="padding:12px 14px;min-height:180px;text-align:center;"></div>');
        var heading = document.getElementById('lm-leaguesinfo-modal-title');
        if (heading) heading.style.color = t.tc;
        var closeX = document.querySelector('#lm-leaguesinfo-modal .lm-modal-close');
        if (closeX instanceof HTMLElement) closeX.style.color = t.tc;
        window._switchLeaguesInfoTab('rules');
    }
    /* 'rules' or 'trophies' */
    function _switchLeaguesInfoTab(tab: string) {
        var t = getTheme();
        var content = document.getElementById('lm-info-content');
        var rulesBtn = document.getElementById('lm-info-tab-rules');
        var trophiesBtn = document.getElementById('lm-info-tab-trophies');
        if (!content || !rulesBtn || !trophiesBtn) return;
        var rules = tab === 'rules';
        [[rulesBtn, rules], [trophiesBtn, !rules]].forEach(function (pair) {
            var button = pair[0] as HTMLElement, active = pair[1] as boolean;
            button.style.background = active ? t.b1 : 'transparent';
            button.style.color = active ? t.btc : t.tc;
            button.style.borderColor = active ? t.b1 : t.b2;
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        if (rules) {
            content.innerHTML = '<div style="color: ' + t.tc + '; font-size: 14px; line-height: 1.8; font-weight: 600;">' +
                _lmUR('lmx.ui.rulesText') +
                '</div>';
        } else {
            content.innerHTML = '<div style="color: ' + t.tc + '; font-size: 14px; line-height: 1.8; font-weight: 600;">' +
                _lmUR('lmx.ui.trophiesText') +
                '<div aria-hidden="true" style="display: flex; align-items: center; justify-content: center; gap: 20px; margin-top: 20px;">' +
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
    LM.leagues._renderLastWeekStatus    = _renderLastWeekStatus;
    LM.leagues.showLeaguesInfoModal     = showLeaguesInfoModal;
    LM.leagues._switchLeaguesInfoTab    = _switchLeaguesInfoTab;
    /* ---- backward-compat window globals -------------------------------- */
    var globals: Record<string, (...args: never[]) => unknown> = {
        showMorePrizesModal:      showMorePrizesModal,
        showLastWeekResultsModal: showLastWeekResultsModal,
        _renderLastWeekNoResults: _renderLastWeekNoResults,
        _renderLastWeekContent:   _renderLastWeekContent,
        _renderLastWeekStatus:    _renderLastWeekStatus,
        showLeaguesInfoModal:     showLeaguesInfoModal,
        _switchLeaguesInfoTab:    _switchLeaguesInfoTab
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') {
            window.lmWinSet(name, globals[name]);
        }
    });
})();
