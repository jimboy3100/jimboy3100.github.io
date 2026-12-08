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

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /** @returns {LmOwnedSkinsMap} */
    function getOwnedSkinsMap(): LmOwnedSkinsMap {
        if (window.legendmod && window.legendmod.user && window.legendmod.user.skins) {
            return window.legendmod.user.skins;
        }
        if (window.application && window.application.user && window.application.user.skins) {
            return window.application.user.skins;
        }
        return {};
    }

    /** @param {LmOwnedSkinItem | null | undefined} item @returns {item is LmOwnedSkinItem} */
    function isOwnedSkinItemActive(item: LmOwnedSkinItem | null | undefined): item is LmOwnedSkinItem {
        return !!item && !(typeof item.amount === 'number' && item.amount <= 0);
    }

    /** @param {LmShopSkinEntry | null | undefined} s */
    function skinLookupParts(s: LmShopSkinEntry | null | undefined) {
        if (!s || !s.productId) return null;
        var rawId = s.productId;
        return {
            rawId: rawId,
            modId: rawId.replace('skin_', '%'),
            cleanId: rawId.replace('skin_', ''),
            imageSuffix: s.image && s.image !== 'uses_spine' ? '/' + s.image : ''
        };
    }

    /** @param {LmShopSkinEntry | null | undefined} s @param {LmOwnedSkinsMap | null} [ownedSkinsObj] @returns {boolean} */
    function isSkinOwned(s: LmShopSkinEntry | null | undefined, ownedSkinsObj?: LmOwnedSkinsMap | null): boolean {
        var q = skinLookupParts(s);
        if (!q) return false;
        if (!ownedSkinsObj) ownedSkinsObj = getOwnedSkinsMap();

        if ((ownedSkinsObj.hasOwnProperty(q.rawId) && isOwnedSkinItemActive(ownedSkinsObj[q.rawId])) ||
            (ownedSkinsObj.hasOwnProperty(q.modId) && isOwnedSkinItemActive(ownedSkinsObj[q.modId])) ||
            (ownedSkinsObj.hasOwnProperty(q.cleanId) && isOwnedSkinItemActive(ownedSkinsObj[q.cleanId]))) {
            return true;
        }

        for (var k in ownedSkinsObj) {
            if (ownedSkinsObj.hasOwnProperty(k)) {
                var item = ownedSkinsObj[k];
                if (isOwnedSkinItemActive(item)) {
                    if (item.productId === q.rawId || item.productId === q.modId || item.productId === q.cleanId) return true;
                    if (q.imageSuffix && typeof k === 'string' && k.length > q.imageSuffix.length &&
                        k.slice(-q.imageSuffix.length) === q.imageSuffix) return true;
                }
            }
        }
        return false;
    }

    /** Build a point-in-time O(1) ownership lookup for one synchronous grid pass.
     *  Matches isSkinOwned() semantics identically across raw keys, productIds, and '/image' suffixes.
     *  @param {LmOwnedSkinsMap | null} [ownedSkinsObj]
     *  @returns {(s: LmShopSkinEntry | null | undefined) => boolean} */
    function createOwnedSkinLookup(ownedSkinsObj?: LmOwnedSkinsMap | null): (s: LmShopSkinEntry | null | undefined) => boolean {
        var map = ownedSkinsObj || getOwnedSkinsMap();
        var keys = new Set(), pids = new Set(), suffixes = new Set();
        for (var k in map) {
            if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
            var item = map[k];
            if (!isOwnedSkinItemActive(item)) continue;
            keys.add(k);
            if (item.productId !== undefined) pids.add(item.productId);
            if (typeof k === 'string') {
                var pos = k.indexOf('/', 1);
                while (pos !== -1) {
                    suffixes.add(k.slice(pos));
                    pos = k.indexOf('/', pos + 1);
                }
            }
        }
        return function (s) {
            var q = skinLookupParts(s);
            if (!q) return false;
            if (keys.has(q.rawId) || keys.has(q.modId) || keys.has(q.cleanId) ||
                pids.has(q.rawId) || pids.has(q.modId) || pids.has(q.cleanId)) {
                return true;
            }
            return !!(q.imageSuffix && suffixes.has(q.imageSuffix));
        };
    }

    /** @param {LmOwnedSkinsMap | null | undefined} ownedSkinsObj @returns {LmShopSkinEntry[]} */
    function getOwnedCustomSkinEntries(ownedSkinsObj: LmOwnedSkinsMap | null | undefined): LmShopSkinEntry[] {
        /** @type {LmShopSkinEntry[]} */
        var entries: LmShopSkinEntry[] = [];
        var seen: Record<string, boolean> = Object.create(null);
        if (!ownedSkinsObj) return entries;
        for (var k in ownedSkinsObj) {
            if (!ownedSkinsObj.hasOwnProperty(k)) continue;
            var item = ownedSkinsObj[k];
            if (!isOwnedSkinItemActive(item)) continue;
            var id = String(item.productId || k);
            if (id.indexOf('skin_custom_') !== 0 || seen[id]) continue;
            seen[id] = true;
            entries.push({ productId: id, image: id + '.png', skinType: 'custom' });
        }
        return entries;
    }

    /* ---- Register on namespace ---- */
    LM.shop.getOwnedSkinsMap          = getOwnedSkinsMap;
    LM.shop.isSkinOwned               = isSkinOwned;
    LM.shop.createOwnedSkinLookup     = createOwnedSkinLookup;
    LM.shop.getOwnedCustomSkinEntries = getOwnedCustomSkinEntries;

    /* Backward-compat window globals */
    if (typeof window.getOwnedSkinsMap === 'undefined') window.getOwnedSkinsMap = getOwnedSkinsMap;
    if (typeof window.isSkinOwned === 'undefined') window.isSkinOwned = isSkinOwned;
    if (typeof window.getOwnedCustomSkinEntries === 'undefined') window.getOwnedCustomSkinEntries = getOwnedCustomSkinEntries;
})();
