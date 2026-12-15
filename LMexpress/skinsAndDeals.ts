// @ts-check
/* skinsAndDeals.js — Thin bootloader for LMexpress/modules/shop/*.
 *
 * Preserves public URL contract (https://www.legendmod.ml/LMexpress/skinsAndDeals.js)
 * used by extensions, userscripts, and lazy-loading from play.html via BeforeSpecialDeals().
 *
 * - When the shop modules are already loaded (a second load of this bootloader), it initializes the
 *   CDN environment and opens SpecialDeals() immediately.
 * - On play.html (where only core LMexpress modules were queued by LMexpress.js), it dynamically
 *   loads the shop modules in strict dependency order (async = false) and opens the modal once loaded.
 */
(function () {
    'use strict';

    /* Early fallback so inline onclick="window.closeSpecialShopModal()" never throws. */
    window.closeSpecialShopModal = window.closeSpecialShopModal || function () {
        var modal = document.getElementById('specialShopModal');
        if (modal) modal.remove();
        /* the page's own backdrop only (bootstrap puts it on body): never one inside another window */
        var backdrop = document.querySelector('body > .modal-backdrop');
        if (backdrop) backdrop.remove();
        if (document.body) document.body.classList.remove('modal-open');
    };

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

    if (LM.shop._modalReady && typeof LM.shop.bootstrap === 'function') {
        LM.shop.bootstrap();
        return;
    }

    var SHOP_MODULES: [string, LmLoadFlag][] = [
        ['utils/_namespace.js',           '_lmNamespaceLoaded'],
        ['utils/html-escape.js',          '_lmEscapeHtmlLoaded'],
        ['auth/auth.js',                  '_lmAuthModuleLoaded'],
        ['shop/shop-modal-factory.js',    '_lmShopModalFactoryLoaded'],
        ['shop/shop-button-helpers.js',   '_lmShopButtonHelpersLoaded'],
        ['shop/shop-deal-card.js',        '_lmShopDealCardLoaded'],
        ['shop/shop-loader.js',           '_lmShopLoaderLoaded'],
        ['shop/skin-config-resolver.js',  '_lmSkinConfigResolverLoaded'],
        ['shop/shop-theme.js',            '_lmShopThemeLoaded'],
        ['shop/shop-i18n.js',             '_lmShopI18nLoaded'],
        ['shop/deal-utils.js',            '_lmDealUtilsLoaded'],
        ['shop/shop-image-loader.js',     '_lmShopImageLoaderLoaded'],
        ['shop/skin-ownership.js',        '_lmSkinOwnershipLoaded'],
        ['shop/deal-skin-helpers.js',     '_lmDealSkinHelpersLoaded'],
        ['shop/skin-discovery.js',        '_lmSkinDiscoveryLoaded'],
        ['shop/shop-balance.js',          '_lmShopBalanceLoaded'],
        ['shop/shop-promo.js',            '_lmShopPromoLoaded'],
        ['shop/skin-equip.js',            '_lmSkinEquipLoaded'],
        ['shop/shop-config-validation.js','_lmShopConfigValidationLoaded'],
        ['shop/shop-payment.js',          '_lmShopPaymentLoaded'],
        ['shop/skin-grid-helpers.js',     '_lmSkinGridHelpersLoaded'],
        ['shop/shop-buy-skin.js',         '_lmShopBuySkinLoaded'],
        ['shop/shop-deals-grid.js',       '_lmShopDealsGridLoaded'],
        ['shop/shop-config-loader.js',    '_lmShopConfigLoaderLoaded'],
        ['shop/skin-shop-core.js',        '_lmSkinShopCoreLoaded'],
        ['shop/shop-auth-state.js',       '_lmShopAuthStateLoaded'],
        ['shop/shop-uploader.js',         '_lmShopUploaderLoaded'],
        ['shop/shop-modal.js',            '_lmShopModalLoaded']
    ];

    window._lmShopAutoOpenOnLoad = true;
    /* #253 A3-03: one batch at a time. A second run while this file's batch still loads adds no second copy
     * of its scripts (it appended all of them again): the open it asks for is the pending batch's (the
     * auto-open above). Each script ends its wait on load or error; once all have, a later run adds what is
     * still missing (the loaded ones are skipped by their flags) */
    if (LM.shop._lmBatchPending) return;

    var base = 'https://www.legendmod.ml/LMexpress/modules/';
    var ver = '';
    try {
        /* a classic <script> (this file), never an SVG script */
        var cs = /** @type {HTMLScriptElement | null} */ ((document.currentScript) as HTMLScriptElement | null);
        if (!cs || !cs.src) {
            var scripts = document.scripts || [];
            for (var i = scripts.length - 1; i >= 0; i--) {
                if (/\/skinsAndDeals\.js(?:[?#]|$)/i.test(scripts[i].src || '')) {
                    cs = scripts[i];
                    break;
                }
            }
        }
        if (cs && cs.src) {
            var qIdx = cs.src.indexOf('?');
            var clean = qIdx >= 0 ? cs.src.slice(0, qIdx) : cs.src;
            ver = qIdx >= 0 ? cs.src.slice(qIdx) : '';
            base = clean.replace(/[^/]*$/, '') + 'modules/';
        }
    } catch (e) {}

    /* #253 ROOT-A10-05: the batch goes through the one script loader, window._lmLoader.add (the lm-loader
     * bootstrap every public Legend Mod loader installs before this file can run): ordered scripts, a module whose
     * flag is set skipped. Without a Legend Mod loader on the page nothing is added */
    var L = window._lmLoader;
    if (!L || typeof L.add !== 'function') {
        if (window.console) console.warn('[Legend Mod] skinsAndDeals.js: no Legend Mod loader on this page, the shop was not loaded');
        return;
    }
    var waiting = 0;
    var settled = function () { if (--waiting <= 0) LM.shop._lmBatchPending = false; };
    var added = L.add(base, SHOP_MODULES, ver);
    for (var p in added) {
        var s = added[p];
        if (!s) continue;
        s.onload = settled;
        s.onerror = settled;
        waiting++;
    }
    if (waiting) LM.shop._lmBatchPending = true;
})();
