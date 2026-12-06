// @ts-check
/* shop-theme.js — Theme color helper for the skin shop.
 *
 * Extracts: getShopTheme.
 *
 * Reads the effective LM theme at call time and returns a compact
 * object with all 11 color slots (mc, pc, pc2, tc, tc2, b1-b4, btc).
 * Used by shop modals, deal cards, skin grid, and all shop UI.
 */
(function () {
    'use strict';
    if (window._lmShopThemeLoaded) return;
    window._lmShopThemeLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /** @returns {LmShopTheme} */
    function getShopTheme(): LmShopTheme {
        var ds = (typeof window.lmThemeEffective === 'function' && window.lmThemeEffective()) ||
                 window.defaultSettings || {};
        return {
            mc:  ds.menuMainColor    || '#01d9cc',
            pc:  ds.menuPanelColor   || '#00243e',
            pc2: ds.menuPanelColor2  || '#002f52',
            tc:  ds.menuTextColor    || '#ffffff',
            tc2: ds.menuTextColor2   || '#8096a7',
            b1:  ds.btn1Color        || '#018cf6',
            b1h: ds.btn1Color2       || '#0176ce',
            b2:  ds.btn2Color        || '#00b9e8',
            b3:  ds.btn3Color        || '#8d5fe6',
            b4:  ds.btn4Color        || '#bf00aa',
            b4h: ds.btn4Color2       || '#a80096',
            btc: ds.menuBtnTextColor || '#ffffff'
        };
    }

    /* ---- Register on namespace ---- */
    LM.shop.getShopTheme = getShopTheme;

    /* Backward-compat */
    if (typeof window.getShopTheme === 'undefined') {
        window.getShopTheme = getShopTheme;
    }
})();
