// @ts-check
/* Legend Mod — Weekly Leagues modal controller, renderer, request queue,
 * and opcode-131 / opcode-102 listeners (extracted from LMexpress/lm_extended_ui.js L1825-2836).
 *
 * Exposes on LM.leagues and window.*:
 *   renderLeaguesContent, _hasRenderableCurrentLeagueRows,
 *   _hasUsableCurrentLeaguesCache, _hasUsableLastWeekCache, _renderCurrentLeaguesRequestState,
 *   _leaguesNoDataMessage, retryCurrentLeaguesRequest,
 *   _lmLastLeaguesRequestAt, _lmSendLeaguesRequest,
 *   _startCurrentLeaguesRequest, switchLeagueTab, showLeaguesModal, closeLeaguesModal,
 *   _openLeagueDialog
 *
 * #227 (audit Agent 3's lifecycle contract): every request settles (sent, refused, cancelled, timed out)
 * with its answer deadline counted from the real send; one unanswered request per week at a time (a
 * reopen reuses it); a cached response is shown only for the account it came for and is marked when it
 * is older than the weekly reset or its refresh failed; closing or an account reset closes all four
 * league windows and clears their timers. R03: a reply or a 22 that answered an older request of a week while
 * a newer one waits (proto-account.js) settles nothing here; R04: the reset tick also marks an open Last
 * week window whose results came before the passed reset (leagues-views.js _renderLastWeekStatus). R08: no
 * second request of a week goes out while one is pending (nativePendingAt; the protocol has no request id) and a
 * checked snapshot that came but could not be confirmed as the answer is shown as received ('received').
 * #232 ARCH-06: the week snapshots are committed once by proto-account.js (_lmCommitLeaguesSnapshot); read here.
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             LM.theme.getModalTheme & LM.ui.ensureModalCSS (modal-chrome.js),
 *             _lmUR / _lmUE (i18n), leagues-core.js, leagues-views.js
 */
(function () {
    'use strict';
    if (window._lmLeaguesModalLoaded) return;
    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.leagues present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { leagues: window.LM.leagues || {} });
    /* Canonical owners (modal-chrome.js loads before leagues-modal.js in lm_extended_ui.js); #227 L7-01: the
     * loaded flag only after them */
    if (!LM.theme || !LM.theme.getModalTheme || !LM.ui || !LM.ui.ensureModalCSS || !LM.ui.closeModalOverlay || !LM.ui.createModalOverlay) throw new Error('leagues-modal.js: theme/modal-chrome.js loads first');
    window._lmLeaguesModalLoaded = true;
    var getTheme = LM.theme.getModalTheme;
    var injectStyles = LM.ui.ensureModalCSS;
    var closeOverlay = LM.ui.closeModalOverlay;
    var createOverlay = LM.ui.createModalOverlay;
    var _lmUR = window._lmUR;
    var _lmUE = window._lmUE;
    /* the answer of a sent request is waited for this long (from the real send, #227 L3-02) */
    var RESPONSE_MS = 5000;
    var LEAGUE_WINDOW_IDS = ['lm-prizes-modal', 'lm-leaguesinfo-modal', 'lm-lastweek-modal', 'lm-leagues-modal'];
    type LeagueOverlay = HTMLElement & { _lmCloseCallback?: (why: string) => void };

    /*
     * The league windows' one open/close path (#227 L6-04/06, L7-04): a dialog with its title, Tab kept
     * inside (LM.ui.trapFocus), Esc / backdrop / buttons through _lmCloseCallback (modal-chrome.js), the
     * focus given back to what opened it. close() is idempotent; onClose runs once.
     */
    function _openLeagueDialog(overlay: HTMLElement, onClose?: () => void): (why?: string) => void {
        var win: LeagueOverlay = overlay;
        var opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        var box = overlay.querySelector('.lm-modal-container');
        var release: (() => void) | null = null;
        var done = false;
        function close(_why?: string) {
            if (done) return;
            done = true;
            try { if (release) release(); } catch (releaseError) { }
            delete win._lmCloseCallback;
            overlay.remove();
            try { if (onClose) onClose(); } finally {
                if (opener && opener.isConnected && opener.getClientRects().length) {
                    try { opener.focus({ preventScroll: true }); } catch (focusError) { }
                }
            }
        }
        win._lmCloseCallback = close;
        overlay.classList.add('lm-lg-overlay');
        if (box instanceof HTMLElement) {
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-modal', 'true');
            var heading = box.querySelector('.lm-lg-title');
            if (heading && heading.id) box.setAttribute('aria-labelledby', heading.id);
            if (LM.ui && typeof LM.ui.trapFocus === 'function') {
                try { release = LM.ui.trapFocus(box, overlay); } catch (trapError) { release = null; }
            }
        }
        overlay.addEventListener('click', function (e) { if (e.target === overlay) close('backdrop'); });
        Array.prototype.forEach.call(overlay.querySelectorAll('[data-lm-close]'), function (button: HTMLElement) {
            button.addEventListener('click', function () { close('button'); });
        });
        return close;
    }
    /* through the one close route (modal-chrome.js closeModalOverlay, #232 ARCH-05): its close callback once */
    function closeLeagueWindow(id: string) {
        var el: LeagueOverlay | null = document.getElementById(id);
        if (!el) return;
        closeOverlay(el, 'owner', true);
    }
    function tabOf(value: unknown): number {
        var n = Number(value);
        return n === 2 || n === 3 || n === 4 ? n : 1;
    }

    /*
     * ---- the accepted snapshots (#232 ARCH-06): read only. proto-account.js commits each week's normalized
     * snapshot once (_lmCommitLeaguesSnapshot): the alias itself, with the account it was accepted for and the
     * reset deadline known then. The account resets clear the aliases (agar-auth.js, ws-client.js). ----
     */
    function snapOf(type: number): LmLeaguesInfoDetail | null {
        var snap = type === 2 ? window.lastWeekLeaguesResponse : window.currentLeaguesResponse;
        return snap && Number(snap.leagueRequestType) === type ? snap : null;
    }
    /* the week's snapshot was accepted for the account now confirmed */
    function snapUsable(type: number): boolean {
        var snap = snapOf(type);
        return !!snap && !!snap._lmAccountKey && snap._lmAccountKey === window._leagueAccountKey();
    }
    /* #227 L3-07, L1-08: a snapshot taken before the weekly reset that has now passed */
    function snapStale(snap: LmLeaguesInfoDetail | null): boolean {
        var resetAt = snap ? Number(snap._lmResetAt) || 0 : 0;
        return resetAt > 0 && Date.now() >= resetAt;
    }
    /* #227 R08: a usable snapshot of that week other than the one held when a request started came meanwhile */
    function snapCameSince(type: number, before: unknown): boolean {
        var snap = snapOf(type);
        return !!snap && snap !== before && snapUsable(type);
    }

    /* 1 my league, 2 country, 3 world, 4 friends (default: the open tab) */
    function renderLeaguesContent(tabType: number | undefined, data: LmLeagueResponse | null | undefined) {
        data = data || {};
        var contentArea = document.getElementById('lm-leagues-content-area');
        if (!contentArea) return;
        window._ensureLeagueCSS();
        var t = getTheme();
        var tab = tabOf(tabType || window.currentLeagueTab || 1);
        var appUser = (window.application && window.application.user) || {};
        var userCountry = window._normalizeLeagueCountryCode(appUser['country'] || appUser['countryCode']);
        var isOfficialResponse = Number(data.leagueRequestType) === 1;
        /* the player's own My League row of this response (his account id only), once per response */
        var leagueIdentity = isOfficialResponse ? window._captureLeagueCurrentUserIdentity(data) : window._currentLeagueIdentity();
        /* Use only prizes resolved by Agar.io's own API, validated (one schedule for header and More Prizes) */
        var officialHeaderPrizeData = window._resolveOfficialLeaguePrizeData(tab, data);
        var prizeSummary = officialHeaderPrizeData.ok ? window._leaguePrizePodiumHtml(officialHeaderPrizeData.prizes as LmLeaguePrizeRow[]) : '—';
        /*
         * #227 L1-04, L4-11: the weekly tier is the server's (Agar.io's API, else the leagueName of the
         * player's own My League row); its colours come from that tier's own config row, an unknown name is
         * printed with the neutral colours, and with no weekly tier the banner says My League: the account
         * level (it was 101 when missing, the Kraken tier) never picks the title or the colours.
         */
        var weeklyTierName = String(officialHeaderPrizeData.userTier || (leagueIdentity && leagueIdentity.leagueName) || '').trim();
        var weeklyTier = weeklyTierName && typeof LM.leagues.getLeagueTierFromName === 'function' ? LM.leagues.getLeagueTierFromName(weeklyTierName) : null;
        var neutralGradient = window.getLeagueTierFromLevel(null).gradient || '';
        var tierTitle = weeklyTierName.replace(/_/g, ' ').trim().replace(/\s*\bleague$/i, '');
        /* the tier name comes from Agar.io; the word League is translated */
        tierTitle = tierTitle ? _lmUR('lmx.ui.tierLeague', [tierTitle.charAt(0).toUpperCase() + tierTitle.slice(1)]) : _lmUR('lmx.ui.myLeague');
        var headerConfig: Record<number, { title: string, gradient: string, icon: string }> = {
            1: { title: tierTitle, gradient: (weeklyTier && weeklyTier.gradient) || neutralGradient, icon: '⭐' },
            /* #227 L2-07: the player's country when known, else plain Country (it was the US) */
            2: {
                title: userCountry ? _lmUR('lmx.ui.countryTab', [userCountry.toUpperCase()]) : _lmUR('lmx.ui.country'),
                gradient: 'linear-gradient(135deg, #7b1fa2 0%, #4527a0 100%)',
                icon: userCountry ? '<span class="flag-icon flag-icon-' + userCountry + '" style="border-radius:var(--lm-radius-s,4px);"></span>' : '🏳️'
            },
            3: {
                title: _lmUR('lmx.ui.world'),
                gradient: 'linear-gradient(135deg, #1565c0 0%, #0277bd 100%)',
                icon: '🌎'
            },
            4: {
                title: _lmUR('friends'),
                gradient: 'linear-gradient(135deg, #1976d2 0%, #0288d1 100%)',
                icon: '👥'
            }
        };
        var cfg = headerConfig[tab] || headerConfig[1] as { title: string, gradient: string, icon: string };
        var html = '';
        /* Top banner: wraps on a narrow window (#227 L6-01), every control stays reachable */
        html += `
            <div class="lm-lg-banner" style="background: ${cfg.gradient};">
                <div class="lm-lg-banner-main">
                    <div class="lm-lg-banner-icon" aria-hidden="true">${cfg.icon}</div>
                    <div style="min-width:0;">
                        <div class="lm-lg-banner-title">${window._escapeLeagueHtmlText(cfg.title)}</div>
                        <div style="font-size: 12px; opacity: 0.9; margin-top: 2px;" data-i18n="lmx.ui.weeklyLeague">${_lmUE('lmx.ui.weeklyLeague')}</div>
                    </div>
                </div>
                <div class="lm-lg-actions">
                    <div class="lm-lg-prizes">
                        <div style="opacity: 0.8; margin-bottom: 2px;" data-i18n="lmx.ui.top3Prizes">${_lmUE('lmx.ui.top3Prizes')}</div>
                        <div style="font-weight: 800; color: #ffd700;">${prizeSummary}</div>
                    </div>
                    <button type="button" class="btn lm-lg-btn" data-i18n="lmx.ui.morePrizes" onclick="window.showMorePrizesModal(${tab});" style="background: ${t.b2}; color: ${t.btc};">${_lmUE('lmx.ui.morePrizes')}</button>
                    <button type="button" class="btn lm-lg-btn" data-i18n="lmx.ui.lastWeekResults" onclick="window.showLastWeekResultsModal(${tab});" style="background: ${t.b1}; color: ${t.btc};">${_lmUE('lmx.ui.lastWeekResults')}</button>
                    <button type="button" class="btn lm-lg-btn" onclick="window.showLeaguesInfoModal();" aria-label="${_lmUE('lmx.ui.leagueInformation')}" title="${_lmUE('lmx.ui.leagueInformation')}" style="background: rgba(255,255,255,0.2); color: #fff; font-size: 15px; width: 30px; height: 30px; padding: 0; border-radius: 50%; border: 2px solid rgba(255,255,255,0.4); line-height: 1;">?</button>
                </div>
            </div>
            <div id="lm-leagues-status" class="lm-lg-status" role="status" aria-live="polite" style="color: ${t.tc2};"></div>
        `;
        /* Column heads: the score column is the board's trophies (#227 L4-11: it said weekly winnings) */
        html += `
            <div class="lm-lg-cols" style="color: ${t.tc2};" aria-hidden="true">
                <div data-i18n="lmx.ui.colRank">${_lmUE('lmx.ui.colRank')}</div>
                <div data-i18n="lmx.ui.colName">${_lmUE('lmx.ui.colName')}</div>
                <div style="text-align: end;" data-i18n="lmx.ui.trophies">${_lmUE('lmx.ui.trophies')}</div>
            </div>
            <div id="lm-leagues-list-container" role="list">
        `;
        /*
         * #227 L4-06, L1-09: only the official response's own board of this tab is shown. The legacy flat
         * rows (leagueEntries / RecordPlayers, no first-party producer left: packet-dispatcher.js no longer
         * parses a raw 131) were shown in every tab with invented ranks and are not used as a board.
         */
        if (isOfficialResponse) {
            var boardRows = tab === 2 ? data.country : (tab === 3 ? data.world : (tab === 4 ? data.friends : data.league));
            var board = window._projectLeagueBoard(boardRows);
            if (board.state === 'rows') {
                html += window._leagueRowsHtml(board);
                /* #227 L1-07, L4-03: no position from another board or a guessed summary: when the player
                 * is not among the returned rows, say so (only for a confirmed account) */
                if (board.selfIndex < 0 && window._leagueAccountIds().length) {
                    html += `<div class="lm-lg-status" style="color: ${t.tc2}; margin-top: 8px;">${_lmUE('lmx.ui.lbSelfNotListed')}</div>`;
                }
            } else if (board.state === 'invalid') {
                /* #227 L4-07: rows came but none was readable: not a blank list, not "no players" */
                html += `<div class="lm-lg-note" style="color: ${t.tc2};">${_lmUE('lmx.ui.lbRowsUnreadable')}</div>`;
            } else {
                // Valid official response received, but the selected leaderboard is empty.
                html += `
                    <div class="lm-lg-note" style="color: ${t.tc2};">
                        <div style="font-size: 24px; margin-bottom: 10px;" aria-hidden="true">🏆</div>
                        ${_lmUE('lmx.ui.noPlayersYet')}
                    </div>
                `;
            }
        } else {
            // No server response yet — preserve the loading state.
            html += `
                <div class="lm-lg-note" style="color: ${t.tc2};">
                    <div style="font-size: 24px; margin-bottom: 10px;" aria-hidden="true">⏳</div>
                    ${_lmUE('lmx.ui.pleaseWait')}
                </div>
            `;
        }
        html += `</div>`;
        /* #227 L6-07: a repaint of the same tab keeps the list's scroll position */
        var body = contentArea.closest('.lm-modal-body');
        var keepScroll = body && contentArea.getAttribute('data-tab') === String(tab) ? body.scrollTop : 0;
        contentArea.innerHTML = html;
        contentArea.setAttribute('data-tab', String(tab));
        if (body && keepScroll) body.scrollTop = keepScroll;
        _renderLeaguesStatusLine();
    }
    /* the line above the rows: updating, a failed refresh (with Retry) or a result from before the reset */
    function _renderLeaguesStatusLine() {
        var line = document.getElementById('lm-leagues-status');
        if (!line) return;
        var t = getTheme();
        var state = window._leaguesRequestState;
        var cached = _hasUsableCurrentLeaguesCache();
        var text = '';
        var retry = false;
        if (cached && (state === 'failure' || state === 'timeout')) { text = _lmUE('lmx.ui.lbRefreshFailed'); retry = true; }
        else if (cached && snapStale(snapOf(1))) text = _lmUE('lmx.ui.lbStaleReset');
        else if (cached && state === 'loading') text = _lmUE('lmx.ui.lbUpdating');
        line.innerHTML = text + (retry
            ? ` <button type="button" class="btn lm-lg-btn" onclick="window.retryCurrentLeaguesRequest();" style="background: ${t.b1}; color: ${t.btc};">${_lmUE('retry')}</button>`
            : '');
    }
    function _hasRenderableCurrentLeagueRows(rows: ArrayLike<LmLeagueEntry | null> | null | undefined): boolean {
        if (!rows || !rows.length) return false;
        for (var rowIndex = 0; rowIndex < rows.length; rowIndex++) {
            var row = rows[rowIndex];
            if (row && (row.displayName || row.id || row.uid)) return true;
        }
        return false;
    }
    /* #227 L3-06: an accepted current-week response of the account now confirmed (legacy rows no longer count) */
    function _hasUsableCurrentLeaguesCache() {
        return snapUsable(1);
    }
    /* the same for last week (leagues-views.js shows it only then); one from before the passed reset is two weeks old */
    function _hasUsableLastWeekCache() {
        return snapUsable(2) && !snapStale(snapOf(2));
    }
    /* HTML */
    function _renderCurrentLeaguesRequestState(icon: string, message: string, withRetry?: boolean) {
        var listContainer = document.getElementById('lm-leagues-list-container');
        if (!listContainer) return;
        var t = getTheme();
        var retryHtml = withRetry
            ? `<div style="margin-top: 14px;"><button type="button" class="btn" onclick="window.retryCurrentLeaguesRequest();" style="background: ${t.b1}; color: ${t.btc}; font-weight: 800; padding: 6px 20px; border-radius:var(--lm-radius,6px); border: none; cursor: pointer;">${_lmUE('retry')}</button></div>`
            : '';
        listContainer.innerHTML = `
            <div class="lm-lg-note" role="status" style="color: ${t.tc2};">
                <div style="font-size: 24px; margin-bottom: 10px;" aria-hidden="true">${icon}</div>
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
        if (!_hasUsableCurrentLeaguesCache()) window._renderCurrentLeaguesRequestState('⏳', _lmUE('lmx.ui.pleaseWait'));
        window._startCurrentLeaguesRequest();
    }
    /*
     * The Expanding Land server answers at most one opcode-130 request per
     * 5 s per connection (current and last week share that cooldown) and
     * sends nothing when throttled. Send now when allowed, otherwise delay
     * the send to the end of the cooldown. Returns the delay in ms (0 = sent
     * now or an unanswered request of that week is reused), or -1 when an immediate send failed.
     * onSent(sent, sentAt) settles the caller once: when the request really went out (or the one in flight
     * is reused: its send time), or could not be sent (refused, failed, the connection or account changed,
     * the window closed) (#227 L3-02).
     */
    if (window._lmLastLeaguesRequestAt === undefined) {
        window._lmLastLeaguesRequestAt = 0;
    }
    type LeagueSent = (sent: boolean, sentAt: number) => void;
    var delayedLeagueTimers: Record<number, { timer: number, matches: () => boolean, waiters: LeagueSent[] }> = {};
    /* #227 L3-04: the request of each week sent and not answered yet (reused, not sent again) */
    var inFlight: Record<number, { at: number, matches: () => boolean }> = {};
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
    /*
     * #227 R08: the protocol has no request id (native-proto.js): with two requests of a week pending, an answer to
     * only one of them cannot be told to be the newer one's, so the retry stayed unconfirmed and the answer counted
     * one request behind. No second request of a week goes on the wire while one of that week is pending in the
     * native list (its 30 s lifetime): a Retry or reopen waits on it, its answer time counted from now and ending at
     * the latest with that entry. The send time to settle the waiter with, or -1 when none is pending (or the engine's
     * list is not there: the 5 s reuse above only). After the entry is answered or dropped a new request may go out.
     */
    function nativePendingAt(requestType: number, now: number): number {
        var until = typeof window._lmLeaguePendingUntil === 'function' ? window._lmLeaguePendingUntil(requestType) : 0;
        return until > 0 && now <= until ? Math.min(now, until - RESPONSE_MS) : -1;
    }
    function settleWaiters(waiters: LeagueSent[], sent: boolean, sentAt: number) {
        waiters.splice(0).forEach(function (fn) {
            try { fn(sent, sentAt); } catch (settleError) { console.warn('[LM] League request settle failed:', settleError); }
        });
    }
    function resetLeagueUI() {
        Object.keys(delayedLeagueTimers).forEach(function (key) {
            clearTimeout((delayedLeagueTimers[Number(key)] as { timer: number }).timer);
        });
        delayedLeagueTimers = {};
        inFlight = {};
        window._lmLeaguesPending = {};
        /* #227 L3-10: the reserved future slots of the old session go (the real last send stays) */
        window._lmLastLeaguesRequestAt = lastLeaguesSentAt;
        if (window._leaguesTimeoutTimer) clearTimeout(window._leaguesTimeoutTimer);
        if (window._lastWeekTimeoutTimer) clearTimeout(window._lastWeekTimeoutTimer);
        if (window._lmLeaguesResetTimer) clearInterval(window._lmLeaguesResetTimer);
        window._leaguesTimeoutTimer = null;
        window._lastWeekTimeoutTimer = null;
        window._lmLeaguesResetTimer = null;
        window._leaguesModalToken = (window._leaguesModalToken || 0) + 1;
        window._lastWeekModalToken = (window._lastWeekModalToken || 0) + 1;
        window._leaguesRequestState = 'idle';
        /* the snapshots are the account reset owner's to clear (#232 ARCH-06: their aliases, agar-auth.js) */
        /* #227 L7-04, L6-06: all four league windows (More Prizes and Information were left open) */
        LEAGUE_WINDOW_IDS.forEach(closeLeagueWindow);
    }
    document.addEventListener('accountDomainRuntimeReset', resetLeagueUI);
    document.addEventListener('logout', resetLeagueUI);
    /* 1 current week, 2 last week */
    function _lmSendLeaguesRequest(requestType: number, onSent?: LeagueSent): number {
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
                /* #227 L3-09: only a confirmed send counts (the raw-bytes fallback returns nothing) */
                sent = window.userLeaguesInfoRequest() === true;
            }
            /* a send never moves the slot back before a later reservation (the other week's queued
             * request): the next request queues after both (#146 LM-LEAGUE-QUEUE-COOLDOWN) */
            if (sent) {
                lastLeaguesSentAt = Date.now();
                window._lmLastLeaguesRequestAt = Math.max(window._lmLastLeaguesRequestAt, lastLeaguesSentAt);
                inFlight[requestType] = { at: lastLeaguesSentAt, matches: captureLeagueContext() };
            }
            return sent;
        }
        var now = Date.now();
        /* #227 L3-04: an unanswered request of this week on this connection is reused (a reopen sent a
         * second one, whose two answers could not be told apart) */
        var flight = inFlight[requestType];
        if (flight && flight.matches() && now - flight.at >= 0 && now - flight.at < RESPONSE_MS) {
            if (onSent) onSent(true, flight.at);
            return 0;
        }
        /* #227 R08: one still pending past that answer time (a Retry): waited on, not sent again (see nativePendingAt) */
        var waitOn = nativePendingAt(requestType, now);
        if (waitOn >= 0) {
            if (onSent) onSent(true, waitOn);
            return 0;
        }
        delete inFlight[requestType];
        /* One queued send per request type: reopening the modal reuses it. Queuing
         * more used to hit the clock-jump cap below and fire two requests inside
         * the server's cooldown (one was silently dropped). */
        var pending = window._lmLeaguesPending || (window._lmLeaguesPending = {});
        if (pending[requestType]) {
            var existing = delayedLeagueTimers[requestType];
            if (existing && existing.matches()) {
                if (onSent) existing.waiters.push(onSent);
                return Math.max(1, (pending[requestType] as number) - now);
            }
            /* Reopening after a connection/account change must not reuse a
             * request which would be discarded when its old callback fires. */
            if (existing) {
                clearTimeout(existing.timer);
                settleWaiters(existing.waiters, false, now);
            }
            delete delayedLeagueTimers[requestType];
            delete pending[requestType];
        }
        var waitMs = window._lmLastLeaguesRequestAt + cooldownMs - now;
        if (waitMs <= 0) {
            var sentNow = false;
            try { sentNow = send(); } finally { if (onSent) onSent(sentNow, Date.now()); }
            return sentNow ? 0 : -1;
        }
        // With at most one queued send per type the wait stays under 3 cooldowns;
        // a longer wait means the clock jumped back.
        if (waitMs > 3 * cooldownMs) waitMs = cooldownMs;
        // Reserve the slot so a second queued request waits for this one.
        window._lmLastLeaguesRequestAt = now + waitMs;
        pending[requestType] = now + waitMs;
        var queued = { timer: 0, matches: captureLeagueContext(), waiters: onSent ? [onSent] : [] as LeagueSent[] };
        queued.timer = setTimeout(function() {
            if (delayedLeagueTimers[requestType] !== queued || window._lmLeaguesPending !== pending) return;
            delete delayedLeagueTimers[requestType];
            delete pending[requestType];
            /* No queued request outlives its connection or the UI that requested that week: it settles
             * as not sent (#227 L3-02: the window stayed "loading") */
            if (!queued.matches() || !document.getElementById(requestType === 2 ? 'lm-lastweek-modal' : 'lm-leagues-modal')) {
                settleWaiters(queued.waiters, false, Date.now());
                return;
            }
            /* timers that fired late together (a background tab): the second waits out the cooldown */
            var sinceSent = Date.now() - lastLeaguesSentAt;
            if (sinceSent >= 0 && sinceSent < cooldownMs) {
                window._lmLastLeaguesRequestAt = Math.max(window._lmLastLeaguesRequestAt, lastLeaguesSentAt);
                var carried = queued.waiters.splice(0);
                _lmSendLeaguesRequest(requestType, function (s, at) { settleWaiters(carried, s, at); });
                return;
            }
            var queuedWaitOn = nativePendingAt(requestType, Date.now());
            if (queuedWaitOn >= 0) {
                settleWaiters(queued.waiters, true, queuedWaitOn);
                return;
            }
            var delayedSent = false;
            try {
                delayedSent = send();
            } catch (delayedLeaguesRequestError) {
                console.warn('[LM] Delayed leagues request failed:', delayedLeaguesRequestError);
            }
            settleWaiters(queued.waiters, delayedSent, Date.now());
        }, waitMs);
        delayedLeagueTimers[requestType] = queued;
        return waitMs;
    }
    /* a current-week request that did not get its answer: the failure state, or a marked cache */
    function failCurrentRequest(kind: string) {
        window._leaguesRequestState = kind;
        if (!_hasUsableCurrentLeaguesCache()) {
            window._renderCurrentLeaguesRequestState(
                kind === 'timeout' ? '⏱️' : '⚠️',
                kind === 'timeout' ? window._leaguesNoDataMessage(_lmUE('lmx.ui.lbTimedOut')) : _lmUE('lmx.ui.lbRequestFailed'),
                true
            );
        } else {
            _renderLeaguesStatusLine();
        }
    }
    function _startCurrentLeaguesRequest() {
        if (!document.getElementById('lm-leagues-modal') || window._leaguesRequestState !== 'idle') return;
        var requestToken = window._leaguesModalToken;
        var heldSnap = window.currentLeaguesResponse;
        window._leaguesRequestState = 'loading';
        _renderLeaguesStatusLine();
        var settled = false;
        /* #227 L3-01/02: every request settles, with a cache too: the answer is waited for from the real send */
        function onSent(sent: boolean, sentAt: number) {
            if (settled) return;
            settled = true;
            if (window._leaguesModalToken !== requestToken || window._leaguesRequestState !== 'loading') return;
            if (!sent) {
                failCurrentRequest('failure');
                return;
            }
            if (window._leaguesTimeoutTimer) clearTimeout(window._leaguesTimeoutTimer);
            window._leaguesTimeoutTimer = setTimeout(function() {
                if (window._leaguesModalToken !== requestToken || window._leaguesRequestState !== 'loading') return;
                window._leaguesTimeoutTimer = null;
                /* #227 R08: a checked snapshot of this week came meanwhile that could not be confirmed as this
                 * request's answer (an unrequested refresh): its rows are shown as received, not as a failure */
                if (snapCameSince(1, heldSnap)) {
                    window._leaguesRequestState = 'received';
                    _renderLeaguesStatusLine();
                    return;
                }
                failCurrentRequest('timeout');
            }, Math.max(0, sentAt + RESPONSE_MS - Date.now()));
        }
        try {
            window._lmSendLeaguesRequest(1, onSent);
        } catch (currentLeaguesRequestError) {
            console.warn('[LM] Current-week leagues request failed:', currentLeaguesRequestError);
            onSent(false, Date.now());
        }
    }
    /*
     * #259 the fifth tab, Legend: Legend Legacy's own view (modules/leagues/legend-legacy.js, loaded when the tab
     * opens) in its own area beside the official one. It never sends or reads an official league request, and
     * its loading, failure or offline state stays in its area: the four official tabs keep their content area,
     * their snapshot and their request state. Leaving the tab or closing the window ends its requests.
     */
    var legendGen = 0;
    function legendAreas(): { official: HTMLElement | null, legend: HTMLElement | null } {
        return { official: document.getElementById('lm-leagues-content-area'), legend: document.getElementById('lm-legend-area') };
    }
    function leaveLegend() {
        var a = legendAreas();
        if (a.legend && !a.legend.hidden) {
            legendGen++;
            a.legend.hidden = true;
            a.legend.textContent = '';
            try { if (window.LMLegendLegacy) window.LMLegendLegacy.close(); } catch (legendCloseError) { }
        }
        if (a.official) a.official.hidden = false;
    }
    function showLegendTab() {
        var root = document.getElementById('lm-leagues-modal'), a = legendAreas();
        if (!root || !a.legend) return;
        var t = getTheme();
        Array.prototype.forEach.call(root.querySelectorAll('.lm-tab-btn'), function (button: HTMLElement) {
            var active = button.id === 'lm-tab-5';
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
            button.style.background = active ? t.b1 : 'rgba(255,255,255,0.06)';
            button.style.color = active ? t.btc : t.tc2;
            button.style.border = '1px solid ' + (active ? t.mc : 'rgba(255,255,255,0.1)');
        });
        if (a.official) a.official.hidden = true;
        var area = a.legend, g = ++legendGen;
        area.hidden = false;
        area.innerHTML = `<div class="lm-lg-note" style="color: ${t.tc2};">${_lmUE('legacy.loading')}</div>`;
        var failed = function () {
            if (g !== legendGen || !area.isConnected) return;
            area.innerHTML = `<div class="lm-lg-note" style="color: ${t.tc2};">${_lmUE('legacy.loadFailed')}<br>` +
                `<button type="button" id="lm-legend-retry" class="btn lm-lg-btn" style="background: ${t.b1}; color: ${t.btc};">${_lmUE('retry')}</button></div>`;
            var retry = document.getElementById('lm-legend-retry');
            if (retry) retry.addEventListener('click', function () { if (g === legendGen) showLegendTab(); });
        };
        var run = function () {
            if (g !== legendGen || !area.isConnected) return;
            try { if (window.LMLegendLegacy) window.LMLegendLegacy.open(area); else failed(); } catch (legendOpenError) { failed(); }
        };
        if (window.LMLegendLegacy) { run(); return; }
        var loader = window._lmLoader;
        if (!loader || typeof loader.load !== 'function') { failed(); return; }
        /* a failed download is loaded again by the next open or Retry (L.load reinjects only a failed script) */
        loader.load('legendLegacy', 'https://www.legendmod.ml/LMexpress/modules/leagues/legend-legacy.js?v=' + String(window.OgVer || '')).then(run, failed);
    }
    /* the privacy page's links to the own Legend data (privacy.html: play.html#legend-export, #legend-delete): Legend
     * Legacy loads and does it once the login is there (legend-legacy.js dataLink); the address loses the hash */
    function legendDataLink() {
        var hash = '';
        try { hash = String(window.location.hash || ''); } catch (e) { return; }
        var kind = hash === '#legend-export' ? 'export' : hash === '#legend-delete' ? 'delete' : '';
        if (!kind) return;
        /* LL-R32: the address loses the hash only once the request is handed over; a failed load says so and keeps
         * it, so a reload tries again */
        var go = function () {
            var M = window.LMLegendLegacy;
            if (!M) { failed(); return; }
            try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { }
            M.dataLink(kind);
        };
        var failed = function () { try { if (window.toastr) window.toastr.error(_lmUE('legacy.failed')); } catch (e) { } };
        if (window.LMLegendLegacy) { go(); return; }
        var loader = window._lmLoader;
        if (loader && typeof loader.load === 'function') loader.load('legendLegacy', 'https://www.legendmod.ml/LMexpress/modules/leagues/legend-legacy.js?v=' + String(window.OgVer || '')).then(go, failed);
        else failed();
    }
    /* 1..4 */
    function switchLeagueTab(tabType: unknown) {
        var normalizedTab = tabOf(tabType);
        leaveLegend();
        window.currentLeagueTab = normalizedTab;
        LM.leagues.currentLeagueTab = normalizedTab;
        var t = getTheme();
        /* #227 L4-12, L6-05: the tab buttons of this window only (the global .lm-tab-btn selector changed
         * other windows' tabs), with their pressed state */
        var root = document.getElementById('lm-leagues-modal');
        if (root) {
            Array.prototype.forEach.call(root.querySelectorAll('.lm-tab-btn'), function (button: HTMLElement) {
                var active = button.id === 'lm-tab-' + normalizedTab;
                button.classList.toggle('active', active);
                button.setAttribute('aria-pressed', active ? 'true' : 'false');
                button.style.background = active ? t.b1 : 'rgba(255,255,255,0.06)';
                button.style.color = active ? t.btc : t.tc2;
                button.style.border = '1px solid ' + (active ? t.mc : 'rgba(255,255,255,0.1)');
            });
        }
        /*
         * All four tabs belong to the same opcode-131 response. Reuse the exact accepted response of this
         * account; do not launch another network request merely because the visible category changed.
         */
        var usable = _hasUsableCurrentLeaguesCache();
        window.renderLeaguesContent(normalizedTab, usable ? window.currentLeaguesResponse : {});
        if (!usable) {
            if (window._leaguesRequestState === 'failure') {
                window._renderCurrentLeaguesRequestState('⚠️', _lmUE('lmx.ui.lbRequestFailed'), true);
            } else if (window._leaguesRequestState === 'timeout') {
                window._renderCurrentLeaguesRequestState('⏱️', window._leaguesNoDataMessage(_lmUE('lmx.ui.lbTimedOut')), true);
            }
            /* Request only when no accepted current-week response exists. */
            window._startCurrentLeaguesRequest();
        }
    }
    /* close the Leagues window: its secondary windows, its timers and its request state go with it */
    function closeLeaguesModal() {
        LEAGUE_WINDOW_IDS.forEach(closeLeagueWindow);
    }
    function onLeaguesModalClosed() {
        ['lm-prizes-modal', 'lm-leaguesinfo-modal', 'lm-lastweek-modal'].forEach(closeLeagueWindow);
        /* #259: the Legend tab's late answers are dropped */
        legendGen++;
        try { if (window.LMLegendLegacy) window.LMLegendLegacy.close(); } catch (legendCloseError) { }
        if (window._lmLeaguesResetTimer) clearInterval(window._lmLeaguesResetTimer);
        window._lmLeaguesResetTimer = null;
        if (window._leaguesTimeoutTimer) clearTimeout(window._leaguesTimeoutTimer);
        window._leaguesTimeoutTimer = null;
        window._leaguesModalToken = (window._leaguesModalToken || 0) + 1;
        /* a request still in flight keeps its answer (the listener stores it); a reopen reuses it */
        window._leaguesRequestState = 'idle';
    }
    function showLeaguesModal() {
        injectStyles();
        window._ensureLeagueCSS();
        var t = getTheme();
        /* the window (#266 FX-UI-18: made by the windows' owner, which closes an open one of the id through its close
         * callback first, once) */
        var modal = createOverlay('lm-leagues-modal');
        /* the Country tab's flag: the player's (unknown: none) */
        var appUser = (window.application && window.application.user) || {};
        var tabCountry = window._normalizeLeagueCountryCode(appUser['country'] || appUser['countryCode']);
        var openTab = tabOf(window.currentLeagueTab || 1);
        function tabButton(n: number, label: string, key: string): string {
            var active = openTab === n;
            return `<button type="button" id="lm-tab-${n}" class="lm-tab-btn ${active ? 'active' : ''}" aria-pressed="${active}" onclick="window.switchLeagueTab(${n});" style="background: ${active ? t.b1 : 'rgba(255,255,255,0.06)'}; color: ${active ? t.btc : t.tc2}; border: 1px solid ${active ? t.mc : 'rgba(255,255,255,0.1)'};">${label} <span data-i18n="${key}">${_lmUE(key)}</span></button>`;
        }
        /* #227 L6-03: the shared window surface and title bar (modal-chrome.js), not inline theme snapshots */
        modal.innerHTML = `
            <div class="lm-modal-container lm-lg-box">
                <div class="lm-modal-header">
                    <div class="lm-lg-head-row">
                        <div style="min-width:0;">
                            <h2 id="lm-leagues-title" class="lm-lg-title" tabindex="-1" data-i18n="leaderboards">${_lmUE('leaderboards')}</h2>
                            <div id="lm-leagues-reset" class="lm-lg-sub" style="display: none;"></div>
                        </div>
                        <button type="button" aria-label="${_lmUE('close')}" title="${_lmUE('close')}" class="lm-modal-close" data-lm-close="1">&times;</button>
                    </div>
                </div>
                <div class="lm-modal-body" style="padding: 14px;">
                    <!-- the 4 leaderboard tabs -->
                    <div class="lm-lg-tabs">
                        ${tabButton(1, '⭐', 'lmx.ui.myLeague')}
                        ${tabButton(4, '👥', 'friends')}
                        ${tabButton(2, tabCountry ? '<span class="flag-icon flag-icon-' + tabCountry + '" style="border-radius:var(--lm-radius-s,4px);"></span>' : '🏳️', 'lmx.ui.country')}
                        ${tabButton(3, '🌎', 'lmx.ui.world')}
                        <button type="button" id="lm-tab-5" class="lm-tab-btn" aria-pressed="false" style="background: rgba(255,255,255,0.06); color: ${t.tc2}; border: 1px solid rgba(255,255,255,0.1);">🏛️ <span data-i18n="legacy.tab">${_lmUE('legacy.tab')}</span></button>
                    </div>
                    <!-- Dynamic Leaderboard Content Container -->
                    <div id="lm-leagues-content-area"></div>
                    <!-- #259 the Legend tab's own area (legend-legacy.js) -->
                    <div id="lm-legend-area" hidden></div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        var legendButton = document.getElementById('lm-tab-5');
        if (legendButton) legendButton.addEventListener('click', showLegendTab);
        _openLeagueDialog(modal, onLeaguesModalClosed);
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
            /* #227 L3-07, L1-08: the reset passed while the window is open: the shown week is marked and
             * one refresh starts (once per deadline, through the same request owner; no polling) */
            var shownSnap = snapOf(1);
            var shownResetAt = shownSnap ? Number(shownSnap._lmResetAt) || 0 : 0;
            if (_hasUsableCurrentLeaguesCache() && snapStale(shownSnap) && refreshedForReset !== shownResetAt &&
                window._leaguesRequestState !== 'loading') {
                refreshedForReset = shownResetAt;
                window._leaguesRequestState = 'idle';
                window._startCurrentLeaguesRequest();
                _renderLeaguesStatusLine();
            }
            /* #227 R04: an open Last week window whose results came before the passed reset is marked (its
             * status line, rewritten only when it changes); nothing is requested by itself */
            if (document.getElementById('lm-lastweek-modal') && typeof window._renderLastWeekStatus === 'function') {
                window._renderLastWeekStatus();
            }
        };
        var resetTimer = setInterval(resetTick, 1000);
        window._lmLeaguesResetTimer = resetTimer;
        // Start a new current-week request generation for this modal.
        window._leaguesModalToken = (window._leaguesModalToken || 0) + 1;
        if (window._leaguesTimeoutTimer) {
            clearTimeout(window._leaguesTimeoutTimer);
            window._leaguesTimeoutTimer = null;
        }
        window._leaguesRequestState = 'idle';
        // Load cached data and start exactly one background request.
        window.switchLeagueTab(openTab);
        /*
         * switchLeagueTab requests only when nothing is cached. Refresh the
         * cached current week once per open as well, so trophies and rank
         * earned since the first response are shown (the cache stays visible
         * meanwhile; no-op when a request already started above).
         */
        window._startCurrentLeaguesRequest();
        resetTick();
        var heading = document.getElementById('lm-leagues-title');
        if (heading) { try { heading.focus({ preventScroll: true }); } catch (focusError) { } }
    }
    var refreshedForReset = 0;
    // Listen to leagues update event and render real player data matching Agar.io UI
    document.addEventListener('leaguesInfoUpdate', function(e) {
        var detail: LmLeaguesInfoDetail = e.detail || {}; /* typed by DocumentEventMap (developers/types/dom-events.d.ts) */
        var type = Number(detail.leagueRequestType);
        /* #227 L4-06, L5-07: only a typed official response is a week's snapshot (legacy flat rows no longer) */
        if (type !== 1 && type !== 2) return;
        /* #232 ARCH-06: only the week's committed snapshot is settled on and shown (an uncommitted detail is not) */
        if (snapOf(type) !== detail) return;
        /* #227 (owner decision 2026-12-13): an unrequested reply (checked whole for this account and week by
         * proto-account.js) refreshes the accepted snapshot only: no request settles from it */
        var refresh = detail.unrequested === true;
        if (!refresh) delete inFlight[type];
        /* #232 ARCH-06: the snapshot was committed by proto-account.js before this event; settling and rendering only.
         * #227 R08: a refresh after the window's request failed or timed out shows its rows as received */
        var unconfirmed = function (state: unknown) { return state === 'failure' || state === 'timeout'; };
        if (detail.isLastWeek || type === 2) {
            if (type !== 2) return;
            if (!refresh) {
                if (window._lastWeekTimeoutTimer) clearTimeout(window._lastWeekTimeoutTimer);
                window._lastWeekTimeoutTimer = null;
                window._lastWeekRequestState = 'success';
            } else if (unconfirmed(window._lastWeekRequestState)) {
                window._lastWeekRequestState = 'received';
            }
            // Last week response — update last week modal if open
            if (document.getElementById('lm-lastweek-modal')) {
                window._renderLastWeekContent(detail);
            }
            return;
        }
        if (!refresh) {
            if (window._leaguesTimeoutTimer) {
                clearTimeout(window._leaguesTimeoutTimer);
                window._leaguesTimeoutTimer = null;
            }
            window._leaguesRequestState = 'success';
        } else if (unconfirmed(window._leaguesRequestState)) {
            window._leaguesRequestState = 'received';
        }
        /* Resolve the player's own My League row (his account id) before rendering the selected category. */
        try {
            window._captureLeagueCurrentUserIdentity(detail);
            window.renderLeaguesContent(window.currentLeagueTab || 1, detail);
        } catch (leaguesRenderError) {
            console.warn('[LM LEAGUES] Could not render the leaderboard:', leaguesRenderError);
            window._renderCurrentLeaguesRequestState('⚠️', _lmUE('lmx.ui.lbDisplayFailed'), true);
        }
    });
    /*
     * Opcode-102 type 22 (no proper response) answering a leagues request:
     * the official client resolves its pending 130 request with no data.
     * Fail the pending request now instead of waiting for the timeout.
     */
    document.addEventListener('noProperResponse', function(e) {
        var detail =  ((e) as CustomEvent<{ leagueRequestType?: unknown, olderRequest?: unknown } | null>).detail || {}; /* a CustomEvent from the packet handler */
        /* only a 22 that answered a pending leagues request (ogario fills leagueRequestType) */
        if (!detail.leagueRequestType) return;
        /* #227 R03: it answered an older request of that week while a newer one still waits (proto-account.js):
         * the newer request is not failed by it */
        if (detail.olderRequest === true) return;
        var nprType = Number(detail.leagueRequestType);
        delete inFlight[nprType];
        if (nprType === 2) {
            if (!window._lastWeekTimeoutTimer) return;
            clearTimeout(window._lastWeekTimeoutTimer);
            window._lastWeekTimeoutTimer = null;
            /* #227 R01: with rows shown they stay and the status line says the refresh failed */
            window._lastWeekRequestState = 'failure';
            if (typeof window._renderLastWeekStatus === 'function') window._renderLastWeekStatus('lmx.ui.noWeeklyResults');
            return;
        }
        if (window._leaguesRequestState !== 'loading') return;
        if (window._leaguesTimeoutTimer) {
            clearTimeout(window._leaguesTimeoutTimer);
            window._leaguesTimeoutTimer = null;
        }
        window._leaguesRequestState = 'failure';
        if (!_hasUsableCurrentLeaguesCache()) {
            window._renderCurrentLeaguesRequestState('⚠️', window._leaguesNoDataMessage(_lmUE('lmx.ui.lbNoData')), true);
        } else {
            _renderLeaguesStatusLine();
        }
    });
    /* ---- namespace registration ---------------------------------------- */
    LM.leagues.renderLeaguesContent             = renderLeaguesContent;
    LM.leagues._hasRenderableCurrentLeagueRows  = _hasRenderableCurrentLeagueRows;
    LM.leagues._hasUsableCurrentLeaguesCache    = _hasUsableCurrentLeaguesCache;
    LM.leagues._hasUsableLastWeekCache          = _hasUsableLastWeekCache;
    LM.leagues._renderCurrentLeaguesRequestState = _renderCurrentLeaguesRequestState;
    LM.leagues._leaguesNoDataMessage            = _leaguesNoDataMessage;
    LM.leagues.retryCurrentLeaguesRequest       = retryCurrentLeaguesRequest;
    LM.leagues._lmSendLeaguesRequest            = _lmSendLeaguesRequest;
    LM.leagues._startCurrentLeaguesRequest      = _startCurrentLeaguesRequest;
    LM.leagues.switchLeagueTab                  = switchLeagueTab;
    LM.leagues.showLeaguesModal                 = showLeaguesModal;
    LM.leagues.closeLeaguesModal                = closeLeaguesModal;
    LM.leagues._openLeagueDialog                = _openLeagueDialog;
    LM.leagues.showLegendTab                    = showLegendTab;
    /* ---- backward-compat window globals -------------------------------- */
    var globals: Record<string, (...args: never[]) => unknown> = {
        renderLeaguesContent:             renderLeaguesContent,
        _hasRenderableCurrentLeagueRows:  _hasRenderableCurrentLeagueRows,
        _hasUsableCurrentLeaguesCache:    _hasUsableCurrentLeaguesCache,
        _hasUsableLastWeekCache:          _hasUsableLastWeekCache,
        _renderCurrentLeaguesRequestState: _renderCurrentLeaguesRequestState,
        _leaguesNoDataMessage:            _leaguesNoDataMessage,
        retryCurrentLeaguesRequest:       retryCurrentLeaguesRequest,
        _lmSendLeaguesRequest:            _lmSendLeaguesRequest,
        _startCurrentLeaguesRequest:      _startCurrentLeaguesRequest,
        switchLeagueTab:                  switchLeagueTab,
        showLeaguesModal:                 showLeaguesModal,
        closeLeaguesModal:                closeLeaguesModal,
        _openLeagueDialog:                _openLeagueDialog
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') {
            window.lmWinSet(name, globals[name]);
        }
    });
    legendDataLink();
})();
