// @ts-check
/* Legend Mod — Early Official Promotion Capture Hooks.
 *
 * Captures Agar.io daily/promo badge offers at two levels:
 *   1. Document capture-phase listener on "promo_badge_create" (installed
 *      early by engine/core/agar-config/agar-actions.js, not here)
 *   2. Direct wrapper on Core.ui.mainUI.showPromoBadge (recovers offers when
 *      CDN badge image resources fail to load before the event fires)
 */
(function () {
    'use strict';
    if (window._lmPromoCaptureLoaded) return;
    window._lmPromoCaptureLoaded = true;
    /* Hook 1 (the capture-phase "promo_badge_create" listener) is installed
     * once, early, by engine/core/agar-config/agar-actions.js
     * (installOfficialPromotionCaptureEarly); this module only adds hook 2. */
    if (window._lmOfficialPromotion === undefined) {
        window._lmOfficialPromotion = null;
    }
    interface PromoBadgeView {
        get_offerId?: () => unknown;
        getBadgeConfiguration?: () => { badgeConfiguration?: unknown } | null | undefined;
        executeCallback?: () => unknown;
        system?: unknown;
    }
    interface PromoShow {
        (this: unknown, pBadge?: PromoBadgeView | null, ...args: unknown[]): unknown;
        apply(receiver: unknown, args: IArguments): unknown;
    }
    interface PromoMainUI {
        _lmShowPromoBadgeHooked?: boolean;
        showPromoBadge: PromoShow;
    }
    /* Hook 2: Wrap Core.ui.mainUI.showPromoBadge before loadResources runs */
    var hookAttempts = 0;
    var maxHookAttempts = 30;
    function tryHookShowPromoBadge() {
        hookAttempts++;
        var mainUI: PromoMainUI | null = null;
        try {
            if (typeof Core !== 'undefined' && Core && Core.ui && Core.ui.mainUI &&
                typeof Core.ui.mainUI.showPromoBadge === 'function') {
                mainUI = Core.ui.mainUI as PromoMainUI;
            }
        } catch (e) { /* Core not available yet */ }
        if (!mainUI) {
            if (hookAttempts < maxHookAttempts) {
                setTimeout(tryHookShowPromoBadge, 2000);
            }
            return;
        }
        if (mainUI._lmShowPromoBadgeHooked) return;
        mainUI._lmShowPromoBadgeHooked = true;
        var origShowPromoBadge = mainUI.showPromoBadge;
        /* Narrow external game-object view; no change to the invocation contract. */
        mainUI.showPromoBadge = function (this: unknown, pBadge?: PromoBadgeView | null) {
            try {
                if (pBadge && typeof pBadge.get_offerId === 'function') {
                    var offerId = pBadge.get_offerId();
                    var badgeConfig = typeof pBadge.getBadgeConfiguration === 'function'
                        ? pBadge.getBadgeConfiguration() : null;
                    var callback = typeof pBadge.executeCallback === 'function'
                        ? function () { pBadge.executeCallback!(); } : null;
                    if (offerId) {
                        window._lmOfficialPromotion = {
                            offerId:    offerId,
                            config:     badgeConfig ? badgeConfig.badgeConfiguration : null,
                            delegate:   null,
                            system:     pBadge.system || null,
                            callback:   callback,
                            receivedAt: Date.now()
                        } satisfies LmOfficialPromotion;
                        console.log('[OFFICIAL OFFER] Captured via showPromoBadge hook:', window._lmOfficialPromotion);
                    }
                }
            } catch (captureError) {
                console.warn('[OFFICIAL OFFER] Badge capture in showPromoBadge hook failed:', captureError);
            }
            if (origShowPromoBadge) {
                return origShowPromoBadge.apply(this, arguments);
            }
            return undefined;
        };
        console.log('[OFFICIAL OFFER] showPromoBadge hook installed on Core.ui.mainUI');
    }
    setTimeout(tryHookShowPromoBadge, 3000);
})();
