// @ts-check
/* skin-discovery.js — New-skin detection & deal-pack lookup.
 *
 * Extracts: _getMaxGameplayId, markSkinsAsSeen, getNewestSkins,
 *           getSkinDealPacks, _sdDealPriceLabel.
 *
 * Pure data-processing functions that work with the GameConfiguration
 * skins array and localStorage to track "new" vs "seen" skins, and to
 * find real-money packs containing a given skin.
 */
(function () {
    'use strict';
    if (window._lmSkinDiscoveryLoaded) return;
    window._lmSkinDiscoveryLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /* ---- Helpers ---- */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */

    /* ---- Constants ---- */
    var NEW_SKINS_CAP = 300;
    var _LM_SEEN_KEY = 'lm_lastSeenMaxGameplayId';

    /* ---- _getMaxGameplayId ---- */
    /** @param {LmShopSkinEntry[] | null | undefined} skins @returns {number} */
    function _getMaxGameplayId(skins) {
        var maxId = 0;
        for (var i = 0; i < (skins || []).length; i++) {
            /* the loop runs only when skins is an array */
            var id = Number((/** @type {LmShopSkinEntry[]} */ (skins)[i] || {}).gameplayId);
            if (isFinite(id) && id > maxId) maxId = id;
        }
        return maxId;
    }

    /* ---- markSkinsAsSeen ---- */
    /** @param {LmShopSkinEntry[] | null | undefined} skins */
    function markSkinsAsSeen(skins) {
        var maxId = _getMaxGameplayId(skins);
        if (maxId > 0) {
            try { localStorage.setItem(_LM_SEEN_KEY, String(maxId)); } catch (e) {}
        }
    }

    /* ---- getNewestSkins ---- */
    /** @param {LmShopSkinEntry[]} skins @param {number} [limit] @returns {LmShopSkinEntry[]} */
    function getNewestSkins(skins, limit) {
        var threshold = 0;
        try { threshold = Number(localStorage.getItem(_LM_SEEN_KEY)) || 0; } catch (e) {}

        var list = [];
        for (var i = 0; i < (skins || []).length; i++) {
            var skin = skins[i];
            if (!skin || !skin.productId || skin.productId === 'skin_empty') continue;
            var id = Number(skin.gameplayId);
            if (!isFinite(id)) id = -1;
            list.push({ skin: skin, id: id, idx: i });
        }

        /* Sort newest first by gameplayId. */
        list.sort(function (a, b) {
            if (a.id !== b.id) return b.id - a.id;
            return b.idx - a.idx;
        });

        /* Only return skins above the "last seen" threshold. */
        if (threshold > 0) {
            var newOnly = [];
            for (var j = 0; j < list.length; j++) {
                if (list[j].id > threshold) newOnly.push(list[j]);
            }
            if (newOnly.length > 0) {
                return newOnly.slice(0, limit || NEW_SKINS_CAP).map(function (k) { return k.skin; });
            }
            return [];
        }

        /* First visit: heuristic — top ~3% of gameplayIds. */
        var maxId = list.length > 0 ? list[0].id : 0;
        if (maxId <= 0) return [];
        var cutoff = Math.floor(maxId * 0.97);
        var firstBatch = [];
        for (var k = 0; k < list.length; k++) {
            if (list[k].id > cutoff) firstBatch.push(list[k]);
        }
        try { localStorage.setItem(_LM_SEEN_KEY, String(cutoff)); } catch (e) {}
        return firstBatch.slice(0, limit || NEW_SKINS_CAP).map(function (k) { return k.skin; });
    }

    /* ---- _sdDealPriceLabel ---- */
    /** @param {unknown} tier an IAP priceTier (a 'Prices - Matrix' row) @returns {string} */
    function _sdDealPriceLabel(tier) {
        var dealCurrency = String($('#BuyDealCurrency').val() || 'USD').trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(dealCurrency)) dealCurrency = 'USD';
        var config = window.GameConfiguration && window.GameConfiguration.gameConfig;
        var matrix = config && config['Prices - Matrix'];
        if (Array.isArray(matrix)) {
            for (var m = 0; m < matrix.length; m++) {
                var row = matrix[m];
                if (!row || String(row.tier) !== String(tier)) continue;
                var amount = row[dealCurrency];
                if (amount !== undefined && amount !== null && isFinite(Number(amount))) {
                    return dealCurrency === 'USD'
                        ? '$' + Number(amount).toFixed(2)
                        : Number(amount).toFixed(2) + ' ' + dealCurrency;
                }
            }
        }
        return _lmsdT('lmx.sd.priceAtCheckout');
    }

    /* ---- getSkinDealPacks ---- */
    /** @param {string} productId @returns {LmShopDealPack[]} the IAP deals that hold the skin, cheapest first */
    function getSkinDealPacks(productId) {
        var gc = window.GameConfiguration && window.GameConfiguration.gameConfig;
        if (!gc || !productId) return [];
        if (!window._skinDealPacksCache || window._skinDealPacksCacheConfig !== gc) {
            var cache = Object.create(null);
            var visual = Object.create(null);
            var bundles = gc['Visual - Bundles'] || [];
            for (var v = 0; v < bundles.length; v++) {
                if (bundles[v] && bundles[v].bundleId) visual[bundles[v].bundleId] = bundles[v];
            }
            var iaps = gc['Wallet - In-App Purchases'] || [];
            for (var i = 0; i < iaps.length; i++) {
                var deal = iaps[i];
                if (!deal || !deal.id || !deal.bundleId) continue;
                var getDealSkinEntries = (LM.shop && LM.shop.getDealSkinEntries) || window.getDealSkinEntries;
                var entries = getDealSkinEntries ? getDealSkinEntries(deal.bundleId) : [];
                for (var e = 0; e < entries.length; e++) {
                    var key = entries[e] && entries[e].productId;
                    if (!key) continue;
                    if (!cache[key]) cache[key] = [];
                    if (cache[key].indexOf(deal) === -1) cache[key].push(deal);
                }
            }
            window._skinDealPacksCache = cache;
            window._skinDealPacksVisual = visual;
            window._skinDealPacksCacheConfig = gc;
        }
        var deals = window._skinDealPacksCache[productId] || [];
        /* the cache (window._skinDealPacksCache) holds the IAP rows */
        return deals.map(/** @param {LmGcIapRow} deal */ function (deal) {
            var bundleInfo = window._skinDealPacksVisual[deal.bundleId] || {};
            var desc = (bundleInfo.description && bundleInfo.description !== 'na')
                ? bundleInfo.description.replace(/_/g, ' ').replace(' name', '')
                : String(deal.bundleId || deal.id || '').replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' ');
            return {
                id: deal.id,
                bundleId: deal.bundleId,
                desc: desc,
                tier: Number(deal.priceTier) || 0,
                price: _sdDealPriceLabel(deal.priceTier)
            };
        }).sort(/** @param {LmShopDealPack} a @param {LmShopDealPack} b */ function (a, b) { return a.tier - b.tier; });
    }

    /* ---- Register on namespace ---- */
    LM.shop._getMaxGameplayId  = _getMaxGameplayId;
    LM.shop.markSkinsAsSeen    = markSkinsAsSeen;
    LM.shop.getNewestSkins     = getNewestSkins;
    LM.shop._sdDealPriceLabel  = _sdDealPriceLabel;
    LM.shop.getSkinDealPacks   = getSkinDealPacks;

    /* Backward-compat window globals */
    if (typeof window._getMaxGameplayId === 'undefined') window._getMaxGameplayId = _getMaxGameplayId;
    if (typeof window.markSkinsAsSeen === 'undefined') window.markSkinsAsSeen = markSkinsAsSeen;
    if (typeof window.getNewestSkins === 'undefined') window.getNewestSkins = getNewestSkins;
    if (typeof window._sdDealPriceLabel === 'undefined') window._sdDealPriceLabel = _sdDealPriceLabel;
    if (typeof window.getSkinDealPacks === 'undefined') window.getSkinDealPacks = getSkinDealPacks;
})();
