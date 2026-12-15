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

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

    /** @returns {boolean} */
    function _isLoaderAuthReady(): boolean {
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
        return !!(isLoggedIn && hasUID);
    }

    /* #253 A6-01: the reloads of skinsAndDeals.js after one of its shop scripts failed (a later click each) */
    var DEALS_RETRIES = 2;
    var dealsRetries = 0;

    /**
     * Gate-check login/UID then lazy-load skinsAndDeals.js and open the shop.
     * @param {string=} tab  Which tab to open: 'skins', 'upload', 'deals'
     * @returns {false | void}  false: the shop is off or the account is not ready (an onclick handler, the value is not used)
     */
    function BeforeSpecialDeals(tab?: string): false | void {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) {
            window._pendingShopTab = null;
            return false;
        }
        if (!_isLoaderAuthReady()) {
            if (window.toastr) toastr.error(_lmxT('lmx.ex.shopNeedLogin'));
            return false;
        }
        var targetTab = tab || 'skins';

        /* --- Reuse existing shop if already loaded --- */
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

        /* the one feature loader (engine/core/loader/feature-loaders.js): skinsAndDeals.js is added
         * once; a failed download is loaded again on the next click */
        var L = window._lmLoader, loadId = 'specialDeals';
        if (L && L.isLoaded && L.isLoaded('specialDeals')) {
            if (typeof window.SpecialDeals === 'function') {
                window.SpecialDeals(targetTab);
                return;
            }
            /* its shop scripts still load: that batch opens the pending tab */
            if (LM.shop._lmBatchPending) return;
            /* #253 A6-01: skinsAndDeals.js ran but one of its shop scripts failed (every click only warned in the
             * console): told, and skinsAndDeals.js runs again through the loader (it adds only the scripts still
             * missing), at most DEALS_RETRIES times a page */
            if (window.toastr) toastr.error(_lmxT('lmx.ex.shopLoadFailed'));
            if (dealsRetries >= DEALS_RETRIES) return;
            loadId = 'specialDeals.retry' + (++dealsRetries);
        }

        window._specialDealsScriptLoading = true;

        (L && L.load ? L.load(loadId, 'https://www.legendmod.ml/LMexpress/skinsAndDeals.js?v=' + (window.OgVer || '')) :
            Promise.reject(new Error('[SHOP] no feature loader'))).then(function () {
            window._specialDealsScriptLoading = false;
            var pendingTab = window._pendingShopTab || targetTab;
            if (window._lmRoomShopOff && window._lmRoomShopOff()) {
                window._pendingShopTab = null;
                return;
            }
            if (!_isLoaderAuthReady()) {
                window._pendingShopTab = null;
                if (window.toastr) toastr.error(_lmxT('lmx.ex.shopNeedLogin'));
                return;
            }
            if (typeof window.SpecialDeals === 'function' && !$('#specialShopModal').length) {
                window.SpecialDeals(pendingTab);
            }
        }, function () {
            window._specialDealsScriptLoading = false;
            if (window.toastr) {
                toastr.error(_lmxT('lmx.ex.shopLoadFailed'));
            } else {
                console.error('[SHOP] Failed to load skinsAndDeals.js');
            }
        });
    }

    /* A shop.js request that has neither loaded nor failed after this long counts as failed (LM-R01: every
     * request settles), the same limit as the feature loader's L.load; shopGen names the current request */
    var SHOP_LOAD_TIMEOUT_MS = 20000;
    var shopGen = 0;

    /**
     * Load the legacy shop.js (non-deals shop). Replaces the script tag each time: shop.js builds the
     * shop when it runs, so every click runs it again (not the once-only feature loader).
     */
    function BeforeLegendmodShop() {
        /* #209 review R2: one request at a time (a second click while shop.js loads asks for nothing more); a
         * failed or timed-out download is told and the next click tries again */
        var old = document.getElementById('lm-shop-script');
        if (old && old.getAttribute('data-lm-loading') === '1') return;
        if (old) old.remove();
        var gen = ++shopGen;
        var script = document.createElement('script');
        var timer: number | undefined;
        /* the first of load, error and timeout of the current request ends it; a superseded or ended
         * request changes nothing (its tag is no longer the one a click looks at) */
        var settle = function (failed: boolean): void {
            if (gen !== shopGen || script.getAttribute('data-lm-loading') !== '1') return;
            if (timer !== undefined) window.clearTimeout(timer);
            timer = undefined;
            script.onload = script.onerror = null;
            script.removeAttribute('data-lm-loading');
            if (!failed) return;
            script.remove();
            if (window.toastr) toastr.error(_lmxT('lmx.ex.shopLoadFailed'));
        };
        script.id = 'lm-shop-script';
        script.type = 'text/javascript';
        script.setAttribute('data-lm-loading', '1');
        /* review 7650841371 SHOP-F01: shop.js reads this mark on its own tag (document.currentScript) and builds
         * nothing when its request already ended (timed out, failed, or the tag left the page): a late download
         * never opens or replaces a window. A tag without the mark (an older loader) runs shop.js as before */
        script.setAttribute('data-lm-req', String(gen));
        script.onload = function () { settle(false); };
        script.onerror = function () { settle(true); };
        timer = window.setTimeout(function () { timer = undefined; settle(true); }, SHOP_LOAD_TIMEOUT_MS);
        script.src = 'https://www.legendmod.ml/LMexpress/shop/shop.js?v=' + (window.OgVer || '');
        /* added by the DOM, not jQuery: jQuery's append() inserts a script element disabled and fetches its
         * src itself (_evalUrl), so the browser never loads the element and its load / error handlers never
         * ran: the tag stayed marked loading and every later click returned at once (the shop opened once) */
        (document.body || document.documentElement).appendChild(script);
    }

    /* ---- Public API ---- */
    LM.shop.beforeSpecialDeals = BeforeSpecialDeals;
    LM.shop.beforeLegendmodShop = BeforeLegendmodShop;

    /* Backward compat globals — overwritten by frozen LMexpress.js */
    if (typeof window.BeforeSpecialDeals === 'undefined') window.BeforeSpecialDeals = BeforeSpecialDeals;
    if (typeof window.BeforeLegendmodShop === 'undefined') window.BeforeLegendmodShop = BeforeLegendmodShop;

    /* The engine asks for the shop (app/app-ui-bindings.js: skins, app/app-skin-upload.js: upload) and
     * the shop opens (DEP-D3a): the upload tab prefers the loaded shop, the skins tab this loader. Read
     * through window so a replaced SpecialDeals/BeforeSpecialDeals is the one called. _lmHooks:
     * engine/core/boot/lib-guard.js, loaded before every module */
    if (window._lmHooks) window._lmHooks.on('shopOpen', function (d) {
        var a = window.SpecialDeals, b = window.BeforeSpecialDeals;
        var f = d.tab === 'upload' ? (typeof a === 'function' ? a : b) : (typeof b === 'function' ? b : a);
        if (typeof f === 'function') f(d.tab);
    });
})();
