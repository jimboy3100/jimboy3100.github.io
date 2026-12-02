// @ts-check
/* shop-balance.js — Deals & upload balance display helpers.
 *
 * Extracts: updateDealsBalance, updateUploadBalance, claimFreeCoins.
 *
 * Pure DOM + wallet-reading functions that update the balance displays
 * in the deals tab and upload modal.
 */
(function () {
    'use strict';
    if (window._lmShopBalanceLoaded) return;
    window._lmShopBalanceLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ ((window.LM || (window.LM = {})) as LmShopModules);
    LM.shop = LM.shop || {};

    /* ---- Helpers (may come from other modules) ---- */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var lmShopMsg = (LM.shop && LM.shop.lmShopMsg) || function (c, k) { return k; }; /* owner: shop-i18n.js */

    /* ---- updateDealsBalance ---- */
    function updateDealsBalance() {
        var dna = 0, coins = 0;
        var userObj = (window.legendmod && window.legendmod.user) || (window.application && window.application.user);
        if (userObj) {
            dna = userObj.dna || 0;
            coins = userObj.coins || 0;
        }
        var appObj = (window.legendmod && window.legendmod.userInfo) ? window.legendmod : window.application;
        if (appObj && appObj.userInfo && appObj.userInfo.userWalletItems) {
            var items = appObj.userInfo.userWalletItems || [];
            for (var i = 0; i < items.length; i++) {
                var prod = items[i].productId || '';
                var qty = items[i].quantity || 0;
                if (prod.indexOf('dna') !== -1 && !dna) dna += qty;
                if (prod.indexOf('coins') !== -1 && !coins) coins += qty;
            }
        }
        if (!dna && $('#dna').length) {
            var dText = $('#dna').text().replace(/[^0-9]/g, '');
            if (dText) dna = parseInt(dText, 10);
        }
        if (!coins && $('#coins').length) {
            var cText = $('#coins').text().replace(/[^0-9]/g, '');
            if (cText) coins = parseInt(cText, 10);
        }
        $('#dealsDnaCount').text(dna.toLocaleString());
        $('#dealsCoinsCount').text(coins.toLocaleString());
        // Also update upload tab balance
        $('#dnaCountModal').text(dna.toLocaleString());
        $('#coinsCountModal').text(coins.toLocaleString());
    }

    /* ---- updateUploadBalance ---- */
    function updateUploadBalance() {
        var dna = 0, coins = 0;
        var userObj = (window.legendmod && window.legendmod.user) || (window.application && window.application.user);
        if (userObj) {
            dna = userObj.dna || 0;
            coins = userObj.coins || 0;
        }
        if (!dna && $('#dna').length) {
            var dText = $('#dna').text().replace(/[^0-9]/g, '');
            if (dText) dna = parseInt(dText, 10);
        }
        if (!coins && $('#coins').length) {
            var cText = $('#coins').text().replace(/[^0-9]/g, '');
            if (cText) coins = parseInt(cText, 10);
        }
        $('#dnaCountModal').text(dna.toLocaleString());
        $('#coinsCountModal').text(coins.toLocaleString());
    }

    /* ---- claimFreeCoins ---- */
    function claimFreeCoins() {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return;
        if (!window.loggedIn) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.needLoginShort'));
            return;
        }
        if (!window.application || !window.application.activateTimedEvent) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.protocolPlay'));
            return;
        }
        var btn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('claimFreeCoinsBtn')) as HTMLButtonElement | null);
        if (btn) {
            btn.disabled = true;
            btn.textContent = _lmsdT('lmx.sd.claiming');
            btn.style.opacity = '0.6';
        }
        window.application.activateTimedEvent('hourlyBonus');
        window._freeCoinsTimeout = setTimeout(function() {
            if (btn && btn.disabled) {
                btn.disabled = false;
                btn.textContent = _lmsdT('lmx.sd.claim');
                btn.style.opacity = '1';
            }
            updateDealsBalance();
        }, 10000);
    }

    /* ---- Register on namespace ---- */
    LM.shop.updateDealsBalance  = updateDealsBalance;
    LM.shop.updateUploadBalance = updateUploadBalance;
    LM.shop.claimFreeCoins      = claimFreeCoins;

    /* Backward-compat window globals */
    if (typeof window.updateDealsBalance === 'undefined') window.updateDealsBalance = updateDealsBalance;
    if (typeof window.updateUploadBalance === 'undefined') window.updateUploadBalance = updateUploadBalance;
    if (typeof window.claimFreeCoins === 'undefined') window.claimFreeCoins = claimFreeCoins;
})();
