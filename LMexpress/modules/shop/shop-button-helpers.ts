// @ts-check
/* Shop button presentation: deal-grid availability and skin-card purchase state.
 * The configuration resolver supplies purchase information at call time.
 * Load after _namespace.js; no configuration or purchase transport is owned here. */
(function () {
    'use strict';
    if (window._lmShopButtonHelpersLoaded) return;
    window._lmShopButtonHelpersLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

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

    /* ---- getSkinCardByProductId ---- */
    /** @param {unknown} productId @returns {Element | null} */
    function getSkinCardByProductId(productId: unknown): Element | null {
        var cards = document.querySelectorAll('.skin-card');
        var requestedId = String(productId || '');
        for (var i = 0; i < cards.length; i++) {
            if (cards[i].getAttribute('data-product-id') === requestedId) return cards[i];
        }
        return null;
    }

    /* ---- getSkinBuyButton ---- */
    /** @param {unknown} productId @returns {HTMLButtonElement | null} */
    function getSkinBuyButton(productId: unknown): HTMLButtonElement | null {
        var card = getSkinCardByProductId(productId);
        if (!card) return null;
        return /** @type {HTMLButtonElement | null} */ ((card.querySelector('.skin-btn-buy[data-skin-action="buy"]')) as HTMLButtonElement | null); /* the card's buy <button> */
    }

    /* ---- setSkinBuyButtonPending ---- */
    /** @param {unknown} productId @param {boolean} pending */
    function setSkinBuyButtonPending(productId: unknown, pending: boolean) {
        var _t = typeof _lmsdT === 'function' ? _lmsdT : /** @param {string} k */ function (k: string) { return k; };
        var button = getSkinBuyButton(productId);
        if (!button) return;

        /* The configuration resolver loads later in the ordered shop batch. */
        var lookup = LM.shop.getSkinPurchaseInfo, find = LM.shop.findSkinInConfig;
        if (typeof lookup !== 'function' || typeof find !== 'function') return;
        var info = lookup(productId, find(productId));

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

    /* ---- Public API ---- */
    LM.shop.setDealButtonsEnabled = setDealButtonsEnabled;
    LM.shop.withDisabledButtons   = withDisabledButtons;
    LM.shop.integrityOk           = shopIntegrityOk;
    LM.shop.getSkinCardByProductId = getSkinCardByProductId;
    LM.shop.getSkinBuyButton = getSkinBuyButton;
    LM.shop.setSkinBuyButtonPending = setSkinBuyButtonPending;

    /* Backward compat globals */
    if (typeof window.getSkinCardByProductId === 'undefined') window.getSkinCardByProductId = getSkinCardByProductId;
    if (typeof window.getSkinBuyButton === 'undefined') window.getSkinBuyButton = getSkinBuyButton;
    if (typeof window.setSkinBuyButtonPending === 'undefined') window.setSkinBuyButtonPending = setSkinBuyButtonPending;
    if (typeof window._lmSetDealBtns === 'undefined') {
        window._lmSetDealBtns = setDealButtonsEnabled;
    }
})();
