// @ts-check
/* Legend Mod — Compact Profile Boost Selector (#s-boost).
 *
 * Signature-diffed sync of the boost <select> with GameConfiguration + wallet inventory.
 *
 * Exposes on LM.profile:
 *   initBoostDropdown(force)
 *
 * Backward-compat global: window.initBoostDropdown
 */
(function () {
    'use strict';
    if (window._lmBoostDropdownLoaded) return;
    window._lmBoostDropdownLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.profile = LM.profile || {};

    var _ur = window._lmUR || String;

    /** @param {boolean} [force] */
    function initBoostDropdown(force?: boolean) {
        var sel = $('#s-boost');
        if (!sel.length) return;

        /* getAgarBoostCatalog (config-products.js) builds LmBoostInfo entries; its Window type is LmGcField[] (config.d.ts) */
        var catalog: LmBoostInfo[] = typeof window.getAgarBoostCatalog === 'function' ? window.getAgarBoostCatalog() : [];
        if (!catalog.length && !force) return;

        var inventory = typeof window._lmGetBoostInventory === 'function' ? window._lmGetBoostInventory() : {};
        var selectedBefore = sel.val() || '';

        /* every value an option shows or carries (#146 LM-SOFT-BOOST-01: a new purchase id, boost type,
         * multiplier or duration at the same price kept the old options until a forced rebuild), and the
         * language of their labels */
        var signatureParts: unknown[] = [_ur('lmx.ui.selectBoost')];
        for (var si = 0; si < catalog.length; si++) {
            var sInfo = catalog[si];
            if (!sInfo) continue;
            signatureParts.push([
                sInfo.productId, Number(inventory[sInfo.productId]) || 0, String(sInfo.price), String(sInfo.currency || ''),
                !!sInfo.bestDeal, sInfo.purchaseId || '', sInfo.type || '', sInfo.multiplier || 1, sInfo.durationMins || 0
            ]);
        }

        var signature = JSON.stringify(signatureParts);
        if (!force && sel.attr('data-lm-boost-signature') === signature) {
            return;
        }

        sel.attr('data-lm-boost-signature', signature);
        sel.empty();
        sel.append($('<option>', { value: '', text: _ur('lmx.ui.selectBoost') }));

        for (var i = 0; i < catalog.length; i++) {
            var info = catalog[i];
            if (!info || !info.productId) continue;

            var owned = Number(inventory[info.productId]) || 0;
            var icon = info.type === 'mass' ? '\u26A1' : '\u2B50';
            var typeName = info.type === 'mass' ? _ur('lmx.ui.mass') : _ur('lmx.ui.xp');

            var duration = typeof window.formatAgarDurationSeconds === 'function'
                ? window.formatAgarDurationSeconds((Number(info.durationMins) || 0) * 60, true)
                : _ur('lmx.ui.durM', [info.durationMins || 0]);

            var priceText = /** @type {(price: unknown, currency: unknown, fallback: string) => string} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>)['formatPrice']) as (price: unknown, currency: unknown, fallback: string) => string)(info.price, info.currency, '');
            var label = icon + ' ' + _ur('lmx.ui.boostOption', [info.multiplier, typeName, duration]);
            if (priceText) label += ' \u2014 ' + priceText;
            if (owned > 0) label += ' \u2014 ' + _ur('lmx.ui.ownedLower', [owned]);
            if (info.bestDeal) label += ' \u2605 ' + _ur('lmx.ui.best');

            $('<option>')
                .val(info.productId)
                .attr('data-purchase-id', info.purchaseId || '')
                .attr('data-currency', info.currency || '')
                .attr('data-price', (info.price !== undefined && info.price !== null) ? info.price : '')
                .attr('data-owned', owned)
                .attr('data-boost-type', info.type || '')
                .attr('data-multiplier', info.multiplier || 1)
                .attr('data-duration-mins', info.durationMins || 0)
                .text(label)
                .appendTo(sel);
        }

        if (selectedBefore) {
            var exists = sel.children('option').filter(/** @this {HTMLOptionElement} */ function (this: HTMLOptionElement) { return this.value === selectedBefore; }).length > 0;
            if (exists) sel.val(selectedBefore);
        }
    }

    LM.profile.initBoostDropdown = initBoostDropdown;
    window.initBoostDropdown     = initBoostDropdown;
})();
