// @ts-check
/* skin-ownership.js — Skin ownership lookup helpers.
 *
 * Extracts: getOwnedSkinsMap, isSkinOwned, getOwnedCustomSkinEntries.
 *
 * Pure data lookups that check the user's wallet (window.legendmod.user.skins
 * or window.application.user.skins) for owned skins. Used by the skin grid,
 * equip UI, and purchase flow.
 */
(function () {
    'use strict';
    if (window._lmSkinOwnershipLoaded) return;
    window._lmSkinOwnershipLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /** @returns {LmOwnedSkinsMap} */
    function getOwnedSkinsMap() {
        if (window.legendmod && window.legendmod.user && window.legendmod.user.skins) {
            return window.legendmod.user.skins;
        }
        if (window.application && window.application.user && window.application.user.skins) {
            return window.application.user.skins;
        }
        return {};
    }

    /** @param {LmShopSkinEntry | null | undefined} s @param {LmOwnedSkinsMap | null} [ownedSkinsObj] @returns {boolean} */
    function isSkinOwned(s, ownedSkinsObj) {
        if (!s || !s.productId) return false;
        if (!ownedSkinsObj) ownedSkinsObj = getOwnedSkinsMap();
        var rawId = s.productId;
        var modId = s.productId ? s.productId.replace('skin_', '%') : '';
        var cleanId = s.productId ? s.productId.replace('skin_', '') : '';

        /** @param {LmOwnedSkinItem | null | undefined} item @returns {item is LmOwnedSkinItem} */
        function active(item) {
            return !!item && !(typeof item.amount === 'number' && item.amount <= 0);
        }

        if ((ownedSkinsObj.hasOwnProperty(rawId) && active(ownedSkinsObj[rawId])) ||
            (ownedSkinsObj.hasOwnProperty(modId) && active(ownedSkinsObj[modId])) ||
            (ownedSkinsObj.hasOwnProperty(cleanId) && active(ownedSkinsObj[cleanId]))) {
            return true;
        }

        var imageSuffix = s.image && s.image !== 'uses_spine' ? '/' + s.image : '';

        for (var k in ownedSkinsObj) {
            if (ownedSkinsObj.hasOwnProperty(k)) {
                var item = ownedSkinsObj[k];
                if (active(item)) {
                    if (item.productId === rawId || item.productId === modId || item.productId === cleanId) return true;
                    if (imageSuffix && typeof k === 'string' && k.length > imageSuffix.length &&
                        k.slice(-imageSuffix.length) === imageSuffix) return true;
                }
            }
        }
        return false;
    }

    /** @param {LmOwnedSkinsMap | null | undefined} ownedSkinsObj @returns {LmShopSkinEntry[]} */
    function getOwnedCustomSkinEntries(ownedSkinsObj) {
        /** @type {LmShopSkinEntry[]} */
        var entries = [];
        var seen = Object.create(null);
        if (!ownedSkinsObj) return entries;
        for (var k in ownedSkinsObj) {
            if (!ownedSkinsObj.hasOwnProperty(k)) continue;
            var item = ownedSkinsObj[k];
            if (!item || (typeof item.amount === 'number' && item.amount <= 0)) continue;
            var id = String(item.productId || k);
            if (id.indexOf('skin_custom_') !== 0 || seen[id]) continue;
            seen[id] = true;
            entries.push({ productId: id, image: id + '.png', skinType: 'custom' });
        }
        return entries;
    }

    /* ---- Register on namespace ---- */
    LM.shop.getOwnedSkinsMap         = getOwnedSkinsMap;
    LM.shop.isSkinOwned              = isSkinOwned;
    LM.shop.getOwnedCustomSkinEntries = getOwnedCustomSkinEntries;

    /* Backward-compat window globals */
    if (typeof window.getOwnedSkinsMap === 'undefined') window.getOwnedSkinsMap = getOwnedSkinsMap;
    if (typeof window.isSkinOwned === 'undefined') window.isSkinOwned = isSkinOwned;
    if (typeof window.getOwnedCustomSkinEntries === 'undefined') window.getOwnedCustomSkinEntries = getOwnedCustomSkinEntries;
})();
