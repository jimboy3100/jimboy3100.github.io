// @ts-check
/* Legend Mod — Official Agar.io Daily Deals / Promotions Opener.
 *
 * Recovers and invokes official active promotions via:
 *   1. Captured promotion callback (_lmOfficialPromotion / Vue promoCallback)
 *   2. Core.ui.mainUI._badgeButton
 *   3. Core.services.promo active promotion client
 *   4. DOM / Vue button fallback scan
 *
 * Exposes on LM.store:
 *   openDailyDealsModal(), showDailyDealsCarouselModal()
 */
(function () {
    'use strict';
    if (window._lmDailyDealsLoaded) return;
    window._lmDailyDealsLoaded = true;
    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.store present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { store: window.LM.store || {} });
    var _ue = window._lmUE || String;
    function playClickSound() {
        if (window.agarApp && window.agarApp.API && typeof window.agarApp.API.playSound === 'function') {
            window.agarApp.API.playSound('sfxClick');
        }
    }
    function armOpenCooldown() {
        window._lmDailyDealOpening = true;
        setTimeout(function () { window._lmDailyDealOpening = false; }, 750);
    }
    /* 's promotion badge button */
    function findPromoButtonInDom(): Element | null {
        var promoContainer = document.querySelector(
            '#lm-preserved-official-promo .promo-badge-container, ' +
            '#lm-preserved-official-promo, ' +
            '.promo-badge-container'
        );
        var promoButtons = promoContainer ? promoContainer.querySelectorAll('button') : [];
        for (var i = 0; i < promoButtons.length; i++) {
            if (promoButtons[i].id !== 'coinShop' && promoButtons[i].id !== 'freeCoins') {
                return promoButtons[i];
            }
        }
        var mainuiApp = document.getElementById('mainui-app');
        if (mainuiApp) {
            var appBtns = mainuiApp.querySelectorAll('.promo-badge-container button');
            for (var mi = 0; mi < appBtns.length; mi++) {
                if (appBtns[mi].id !== 'coinShop' && appBtns[mi].id !== 'freeCoins') {
                    return appBtns[mi];
                }
            }
        }
        var byPrefix = document.querySelector('button[id^="button_"]');
        if (byPrefix && byPrefix.id !== 'coinShop' && byPrefix.id !== 'freeCoins') {
            return byPrefix;
        }
        return null;
    }
    /* Local views of the official UI; capability checks below remain the runtime boundary. */
    interface DealVue {
        $children?: ArrayLike<DealVue>;
        promoCallback?: () => unknown;
        onPromoClick?: () => unknown;
        promoId?: unknown;
        promoConfig?: unknown;
        promoDelegate?: unknown;
        promoSystem?: unknown;
    }
    interface DealSystem {
        getActiveOffers?: () => ArrayLike<{ offerName?: unknown } | null | undefined> | null | undefined;
        isOfferActive?: (offerId: unknown) => unknown;
    }
    interface DealDelegate {
        canShowOfferBadge?: (offerId: unknown, system: DealSystem) => unknown;
        badgeButtonPressed?: (offerId: unknown, system: DealSystem) => unknown;
    }
    interface DealClient {
        get_gameDelegate?: () => DealDelegate | null | undefined;
        getNextShowableBadgeOfferId?: () => unknown;
    }
    interface DealService {
        getActivePromotionSystem?: () => DealSystem | null | undefined;
        getActivePromotionClient?: () => DealClient | null | undefined;
    }
    interface DealBadge {
        get_offerId?: () => unknown;
        getBadgeConfiguration?: () => { badgeConfiguration?: unknown } | null | undefined;
        executeCallback?: () => unknown;
        system?: DealSystem | null;
    }
    interface DealCore {
        ui?: { mainUI?: { _badgeButton?: DealBadge | null } | null } | null;
        services?: { promo?: DealService | null } | null;
    }
    type CapturedDeal = LmOfficialPromotion & { source?: 'Core.ui.mainUI._badgeButton' | 'Core.services.promo' };
    /* Offers Vue component, null when absent. */
    function findOffersVueVm(): DealVue | null {
        var offersEl = document.getElementById('mainui-offers');
        var vm: DealVue | null = offersEl && offersEl.__vue__ ? offersEl.__vue__ : null;
        if (!vm && offersEl) {
            var walker: HTMLElement | null = offersEl;
            while (walker && !walker.__vue__) walker = walker.parentElement;
            if (walker && walker.__vue__) vm = walker.__vue__;
        }
        if (vm && vm.$children) {
            for (var ci = 0; ci < vm.$children.length; ci++) {
                if (typeof vm.$children[ci].promoCallback === 'function') {
                    return vm.$children[ci];
                }
            }
        }
        return vm;
    }
    /* : an offer was opened */
    function openDailyDealsModal(): boolean {
        if (!(LM.auth && typeof LM.auth.isLoggedIn === 'function' && LM.auth.isLoggedIn())) {
            if (window.toastr) {
                toastr.error('<b>[' + _ue('lmx.ui.tagOffer') + ']:</b> ' + _ue('lmx.ui.offerLogin'));
            }
            return false;
        }
        if (window._lmDailyDealOpening) return false;
        var promotion: CapturedDeal | null | undefined = window._lmOfficialPromotion;
        /* Recover from preserved Vue component if listener missed the early event */
        if (!promotion || typeof promotion.callback !== 'function') {
            var host = document.getElementById('lm-preserved-official-promo');
            var offersRoot = (host && host.querySelector('#mainui-offers')) || document.getElementById('mainui-offers');
            var offersVm: DealVue | null = offersRoot && offersRoot.__vue__ ? offersRoot.__vue__ : null;
            if (offersVm && typeof offersVm.promoCallback === 'function') {
                promotion = {
                    offerId:    offersVm.promoId || null,
                    config:     offersVm.promoConfig || null,
                    delegate:   offersVm.promoDelegate || null,
                    system:     offersVm.promoSystem || null,
                    callback:   function () { return offersVm!.promoCallback!(); },
                    receivedAt: Date.now()
                };
                window._lmOfficialPromotion = promotion;
                console.log('[OFFICIAL OFFER] Recovered official promotion from preserved Vue component:', promotion);
            }
        }
        /* Primary path: stored official promotion callback */
        if (promotion && typeof promotion.callback === 'function') {
            armOpenCooldown();
            try {
                promotion.callback();
                playClickSound();
                return true;
            } catch (promotionCallbackError) {
                console.error('[OFFICIAL OFFER] Official promotion callback failed:', promotionCallbackError);
                window._lmDailyDealOpening = false;
                if (window.toastr) {
                    toastr.error('<b>[' + _ue('lmx.ui.tagOffer') + ']:</b> ' + _ue('lmx.ui.offerCallbackFailed'));
                }
                return false;
            }
        }
        /* Runtime recovery via official Haxe Core objects */
        var officialCore: DealCore | null = null;
        try {
            if (typeof Core !== 'undefined' && Core) officialCore = Core;
            else if (window.Core) officialCore = window.Core;
        } catch (e) { officialCore = null; }
        var liveBadge = officialCore && officialCore.ui && officialCore.ui.mainUI && officialCore.ui.mainUI._badgeButton
            ? officialCore.ui.mainUI._badgeButton : null;
        if (liveBadge && typeof liveBadge.executeCallback === 'function') {
            var liveOfferId: unknown = null;
            var liveOfferSystem = liveBadge.system || null;
            var liveOfferIsActive = true;
            var liveBadgeConfig: unknown = null;
            try {
                if (typeof liveBadge.get_offerId === 'function') liveOfferId = liveBadge.get_offerId();
                if (liveOfferId && liveOfferSystem && typeof liveOfferSystem.isOfferActive === 'function') {
                    liveOfferIsActive = !!liveOfferSystem.isOfferActive(liveOfferId);
                }
                if (typeof liveBadge.getBadgeConfiguration === 'function') {
                    var wrap = liveBadge.getBadgeConfiguration();
                    liveBadgeConfig = wrap && wrap.badgeConfiguration ? wrap.badgeConfiguration : wrap;
                }
            } catch (liveBadgeReadError) {
                console.warn('[OFFICIAL OFFER] Could not inspect the live Agar.io badge:', liveBadgeReadError);
            }
            if (liveOfferIsActive) {
                armOpenCooldown();
                try {
                    liveBadge.executeCallback();
                    window._lmOfficialPromotion = {
                        offerId:    liveOfferId,
                        config:     liveBadgeConfig,
                        delegate:   null,
                        system:     liveOfferSystem,
                        callback:   function () { return liveBadge!.executeCallback!(); },
                        receivedAt: Date.now(),
                        source:     'Core.ui.mainUI._badgeButton'
                    } satisfies CapturedDeal;
                    playClickSound();
                    console.log('[OFFICIAL OFFER] Opened through Core.ui.mainUI._badgeButton:', {
                        offerId: liveOfferId, system: liveOfferSystem
                    });
                    return true;
                } catch (liveBadgeOpenError) {
                    window._lmDailyDealOpening = false;
                    console.warn('[OFFICIAL OFFER] Live badge callback failed; trying active promotion client:', liveBadgeOpenError);
                }
            }
        }
        /* Second runtime path: active promotion client */
        var promoService = officialCore && officialCore.services ? officialCore.services.promo : null;
        /* The vendor may return absent objects and opaque offer IDs. */
        var activePromoSystem: DealSystem | null | undefined = (null), activePromoClient: DealClient | null | undefined = (null), activePromoDelegate: DealDelegate | null | undefined = (null), activeOfferId: unknown = (null);
        try {
            if (promoService && typeof promoService.getActivePromotionSystem === 'function') {
                activePromoSystem = promoService.getActivePromotionSystem();
            }
            if (promoService && typeof promoService.getActivePromotionClient === 'function') {
                activePromoClient = promoService.getActivePromotionClient();
            }
            if (activePromoClient && typeof activePromoClient.get_gameDelegate === 'function') {
                activePromoDelegate = activePromoClient.get_gameDelegate();
            }
            if (activePromoClient && typeof activePromoClient.getNextShowableBadgeOfferId === 'function') {
                activeOfferId = activePromoClient.getNextShowableBadgeOfferId();
            }
            if (!activeOfferId && activePromoSystem && typeof activePromoSystem.getActiveOffers === 'function') {
                var activeOffers = activePromoSystem.getActiveOffers() || [];
                for (var oi = 0; oi < activeOffers.length; oi++) {
                    var candId = activeOffers[oi] && activeOffers[oi]!.offerName ? activeOffers[oi]!.offerName : null;
                    if (!candId) continue;
                    if (activePromoDelegate && typeof activePromoDelegate.canShowOfferBadge === 'function' &&
                        !activePromoDelegate.canShowOfferBadge(candId, activePromoSystem)) {
                        continue;
                    }
                    activeOfferId = candId;
                    break;
                }
            }
            if (activeOfferId && activePromoSystem && typeof activePromoSystem.isOfferActive === 'function' &&
                !activePromoSystem.isOfferActive(activeOfferId)) {
                activeOfferId = null;
            }
        } catch (activePromoLookupError) {
            console.warn('[OFFICIAL OFFER] Active promotion lookup failed:', activePromoLookupError);
            activeOfferId = null;
        }
        if (activeOfferId && activePromoSystem && activePromoDelegate &&
            typeof activePromoDelegate.badgeButtonPressed === 'function') {
            armOpenCooldown();
            try {
                activePromoDelegate.badgeButtonPressed(activeOfferId, activePromoSystem);
                window._lmOfficialPromotion = {
                    offerId:    activeOfferId,
                    config:     null,
                    delegate:   activePromoDelegate,
                    system:     activePromoSystem,
                    callback:   function () { return activePromoDelegate!.badgeButtonPressed!(activeOfferId, activePromoSystem!); },
                    receivedAt: Date.now(),
                    source:     'Core.services.promo'
                } satisfies CapturedDeal;
                playClickSound();
                console.log('[OFFICIAL OFFER] Opened through the active Agar.io promotion client:', {
                    offerId: activeOfferId, system: activePromoSystem
                });
                return true;
            } catch (activePromoOpenError) {
                window._lmDailyDealOpening = false;
                console.error('[OFFICIAL OFFER] Active Agar.io promotion failed to open:', activePromoOpenError);
            }
        }
        /* DOM / Vue fallbacks */
        var promoButton = findPromoButtonInDom();
        if (!promoButton) {
            var vm = findOffersVueVm();
            if (vm && typeof vm.promoCallback === 'function' && vm.promoConfig) {
                armOpenCooldown();
                try {
                    if (vm.onPromoClick) vm.onPromoClick(); else vm.promoCallback();
                    console.log('[OFFICIAL OFFER] Opened via Vue onPromoClick/promoCallback:', {
                        promoId: vm.promoId, hasConfig: !!vm.promoConfig
                    });
                    return true;
                } catch (vueCallError) {
                    window._lmDailyDealOpening = false;
                    console.warn('[OFFICIAL OFFER] Vue promoCallback failed:', vueCallError);
                }
            }
        }
        if (promoButton) {
            armOpenCooldown();
            console.log('[OFFICIAL OFFER] Found promo button in DOM:', {
                id: promoButton.id,
                parentId: promoButton.parentElement ? promoButton.parentElement.id : 'none'
            });
            try {
                promoButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
                return true;
            } catch (promoButtonError) {
                console.error('[OFFICIAL OFFER] Original Agar.io promotion button failed:', promoButtonError);
                window._lmDailyDealOpening = false;
                return false;
            }
        }
        var diag = {
            _lmOfficialPromotion: window._lmOfficialPromotion ? {
                offerId: window._lmOfficialPromotion.offerId,
                hasCallback: typeof window._lmOfficialPromotion.callback === 'function',
                receivedAt: window._lmOfficialPromotion.receivedAt
            } : null,
            homeEl:              !!document.getElementById('home'),
            preservedHost:       !!document.getElementById('lm-preserved-official-promo'),
            mainuiOffers:        !!document.getElementById('mainui-offers'),
            mainuiApp:           !!document.getElementById('mainui-app'),
            promoBadgeContainer: !!document.querySelector('.promo-badge-container'),
            promoBadgeButtons:   document.querySelectorAll('.promo-badge-container button').length,
            buttonIdPattern:     document.querySelectorAll('button[id^="button_"]').length,
            offersVue: (function () {
                var el = document.getElementById('mainui-offers');
                if (!el) return 'no #mainui-offers';
                if (!el.__vue__) return 'no __vue__';
                var v: DealVue = el.__vue__;
                return { promoId: v.promoId, hasConfig: !!v.promoConfig, hasCallback: typeof v.promoCallback === 'function' };
            })()
        };
        console.warn('[OFFICIAL OFFER] All recovery paths failed. Diagnostic:', diag);
        if (window.toastr) {
            toastr.info('<b>[' + _ue('lmx.ui.tagOffer') + ']:</b> ' + _ue('lmx.ui.offerNotYet'));
        }
        return false;
    }
    function showDailyDealsCarouselModal() {
        return openDailyDealsModal();
    }
    LM.store.openDailyDealsModal         = openDailyDealsModal;
    LM.store.showDailyDealsCarouselModal = showDailyDealsCarouselModal;
    window.openDailyDealsModal         = openDailyDealsModal;
    window.showDailyDealsCarouselModal = showDailyDealsCarouselModal;
})();
