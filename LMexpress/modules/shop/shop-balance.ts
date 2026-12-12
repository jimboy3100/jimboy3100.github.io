// @ts-check
/* shop-balance.js — Deals & upload balance display helpers.
 *
 * Extracts: updateDealsBalance, updateUploadBalance.
 *
 * Pure DOM + wallet-reading functions that update the balance displays
 * in the deals tab and upload modal.
 */
(function () {
    'use strict';
    if (window._lmShopBalanceLoaded) return;
    window._lmShopBalanceLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /* ---- updateDealsBalance ---- */
    function updateDealsBalance() {
        var dna = 0, coins = 0;
        var userObj = (window.legendmod && window.legendmod.user) || (window.application && window.application.user);
        if (userObj) {
            dna = userObj.dna || 0;
            coins = userObj.coins || 0;
        }
        if (!dna && $('#dna').length) {
            var dText = ($('#dna').text() as string).replace(/[^0-9]/g, '');
            if (dText) dna = parseInt(dText, 10);
        }
        if (!coins && $('#coins').length) {
            var cText = ($('#coins').text() as string).replace(/[^0-9]/g, '');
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
            var dText = ($('#dna').text() as string).replace(/[^0-9]/g, '');
            if (dText) dna = parseInt(dText, 10);
        }
        if (!coins && $('#coins').length) {
            var cText = ($('#coins').text() as string).replace(/[^0-9]/g, '');
            if (cText) coins = parseInt(cText, 10);
        }
        $('#dnaCountModal').text(dna.toLocaleString());
        $('#coinsCountModal').text(coins.toLocaleString());
    }

    /* ---- Register on namespace ---- */
    LM.shop.updateDealsBalance  = updateDealsBalance;
    LM.shop.updateUploadBalance = updateUploadBalance;

    /* Backward-compat window globals */
    if (typeof window.updateDealsBalance === 'undefined') window.updateDealsBalance = updateDealsBalance;
    if (typeof window.updateUploadBalance === 'undefined') window.updateUploadBalance = updateUploadBalance;
})();
