// @ts-check
/* Shop Button Helpers — shared disable/enable toggle for deal grid buttons.
 * Replaces 7+ identical copy-pasted blocks that do:
 *   allBtns[i].disabled = true;
 *   allBtns[i].style.opacity = '0.5';
 *   allBtns[i].style.pointerEvents = 'none';
 * and the reverse.
 *
 * Usage:
 *   LM.shop.setDealButtonsEnabled(false);  // disable all
 *   LM.shop.setDealButtonsEnabled(true);   // re-enable all
 *
 * Load order: after _namespace.js (needs window.LM).
 */
(function () {
    'use strict';
    if (window._lmShopButtonHelpersLoaded) return;
    window._lmShopButtonHelpersLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ ((window.LM = window.LM || {}) as LmShopModules);
    LM.shop = LM.shop || {};

    /**
     * Enable or disable all buttons inside #dealsGrid.
     *
     * @param {boolean} enabled  true to re-enable, false to disable
     * @param {string=} selector Optional custom selector (defaults to '#dealsGrid .btn')
     */
    function setDealButtonsEnabled(enabled: boolean, selector?: string) {
        /* the deal grid's .btn are <button>s (a custom selector names buttons too) */
        var btns = /** @type {NodeListOf<HTMLButtonElement>} */ ((document.querySelectorAll(selector || '#dealsGrid .btn')) as NodeListOf<HTMLButtonElement>);
        for (var i = 0; i < btns.length; i++) {
            btns[i].disabled = !enabled;
            btns[i].style.opacity = enabled ? '1' : '0.5';
            btns[i].style.pointerEvents = enabled ? 'auto' : 'none';
        }
    }

    /**
     * Wraps a purchase callback: disables buttons before, re-enables + updates
     * balance after the callback resolves (success, failure, or timeout).
     *
     * @param {(reenable: () => void) => void} purchaseFn  Called with the re-enable callback to trigger the purchase
     * @param {LmShopButtonOpts} opts  may be left out (the first line makes it {}; typed without
     *   undefined so reenable below sees the object)
     */
    function withDisabledButtons(purchaseFn: (reenable: () => void) => void, opts: LmShopButtonOpts) {
        opts = opts || {};
        setDealButtonsEnabled(false, opts.selector);

        function reenable() {
            setDealButtonsEnabled(true, opts.selector);
            if (typeof window.updateDealsBalance === 'function') {
                window.updateDealsBalance();
            }
            if (typeof opts.onDone === 'function') {
                opts.onDone();
            }
        }

        try {
            purchaseFn(reenable);
        } catch (err) {
            console.error('[Shop] Purchase error:', err);
            reenable();
        }
    }

    /**
     * validateShopIntegrity guard — the same 2-line check used 11+ times.
     *
     * @param {string} actionName  Name for the integrity check
     * @returns {boolean} true if OK to proceed, false if blocked
     */
    function shopIntegrityOk(actionName: string): boolean {
        return !(typeof window.validateShopIntegrity === 'function' &&
                 !window.validateShopIntegrity(actionName));
    }

    /* ---- Public API ---- */
    LM.shop.setDealButtonsEnabled = setDealButtonsEnabled;
    LM.shop.withDisabledButtons   = withDisabledButtons;
    LM.shop.integrityOk           = shopIntegrityOk;

    /* Backward compat globals */
    if (typeof window._lmSetDealBtns === 'undefined') {
        window._lmSetDealBtns = setDealButtonsEnabled;
    }
})();
