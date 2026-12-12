// @ts-check
/* Legend Mod — Live Economy Panel (extracted from lm_extended_ui.js L8750-10328).
 *
 * Renders the profile Live Economy Panel (#lm-economy-status-panel):
 *   - Next level reward
 *   - Hourly bonus timer
 *   - Daily quest timer & skip purchase button
 *   - Potion slots (empty, brew, wait, brewing + skip, open)
 *   - Click handlers (.lm-potion-skip-buy, .lm-timed-event-skip-buy, .lm-potion-action)
 *   - Event listeners (lm-potions-updated, lm-timed-events-updated, lm-agar-config-index-ready)
 *   - 5s countdown refresh interval (_lmEconomyPanelRefreshTimer)
 *
 * Exposes: LM.economy.renderAgarEconomyPanel, window.renderAgarEconomyPanel
 * Depends on: jQuery ($), modal-chrome.js (LM.theme.getModalTheme, _lmEnsureModalCSS), i18n/i18n-bridge.js (_lmUR, _lmUE)
 */
(function () {
    'use strict';
    if (window._lmEconomyPanelLoaded) return;
    window._lmEconomyPanelLoaded = true;
    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.economy present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { economy: window.LM.economy || {} });
    /* Canonical owners (modal-chrome.js loads before economy-panel.js in lm_extended_ui.js) */
    if (!LM.theme || !LM.theme.getModalTheme) throw new Error('economy-panel.js: theme/modal-chrome.js loads first');
    var getTheme = LM.theme.getModalTheme;
    var _lmUR = window._lmUR;
    var _lmUE = window._lmUE;
    /* Only passive content is eligible for identical-markup reuse. Interactive
     * purchase and potion controls retain their existing reconstruction path. */
    var passiveMarkup = new WeakMap<HTMLElement, { source: string; dom: string }>();
    /* the player's level (else agarioLEVEL / application.user.level) : no config index yet */
    function renderAgarEconomyPanel(
        currentLevel?: unknown
    ): boolean | void {
        if (typeof window._lmEnsureModalCSS === 'function') {
            window._lmEnsureModalCSS();
        }
        var profile =
            $('#profile');
        if (
            !profile.length
        ) {
            return false;
        }
        /*
         * Do not create a second catalogue system.
         *
         * If HUNK 1 has not received GameConfiguration yet,
         * simply wait for lm-agar-config-index-ready.
         */
        if (
            typeof window
                .getAgarConfigIndex !==
                'function' ||
            !window
                .getAgarConfigIndex()
        ) {
            return false;
        }
        var level =
            Number(
                currentLevel
            );
        if (
            !Number.isFinite(
                level
            ) ||
            level < 1
        ) {
            level =
                Number(
                    window.agarioLEVEL
                );
            if (
                !Number.isFinite(
                    level
                ) ||
                level < 1
            ) {
                level =
                    Number(
                        window.application &&
                        window.application.user &&
                        window.application
                            .user.level
                    ) ||
                    1;
            }
        }
        level =
            Math.max(
                1,
                Math.floor(
                    level
                )
            );
        var theme =
            getTheme();
        var panel =
            $('#lm-economy-status-panel');
        if (
            !panel.length
        ) {
            panel =
                $(
                    '<div>',
                    {
                        id:
                            'lm-economy-status-panel'
                    }
                );
            panel.css({
                width:
                    '100%',
                boxSizing:
                    'border-box',
                clear:
                    'both',
                margin:
                    '10px 0',
                padding:
                    '10px',
                /* #200: Rounded / Square HUD (--lm-radius) as the other panels */
                borderRadius:
                    'var(--lm-radius,6px)',
                border:
                    '1px solid rgba(255,255,255,0.12)'
            });
            /*
             * Prefer placing it directly beneath the extended
             * account/profile controls.
             */
            var menuButtons =
                $('#lm-extended-menu-btns');
            if (
                menuButtons.length
            ) {
                panel.insertAfter(
                    menuButtons
                );
            } else {
                var profilePanels =
                    profile
                        .find(
                            '.agario-profile-panel'
                        )
                        .not(
                            '#exp-bar'
                        );
                if (
                    profilePanels.length
                ) {
                    profilePanels
                        .first()
                        .append(
                            panel
                        );
                } else {
                    profile.append(
                        panel
                    );
                }
            }
        }
        panel.css({
            background:
                theme.pc2,
            color:
                theme.tc
        });
        /*
         * ─────────────────────────────────────────────────────────
         * NEXT LEVEL REWARD
         * ─────────────────────────────────────────────────────────
         */
        var xpEntry =
            typeof window
                .getAgarXpEntry ===
                'function'
                ? window
                    .getAgarXpEntry(
                        level
                    )
                : null;
        var levelRewardId =
            xpEntry &&
            xpEntry.levelUpBonusId
                ? String(
                    xpEntry
                        .levelUpBonusId
                )
                : '';
        var levelRewardText =
            (
                levelRewardId &&
                typeof window
                    .formatAgarReward ===
                    'function'
            )
                ? window
                    .formatAgarReward(
                        levelRewardId
                    )
                : '';
        /*
         * ─────────────────────────────────────────────────────────
         * HOURLY BONUS
         * ─────────────────────────────────────────────────────────
         */
        var hourlySeconds =
            window
                .getLiveTimedEventSecondsRemaining(
                    'hourlyBonus'
                );
        var hourlyInfo =
            typeof window
                .getAgarTimedEventInfo ===
                'function'
                ? window
                    .getAgarTimedEventInfo(
                        'hourlyBonus',
                        hourlySeconds ===
                            null
                            ? undefined
                            : hourlySeconds
                    )
                : null;
        var hourlyRewardId =
            hourlyInfo &&
            hourlyInfo.bonusId
                ? hourlyInfo
                    .bonusId
                : '';
        var hourlyRewardText =
            (
                hourlyRewardId &&
                typeof window
                    .formatAgarReward ===
                    'function'
            )
                ? window
                    .formatAgarReward(
                        hourlyRewardId
                    )
                : '';
        var hourlyTimerText;
        /* Official: an event missing from the received list is available. No login yet
         * (or a logout, which empties the state): the login always writes hourlyBonus. */
        var noTimedEventLogin = !window._lmTimedEventState || !window._lmTimedEventState.hourlyBonus;
        if (
            noTimedEventLogin
        ) {
            hourlyTimerText =
                _lmUR('waitingServer');
        } else if (
            hourlySeconds === null ||
            hourlySeconds <=
            0
        ) {
            hourlyTimerText =
                _lmUR('ready');
        } else {
            hourlyTimerText =
                window
                    ._formatLmEconomySeconds(
                        hourlySeconds
                    );
        }
        /*
         * ─────────────────────────────────────────────────────────
         * DAILY QUEST / TIME-VARIABLE SKIP PRICE
         * ─────────────────────────────────────────────────────────
         */
        var dailySeconds =
            window
                .getLiveTimedEventSecondsRemaining(
                    'dailyQuest'
                );
        var dailyInfo =
            typeof window
                .getAgarTimedEventInfo ===
                'function'
                ? window
                    .getAgarTimedEventInfo(
                        'dailyQuest',
                        dailySeconds ===
                            null
                            ? undefined
                            : dailySeconds
                    )
                : null;
        var dailyTimerText;
        /* Official QuestsController: no dailyQuest event means a quest can start now. */
        if (
            noTimedEventLogin
        ) {
            dailyTimerText =
                _lmUR('waitingServer');
        } else if (
            dailySeconds === null ||
            dailySeconds <=
            0
        ) {
            dailyTimerText =
                _lmUR('ready');
        } else {
            dailyTimerText =
                window
                    ._formatLmEconomySeconds(
                        dailySeconds
                    );
        }
        var dailyPriceText =
            '';
        if (
            dailyInfo &&
            dailyInfo.purchaseId &&
            dailyInfo.currentPrice !==
                null &&
            dailyInfo.currentPrice !==
                undefined
        ) {
            /* with dailyPriceText (the button below needs both) */
            var dailyPrice: number | undefined =
                Math.max(
                    0,
                    Number(
                        dailyInfo
                            .currentPrice
                    ) ||
                    0
                );
            dailyPriceText =
                typeof window
                    .formatAgarCurrency ===
                    'function'
                    ? window
                        .formatAgarCurrency(
                            dailyPrice,
                            dailyInfo
                                .currency
                        )
                    : (
                        String(
                            dailyPrice
                        ) +
                        (
                            dailyInfo
                                .currency
                                ? (
                                    ' ' +
                                    dailyInfo
                                        .currency
                                )
                                : ''
                        )
                    );
        }
        /*
         * Small helper for a consistent row.
         */
        function buildRow(
            icon: string,
            label: string,
            mainText: string,
            rightHtml: string
        ): string {
            return (
                '<div style="' +
                    'display:flex;' +
                    'align-items:center;' +
                    'gap:8px;' +
                    'min-height:30px;' +
                    'padding:5px 2px;' +
                    'border-top:1px solid rgba(255,255,255,0.07);' +
                '">' +
                    '<div style="' +
                        'width:22px;' +
                        'flex:0 0 22px;' +
                        'text-align:center;' +
                        'font-size:15px;' +
                    '">' +
                        window
                            ._lmEconomyEscape(
                                icon
                            ) +
                    '</div>' +
                    '<div style="' +
                        'min-width:0;' +
                        'flex:1;' +
                    '">' +
                        '<div style="' +
                            'font-size:11px;' +
                            'font-weight:700;' +
                            'color:' +
                            window
                                ._lmEconomyEscape(
                                    theme.tc
                                ) +
                            ';' +
                        '">' +
                            window
                                ._lmEconomyEscape(
                                    label
                                ) +
                        '</div>' +
                        '<div style="' +
                            'font-size:10px;' +
                            'overflow:hidden;' +
                            'text-overflow:ellipsis;' +
                            'white-space:normal;' +
                            'color:' +
                            window
                                ._lmEconomyEscape(
                                    theme.tc2
                                ) +
                            ';' +
                        '">' +
                            window
                                ._lmEconomyEscape(
                                    mainText
                                ) +
                        '</div>' +
                    '</div>' +
                    (
                        rightHtml ||
                        ''
                    ) +
                '</div>'
            );
        }
        var html =
            '<div style="' +
                'display:flex;' +
                'align-items:center;' +
                'justify-content:space-between;' +
                'padding:0 2px 7px 2px;' +
            '">' +
                '<strong style="' +
                    'font-size:11px;' +
                    'letter-spacing:.5px;' +
                '">' +
                    _lmUE('rewardsTimers') +
                '</strong>' +
            '</div>';
        html +=
            buildRow(
                '\u2B50',
                /* String() turns the numbers into text */
                _lmUR('levelNext').replace('{0}', String(level)).replace('{1}', String(level + 1)),
                levelRewardText ||
                    (
                        levelRewardId
                            ? levelRewardId
                            : _lmUR('noReward')
                    ),
                ''
            );
        html +=
            buildRow(
                '\uD83D\uDCB0',
                _lmUR('hourlyBonus'),
                hourlyRewardText ||
                    _lmUR('timedReward'),
                '<div style="' +
                    'font-size:10px;' +
                    'font-weight:700;' +
                    'white-space:nowrap;' +
                    'color:' +
                    window
                        ._lmEconomyEscape(
                            theme.b2
                        ) +
                    ';' +
                '">' +
                    window
                        ._lmEconomyEscape(
                            hourlyTimerText
                        ) +
                '</div>'
            );
        var dailyButtonHtml =
            '';
        if (
            dailySeconds !==
                null &&
            dailySeconds > 0 &&
            dailyInfo &&
            dailyInfo.purchaseId &&
            dailyPriceText &&
            /* official: the paid New quest only while no quest runs (WAITING) */
            !(LM.economy.isQuestRunning && LM.economy.isQuestRunning())
        ) {
            var _dailyCanAfford = dailyPrice != null
                ? (window._lmGetCurrencyBalance(dailyInfo.currency) >= dailyPrice)
                : true;
            dailyButtonHtml =
                '<button ' +
                    'type="button" ' +
                    'class="btn btn-xs lm-timed-event-skip-buy" ' +
                    'data-event-id="dailyQuest" ' +
                    'data-purchase-id="' +
                        window
                            ._lmEconomyEscape(
                                dailyInfo
                                    .purchaseId
                            ) +
                    '" ' +
                    (_dailyCanAfford ? '' : 'disabled ') +
                    'style="' +
                        'margin-left:6px;' +
                        'font-size:9px;' +
                        'padding:3px 6px;' +
                        'background:' +
                            window
                                ._lmEconomyEscape(
                                    theme.b1
                                ) +
                        ';' +
                        'color:' +
                            window
                                ._lmEconomyEscape(
                                    theme.btc
                                ) +
                        ';' +
                        'border:0;' +
                        'white-space:nowrap;' +
                        (_dailyCanAfford ? '' : 'opacity:.45;cursor:not-allowed;filter:grayscale(40%);') +
                    '"' +
                    (_dailyCanAfford ? '' : ' title="' + _lmUE('lmx.ui.notEnough', [dailyInfo.currency || _lmUR('lmx.ui.currency')]) + '"') +
                '>' +
                    _lmUE('lmx.ui.newQuestPrice', [dailyPriceText]) +
                '</button>';
        }
        html +=
            buildRow(
                '\uD83C\uDFAF',
                _lmUR('dailyQuest'),
                dailyTimerText,
                dailyButtonHtml
            );
        /*
         * POTION SLOTS — Horizontal visual strip
         *
         * Reads live state from existing #potion1/2/3 DOM.
         * Renders 3 visual potion bottles side by side.
         */
        /* The real slot state is written by updatePotions()/newPotion() into
         * legendmod.user.potionsStatus ('potion1'..'potion3'); window.LM is only a stub. */
        var _realUser = (window.application && window.application.user) || (window.legendmod && window.legendmod.user) || null;
        var potionStates =
            (_realUser && _realUser.potionsStatus) ||
            (window.LM && window.LM.user && window.LM.user.potionsStatus) || {};
        var _pvEmpty = '<svg viewBox="0 0 40 56" width="28" height="38">' +
            '<rect x="14" y="0" width="12" height="8" rx="2" fill="#667" opacity=".5"/>' +
            '<path d="M12 8 L10 20 Q8 28 8 34 L8 48 Q8 54 14 54 L26 54 Q32 54 32 48 L32 34 Q32 28 30 20 L28 8 Z" fill="none" stroke="#556" stroke-width="1.5" opacity=".35"/>' +
            '</svg>';
        var _pvBrew = '<svg viewBox="0 0 40 56" width="28" height="38">' +
            '<rect x="14" y="0" width="12" height="8" rx="2" fill="#a0522d"/>' +
            '<path d="M12 8 L10 20 Q8 28 8 34 L8 48 Q8 54 14 54 L26 54 Q32 54 32 48 L32 34 Q32 28 30 20 L28 8 Z" fill="#2e7d32" opacity=".85" stroke="#388e3c" stroke-width="1"/>' +
            '<ellipse cx="20" cy="14" rx="5" ry="2" fill="#4caf50" opacity=".6"/>' +
            '</svg>';
        var _pvBrewing = '<svg viewBox="0 0 40 56" width="28" height="38">' +
            '<rect x="14" y="0" width="12" height="8" rx="2" fill="#a0522d"/>' +
            '<path d="M12 8 L10 20 Q8 28 8 34 L8 48 Q8 54 14 54 L26 54 Q32 54 32 48 L32 34 Q32 28 30 20 L28 8 Z" fill="#e65100" opacity=".75" stroke="#ff6d00" stroke-width="1"/>' +
            '<circle cx="15" cy="38" r="2" fill="#ffab00" opacity=".7"><animate attributeName="cy" values="38;30;38" dur="1.8s" repeatCount="indefinite"/></circle>' +
            '<circle cx="22" cy="42" r="1.5" fill="#ffab00" opacity=".6"><animate attributeName="cy" values="42;32;42" dur="2.2s" repeatCount="indefinite"/></circle>' +
            '<circle cx="26" cy="40" r="1.8" fill="#ffab00" opacity=".5"><animate attributeName="cy" values="40;28;40" dur="2s" repeatCount="indefinite"/></circle>' +
            '</svg>';
        var _pvOpen = '<svg viewBox="0 0 40 56" width="28" height="38">' +
            '<rect x="14" y="0" width="12" height="8" rx="2" fill="#b8860b"/>' +
            '<path d="M12 8 L10 20 Q8 28 8 34 L8 48 Q8 54 14 54 L26 54 Q32 54 32 48 L32 34 Q32 28 30 20 L28 8 Z" fill="#7b1fa2" opacity=".85" stroke="#9c27b0" stroke-width="1"/>' +
            '<polygon points="20,6 22,2 24,6 22,4" fill="#ffeb3b" opacity=".9"><animate attributeName="opacity" values=".9;.4;.9" dur="1s" repeatCount="indefinite"/></polygon>' +
            '<polygon points="16,4 18,0 20,4 18,2" fill="#ffc107" opacity=".7"><animate attributeName="opacity" values=".7;.3;.7" dur="1.2s" repeatCount="indefinite"/></polygon>' +
            '<ellipse cx="20" cy="14" rx="5" ry="2" fill="#ce93d8" opacity=".5"/>' +
            '</svg>';
        var _rarityAccents: Record<string, string> = {
            common: '#78909c', exotic: '#26c6da', rare: '#42a5f5',
            superior: '#66bb6a', epic: '#ab47bc', legendary: '#ef5350',
            mythical: '#ffb300', mystical: '#7e57c2'
        };
        html +=
            '<div style="display:flex;gap:6px;padding:6px 4px;border-top:1px solid rgba(255,255,255,0.07);">';
        /* Official getPotionState: an obtained potion cannot be brewed while
         * another slot is brewing (UNAVAILABLE; the server answers 3). */
        var pAnyBrewing = false;
        for (var bSlot = 1; bSlot <= 3; bSlot++) {
            var bp = potionStates['potion' + bSlot];
            if (bp && Number(bp.status) === 2) {
                var bSecs = typeof window.getLivePotionSecondsRemaining === 'function'
                    ? window.getLivePotionSecondsRemaining(bp) : null;
                if (bSecs === null || bSecs > 0) pAnyBrewing = true;
            }
        }
        for (var slot = 1; slot <= 3; slot++) {
            var potionKey = 'potion' + slot;
            var pp = potionStates[potionKey] || null;
            /* A slot without a potion is empty: the server answers "not available"
             * (brew result 2) to a brew on it, so it must not be offered as BREW. */
            var pState = 'empty';
            var pRarity = '';
            var pTimer = '';
            var pSkipHtml = '';
            var pSvg = _pvEmpty;
            var pGlow = 'none';
            var pBorder = 'rgba(255,255,255,0.15)';
            var pBg = 'rgba(255,255,255,0.03)';
            if (pp) {
                /* a potion is in the slot: brewable unless the status says otherwise */
                pState = 'brew';
                pSvg = _pvBrew;
                pGlow = '0 0 8px rgba(76,175,80,0.5)';
                pBorder = '#4caf50';
                pBg = 'rgba(76,175,80,0.08)';
                /*
                 * Extract rarity from productId (e.g. "potion_exotic" → "exotic").
                 * Falls back to legacy DOM img src scraping only if productId missing.
                 */
                var ppProductId = pp.productId || pp.type || '';
                var pRarityMatch = ppProductId.match(/potion_([a-z]+)/i);
                if (pRarityMatch && pRarityMatch[1]) {
                    pRarity = pRarityMatch[1].toLowerCase();
                } else {
                    var potionEl = document.getElementById(potionKey);
                    if (potionEl) {
                        var pImg = potionEl.querySelector('img');
                        var pSrc = pImg ? String(pImg.src || '') : '';
                        var pSrcMatch = pSrc.match(/potion_([a-z]+)\./i);
                        if (pSrcMatch && pSrcMatch[1]) pRarity = pSrcMatch[1].toLowerCase();
                    }
                }
                var ppStatus = Number(pp.status) || 0;
                var ppSecsLeft = typeof window.getLivePotionSecondsRemaining === 'function'
                    ? window.getLivePotionSecondsRemaining(pp) : null;
                /*
                 * Status 2 with an expired timer means the brew is done.
                 * The server doesn't push a status update — the client must infer it.
                 */
                if (ppStatus === 2 && ppSecsLeft !== null && ppSecsLeft <= 0) {
                    ppStatus = 3;
                }
                if (ppStatus === 1 && pAnyBrewing) {
                    /* Obtained, waits until the running brew finishes */
                    pState = 'wait';
                    pSvg = _pvBrew;
                    pGlow = 'none';
                    pBorder = 'rgba(255,255,255,0.25)';
                    pBg = 'rgba(255,255,255,0.03)';
                } else if (ppStatus === 1) {
                    /* Obtained, ready to brew */
                    pState = 'brew';
                    pSvg = _pvBrew;
                    pGlow = '0 0 8px rgba(76,175,80,0.5)';
                    pBorder = '#4caf50';
                    pBg = 'rgba(76,175,80,0.08)';
                } else if (ppStatus === 2) {
                    /* Actively brewing — live countdown */
                    pState = 'brewing';
                    if (ppSecsLeft !== null && ppSecsLeft >= 3600) {
                        /* an hour or more (rare 7 h brew): the row timers' 6h 59m, not 419:59 */
                        pTimer = window._formatLmEconomySeconds(ppSecsLeft);
                    } else if (ppSecsLeft !== null && ppSecsLeft > 0) {
                        var bMin = Math.floor(ppSecsLeft / 60);
                        var bSec = ppSecsLeft % 60;
                        pTimer = (bMin < 10 ? '0' : '') + bMin + ':' +
                                 (bSec < 10 ? '0' : '') + bSec;
                    } else {
                        pTimer = '...';
                    }
                    pSvg = _pvBrewing;
                    pGlow = '0 0 8px rgba(255,152,0,0.5)';
                    pBorder = '#ff9800';
                    pBg = 'rgba(255,152,0,0.08)';
                } else if (ppStatus === 3) {
                    /* Brewed, ready to open */
                    pState = 'open';
                    pSvg = _pvOpen;
                    pGlow = '0 0 12px rgba(156,39,176,0.6), 0 0 4px rgba(255,235,59,0.4)';
                    pBorder = '#9c27b0';
                    pBg = 'rgba(156,39,176,0.1)';
                }
                /* ppStatus === 0 or unknown: leave as default 'brew' */
            }
            var pAccent = (pRarity && _rarityAccents[pRarity]) ? _rarityAccents[pRarity] : '';
            if (pAccent) pBorder = pAccent;
            var pRarityLabel = pRarity
                ? (pRarity.charAt(0).toUpperCase() + pRarity.slice(1))
                : '';
            /* Skip button for brewing potions */
            if (pState === 'brewing') {
                if (pp && Number(pp.status) === 2) {
                    var ppId = pp.productId || pp.type || '';
                    var ppSec = window.getLivePotionSecondsRemaining(pp);
                    var ppInfo = typeof window.getAgarPotionInfo === 'function'
                        ? window.getAgarPotionInfo(ppId, slot, ppSec === null ? undefined : ppSec)
                        : null;
                    if (typeof window._lmSkipBrewTokenForSlot === 'function' &&
                        window._lmSkipBrewTokenForSlot(slot)) {
                        /* skip token already owned: opening the slot uses it */
                        pSkipHtml =
                            '<button type="button" class="btn btn-xs lm-potion-skip-buy" ' +
                                'data-potion-id="' + window._lmEconomyEscape(ppId) + '" ' +
                                'data-slot="' + slot + '" ' +
                                'data-purchase-id="" ' +
                                'style="font-size:8px;padding:2px 5px;background:' +
                                    window._lmEconomyEscape(theme.b3) + ';color:' +
                                    window._lmEconomyEscape(theme.btc) +
                                    ';border:0;border-radius:var(--lm-radius-s,4px);white-space:nowrap;margin-top:2px;cursor:pointer;"' +
                            '>' + _lmUE('skipOwned') + '</button>';
                    } else if (ppInfo && ppInfo.purchaseId &&
                        ppInfo.currentPrice !== null && ppInfo.currentPrice !== undefined) {
                        var ppPrice = Math.max(0, Number(ppInfo.currentPrice) || 0);
                        var ppPriceText = typeof window.formatAgarCurrency === 'function'
                            ? window.formatAgarCurrency(ppPrice, ppInfo.currency)
                            : (String(ppPrice) + (ppInfo.currency ? (' ' + ppInfo.currency) : ''));
                        pSkipHtml =
                            '<button type="button" class="btn btn-xs lm-potion-skip-buy" ' +
                                'data-potion-id="' + window._lmEconomyEscape(ppId) + '" ' +
                                'data-slot="' + slot + '" ' +
                                'data-purchase-id="' + window._lmEconomyEscape(ppInfo.purchaseId) + '" ' +
                                (typeof window._lmHasPendingSoftPurchase === 'function' && window._lmHasPendingSoftPurchase(ppInfo.purchaseId) ? 'disabled ' : '') +
                                'style="font-size:8px;padding:2px 5px;background:' +
                                    window._lmEconomyEscape(theme.b3) + ';color:' +
                                    window._lmEconomyEscape(theme.btc) +
                                    ';border:0;border-radius:var(--lm-radius-s,4px);white-space:nowrap;margin-top:2px;cursor:pointer;"' +
                            '>' + _lmUE('skip') + ' ' + window._lmEconomyEscape(ppPriceText) + '</button>';
                    }
                }
            }
            /* Status line */
            var pStatus = '';
            if (pState === 'empty') {
                pStatus = '<div style="font-size:8px;color:#888;font-weight:700;">' + _lmUE('pEmpty') + '</div>';
            } else if (pState === 'brew') {
                pStatus =
                    (pRarityLabel ? '<div style="font-size:9px;color:' + pBorder + ';font-weight:700;">' + pRarityLabel + '</div>' : '') +
                    '<div style="font-size:8px;color:#8bc34a;font-weight:700;">\u25B6 ' + _lmUE('pBrew') + '</div>';
            } else if (pState === 'wait') {
                pStatus =
                    (pRarityLabel ? '<div style="font-size:9px;color:' + pBorder + ';font-weight:700;">' + pRarityLabel + '</div>' : '') +
                    '<div style="font-size:8px;color:#888;font-weight:700;" title="' + _lmUE('anotherBrewing') + '">' + _lmUE('pWaiting') + '</div>';
            } else if (pState === 'brewing') {
                pStatus =
                    (pRarityLabel ? '<div style="font-size:9px;color:' + pBorder + ';font-weight:700;">' + pRarityLabel + '</div>' : '') +
                    '<div style="font-size:10px;color:#ff9800;font-weight:900;font-variant-numeric:tabular-nums;">' + pTimer + '</div>' +
                    pSkipHtml;
            } else if (pState === 'open') {
                pStatus =
                    (pRarityLabel ? '<div style="font-size:9px;color:' + pBorder + ';font-weight:700;">' + pRarityLabel + '</div>' : '') +
                    '<div style="font-size:8px;color:#ce93d8;font-weight:800;">\u2728 ' + _lmUE('pOpen') + '</div>';
            }
            /* Clickable for brew/open states */
            var pActionClass = '';
            var pActionAttr = '';
            var pCursor = '';
            var pBusy = window._lmPotionBusy && Date.now() - (window._lmPotionBusy[slot] || 0) < 5000;
            if (pBusy && (pState === 'brew' || pState === 'open')) {
                pCursor = 'cursor:not-allowed;opacity:.45;';
            } else if (pState === 'brew') {
                pActionClass = ' lm-potion-action';
                pActionAttr = ' data-slot="' + slot + '" data-action="brew"';
                pCursor = 'cursor:pointer;';
            } else if (pState === 'open') {
                pActionClass = ' lm-potion-action';
                pActionAttr = ' data-slot="' + slot + '" data-action="open"';
                pCursor = 'cursor:pointer;';
            }
            html +=
                '<div class="' + pActionClass.trim() + '"' + pActionAttr + ' style="' +
                    'flex:1;display:flex;flex-direction:column;align-items:center;' +
                    'padding:5px 2px 4px;border-radius:var(--lm-radius,6px);' +
                    'border:1px solid ' + pBorder + ';' +
                    'background:' + pBg + ';' +
                    'box-shadow:' + pGlow + ';' +
                    'transition:box-shadow .3s,opacity .2s;min-width:0;' + pCursor +
                '">' +
                    '<div style="margin-bottom:2px;line-height:0;">' + pSvg + '</div>' +
                    pStatus +
                '</div>';
        }
        html += '</div>';
        var el = panel[0] as HTMLElement | undefined;
        var passive = !/<(?:button|input|select|textarea|a)\b|\blm-potion-action\b/i.test(html);
        var previous = el && passive ? passiveMarkup.get(el) : undefined;
        if (!el || !previous || previous.source !== html || previous.dom !== el.innerHTML) {
            panel.html(
                html
            );
            if (el) {
                if (passive) passiveMarkup.set(el, { source: html, dom: el.innerHTML });
                else passiveMarkup.delete(el);
            }
        }
        return true;
    }
    LM.economy.renderAgarEconomyPanel = renderAgarEconomyPanel;
    window.renderAgarEconomyPanel = renderAgarEconomyPanel;
    /* A request of the panel was not sent. The login not confirmed yet is the one refusal
     * without a notice of its own (a missing protocol or connection already showed one). */
    /* the toast tag (lmx.ui.tagPotion, lmx.ui.tagEvent) */
    function warnIfLoginWait(tagKey: string) {
        if (window.toastr && typeof window.lmAccountReady === 'function' && !window.lmAccountReady()) {
            toastr.warning('<b>[' + _lmUE(tagKey) + ']:</b> ' + _lmUE('lmx.ui.loginWaitConnected'));
        }
    }
    /*
     * ─────────────────────────────────────────────────────────────────
     * PURCHASE BUTTONS
     * ─────────────────────────────────────────────────────────────────
     *
     * IMPORTANT:
     *
     * These DO NOT implement a new shop transport.
     *
     * purchaseId came from GameConfiguration.
     * window.softPurchase() is the existing transport.
     */
    $(document)
        .off(
            'click.lmPotionSkipBuy',
            '.lm-potion-skip-buy'
        )
        .on(
            'click.lmPotionSkipBuy',
            '.lm-potion-skip-buy',
            function (this: HTMLElement,
                event: Event
            ) {
                event.preventDefault();
                event.stopPropagation();
                /* a private room keeps no economy (nothing answers there): its notice, nothing sent */
                if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
                var button =
                    $(this);
                var purchaseId =
                    String(
                        button.attr(
                            'data-purchase-id'
                        ) ||
                        ''
                    );
                var potionId =
                    String(
                        button.attr(
                            'data-potion-id'
                        ) ||
                        ''
                    );
                var slot =
                    parseInt(
                        button.attr(
                            'data-slot'
                        ),
                        10
                    ) ||
                    0;
                /* An already owned skip token for this slot is used by opening the
                 * slot (official handlePendingRewards/getSkipProduct): no purchase. */
                if (
                    slot &&
                    typeof window._lmSkipBrewTokenForSlot === 'function' &&
                    window._lmSkipBrewTokenForSlot(slot) &&
                    typeof window.openPotion === 'function'
                ) {
                    button.prop('disabled', true);
                    if (window.openPotion(slot, true) === false) {
                        button.prop('disabled', false);
                        warnIfLoginWait('lmx.ui.tagPotion');
                    }
                    return false;
                }
                if (
                    !purchaseId
                ) {
                    return false;
                }
                if (
                    typeof window
                        .validateShopIntegrity ===
                        'function' &&
                    !window
                        .validateShopIntegrity(
                            'skip potion brew'
                        )
                ) {
                    return false;
                }
                if (
                    typeof window
                        .softPurchase !==
                        'function'
                ) {
                    if (
                        window.toastr
                    ) {
                        toastr.error(
                            '<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.softPurchaseUnavailable')
                        );
                    }
                    return false;
                }
                if (purchaseId && typeof window._lmHasPendingSoftPurchase === 'function' &&
                    window._lmHasPendingSoftPurchase(purchaseId)) {
                    if (window.toastr) toastr.info('<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.skipProcessing'));
                    return false;
                }
                button.prop(
                    'disabled',
                    true
                );
                /* Official skipPotionBrew: activate potionSkipBrew, buy the skip
                 * product, then open the slot (opcode 124) which uses it. */
                if (
                    typeof window.lmAccountReady !== 'function' ||
                    window.lmAccountReady()
                ) {
                    if (
                        window.application &&
                        typeof window.application.activateTimedEvent === 'function'
                    ) {
                        window.application.activateTimedEvent('potionSkipBrew');
                    }
                }
                var skipSent = window
                    .softPurchase(
                        purchaseId,
                        {
                            kind:
                                'potion-skip',
                            potionId:
                                potionId,
                            slot:
                                slot,
                            purchaseId:
                                purchaseId,
                            onSuccess:
                                function () {
                                    button.prop(
                                        'disabled',
                                        false
                                    );
                                    /* The purchase only grants the skip token; opening
                                     * the slot is what skips the brew. */
                                    if (
                                        slot &&
                                        typeof window.openPotion === 'function'
                                    ) {
                                        window.openPotion(slot, true);
                                    }
                                    if (
                                        typeof window
                                            .renderAgarEconomyPanel ===
                                            'function'
                                    ) {
                                        window
                                            .renderAgarEconomyPanel();
                                    }
                                },
                            onFailure:
                                function (
                                    reason: unknown
                                ) {
                                    button.prop(
                                        'disabled',
                                        false
                                    );
                                    console.warn(
                                        '[LM POTION] Skip purchase failed:',
                                        purchaseId,
                                        reason
                                    );
                                    if (window._lmPurchaseFailToast) window._lmPurchaseFailToast(_lmUE('lmx.ui.tagPotion'), reason);
                                },
                            // No opcode 71 within the timeout: onFailure
                            // never runs, so re-enable here too.
                            onTimeout:
                                function () {
                                    button.prop(
                                        'disabled',
                                        false
                                    );
                                }
                        }
                    );
                // Not sent (login not confirmed, already pending, not
                // connected or encode error):
                // softPurchase calls no callback, so re-enable here.
                if (skipSent !== true) {
                    button.prop(
                        'disabled',
                        false
                    );
                    warnIfLoginWait('lmx.ui.tagPotion');
                }
                return false;
            }
        );
    $(document)
        .off(
            'click.lmTimedEventSkipBuy',
            '.lm-timed-event-skip-buy'
        )
        .on(
            'click.lmTimedEventSkipBuy',
            '.lm-timed-event-skip-buy',
            function (this: HTMLElement,
                event: Event
            ) {
                event.preventDefault();
                event.stopPropagation();
                /* a private room keeps no economy (nothing answers there): its notice, nothing sent */
                if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
                var button =
                    $(this);
                var eventId =
                    String(
                        button.attr(
                            'data-event-id'
                        ) ||
                        ''
                    );
                var purchaseId =
                    String(
                        button.attr(
                            'data-purchase-id'
                        ) ||
                        ''
                    );
                if (
                    !eventId ||
                    !purchaseId
                ) {
                    return false;
                }
                if (
                    typeof window
                        .validateShopIntegrity ===
                        'function' &&
                    !window
                        .validateShopIntegrity(
                            'skip timed event'
                        )
                ) {
                    return false;
                }
                if (
                    typeof window
                        .softPurchase !==
                        'function'
                ) {
                    if (
                        window.toastr
                    ) {
                        toastr.error(
                            '<b>[' + _lmUE('lmx.ui.tagEvent') + ']:</b> ' + _lmUE('lmx.ui.softPurchaseUnavailable')
                        );
                    }
                    return false;
                }
                /*
                 * Disable immediately + visual feedback.
                 *
                 * Do NOT re-enable on success:
                 * the panel re-render will replace the entire DOM,
                 * and the new quest state won't have a skip button.
                 *
                 * Only re-enable on failure so the user can retry.
                 */
                var originalText =
                    button.text();
                var _skipOriginalText = button.text();
                button.prop(
                    'disabled',
                    true
                );
                button.css({
                    opacity: '.55',
                    cursor: 'not-allowed'
                });
                button.text(
                    _lmUR('lmx.ui.working')
                );
                /* Restore when the purchase settles or the call is refused. */
                window._lmRestoreWhenPurchaseSettled(purchaseId, function () {
                    button.prop('disabled', false);
                    button.css({ opacity: '', cursor: '' });
                    button.text(_skipOriginalText);
                });
                var eventSent = window
                    .softPurchase(
                        purchaseId,
                        {
                            kind:
                                'timed-event-skip',
                            eventId:
                                eventId,
                            purchaseId:
                                purchaseId,
                            onSuccess:
                                function () {
                                    /*
                                     * Button stays disabled.
                                     *
                                     * The re-render below rebuilds
                                     * the entire panel from live state.
                                     */
                                    if (
                                        typeof window
                                            .renderAgarEconomyPanel ===
                                            'function'
                                    ) {
                                        window
                                            .renderAgarEconomyPanel();
                                    }
                                },
                            onFailure:
                                function (
                                    reason: unknown
                                ) {
                                    button.prop(
                                        'disabled',
                                        false
                                    );
                                    button.css({
                                        opacity: '1',
                                        cursor: 'pointer'
                                    });
                                    button.text(
                                        originalText
                                    );
                                    console.warn(
                                        '[LM EVENT] Timed-event purchase failed:',
                                        eventId,
                                        purchaseId,
                                        reason
                                    );
                                    if (window._lmPurchaseFailToast) window._lmPurchaseFailToast(_lmUE('lmx.ui.tagEvent'), reason);
                                }
                        }
                    );
                /* not sent: the button comes back by _lmRestoreWhenPurchaseSettled above */
                if (eventSent !== true) {
                    warnIfLoginWait('lmx.ui.tagEvent');
                }
                return false;
            }
        );
    /*
     * ─────────────────────────────────────────────────────────────────
     * POTION BREW / OPEN — Direct bottle click actions
     * ─────────────────────────────────────────────────────────────────
     *
     * BREW  = Start brewing a potion in this slot.
     *         Calls window.brewPotion(slot) → opcode 122.
     *         Server responds opcode 123 → updatePotions → re-render.
     *
     * OPEN  = Open/consume a ready potion.
     *         Calls window.openPotion(slot, true) → opcode 124.
     *         Server responds opcode 125 → updatePotions → re-render.
     *
     * In both cases: disable on click, server response triggers
     * lm-potions-updated which re-renders the entire panel.
     */
    $(document)
        .off(
            'click.lmPotionAction',
            '.lm-potion-action'
        )
        .on(
            'click.lmPotionAction',
            '.lm-potion-action',
            function (this: HTMLElement,
                event: Event
            ) {
                event.preventDefault();
                event.stopPropagation();
                /* a private room keeps no economy (nothing answers there): its notice, nothing sent */
                if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
                var el =
                    $(this);
                if (
                    el.hasClass(
                        'lm-potion-busy'
                    )
                ) {
                    return false;
                }
                var slot =
                    parseInt(
                        el.attr(
                            'data-slot'
                        ),
                        10
                    );
                var action =
                    String(
                        el.attr(
                            'data-action'
                        ) ||
                        ''
                    );
                if (
                    !slot ||
                    slot < 1 ||
                    slot > 3 ||
                    !action
                ) {
                    return false;
                }
                /*
                 * Visual feedback: dim + busy flag.
                 *
                 * The panel re-render from lm-potions-updated
                 * will replace this entire DOM, so we never
                 * need to manually un-dim.
                 */
                /* the 5 s panel refresh rebuilt the DOM (busy class lost) before the
                 * server answered: remember the slot for 5 s or until lm-potions-updated */
                window._lmPotionBusy = window._lmPotionBusy || {};
                if (Date.now() - (window._lmPotionBusy[slot] || 0) < 5000) {
                    return false;
                }
                window._lmPotionBusy[slot] = Date.now();
                el.addClass(
                    'lm-potion-busy'
                );
                el.css({
                    opacity: '.45',
                    cursor: 'not-allowed',
                    'pointer-events': 'none'
                });
                if (
                    action ===
                    'brew'
                ) {
                    if (
                        typeof window
                            .brewPotion ===
                            'function'
                    ) {
                        if (window.brewPotion(slot) === false) {
                            /* nothing sent: free the slot now, no "Brewing" toast */
                            delete window._lmPotionBusy[slot];
                            warnIfLoginWait('lmx.ui.tagPotion');
                            window.renderAgarEconomyPanel();
                        } else if (
                            window.toastr
                        ) {
                            toastr.info(
                                '<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.brewingSlot', [slot])
                            );
                        }
                    } else {
                        if (
                            window.toastr
                        ) {
                            toastr.error(
                                '<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.brewUnavailable')
                            );
                        }
                    }
                } else if (
                    action ===
                    'open'
                ) {
                    if (
                        typeof window
                            .openPotion ===
                            'function'
                    ) {
                        if (window.openPotion(slot, true) === false) {
                            /* nothing sent: free the slot now, no "Opening" toast */
                            delete window._lmPotionBusy[slot];
                            warnIfLoginWait('lmx.ui.tagPotion');
                            window.renderAgarEconomyPanel();
                        } else if (
                            window.toastr
                        ) {
                            toastr.info(
                                '<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.openingSlot', [slot])
                            );
                        }
                    } else {
                        if (
                            window.toastr
                        ) {
                            toastr.error(
                                '<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.openUnavailable')
                            );
                        }
                    }
                }
                /*
                 * Safety re-render after 5s in case server
                 * does not respond (e.g. already brewing).
                 */
                setTimeout(
                    function () {
                        if (
                            typeof window
                                .renderAgarEconomyPanel ===
                                'function'
                        ) {
                            window
                                .renderAgarEconomyPanel();
                        }
                    },
                    5000
                );
                return false;
            }
        );
    /*
     * Server/config changes trigger immediate repaints.
     */
    document.addEventListener(
        'lm-potions-updated',
        function () {
            window._lmPotionBusy = {};
            if (
                typeof window
                    .renderAgarEconomyPanel ===
                    'function'
            ) {
                window
                    .renderAgarEconomyPanel();
            }
        }
    );
    document.addEventListener(
        'lm-timed-events-updated',
        function () {
            if (
                typeof window
                    .renderAgarEconomyPanel ===
                    'function'
            ) {
                window
                    .renderAgarEconomyPanel();
            }
        }
    );
    document.addEventListener(
        'lm-agar-config-index-ready',
        function () {
            if (
                typeof window
                    .renderAgarEconomyPanel ===
                    'function'
            ) {
                window
                    .renderAgarEconomyPanel();
            }
        }
    );
    /* (a second, identical lm-potions-updated listener rendered the panel twice per update) */
    /*
     * One lightweight UI countdown tick.
     *
     * It does NOT:
     *
     *      - make network requests
     *      - recalculate account state
     *      - activate rewards
     *
     * It only derives remaining seconds from readyAt.
     */
    /* EVT-5: the countdown runs only while the menu is shown (the menuVisibility hook of
     * app-menu-visibility.js starts and stops it; it is up at load, so it starts at once).
     * _lmEconomyPanelRefreshTimer is the install-once guard (undefined before) and the interval id
     * (0 while stopped); profile-sync reads !! of it, and its own 5 s sync is stopped then too. */
    if (window._lmEconomyPanelRefreshTimer === undefined) {
        window._lmEconomyPanelRefreshTimer = 0;
        var countdownTick = function () {
            if (document.hidden) return;
            // This panel is mounted in the profile menu. Avoid building
            // its countdown markup while the entire menu is closed (a page without the core detector).
            var menu = document.getElementById('overlays');
            if (menu && menu.style.display === 'none') return;
            if (typeof window.renderAgarEconomyPanel === 'function') window.renderAgarEconomyPanel();
        };
        var startCountdown = function () {
            if (!window._lmEconomyPanelRefreshTimer) window._lmEconomyPanelRefreshTimer = window.setInterval(countdownTick, 5000);
        };
        var stopCountdown = function () {
            clearInterval(window._lmEconomyPanelRefreshTimer);
            window._lmEconomyPanelRefreshTimer = 0;
        };
        startCountdown();
        /* on show, repaint at once: the timers drawn when the menu closed (hourly bonus, brews)
         * stayed on screen for up to 5 s, e.g. an hourly bonus that is ready by now */
        if (window._lmHooks) window._lmHooks.on('menuVisibility', function (d) { if (d.visible) { startCountdown(); countdownTick(); } else stopCountdown(); });
    }
})();
