// @ts-check
/* deal-utils.js — Deal/bundle helper functions for the shop.
 *
 * Extracts: _sdEscHtml, _sdDealPriceLabel, _getMaxGameplayId,
 * markSkinsAsSeen, getNewestSkins, getSkinDealPacks, getDealSkinEntries,
 * getDealSkinImages, renderDealSkinMiniIcons, getDealSkinImage,
 * populateLibConfig, letterCount, _showDealBuyConfirmationModal.
 *
 * These are all standalone functions used by the shop UI for deal
 * card rendering, skin discovery, and configuration helpers.
 */
(function () {
    'use strict';
    if (window._lmDealUtilsLoaded) return;
    window._lmDealUtilsLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme: () => Partial<LmShopTheme> = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */

    /* ---- _sdEscHtml: the one HTML escaper (utils/html-escape.js loads before this file in every list
     * that has it, developers/tests/helperowners.js); LM.shop.escHtml is that same function ---- */
    if (!LM.utils || !LM.utils.escapeHtml) throw new Error('deal-utils.js: utils/html-escape.js loads first');
    var _sdEscHtml = LM.utils.escapeHtml;

    /* ---- letterCount ---- */
    /** @param {string} string @param {string} letter @param {boolean} [caseSensitive] @returns {number} */
    function letterCount(string: string, letter: string, caseSensitive?: boolean): number {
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
        var x = /** @type {HTMLSelectElement | null} */ ((document.getElementById("ss-select-agarVersionDestinations")) as HTMLSelectElement | null);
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

    /* ---- _showDealBuyConfirmationModal ---- */
    /* The confirmation before a soft deal buy (DNA / coins), an offerable bundle, a boost activation
     * and a paid custom skin delete (shop-payment.js, skin-shop-core.js). onConfirm runs only after
     * Confirm; Cancel or a click on the overlay closes it without running it. The modal is
     * LM.shop.confirmModal (shop-modal-factory.js, loaded before this file in every loader list): the
     * title and the header are escaped here, the price inside lmx.sd.priceIs by _lmsdE. Without the
     * factory nothing runs, so a purchase never goes out unconfirmed. */
    /**
     * @param {string} title  plain text, the deal / product name (may come from the server config)
     * @param {string | null} priceLabel  plain text (e.g. "1,000 DNA"); null: no price line
     * @param {() => void} onConfirm  runs after Confirm
     * @param {string} [headerText]  plain text header instead of the purchase confirmation one
     */
    function _showDealBuyConfirmationModal(title: string, priceLabel: string | null, onConfirm: () => void, headerText?: string) {
        if (typeof LM.shop.confirmModal !== 'function') {
            console.warn('[SHOP] confirmation modal unavailable (shop-modal-factory.js), action not run');
            return;
        }
        LM.shop.confirmModal('deal-buy-confirm-modal', {
            theme: getShopTheme(),
            title: title,
            priceLabel: priceLabel || undefined,
            subtitle: _lmsdE('lmx.sd.sureProceed'),
            headerHtml: headerText ? _sdEscHtml(headerText) : ('🛒 ' + _lmsdE('lmx.sd.purchaseConfirm')),
            onConfirm: onConfirm,
            escapeHtml: _sdEscHtml,
            i18n: _lmsdE
        });
    }

    /* ---- Register on namespace ---- */
    LM.shop.escHtml           = _sdEscHtml;
    LM.shop.letterCount       = letterCount;
    LM.shop.populateLibConfig = populateLibConfig;
    LM.shop._showDealBuyConfirmationModal = _showDealBuyConfirmationModal;

    /* Backward-compat window globals (the pre-split function was a page global) */
    if (typeof window._sdEscHtml === 'undefined') window._sdEscHtml = _sdEscHtml;
    if (typeof window._showDealBuyConfirmationModal === 'undefined') window._showDealBuyConfirmationModal = _showDealBuyConfirmationModal;
    if (typeof window.letterCount === 'undefined') window.letterCount = letterCount;
    if (typeof window.populateLibConfig === 'undefined') window.populateLibConfig = populateLibConfig;
})();
