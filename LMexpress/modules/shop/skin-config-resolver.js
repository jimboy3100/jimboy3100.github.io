/* skin-config-resolver.js — Pure data-lookup functions for skin configuration.
 *
 * Extracts: findSkinInConfig, normalizeSkinProductId, normalizePurchaseLookupId,
 * isInvalidConfiguredPurchaseId, getSkinPurchaseIndex, getSkinPurchaseInfo,
 * getSkinPrice, getSkinCardByProductId, getSkinBuyButton,
 * setSkinBuyButtonPending, resolveSkinAssetUrl.
 *
 * These are all pure data lookup / DOM query functions with no side effects
 * beyond caching the purchase index on window. They are defined in
 * skinsAndDeals.js as function declarations (hoisted to window) so they are
 * already on window.* — this module registers canonical copies on LM.shop.*
 * for other modules to call, and sets backward-compat globals only if the
 * originals haven't loaded yet.
 */
(function () {
    'use strict';
    if (window._lmSkinConfigResolverLoaded) return;
    window._lmSkinConfigResolverLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.shop = LM.shop || {};

    /* ---- normalizeSkinProductId ---- */
    function normalizeSkinProductId(productId) {
        var normalized = String(productId || '').trim().toLowerCase();
        if (normalized.indexOf('shop_skin_') === 0) {
            normalized = 'skin_' + normalized.substring('shop_skin_'.length);
        }
        return normalized;
    }

    /* ---- normalizePurchaseLookupId ---- */
    function normalizePurchaseLookupId(purchaseId) {
        return String(purchaseId || '').trim().toLowerCase()
            .replace(/^com\.miniclip\.agar\.io\./, '');
    }

    /* ---- isInvalidConfiguredPurchaseId ---- */
    function isInvalidConfiguredPurchaseId(purchaseId) {
        var normalized = normalizePurchaseLookupId(purchaseId);
        return (!normalized || normalized === 'none' ||
                normalized === 'null' || normalized === 'undefined');
    }

    /* ---- findSkinInConfig ---- */
    function findSkinInConfig(productId) {
        var id = String(productId || '').trim();
        if (!id) return null;

        /* Preferred central path */
        if (typeof window.getAgarUnifiedSkinInfo === 'function') {
            var unified = window.getAgarUnifiedSkinInfo(id);
            if (unified) {
                var base = unified.gameplay || unified.free ||
                           unified.visual || unified.shop || {};
                var compatible = {};
                for (var key in base) {
                    if (Object.prototype.hasOwnProperty.call(base, key)) {
                        compatible[key] = base[key];
                    }
                }
                compatible.productId = compatible.productId || unified.productId || id;
                if (compatible.image === undefined && unified.image !== undefined) {
                    compatible.image = unified.image;
                }
                if (compatible.cellColor === undefined && unified.cellColor !== undefined) {
                    compatible.cellColor = unified.cellColor;
                }
                compatible._lmUnified = unified;
                return compatible;
            }
        }

        /* Startup compatibility fallback */
        var config = (window.GameConfiguration && window.GameConfiguration.gameConfig)
            ? window.GameConfiguration.gameConfig : null;
        if (!config) return null;

        var skins = config['Gameplay - Equippable Skins'] || [];
        for (var i = 0; i < skins.length; i++) {
            if (skins[i] && skins[i].productId === id) return skins[i];
        }
        return null;
    }

    /* ---- getSkinPurchaseIndex ---- */
    function getSkinPurchaseIndex() {
        var configuration = window.GameConfiguration;
        if (!configuration || !configuration.gameConfig ||
            typeof configuration.gameConfig !== 'object') return null;

        if (window._skinPurchaseIndex &&
            window._skinPurchaseIndexConfiguration === configuration) {
            return window._skinPurchaseIndex;
        }

        var gameConfig = configuration.gameConfig;
        var shopSkins = Array.isArray(gameConfig['Shop - Skins'])
            ? gameConfig['Shop - Skins'] : [];
        var softPurchases = Array.isArray(gameConfig['Wallet - Soft Purchases'])
            ? gameConfig['Wallet - Soft Purchases'] : [];

        var shopEntriesBySkin = Object.create(null);
        var softPurchasesById = Object.create(null);

        function addShopEntry(productId, shopEntry) {
            var k = normalizeSkinProductId(productId);
            if (!k) return;
            if (!shopEntriesBySkin[k]) shopEntriesBySkin[k] = [];
            if (shopEntriesBySkin[k].indexOf(shopEntry) === -1) {
                shopEntriesBySkin[k].push(shopEntry);
            }
        }

        function addSoftPurchaseKey(purchaseId, purchaseEntry) {
            var raw = String(purchaseId || '').trim().toLowerCase();
            var normalized = normalizePurchaseLookupId(purchaseId);
            if (raw) softPurchasesById[raw] = purchaseEntry;
            if (normalized) softPurchasesById[normalized] = purchaseEntry;
        }

        for (var si = 0; si < shopSkins.length; si++) {
            var se = shopSkins[si];
            if (!se) continue;
            addShopEntry(se.productId, se);
            addShopEntry(se.productIdToQuantify, se);
        }

        for (var pi = 0; pi < softPurchases.length; pi++) {
            var pe = softPurchases[pi];
            if (!pe) continue;
            addSoftPurchaseKey(pe.id, pe);
            addSoftPurchaseKey(pe.purchaseId, pe);
            addSoftPurchaseKey(pe.productId, pe);
        }

        var index = { shopEntriesBySkin: shopEntriesBySkin, softPurchasesById: softPurchasesById };
        window._skinPurchaseIndex = index;
        window._skinPurchaseIndexConfiguration = configuration;
        return index;
    }

    /* ---- getSkinPurchaseInfo ---- */
    function getSkinPurchaseInfo(productId, gameplaySkin) {
        var _t = typeof _lmsdT === 'function' ? _lmsdT : function (k) { return k; };
        var result = {
            productId: String(productId || '').trim(),
            purchasable: false, purchaseId: null, amount: null,
            currency: 'unknown', type: 'UNAVAILABLE',
            reason: _t('lmx.sd.noDirectPurchase'),
            shopEntry: null, purchaseEntry: null
        };

        var skinKey = normalizeSkinProductId(productId);
        if (!skinKey) { result.reason = _t('lmx.sd.badSkinId'); return result; }

        var index = getSkinPurchaseIndex();
        if (!index) { result.reason = _t('lmx.sd.noGameConfig'); return result; }

        var candidates = index.shopEntriesBySkin[skinKey] || [];
        var fallbackType = gameplaySkin && gameplaySkin.type
            ? String(gameplaySkin.type).trim().toUpperCase() : '';

        /* Prefer a candidate with a real matching Wallet - Soft Purchases row */
        for (var ci = 0; ci < candidates.length; ci++) {
            var candidate = candidates[ci];
            if (!candidate) continue;
            var referenceValue = String(candidate.referenceValue || '').trim();
            if (isInvalidConfiguredPurchaseId(referenceValue)) continue;

            var rawRefKey = referenceValue.toLowerCase();
            var normRefKey = normalizePurchaseLookupId(referenceValue);
            var purchaseEntry = index.softPurchasesById[rawRefKey] ||
                                index.softPurchasesById[normRefKey] || null;
            if (!purchaseEntry) continue;

            var amount = null;
            if (purchaseEntry.currencyAmount !== undefined &&
                purchaseEntry.currencyAmount !== null &&
                Number.isFinite(Number(purchaseEntry.currencyAmount))) {
                amount = Number(purchaseEntry.currencyAmount);
            }

            var rawCurrency = String(
                purchaseEntry.currencyProductId || purchaseEntry.currency || ''
            ).trim().toLowerCase();
            var currency = rawCurrency.indexOf('dna') !== -1 ? 'dna'
                : rawCurrency.indexOf('coin') !== -1 ? 'coin' : 'unknown';

            result.purchasable = true;
            result.purchaseId = referenceValue;
            result.amount = amount;
            result.currency = currency;
            result.type = 'SOFT';
            result.reason = '';
            result.shopEntry = candidate;
            result.purchaseEntry = purchaseEntry;
            return result;
        }

        /* No direct soft-purchase route found — classify without inventing a route */
        for (var ti = 0; ti < candidates.length; ti++) {
            var tc = candidates[ti];
            if (!tc) continue;
            var candidateSkinType = String(tc.skinType || '').trim().toUpperCase();
            var configuredType = String(
                tc.type || (candidateSkinType === 'VETERAN' ? 'REWARD'
                    : (candidateSkinType === 'INAPP' || candidateSkinType === 'IN-APP')
                        ? 'INAPP' : '') || fallbackType || ''
            ).trim().toUpperCase();

            if (configuredType === 'REWARD') {
                result.type = 'REWARD';
                result.reason = _t('lmx.sd.rewardOnly');
                result.shopEntry = tc;
                return result;
            }
            if (configuredType === 'INAPP' || configuredType === 'IAP') {
                result.type = 'INAPP';
                result.reason = _t('lmx.sd.offerOnlyReason');
                result.shopEntry = tc;
                return result;
            }
        }

        if (fallbackType === 'REWARD') {
            result.type = 'REWARD';
            result.reason = _t('lmx.sd.rewardOnly');
        } else if (fallbackType === 'INAPP' || fallbackType === 'IAP') {
            result.type = 'INAPP';
            result.reason = _t('lmx.sd.offerOnlyReason');
        } else if (candidates.length) {
            result.reason = _t('lmx.sd.noSoftMapping');
        }
        return result;
    }

    /* ---- getSkinPrice ---- */
    function getSkinPrice(productId) {
        var skinData = typeof window.findSkinInConfig === 'function'
            ? window.findSkinInConfig(productId) : null;
        var info = getSkinPurchaseInfo(productId, skinData);

        if (info.purchasable) {
            return {
                amount: info.amount, currency: info.currency,
                type: info.type, purchasable: true, purchaseId: info.purchaseId
            };
        }
        if (info.type === 'REWARD') {
            return { amount: 0, currency: 'free', type: 'REWARD',
                     purchasable: false, purchaseId: null };
        }
        return null;
    }

    /* ---- getSkinCardByProductId ---- */
    function getSkinCardByProductId(productId) {
        var cards = document.querySelectorAll('.skin-card');
        var requestedId = String(productId || '');
        for (var i = 0; i < cards.length; i++) {
            if (cards[i].getAttribute('data-product-id') === requestedId) return cards[i];
        }
        return null;
    }

    /* ---- getSkinBuyButton ---- */
    function getSkinBuyButton(productId) {
        var card = getSkinCardByProductId(productId);
        if (!card) return null;
        return card.querySelector('.skin-btn-buy[data-skin-action="buy"]');
    }

    /* ---- setSkinBuyButtonPending ---- */
    function setSkinBuyButtonPending(productId, pending) {
        var _t = typeof _lmsdT === 'function' ? _lmsdT : function (k) { return k; };
        var button = getSkinBuyButton(productId);
        if (!button) return;

        var info = getSkinPurchaseInfo(productId, findSkinInConfig(productId));

        if (pending) {
            button.disabled = true;
            button.setAttribute('data-purchase-state', 'pending');
            button.style.opacity = '0.5';
            button.style.cursor = 'not-allowed';
            button.style.pointerEvents = 'none';
            button.textContent = _t('lmx.sd.buying');
            return;
        }

        button.setAttribute('data-purchase-state',
            info.purchasable ? 'available' : 'unavailable');
        button.disabled = !info.purchasable;
        button.style.opacity = info.purchasable ? '1' : '0.55';
        button.style.cursor = info.purchasable ? 'pointer' : 'not-allowed';
        button.style.pointerEvents = info.purchasable ? 'auto' : 'none';

        if (!info.purchasable) {
            if (info.type === 'REWARD') {
                button.textContent = _t('lmx.sd.reward');
            } else if (info.type === 'INAPP') {
                button.textContent = _t('lmx.sd.offerOnly');
            } else {
                button.textContent = _t('lmx.sd.unavailable');
            }
            return;
        }

        if (info.amount !== null && info.amount !== undefined) {
            if (info.amount === 0) {
                button.textContent = _t('lmx.sd.get');
            } else {
                button.textContent = info.amount.toLocaleString() +
                    (info.currency === 'dna' ? ' 🧬'
                        : info.currency === 'coin' ? ' 🪙' : '');
            }
        } else {
            button.textContent = _t('lmx.sd.buy');
        }
    }

    /* ---- resolveSkinAssetUrl ---- */
    function resolveSkinAssetUrl(productId, imageName) {
        var id = typeof productId === 'string' ? productId.trim() : '';
        var image = typeof imageName === 'string' ? imageName.trim() : '';
        var isCustomSkin = id.indexOf('skin_custom_') === 0 ||
                           image.indexOf('skin_custom_') !== -1;

        if (isCustomSkin) {
            var fileName = image ? image.split('/').pop().replace(/\?.*$/, '') : '';
            if (!fileName || fileName === 'uses_spine') fileName = id;
            if (!/\.(?:png|jpe?g|webp)$/i.test(fileName)) fileName += '.png';
            return (window.LM_CUSTOM_SKINS_CDN + '/' + fileName);
        }

        if (!image || image === 'uses_spine') return '';
        if (/^https?:\/\//i.test(image)) return image;
        return (window.LM_CDN_BASE() + image.replace(/^\/+/, ''));
    }

    /* ---- Register on namespace ---- */
    LM.shop.findSkinInConfig            = findSkinInConfig;
    LM.shop.normalizeSkinProductId      = normalizeSkinProductId;
    LM.shop.normalizePurchaseLookupId   = normalizePurchaseLookupId;
    LM.shop.isInvalidConfiguredPurchaseId = isInvalidConfiguredPurchaseId;
    LM.shop.getSkinPurchaseIndex        = getSkinPurchaseIndex;
    LM.shop.getSkinPurchaseInfo         = getSkinPurchaseInfo;
    LM.shop.getSkinPrice                = getSkinPrice;
    LM.shop.getSkinCardByProductId      = getSkinCardByProductId;
    LM.shop.getSkinBuyButton            = getSkinBuyButton;
    LM.shop.setSkinBuyButtonPending     = setSkinBuyButtonPending;
    LM.shop.resolveSkinAssetUrl         = resolveSkinAssetUrl;

    /* Backward-compat window globals (only if skinsAndDeals.js hasn't defined them yet) */
    var globals = {
        findSkinInConfig: findSkinInConfig,
        normalizeSkinProductId: normalizeSkinProductId,
        normalizePurchaseLookupId: normalizePurchaseLookupId,
        isInvalidConfiguredPurchaseId: isInvalidConfiguredPurchaseId,
        getSkinPurchaseIndex: getSkinPurchaseIndex,
        getSkinPurchaseInfo: getSkinPurchaseInfo,
        getSkinPrice: getSkinPrice,
        getSkinCardByProductId: getSkinCardByProductId,
        getSkinBuyButton: getSkinBuyButton,
        setSkinBuyButtonPending: setSkinBuyButtonPending,
        resolveSkinAssetUrl: resolveSkinAssetUrl
    };
    for (var name in globals) {
        if (Object.prototype.hasOwnProperty.call(globals, name)) {
            if (typeof window[name] === 'undefined') {
                window[name] = globals[name];
            }
        }
    }
})();
