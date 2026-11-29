/* Legend Mod — Early Official Promotion Capture Hooks.
 *
 * Captures Agar.io daily/promo badge offers at two levels:
 *   1. Document capture-phase listener on "promo_badge_create"
 *   2. Direct wrapper on Core.ui.mainUI.showPromoBadge (recovers offers when
 *      CDN badge image resources fail to load before the event fires)
 */
(function () {
    'use strict';
    if (window._lmPromoCaptureLoaded) return;
    window._lmPromoCaptureLoaded = true;

    if (window._lmOfficialPromotionListenerInstalled) return;
    window._lmOfficialPromotionListenerInstalled = true;

    if (window._lmOfficialPromotion === undefined) {
        window._lmOfficialPromotion = null;
    }

    /* Hook 1: Standard document event (when full badge chain succeeds) */
    document.addEventListener(
        'promo_badge_create',
        function (event) {
            var detail = event && event.detail ? event.detail : null;
            if (!detail) return;

            window._lmOfficialPromotion = {
                offerId:    detail.offerId,
                config:     detail.config || null,
                delegate:   detail.delegate || null,
                system:     detail.system || null,
                callback:   typeof detail.callback === 'function' ? detail.callback : null,
                receivedAt: Date.now()
            };

            console.log('[OFFICIAL OFFER] Captured via promo_badge_create event:', window._lmOfficialPromotion);
        },
        true
    );

    /* Hook 2: Wrap Core.ui.mainUI.showPromoBadge before loadResources runs */
    var hookAttempts = 0;
    var maxHookAttempts = 30;

    function tryHookShowPromoBadge() {
        hookAttempts++;

        var mainUI = null;
        try {
            if (typeof Core !== 'undefined' && Core && Core.ui && Core.ui.mainUI &&
                typeof Core.ui.mainUI.showPromoBadge === 'function') {
                mainUI = Core.ui.mainUI;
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
        mainUI.showPromoBadge = function (pBadge) {
            try {
                if (pBadge && typeof pBadge.get_offerId === 'function') {
                    var offerId = pBadge.get_offerId();
                    var badgeConfig = typeof pBadge.getBadgeConfiguration === 'function'
                        ? pBadge.getBadgeConfiguration() : null;
                    var callback = typeof pBadge.executeCallback === 'function'
                        ? function () { pBadge.executeCallback(); } : null;

                    if (offerId) {
                        window._lmOfficialPromotion = {
                            offerId:    offerId,
                            config:     badgeConfig ? badgeConfig.badgeConfiguration : null,
                            delegate:   null,
                            system:     pBadge.system || null,
                            callback:   callback,
                            receivedAt: Date.now()
                        };
                        console.log('[OFFICIAL OFFER] Captured via showPromoBadge hook:', window._lmOfficialPromotion);
                    }
                }
            } catch (captureError) {
                console.warn('[OFFICIAL OFFER] Badge capture in showPromoBadge hook failed:', captureError);
            }

            if (origShowPromoBadge) {
                return origShowPromoBadge.apply(this, arguments);
            }
        };

        console.log('[OFFICIAL OFFER] showPromoBadge hook installed on Core.ui.mainUI');
    }

    setTimeout(tryHookShowPromoBadge, 3000);
})();
