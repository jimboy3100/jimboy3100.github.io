// @ts-check
/* shop-promo.js — Promo/offer scanning, detection and refresh.
 *
 * Extracts: _promoConfigHasSkin, _lmScanDomForPromos, _lmPromoHasSkin,
 *           _lmStartPromoRefresh, _lmCheckForOffersManual.
 *
 * These standalone top-level functions detect, track, and refresh agar.io
 * promotions.  They interact with window._lmOfficialPromotion and update
 * DOM buttons when promos are found.
 */
(function () {
    'use strict';
    if (window._lmShopPromoLoaded) return;
    window._lmShopPromoLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /* ---- Helpers (may come from other modules) ---- */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var lmShopMsg = (LM.shop && LM.shop.lmShopMsg) || function (_c, k) { return k; }; /* owner: shop-i18n.js */

    /* ---- _promoConfigHasSkin ---- */
    /** @param {unknown} config a promotion's offer config (agar.io JSON, searched for the skin id) @param {string} productId @returns {boolean} */
    function _promoConfigHasSkin(config: unknown, productId: string): boolean {
        if (!config || typeof config !== 'object') return false;
        var skinKey = String(productId || '').replace('skin_', '');
        if (!skinKey) return false;

        /** @param {unknown} obj a part of the offer config (any JSON value) @returns {boolean} */
        function walk(obj: unknown): boolean {
            if (obj == null) return false;
            if (typeof obj === 'string') {
                return obj === productId || obj === skinKey || obj === 'skin_' + skinKey;
            }
            if (Array.isArray(obj)) {
                for (var i = 0; i < obj.length; i++) { if (walk(obj[i])) return true; }
                return false;
            }
            if (typeof obj === 'object') {
                for (var k in obj) {
                    if (!obj.hasOwnProperty(k)) continue;
                    if (walk((obj as Record<string, unknown>)[k])) return true;
                }
            }
            return false;
        }
        return walk(config);
    }

    /* ---- _lmScanDomForPromos ---- */
    function _lmScanDomForPromos() {
        var current = window._lmOfficialPromotion;

        /* A DOM-detected promo whose element is gone or hidden has ended. */
        if (current && current.system === 'dom-scan' &&
            (!current._domEl || !document.contains(current._domEl) || current._domEl.offsetParent === null)) {
            window._lmOfficialPromotion = current = null;
        }

        /* A promo from agar.io's promo event carries its offer config; a DOM guess must not replace it. */
        if (current && current.config) return false;

        var selectors = [
            '.offer-popup', '.promo-badge', '.offer-banner',
            '.promo-badge-container', '#mainui-offers'
        ];
        var el = null;
        for (var i = 0; i < selectors.length; i++) {
            /** @type {ArrayLike<HTMLElement>} the selectors find HTML elements */
            var found: ArrayLike<HTMLElement> = [];
            try { found = /** @type {NodeListOf<HTMLElement>} */ ((document.querySelectorAll(selectors[i])) as NodeListOf<HTMLElement>); } catch (e) { continue; }
            for (var fi = 0; fi < found.length; fi++) {
                var cand = found[fi];
                if (cand.offsetParent === null) continue;
                if (cand.closest && cand.closest('#specialShopModal, .lm-modal-overlay')) continue;
                el = cand;
                break;
            }
            if (el) break;
        }
        if (!el) return false;

        /* Already captured this element */
        if (current && current._domEl === el) return false;

        /* Try to extract a callback from the element */
        var callback = null;
        /* HTML elements of the page (a role=button element too); null below: inside the shop */
        var btn = /** @type {HTMLElement | null} */ ((el.querySelector('button') || el.querySelector('[role="button"]') || el) as HTMLElement | null);
        if (btn && btn.closest && btn.closest('#specialShopModal')) btn = null;
        if (btn) {
            callback = function () {
                try { /** @type {HTMLElement} */ ((btn) as HTMLElement).click(); } catch (e) { console.warn('[PROMO] DOM click failed:', e); } /* made only when btn is set, never reset */
            };
        }

        /* Try Vue extraction */
        if (!callback) {
            try {
                var offerEl = el.querySelector && el.querySelector('[class*="offer"]');
                var vue = el.__vue__ || (offerEl ? offerEl.__vue__ : undefined);
                if (vue && typeof vue.promoCallback === 'function') {
                    var vm: LmAgarVueVm = vue;
                    callback = function () { if (vm.promoCallback) vm.promoCallback(); };
                } else if (vue && typeof vue.onPromoClick === 'function') {
                    var vm: LmAgarVueVm = vue;
                    callback = function () { if (vm.onPromoClick) vm.onPromoClick(); };
                }
            } catch (e) { /* ignore */ }
        }

        /* Try Core.services.promo */
        if (!callback) {
            try {
                /* agar.io's Core, else whatever window.core is (Legend Mod's own has no services) */
                var lmCoreView: object | null | undefined = window.core;
                var core: LmAgarCore | null | undefined = window.Core || lmCoreView;
                if (core && core.services && core.services.promo && typeof core.services.promo.openOffer === 'function') {
                    var promoCore: LmAgarCore = core;
                    callback = function () { var p = promoCore.services && promoCore.services.promo; if (p && p.openOffer) p.openOffer(); };
                }
            } catch (e) { /* ignore */ }
        }

        if (callback) {
            window._lmOfficialPromotion = {
                offerId: el.getAttribute('data-offer-id') || 'dom-detected',
                config: null,
                delegate: null,
                system: 'dom-scan',
                callback: callback,
                receivedAt: Date.now(),
                _domEl: el
            };
            console.log('[PROMO] Detected offer via DOM scan:', window._lmOfficialPromotion);
            return true;
        }
        return false;
    }

    /* ---- _lmPromoHasSkin ---- */
    /** @param {LmOfficialPromotion | null | undefined} promo @param {string} productId @returns {boolean} */
    function _lmPromoHasSkin(promo: LmOfficialPromotion | null | undefined, productId: string): boolean {
        return !!(promo && typeof promo.callback === 'function' && promo.config &&
            _promoConfigHasSkin(promo.config, productId));
    }

    /* ---- _lmStartPromoRefresh ---- */
    /** @type {number | null} */
    var _lmPromoRefreshTimer: number | null = null;
    function _lmStartPromoRefresh() {
        if (_lmPromoRefreshTimer) return; /* already running */
        _lmPromoRefreshTimer = setInterval(function () {
            /* 1. Try DOM scan for new promos */
            var found = _lmScanDomForPromos();

            /* 2. If a promo is now active, update all visible "Promo Only" buttons */
            var promo = window._lmOfficialPromotion;
            if (!promo || !promo.callback) return;

            /* the skin cards' buy buttons */
            var promoButtons = /** @type {NodeListOf<HTMLButtonElement>} */ ((document.querySelectorAll(
                '[data-purchase-state="unavailable"], [data-purchase-state="pack"]'
            )) as NodeListOf<HTMLButtonElement>);
            for (var i = 0; i < promoButtons.length; i++) {
                var btn = promoButtons[i];
                if (!btn || (btn.getAttribute('data-promo-only') !== '1' && /** @type {string} */ ((btn.textContent) as string).indexOf(_lmsdT('lmx.sd.promoOnly')) === -1)) continue;
                var pid = btn.getAttribute('data-product-id');
                if (!pid) continue;
                /* Check if this skin is in the promo */
                if (!_lmPromoHasSkin(promo, pid)) continue;
                /* Update to Active Offer */
                btn.removeAttribute('data-promo-only');
                btn.textContent = '\uD83C\uDF81 ' + _lmsdT('lmx.sd.activeOffer');
                btn.disabled = false;
                btn.style.opacity = '1';
                btn.style.cursor = 'pointer';
                btn.style.pointerEvents = 'auto';
                btn.style.background = '#ff9800';
                btn.title = _lmsdT('lmx.sd.activeOfferTip');
                btn.setAttribute('data-purchase-state', 'promo-active');
                (function (cb, button) {
                    button.addEventListener('click', function (evt) {
                        evt.preventDefault();
                        evt.stopPropagation();
                        try { cb(); } catch (e) { console.warn('[SHOP] Promo callback error:', e); }
                    });
                })(promo.callback, btn);
            }
            if (found) {
                console.log('[PROMO] Refresh cycle detected new promotion — updated buttons');
            }
        }, 60000); /* every 60 seconds */
    }

    function _lmStopPromoRefresh() {
        if (_lmPromoRefreshTimer) {
            clearInterval(_lmPromoRefreshTimer);
            _lmPromoRefreshTimer = null;
        }
    }

    /* ---- _lmCheckForOffersManual ---- */
    function _lmCheckForOffersManual() {
        var hadPromo = !!window._lmOfficialPromotion;
        _lmScanDomForPromos();
        var hasPromo = !!window._lmOfficialPromotion;

        if (hasPromo && !hadPromo) {
            if (typeof toastr !== 'undefined') toastr.success(lmShopMsg('shop', 'lmx.sd.promoDetected'));
            if (typeof window._skinShopRefresh === 'function') window._skinShopRefresh();
        } else if (hasPromo) {
            if (typeof toastr !== 'undefined') toastr.info(lmShopMsg('shop', 'lmx.sd.promoStill'));
        } else {
            if (typeof toastr !== 'undefined') toastr.info(lmShopMsg('shop', 'lmx.sd.promoNone'));
        }
    }

    /* ---- Register on namespace ---- */
    LM.shop._promoConfigHasSkin     = _promoConfigHasSkin;
    LM.shop._lmScanDomForPromos     = _lmScanDomForPromos;
    LM.shop._lmPromoHasSkin         = _lmPromoHasSkin;
    LM.shop._lmStartPromoRefresh    = _lmStartPromoRefresh;
    LM.shop._lmStopPromoRefresh     = _lmStopPromoRefresh;
    LM.shop._lmCheckForOffersManual = _lmCheckForOffersManual;

    /* Backward-compat window globals */
    if (typeof window._promoConfigHasSkin === 'undefined') window._promoConfigHasSkin = _promoConfigHasSkin;
    if (typeof window._lmScanDomForPromos === 'undefined') window._lmScanDomForPromos = _lmScanDomForPromos;
    if (typeof window._lmPromoHasSkin === 'undefined') window._lmPromoHasSkin = _lmPromoHasSkin;
    if (typeof window._lmStartPromoRefresh === 'undefined') window._lmStartPromoRefresh = _lmStartPromoRefresh;
    if (typeof window._lmStopPromoRefresh === 'undefined') window._lmStopPromoRefresh = _lmStopPromoRefresh;
    if (typeof window._lmCheckForOffersManual === 'undefined') window._lmCheckForOffersManual = _lmCheckForOffersManual;
})();
