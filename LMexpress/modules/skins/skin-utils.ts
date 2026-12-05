// @ts-check
/* Legend Mod — skin display name and asset URL utilities.
 *
 * Consolidates helpers duplicated 6+ times across:
 *   skinsAndDeals.js — populateSkins, getDealSkinEntries, equipSkin,
 *                      updateEquippedSkinUI, renderSkinPage, buySkin
 *   skinrotator.html — inline helpers
 *
 * Exposes:
 *   LM.skins.formatName(productId)         — "skin_fire_dragon" → "Fire Dragon"
 *   LM.skins.resolveSkinAssetUrl(skin)      — LM.shop.resolveSkinAssetUrl(skin.productId, skin.image)
 *   LM.skins.parseCellColor(cellColor)      — 0xRRGGBB → "rgb(r,g,b)" through LM.utils.hexToRgb
 */
(function () {
    'use strict';
    if (window._lmSkinUtilsLoaded) return;
    window._lmSkinUtilsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.skins = LM.skins || {};

    /**
     * Format a skin productId into a human-readable display name.
     * "skin_fire_dragon" → "Fire Dragon"
     * "custom_123"       → "Custom 123"
     * @param {string} productId
     * @returns {string}
     */
    function formatName(productId: string): string {
        return String(productId || '')
            .replace(/^skin_/, '')
            .replace(/_/g, ' ')
            .replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); })
            .trim() || productId;
    }

    /**
     * The CDN image URL of a skin object: an adapter onto the one resolver,
     * LM.shop.resolveSkinAssetUrl(productId, image) (shop/skin-config-resolver.js, which owns the
     * custom-skin CDN, the full-URL pass-through, the config CDN base and 'uses_spine' -> '').
     * Looked up at call time: skin-config-resolver.js loads after this file.
     * @param {{ productId: string, image?: string }} skin — { productId, image, ... }
     * @returns {string} full image URL, '' without a skin or before the shop resolver is loaded
     */
    function assetUrlOfSkin(skin: { productId: string, image?: string }): string {
        var shop = (LM as LmShopModules).shop;
        if (!skin || !shop || typeof shop.resolveSkinAssetUrl !== 'function') return '';
        return shop.resolveSkinAssetUrl(skin.productId, skin.image);
    }

    /**
     * Convert a cellColor value (0xRRGGBB integer or hex string) to CSS rgb(): the conversion
     * is LM.utils.hexToRgb (utils/css-color.js, loaded first); this keeps the '' for no value,
     * a non-number or a negative number.
     * @param {number|string} cellColor
     * @returns {string} "rgb(r,g,b)" or empty string if invalid
     */
    function parseCellColor(cellColor: number|string): string {
        if (cellColor == null || cellColor === '') return '';
        var n = typeof cellColor === 'string' ? parseInt(cellColor, 16) : cellColor;
        if (!isFinite(n) || n < 0) return '';
        var utils = LM.utils;
        return utils && typeof utils.hexToRgb === 'function' ? utils.hexToRgb(n) : '';
    }

    LM.skins.formatName         = formatName;
    LM.skins.resolveSkinAssetUrl = assetUrlOfSkin;
    LM.skins.parseCellColor     = parseCellColor;
})();
