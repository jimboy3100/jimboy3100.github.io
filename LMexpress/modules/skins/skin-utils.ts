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
 *   LM.skins.resolveSkinAssetUrl(skin)      — resolve CDN URL incl. Spine fallback
 *   LM.skins.parseCellColor(cellColor)      — 0xRRGGBB → "rgb(r,g,b)"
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
     * Resolve the CDN image URL for a skin object.
     * Handles the "uses_spine" case via SpineSkinMap.
     * @param {{ productId: string, image?: string }} skin — { productId, image, ... }
     * @param {string} [cdnBase] - base CDN URL (default: current config CDN)
     * @returns {string} full image URL or empty string
     */
    function resolveSkinAssetUrl(skin: { productId: string, image?: string }, cdnBase?: string): string {
        if (!skin) return '';
        var image = skin.image || '';

        /* Spine skins use a static preview PNG from SpineSkinMap */
        if (image === 'uses_spine' && window.SpineSkinMap) {
            var spineImage = window.SpineSkinMap[skin.productId];
            if (spineImage) {
                image = spineImage + '.png';
            }
        }

        /* Already a full URL */
        if (/^https?:\/\//i.test(image)) return image;

        /* Build from CDN base */
        if (!cdnBase) {
            /* Try to get the base from the game configuration */
            var gc = window.GameConfiguration || window.LMGameConfiguration;
            if (gc && gc.gameConfig) {
                var assetCdn = gc.gameConfig['Asset CDN'];
                if (assetCdn) cdnBase = assetCdn;
            }
            if (!cdnBase) {
                cdnBase = 'https://configs-web.agario.miniclippt.com/live/' + (window.agarversion || '0') + '/';
            }
        }

        return cdnBase + image;
    }

    /**
     * Convert a cellColor value (0xRRGGBB integer or hex string) to CSS rgb().
     * @param {number|string} cellColor
     * @returns {string} "rgb(r,g,b)" or empty string if invalid
     */
    function parseCellColor(cellColor: number|string): string {
        if (cellColor == null || cellColor === '') return '';
        var n = typeof cellColor === 'string' ? parseInt(cellColor, 16) : cellColor;
        if (!isFinite(n) || n < 0) return '';
        var r = (n >> 16) & 0xFF;
        var g = (n >> 8) & 0xFF;
        var b = n & 0xFF;
        return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    LM.skins.formatName         = formatName;
    LM.skins.resolveSkinAssetUrl = resolveSkinAssetUrl;
    LM.skins.parseCellColor     = parseCellColor;
})();
