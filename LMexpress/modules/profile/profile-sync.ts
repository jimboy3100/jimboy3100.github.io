// @ts-check
/* Legend Mod — Profile Tab Button Injection, Auto-Sync & Config Refresh Wiring.
 *
 * Injects #lm-extended-menu-btns (Official Offer, Leagues, Friends, Claim All, Remind Bell),
 * synchronizes balances/UID/XP/potions/friends/economy panel, listens to
 * 'lm-agar-config-index-ready', and binds delegated click handlers.
 *
 * Uses LM.auth (no duplicated UID/login/Facebook checks) and LM.theme.getWalletBalances().
 * Note: keep the `<button id="lm-claim-remind"` markup in initMenuButtons so
 * `developers/tests/claimremind.js` verifies its placement cleanly.
 */
(function () {
    'use strict';
    if (window._lmProfileSyncLoaded) return;
    window._lmProfileSyncLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.profile = LM.profile || {};

    var _ur = window._lmUR || String;
    var _lmUE = window._lmUE || String;
    /** @param {unknown} s */
    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    function buildRibbonBadgeHtml() {
        return '<div class="lm-ribbon-badge" style="position:absolute;top:0;right:0;background:linear-gradient(135deg,#ff0044 0%,#ff6600 100%);color:#ffffff;font-size:7px;font-weight:800;padding:2px 4px;border-bottom-left-radius:4px;letter-spacing:0.3px;text-transform:uppercase;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,0.5);text-shadow:0 1px 1px rgba(0,0,0,0.8);pointer-events:none;z-index:10;opacity:1 !important;filter:none !important;" data-i18n="needLogin">' + _lmUE('needLogin') + '</div>';
    }

    function initMenuButtons() {
        var profileTab = $('#profile');
        if (!profileTab.length) return;

        var profilePanels = profileTab.find('.agario-profile-panel').not('#exp-bar');
        var targetContainer = profilePanels.length ? profilePanels.first() : profileTab;

        if (document.getElementById('lm-daily-deal-btn')) {
            if (!$.contains(profileTab[0], document.getElementById('lm-daily-deal-btn')) ||
                $('#lm-extended-menu-btns').closest('#exp-bar').length) {
                $('#lm-extended-menu-btns').appendTo(targetContainer);
            }
            return;
        }

        var bellOn = false;
        try { if (localStorage.getItem('lmClaimRemind') === '1') bellOn = true; } catch (e) { }

        var btnGroup = document.createElement('div');
        btnGroup.id = 'lm-extended-menu-btns';
        btnGroup.style.cssText = 'display:flex;gap:6px;margin:10px 0;justify-content:space-between;width:100%;box-sizing:border-box;clear:both;';
        var loginHintTitle = window._lmLoginHint ? esc(String(window._lmLoginHint())) : _lmUE('lmx.ui.loginPlayFirst');
        // i18n-ok: emoji icons only; every label in this template comes from the packs (data-i18n keeps it current)
        btnGroup.innerHTML =
            '<button id="lm-daily-deal-btn" class="btn btn-danger btn-shop" disabled="disabled" style="display:none;flex:1;font-weight:700;padding:6px 2px;font-size:11px;position:relative;overflow:hidden;opacity:0.5;filter:grayscale(35%);cursor:not-allowed;pointer-events:none;" title="' + loginHintTitle + '">' +
                '🔥 <span data-i18n="offer">' + _lmUE('offer') + '</span>' +
            '</button>' +
            '<button id="lm-leagues-btn" class="btn btn-warning btn-shop" disabled="disabled" style="flex:1;font-weight:700;padding:6px 2px;font-size:11px;position:relative;overflow:hidden;opacity:0.5;filter:grayscale(35%);cursor:not-allowed;pointer-events:none;" title="' + loginHintTitle + '">' +
                '<i class="fa fa-trophy"></i> <span data-i18n="leagues">' + _lmUE('leagues') + '</span>' +
            '</button>' +
            '<button id="lm-friends-btn" class="btn btn-info btn-shop" disabled="disabled" style="display:none;flex:1;font-weight:700;padding:6px 2px;font-size:11px;position:relative;overflow:hidden;opacity:0.5;filter:grayscale(35%);cursor:not-allowed;pointer-events:none;" title="' + _lmUE('lmx.ui.friendsBtnHint') + '">' +
                '<i class="fa fa-users"></i> <span data-i18n="friends">' + _lmUE('friends') + '</span>' +
            '</button>' +
            '<button id="lm-claim-all-btn" class="btn btn-primary btn-shop" style="flex:1;font-weight:700;padding:6px 2px;font-size:11px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;" title="' + _lmUE('lmx.ui.claimAllTitle') + '" data-i18n-title="lmx.ui.claimAllTitle">' +
                '\uD83C\uDF81 <span data-i18n="claimAll">' + _lmUE('claimAll') + '</span>' + // i18n-ok: emoji icon prefix; text comes from _lmUE("claimAll")
            '</button>' +
            '<button id="lm-claim-remind" class="btn btn-default" style="flex:0 0 auto;padding:6px 7px;font-size:11px;cursor:pointer;" title="' + _lmUE('lmx.ui.remindTitle') + '" data-i18n-title="lmx.ui.remindTitle">' + (bellOn ? '\uD83D\uDD14' : '\uD83D\uDD15') + '</button>';
        var ribbonBadge = buildRibbonBadgeHtml();
        $(btnGroup).find('#lm-daily-deal-btn, #lm-leagues-btn, #lm-friends-btn').append(ribbonBadge);

        if (targetContainer.find('#potions, .potions-container').length) {
            targetContainer.find('#potions, .potions-container').first().before(btnGroup);
        } else {
            targetContainer.prepend(btnGroup);
        }

        if (typeof window.syncProfileTabUI === 'function') {
            window.syncProfileTabUI();
            return window.syncProfileTabUI === syncProfileTabUI;
        }
        return false;
    }

    // Compare each current element, not a global value cache: rebuilt panels
    // and external updates must still be repaired by the next refresh.
    function syncText(selector: string, value: string) {
        $(selector).each(function (this: HTMLElement) {
            if (this.textContent !== value) this.textContent = value;
        });
    }

    function syncValue(selector: string, value: string) {
        $(selector).each(function (this: HTMLInputElement) {
            if (this.value !== value) this.value = value;
        });
    }

    function syncProfileTabUI(skipEconomy = false) {
        /* the Premium line at the top of the tab (boot/premium.js owns it) */
        if (LM.boot && typeof LM.boot.premiumMark === 'function') LM.boot.premiumMark();
        var appUser = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).getAppUser();
        var bal = /** @type {() => { coins: number, dna: number, trophies: number }} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>).getWalletBalances) as () => { coins: number, dna: number, trophies: number })();

        // 1. Balances
        var coins = bal.coins.toLocaleString(), dna = bal.dna.toLocaleString();
        syncText('#coins', '💰 ' + coins);
        syncText('#dna', '🧬 ' + dna);
        syncText('#trophy, #trophies', '🏆 ' + bal.trophies.toLocaleString());
        syncText('#coinsCountModal', coins);
        syncText('#dnaCountModal', dna);

        // 2. Profile Name & UID
        var name = appUser.displayName || appUser.name || _ur('lmx.ui.guest');
        syncText('#UserProfileName1', String(name));

        var uid = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).getNormalizedUID();
        syncValue('#UserProfileUID1, #UserProfileUUID1', uid || '');
        syncText('#UserProfileUID1', uid || '');

        var isUserLoggedIn = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn();
        var hasUserUID = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).hasValidUID();
        var buttonsEnabled = isUserLoggedIn && hasUserUID;

        var menuBtns = $('#SpecialDealsBtn, #lm-extended-menu-btns button:not(#lm-claim-remind)');
        menuBtns.prop('disabled', !buttonsEnabled).attr('aria-disabled', buttonsEnabled ? 'false' : 'true');

        if (buttonsEnabled) {
            menuBtns.css({ opacity: 1, filter: 'none', cursor: 'pointer', pointerEvents: 'auto' }).removeAttr('title');
            menuBtns.find('.lm-ribbon-badge').remove();
        } else {
            var ribbonBadgeHtml = buildRibbonBadgeHtml();
            menuBtns.css({
                opacity: 0.5, filter: 'grayscale(35%)', cursor: 'not-allowed',
                pointerEvents: 'none', position: 'relative', overflow: 'hidden'
            }).attr('title', _ur('lmx.ui.uidHint'));

            menuBtns.each(/** @this {HTMLElement} */ function (this: HTMLElement) {
                var $btn = $(this);
                if (!$btn.find('.lm-ribbon-badge').length) $btn.append(ribbonBadgeHtml);
            });
        }

        // 3. Official Agar.io XP Progress Bar & Level
        var xpState = window.getOfficialAgarXpState(
            appUser.level, appUser.xp, appUser.nextLevelXp || appUser.nextXp
        );
        var xp = Math.floor(xpState.currentXp);
        var nextXp = Math.floor(xpState.totalXp);
        var level = xpState.level;
        var percent = xpState.percent;

        appUser.level = level;
        appUser.xp = xp;
        appUser.nextLevelXp = nextXp;
        window.lmIdentitySet({ agarioLEVEL: level, agarioXP: xp, agarioNextXP: nextXp }, 'profile-sync');

        if (typeof window.updateOfficialXpPanel === 'function') {
            window.updateOfficialXpPanel(level, percent);
        } else {
            var profileExpBars = $('#profile .agario-profile-panel').not('#exp-bar');
            profileExpBars.find('.progress-bar-text').text(_ur('lmx.ui.xpProgress', [xp, nextXp]));
            profileExpBars.find('.progress-bar-star').text(level);
            profileExpBars.find('.progress-bar-active, .progress-bar, .progress-bar-striped')
                .not('.progress-bar-striped2').css('width', percent + '%');
        }

        if (typeof window.updateLegendXpPanel === 'function') {
            window.updateLegendXpPanel();
        } else {
            var lmScoreVal = window.LMscore || 0;
            var legendXpPanel = $('#exp-bar').eq(1);
            legendXpPanel.find('.progress-bar-striped2').css({
                transition: '5s',
                width: Math.max(0, Math.min(100, lmScoreVal)) + '%'
            });
            legendXpPanel.find('.progress-bar-star2').text(lmScoreVal);
        }

        // 4. Potions Status & Help Button
        /* window.LM: set at the top of this file */
        /** @type {LmModules} */ ((window.LM) as LmModules).user = /** @type {LmModules} */ ((window.LM) as LmModules).user || {};
        /** @type {LmModules} */ ((window.LM) as (LmModules & { user: NonNullable<LmModules["user"]> })).user.potionsStatus = /** @type {LmModules} */ ((window.LM) as (LmModules & { user: NonNullable<LmModules["user"]> })).user.potionsStatus || {};

        var potionsContainer = $('.potions-container');
        if (potionsContainer.length) {
            potionsContainer.css({ position: 'relative', overflow: 'visible' });
            if (!document.getElementById('lm-potions-help-btn')) {
                potionsContainer.append($(
                    '<button id="lm-potions-help-btn" style="position:absolute;right:-28px;top:4px;width:22px;height:22px;border-radius:50%;background:#00d3ff;color:#fff;border:2px solid #fff;font-weight:900;font-size:12px;cursor:pointer;box-shadow:0 2px 5px rgba(0,0,0,0.4);z-index:5;line-height:1;text-align:center;padding:0;pointer-events:auto;" title="' + _lmUE('lmx.ui.potionsHelp') + '" data-i18n-title="lmx.ui.potionsHelp">?</button>'
                ));
            }
        }


        // 5. Friends button availability
        var isFacebook = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isFacebookAccount();
        var friendsBtnEnabled = isUserLoggedIn && hasUserUID && isFacebook && /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).hasServerConnection();
        var friendsBtn = $('#lm-friends-btn, .lm-friends-btn');
        if (friendsBtn.length) {
            if (!friendsBtnEnabled) {
                var friendsTitle = !isUserLoggedIn
                    ? _ur('lmx.ui.friendsJoinHint')
                    : (!hasUserUID
                        ? _ur('lmx.ui.uidPlayHint')
                        : (!isFacebook ? _ur('lmx.ui.friendsFbRequired') : _ur('lmx.ui.joinServerFirst')));
                friendsBtn.css({ opacity: 0.4, cursor: 'not-allowed', pointerEvents: 'none' })
                    .prop('disabled', true).attr('title', friendsTitle);
            } else {
                friendsBtn.css({ opacity: 1, cursor: 'pointer', pointerEvents: 'auto' })
                    .prop('disabled', false).removeAttr('title');
                friendsBtn.find('.lm-ribbon-badge').remove();
            }
        }

        // 6. Sync Boost Dropdown, Economy Panel, Promo Banner
        if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown(false);
        if (skipEconomy !== true && typeof window.renderAgarEconomyPanel === 'function') window.renderAgarEconomyPanel(level);
        if (typeof window.renderPromoRewardBanner === 'function') window.renderPromoRewardBanner();
    }

    /* Rebuild storefront/profile when GameConfiguration arrives after initial load */
    document.addEventListener('lm-agar-config-index-ready', function () {
        if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown(true);
        if (typeof window.syncProfileTabUI === 'function') {
            try { window.syncProfileTabUI(); }
            catch (syncError) { console.warn('[LM BOOST] Profile refresh after configuration failed:', syncError); }
        }
        if (typeof window._lmRefreshOpenBoostShop === 'function') {
            try { window._lmRefreshOpenBoostShop(); }
            catch (e) { console.warn('[LM BOOST SHOP] Config refresh failed:', e); }
        }
        if (typeof window._lmRefreshOpenRushShop === 'function') {
            try { window._lmRefreshOpenRushShop(); }
            catch (e) { console.warn('[LM RUSH SHOP] Config refresh failed:', e); }
        }
        if (document.getElementById('lm-premium-potions-modal') && typeof window.showPremiumPotionsModal === 'function') {
            try { window.showPremiumPotionsModal(); }
            catch (e) { console.warn('[LM POTION SHOP] Config refresh failed:', e); }
        }
        if (typeof window.applyAgarVisualConfiguration === 'function') {
            window.applyAgarVisualConfiguration();
        }
    });

    /* DOM ready initialization & click handlers */
    $(document).ready(function () {
        $(document).off('click.lmProfilePotions', '#lm-potions-help-btn').on('click.lmProfilePotions', '#lm-potions-help-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.showPotionsHelpModal === 'function') window.showPotionsHelpModal('rewards');
            else if (typeof window.showPremiumPotionsModal === 'function') window.showPremiumPotionsModal();
            return false;
        });

        var revealFriendsBtnFromData = function () {
            var fl = window._friendListData;
            var hasFriends = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn() && fl && Array.isArray(fl.friends) && fl.friends.length;
            $('#lm-friends-btn').css('display', hasFriends ? '' : 'none');
        };
        var hideFriendsOnReset = function () { $('#lm-friends-btn').css('display', 'none'); };
        document.addEventListener('logout', hideFriendsOnReset);
        document.addEventListener('accountDomainRuntimeReset', hideFriendsOnReset);

        setTimeout(function () {
            if (!initMenuButtons()) syncProfileTabUI();
            revealFriendsBtnFromData();

            /* EVT-5: the 5 s sync runs only while the menu is shown (the menuVisibility hook of
             * app-menu-visibility.js starts and stops it); it is up at load, so it starts at once */
            var syncT = 0;
            var tick = function () {
                if (document.hidden) return;
                /* a page without the core detector: the menu check stays as a cheap guard */
                var menu = document.getElementById('overlays');
                if (menu && menu.style.display === 'none') return;
                // The economy panel owns its own countdown. Explicit refreshes
                // and initial construction still synchronize account data immediately.
                if (!initMenuButtons()) syncProfileTabUI(!!window._lmEconomyPanelRefreshTimer);
                revealFriendsBtnFromData();
            };
            var startSync = function () { if (!syncT) syncT = window.setInterval(tick, 5000); };
            var stopSync = function () { clearInterval(syncT); syncT = 0; };
            startSync();
            if (window._lmHooks) window._lmHooks.on('menuVisibility', function (d) { if (d.visible) startSync(); else stopSync(); });
        }, 1000);

        $(document).off('click', '#lm-claim-all-btn').on('click', '#lm-claim-all-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e @returns {boolean | void} */ function (e: { preventDefault(): void, stopPropagation(): void }): boolean | void {
            e.preventDefault();
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).requireExtendedMenuAccess()) return false;
            if (typeof window.claimAllRewardsAndGifts === 'function') window.claimAllRewardsAndGifts();
        });

        $(document).off('click', '#lm-challenges-btn').on('click', '#lm-challenges-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            if (typeof window.showChallengesModal === 'function') window.showChallengesModal();
        });

        $(document).off('click', '#lm-leagues-btn').on('click', '#lm-leagues-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e @returns {boolean | void} */ function (e: { preventDefault(): void, stopPropagation(): void }): boolean | void {
            e.preventDefault();
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).requireExtendedMenuAccess()) return false;
            if (typeof window.showLeaguesModal === 'function') window.showLeaguesModal();
        });

        if (!window._lmFriendsBtnRevealBound) {
            window._lmFriendsBtnRevealBound = true;
            document.addEventListener('friendListUpdate', revealFriendsBtnFromData);
        }

        $(document)
            .off('click.lmFriendsLeague', '#lm-friends-btn')
            .on('click.lmFriendsLeague', '#lm-friends-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} event */ function (event: { preventDefault(): void, stopPropagation(): void }) {
                event.preventDefault();
                event.stopPropagation();

                if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn()) {
                    if (window.toastr) {
                        toastr.error('<b>[' + _lmUE('lmx.ui.tagFriendsLeague') + ']:</b> ' + _lmUE('lmx.ui.friendsLeagueLogin'));
                    }
                    return false;
                }

                if (window._friendListData && window._friendListData.friends &&
                    window._friendListData.friends.length && typeof window.showFriendsModal === 'function') {
                    window.showFriendsModal();
                    return false;
                }

                if (typeof window.showLeaguesModal !== 'function') {
                    console.error('[LM] showLeaguesModal is unavailable.');
                    return false;
                }
                /* showLeaguesModal selects currentLeagueTab synchronously. */
                window.currentLeagueTab = 4;
                window._requestedLeagueTab = 4;
                window.showLeaguesModal();

                return false;
            });

        $(document).off('click', '#lm-daily-deal-btn').on('click', '#lm-daily-deal-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).requireExtendedMenuAccess()) return false;
            if (typeof window.openDailyDealsModal !== 'function') {
                if (window.toastr) {
                    toastr.error('<b>[' + _lmUE('lmx.ui.tagOffer') + ']:</b> ' + _lmUE('lmx.ui.offerOpenerNotReady'));
                }
                return false;
            }
            return window.openDailyDealsModal();
        });

        $(document).off('click.lmVanillaSkinShop', '.vanilla-skin-preview').on('click.lmVanillaSkinShop', '.vanilla-skin-preview', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.BeforeSpecialDeals === 'function') window.BeforeSpecialDeals('skins');
            else if (typeof window.SpecialDeals === 'function') window.SpecialDeals('skins');
            else if (window.toastr) toastr.error('<b>[' + _lmUE('lmx.ui.tagShop') + ']:</b> ' + _lmUE('lmx.ui.skinShopNotReady'));
            return false;
        });

        $(document).off('click', '#openShopBtn, .quick-shop').on('click', '#openShopBtn, .quick-shop', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.showShopModal === 'function') window.showShopModal();
        });
    });

    LM.profile.initMenuButtons  = initMenuButtons;
    LM.profile.syncProfileTabUI = syncProfileTabUI;
    window.syncProfileTabUI     = syncProfileTabUI;

    /* The engine announces changed profile data (world/packet-dispatcher.js: the raw 102 login, claim
     * gifts 101, activate rewards 118; proto-account.js: login 11 without the identity refresh) and
     * the profile tab syncs (DEP-D3b); window.syncProfileTabUI stays for the public API. _lmHooks:
     * engine/core/boot/lib-guard.js, loaded before every module */
    if (window._lmHooks) window._lmHooks.on('profileDataChanged', function () { syncProfileTabUI(); });
})();
