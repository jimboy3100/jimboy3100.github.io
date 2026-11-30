// @ts-check
/* deal-utils.js — Deal/bundle helper functions for the shop.
 *
 * Extracts: _sdEscHtml, _sdDealPriceLabel, _getMaxGameplayId,
 * markSkinsAsSeen, getNewestSkins, getSkinDealPacks, getDealSkinEntries,
 * getDealSkinImages, renderDealSkinMiniIcons, getDealSkinImage,
 * populateLibConfig, letterCount.
 *
 * These are all standalone functions used by the shop UI for deal
 * card rendering, skin discovery, and configuration helpers.
 */
(function () {
    'use strict';
    if (window._lmDealUtilsLoaded) return;
    window._lmDealUtilsLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /* ---- _sdEscHtml ---- */
    /** @param {unknown} value @returns {string} */
    function _sdEscHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /* ---- letterCount ---- */
    /** @param {string} string @param {string} letter @param {boolean} [caseSensitive] @returns {number} */
    function letterCount(string, letter, caseSensitive) {
        if (!string || !letter) return 0;
        var s = caseSensitive ? string : String(string).toLowerCase();
        var l = caseSensitive ? letter : String(letter).toLowerCase();
        var count = 0;
        var pos = s.indexOf(l);
        while (pos !== -1) { count++; pos = s.indexOf(l, pos + l.length); }
        return count;
    }

    /* ---- populateLibConfig ---- */
    function populateLibConfig() {
        /* the library version <select> of the shop's settings */
        var x = /** @type {HTMLSelectElement | null} */ (document.getElementById("ss-select-agarVersionDestinations"));
        if (!window.agarversionDestinations || !x) return;
        x.innerHTML = '';
        var keys = Object.keys(window.agarversionDestinations);
        for (var i = keys.length - 1; i >= 0; i--) {
            var value = window.agarversionDestinations[keys[i]];
            if (!value) continue;
            var opt = document.createElement("option");
            opt.text = value;
            opt.value = value;
            if (value === window.agarversion) opt.selected = true;
            x.add(opt);
        }
    }

    /* ---- Register on namespace ---- */
    LM.shop.escHtml           = _sdEscHtml;
    LM.shop.letterCount       = letterCount;
    LM.shop.populateLibConfig = populateLibConfig;

    /* Backward-compat window globals */
    if (typeof window._sdEscHtml === 'undefined') window._sdEscHtml = _sdEscHtml;
    if (typeof window.letterCount === 'undefined') window.letterCount = letterCount;
    if (typeof window.populateLibConfig === 'undefined') window.populateLibConfig = populateLibConfig;
})();
