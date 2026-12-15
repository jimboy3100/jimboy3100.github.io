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

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /* ---- Helpers ---- */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */

    /* ---- Constants ---- */
    var NEW_SKINS_CAP = 300;
    var _LM_SEEN_KEY = 'lm_lastSeenMaxGameplayId';

    /* ---- _getMaxGameplayId ---- */
    /** @param {LmShopSkinEntry[] | null | undefined} skins @returns {number} */
    function _getMaxGameplayId(skins: LmShopSkinEntry[] | null | undefined): number {
        var maxId = 0;
        for (var i = 0; i < (skins || []).length; i++) {
            /* the loop runs only when skins is an array */
            var id = Number((/** @type {LmShopSkinEntry[]} */ ((skins) as LmShopSkinEntry[])[i] || {}).gameplayId);
            if (isFinite(id) && id > maxId) maxId = id;
        }
        return maxId;
    }

    /* ---- markSkinsAsSeen ---- */
    /** @param {LmShopSkinEntry[] | null | undefined} skins */
    function markSkinsAsSeen(skins: LmShopSkinEntry[] | null | undefined) {
        var maxId = _getMaxGameplayId(skins);
        if (maxId > 0) {
            try { (window.lmStore || window.localStorage).setItem(_LM_SEEN_KEY, String(maxId)); } catch (e) {}
        }
    }

    /* ---- getNewestSkins ---- */
    /** @param {LmShopSkinEntry[]} skins @param {number} [limit] @returns {LmShopSkinEntry[]} */
    function getNewestSkins(skins: LmShopSkinEntry[], limit?: number): LmShopSkinEntry[] {
        var threshold = 0;
        try { threshold = Number((window.lmStore || window.localStorage).getItem(_LM_SEEN_KEY)) || 0; } catch (e) {}
        var seen = threshold > 0;

        var list = [];
        var maxId = 0;
        var srcSkins = skins || [];
        for (var i = 0; i < srcSkins.length; i++) {
            var skin = srcSkins[i];
            if (!skin || !skin.productId || skin.productId === 'skin_empty') continue;
            var id = Number(skin.gameplayId);
            if (!isFinite(id)) id = -1;
            if (seen) {
                if (id <= threshold) continue;
            } else if (id > maxId) {
                maxId = id;
            }
            list.push({ skin: skin, id: id, idx: i });
        }

        if (!seen) {
            if (maxId <= 0) return [];
            var cutoff = Math.floor(maxId * 0.97);
            var keep = 0;
            for (var k = 0; k < list.length; k++) {
                if (list[k].id > cutoff) list[keep++] = list[k];
            }
            list.length = keep;
            try { (window.lmStore || window.localStorage).setItem(_LM_SEEN_KEY, String(cutoff)); } catch (e) {}
        }

        if (list.length === 0) return [];

        /* Sort newest first by gameplayId, breaking ties by reverse config order. */
        list.sort(function (a, b) {
            if (a.id !== b.id) return b.id - a.id;
            return b.idx - a.idx;
        });

        var cap = limit || NEW_SKINS_CAP;
        if (list.length > cap) list.length = cap;
        return list.map(function (item) { return item.skin; });
    }

    /* ---- _sdDealPriceLabel ---- */
    /** @param {unknown} tier an IAP priceTier (a 'Prices - Matrix' row) @returns {string} */
    function _sdDealPriceLabel(tier: unknown): string {
        var dealCurrency = String($('#BuyDealCurrency').val() || 'USD').trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(dealCurrency)) dealCurrency = 'USD';
        var config: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
        var matrix = config['Prices - Matrix'];
        if (Array.isArray(matrix)) {
            for (var m = 0; m < matrix.length; m++) {
                var row = matrix[m];
                if (!row || String(row['tier']) !== String(tier)) continue;
                var amount = row[dealCurrency];
                /* a number or a numeric text only, not negative: an empty cell ('', Number('') === 0),
                 * true or [] of a custom or older config showed a real-money deal as $0.00 */
                var amountOk = (typeof amount === 'number' || (typeof amount === 'string' && amount.trim() !== '')) &&
                    isFinite(Number(amount)) && Number(amount) >= 0;
                if (amountOk) {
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
    function getSkinDealPacks(productId: string): LmShopDealPack[] {
        var gc = window.GameConfiguration && window.GameConfiguration.gameConfig;
        if (!gc || !productId) return [];
        if (!window._skinDealPacksCache || window._skinDealPacksCacheConfig !== gc) {
            var cache: Record<string, LmGcIapRow[]> = Object.create(null);
            var visual: Record<string, LmGcVisualBundleRow> = Object.create(null);
            var gcs: LmGcSections = Object(gc);
            var bundles = gcs['Visual - Bundles'] || [];
            for (var v = 0; v < bundles.length; v++) {
                if (bundles[v] && bundles[v]['bundleId']) visual[bundles[v]['bundleId']] = bundles[v];
            }
            var iaps = gcs['Wallet - In-App Purchases'] || [];
            for (var i = 0; i < iaps.length; i++) {
                var deal = iaps[i];
                if (!deal || !deal['id'] || !deal['bundleId']) continue;
                var getDealSkinEntries = (LM.shop && LM.shop.getDealSkinEntries) || window.getDealSkinEntries;
                var entries = getDealSkinEntries ? getDealSkinEntries(deal['bundleId']) : [];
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
        return deals.map(/** @param {LmGcIapRow} deal */ function (deal: LmGcIapRow) {
            /* description: the bundle's text name in the configs ("na": none) */
            var bundleInfo: { description?: string } = window._skinDealPacksVisual[deal.bundleId] || {};
            var desc = (bundleInfo.description && bundleInfo.description !== 'na')
                ? bundleInfo.description.replace(/_/g, ' ').replace(' name', '')
                : String(deal.bundleId || deal.id || '').replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' ');
            return {
                id: deal.id,
                bundleId: deal.bundleId,
                desc: desc,
                tier: Number(deal['priceTier']) || 0,
                price: _sdDealPriceLabel(deal['priceTier'])
            };
        }).sort(/** @param {LmShopDealPack} a @param {LmShopDealPack} b */ function (a: LmShopDealPack, b: LmShopDealPack) { return a.tier - b.tier; });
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
