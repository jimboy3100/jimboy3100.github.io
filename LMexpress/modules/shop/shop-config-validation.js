// @ts-check
/* shop-config-validation.js — Live config & IAP purchase validation.
 *
 * Extracts: _lmShopShowsLiveConfig, _lmIAPBundleMap,
 *           _lmRememberLiveIAPs, _lmPurchaseAllowedForShownConfig.
 *
 * Config validation helpers that ensure purchases only go through
 * when the shop is showing the live GameConfiguration, or when
 * the IAP ID+bundle matches the live catalogue.
 */
(function () {
    'use strict';
    if (window._lmShopConfigValidationLoaded) return;
    window._lmShopConfigValidationLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /* ---- _lmShopShowsLiveConfig ---- */
    function _lmShopShowsLiveConfig() {
        return !window.MiniclipConfigDestination ||
            (typeof window.LM_CONFIG_URL === 'function' &&
                window.MiniclipConfigDestination === window.LM_CONFIG_URL());
    }

    /* ---- _lmIAPBundleMap ---- */
    /** @param {LmGameConfiguration | null | undefined} config @returns {Record<string, string> | null} id -> bundle id */
    function _lmIAPBundleMap(config) {
        /** @type {Record<string, string>} */
        var map = {};
        var rows = config && config.gameConfig && config.gameConfig['Wallet - In-App Purchases'];
        if (!rows || !rows.length) return null;
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            if (!row) continue;
            var id = (row.id && row.id._value) || row.id;
            var bundle = (row.bundleId && row.bundleId._value) || row.bundleId;
            if (id) map[String(id)] = String(bundle || '');
        }
        return map;
    }

    /* ---- _lmRememberLiveIAPs ---- */
    /** @param {LmGameConfiguration | null | undefined} config */
    function _lmRememberLiveIAPs(config) {
        var map = _lmIAPBundleMap(config);
        if (map) window._lmLiveIAPMap = map;
    }

    /* ---- _lmPurchaseAllowedForShownConfig ---- */
    /** @param {string} purchaseId @returns {boolean} */
    function _lmPurchaseAllowedForShownConfig(purchaseId) {
        if (_lmShopShowsLiveConfig()) return true;
        var live = window._lmLiveIAPMap;
        if (!live || !Object.prototype.hasOwnProperty.call(live, purchaseId)) return false;
        var shown = _lmIAPBundleMap(window.GameConfiguration);
        if (shown && Object.prototype.hasOwnProperty.call(shown, purchaseId) &&
            shown[purchaseId] !== live[purchaseId]) return false;
        return true;
    }

    /* ---- Register on namespace ---- */
    LM.shop._lmShopShowsLiveConfig          = _lmShopShowsLiveConfig;
    LM.shop._lmIAPBundleMap                  = _lmIAPBundleMap;
    LM.shop._lmRememberLiveIAPs             = _lmRememberLiveIAPs;
    LM.shop._lmPurchaseAllowedForShownConfig = _lmPurchaseAllowedForShownConfig;

    /* Backward-compat window globals */
    if (typeof window._lmShopShowsLiveConfig === 'undefined') window._lmShopShowsLiveConfig = _lmShopShowsLiveConfig;
    if (typeof window._lmIAPBundleMap === 'undefined') window._lmIAPBundleMap = _lmIAPBundleMap;
    if (typeof window._lmRememberLiveIAPs === 'undefined') window._lmRememberLiveIAPs = _lmRememberLiveIAPs;
    if (typeof window._lmPurchaseAllowedForShownConfig === 'undefined') window._lmPurchaseAllowedForShownConfig = _lmPurchaseAllowedForShownConfig;
})();
