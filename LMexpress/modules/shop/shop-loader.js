// @ts-check
/* Shop Loader — lazy-loads skinsAndDeals.js and shop.js.
 * Extracted from frozen LMexpress.js (L6991–7211) — LOW risk since these
 * are only called from HTML onclick handlers.
 *
 * Functions: BeforeSpecialDeals(tab), BeforeLegendmodShop()
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmShopLoaderLoaded) return;
    window._lmShopLoaderLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM = window.LM || {});
    LM.shop = LM.shop || {};

    /**
     * Gate-check login/UID then lazy-load skinsAndDeals.js and open the shop.
     * @param {string=} tab  Which tab to open: 'skins', 'upload', 'deals'
     * @returns {false | void}  false: the shop is off or the account is not ready (an onclick handler, the value is not used)
     */
    function BeforeSpecialDeals(tab) {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
        if (typeof window.checkUserUID === 'function' && !window.checkUserUID()) {
            if (window.toastr) toastr.error(_lmxT('lmx.ex.shopNeedLogin'));
            return false;
        }
        var targetTab = tab || 'skins';

        var appUser = (window.application && window.application.user) ||
                      (window.legendmod && window.legendmod.user) || {};

        var isLoggedIn;
        if (LM.auth && typeof LM.auth.isLoggedIn === 'function') {
            isLoggedIn = LM.auth.isLoggedIn();
        } else if (typeof window.checkUserLoggedIn === 'function') {
            isLoggedIn = window.checkUserLoggedIn();
        } else {
            var fuid = (appUser.userId != null) ? String(appUser.userId).trim() : '';
            var nfuid = fuid.toLowerCase();
            isLoggedIn = !!(window.loggedIn === true || appUser.authenticated === true ||
                (fuid && fuid !== '0' && nfuid !== 'null' && nfuid !== 'undefined'));
        }

        /* --- UID check --- */
        var hasUID;
        if (LM.auth && typeof LM.auth.hasValidUID === 'function') {
            hasUID = LM.auth.hasValidUID();
        } else if (typeof window.checkUserUID === 'function') {
            hasUID = window.checkUserUID();
        } else {
            var fUID = (typeof window.agarioUID === 'string') ? window.agarioUID.trim() : '';
            var nUID = fUID.toLowerCase();
            hasUID = !!(isLoggedIn && fUID && fUID.length >= 8 &&
                fUID.indexOf('$') === -1 && fUID !== '0' &&
                nUID !== 'null' && nUID !== 'undefined');
        }

        if (!isLoggedIn || !hasUID) {
            if (window.toastr) toastr.error(_lmxT('lmx.ex.shopNeedLogin'));
            return false;
        }

        /* --- Reuse existing shop if already loaded (or preloaded via LMexpress.html) --- */
        if ($('#specialShopModal').length || (LM.shop._modalReady && typeof window.SpecialDeals === 'function')) {
            if (typeof window.SpecialDeals === 'function') {
                if (typeof LM.shop.initShopEnvironment === 'function') {
                    LM.shop.initShopEnvironment();
                }
                window.SpecialDeals(targetTab);
                if (typeof window.AgarVersionDestinations === 'function') {
                    window.AgarVersionDestinations();
                }
            } else {
                $('#specialShopModal').show().addClass('in').attr('aria-hidden', 'false');
                $('body').addClass('modal-open');
                $('.shop-tab[data-tab="' + targetTab + '"]').trigger('click');
                if (typeof window.updateShopLoginState === 'function') window.updateShopLoginState();
            }
            return;
        }

        window._pendingShopTab = targetTab;

        if (window._specialDealsScriptLoading) return;

        var existingScript = document.getElementById('lm-special-deals-script');
        if (existingScript) {
            window._specialDealsScriptLoading = false;
            if (typeof window.SpecialDeals === 'function') {
                window.SpecialDeals(targetTab);
            } else {
                console.warn('[SHOP] skinsAndDeals.js exists, but SpecialDeals is not ready yet.');
            }
            return;
        }

        window._specialDealsScriptLoading = true;

        var script = document.createElement('script');
        script.id = 'lm-special-deals-script';
        script.type = 'text/javascript';
        script.src = 'https://www.legendmod.ml/LMexpress/skinsAndDeals.js?v=' + (window.OgVer || '');

        script.onload = function () {
            window._specialDealsScriptLoading = false;
            var pendingTab = window._pendingShopTab || targetTab;
            if (typeof window.SpecialDeals === 'function' && !$('#specialShopModal').length) {
                window.SpecialDeals(pendingTab);
            }
        };

        script.onerror = function () {
            window._specialDealsScriptLoading = false;
            if (script.parentNode) script.parentNode.removeChild(script);
            if (window.toastr) {
                toastr.error(_lmxT('lmx.ex.shopLoadFailed'));
            } else {
                console.error('[SHOP] Failed to load skinsAndDeals.js');
            }
        };

        document.body.appendChild(script);
    }

    /**
     * Load the legacy shop.js (non-deals shop). Replaces the script tag each time.
     */
    function BeforeLegendmodShop() {
        $('#lm-shop-script').remove();
        var script = document.createElement('script');
        script.id = 'lm-shop-script';
        script.type = 'text/javascript';
        script.src = 'https://www.legendmod.ml/LMexpress/shop/shop.js?v=' + (window.OgVer || '');
        $('body').append(script);
    }

    /* ---- Public API ---- */
    LM.shop.beforeSpecialDeals = BeforeSpecialDeals;
    LM.shop.beforeLegendmodShop = BeforeLegendmodShop;

    /* Backward compat globals — overwritten by frozen LMexpress.js */
    if (typeof window.BeforeSpecialDeals === 'undefined') window.BeforeSpecialDeals = BeforeSpecialDeals;
    if (typeof window.BeforeLegendmodShop === 'undefined') window.BeforeLegendmodShop = BeforeLegendmodShop;
})();
