// @ts-check
/* Legend Mod — Config-Driven Premium Potion Storefront.
 *
 * Catalogue:  getAgarPremiumPotionCatalog()
 * Detail:     getAgarPremiumPotionInfo(id)
 * Purchase:   buyAgarPremiumPotion(id)
 *
 * Exposes on LM.store:
 *   showPotionDetailModal(potionType)
 *   showPremiumPotionsModal()
 */
(function () {
    'use strict';
    if (window._lmPotionsStoreLoaded) return;
    window._lmPotionsStoreLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.store present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { store: window.LM.store || {} });

    var _ur = window._lmUR || String;
    var _ue = window._lmUE || String;
    var _esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    /** @type {Record<string, { accent?: string, bg: string, border: string, gradient: string }>} */
    var TIER_COLORS: Record<string, { accent?: string, bg: string, border: string, gradient: string }> = {
        potion_superior:  { accent: '#4caf50', bg: 'rgba(76,175,80,0.12)',  border: '#4caf50', gradient: 'linear-gradient(180deg,#66bb6a,#388e3c)' },
        potion_epic:      { accent: '#00bcd4', bg: 'rgba(0,188,212,0.12)',  border: '#00bcd4', gradient: 'linear-gradient(180deg,#26c6da,#00838f)' },
        potion_legendary: { accent: '#e91e63', bg: 'rgba(233,30,99,0.12)',  border: '#e91e63', gradient: 'linear-gradient(180deg,#ec407a,#c2185b)' },
        potion_mythical:  { accent: '#ffb300', bg: 'rgba(255,179,0,0.12)',  border: '#ffb300', gradient: 'linear-gradient(180deg,#ffca28,#ff8f00)' }
    };

    /** @param {unknown} productId @returns {string} */
    function formatPotionBaseName(productId: unknown): string {
        return String(productId || '').replace(/^potion_/i, '').replace(/_/g, ' ')
            .replace(/\b\w/g, /** @param {string} ch */ function (ch: string) { return ch.toUpperCase(); });
    }

    /** @param {string} potionType a potion product id @returns {boolean} false: no config for it yet */
    function showPotionDetailModal(potionType: string): boolean {
        if (!LM.theme || !LM.theme.getModalTheme || !LM.theme.formatPrice || !LM.ui || !LM.ui.createModalOverlay) throw new Error('potions-store.js: theme/modal-chrome.js loads first');
        var t = LM.theme.getModalTheme();

        /** @type {LmPremiumPotionInfo | null} */
        var info: LmPremiumPotionInfo | null = typeof window.getAgarPremiumPotionInfo === 'function'
            ? window.getAgarPremiumPotionInfo(potionType) : null;

        if (!info) {
            if (window.toastr) toastr.warning('<b>[' + _ue('lmx.ui.tagPotion') + ']:</b> ' + _ue('lmx.ui.potionConfigNotYet'));
            return false;
        }

        var productId = String(info.productId || '');
        var name = _ue('lmx.ui.namedPotion', [formatPotionBaseName(productId)]);
        var potionColor = (TIER_COLORS[productId] && TIER_COLORS[productId].accent) || '#00bcd4';

        var coinText = info.coinText ? _esc(info.coinText) : '\u2014';
        var skinPiecesText = info.skinPieces > 0 ? ('x' + _esc(info.skinPieces)) : '\u2014';
        var specialPiecesText = info.minSpecialPieces > 0
            ? _ue('lmx.ui.specialPieces', [info.minSpecialPieces]) : '';
        var priceText = LM.theme.formatPrice(info.price, info.currency, '\u2014');

        var modal = LM.ui.createModalOverlay('lm-potion-detail-modal', 1000010);

        var specialHtml = specialPiecesText
            ? '<div style="background:' + t.pc2 + ';border-radius:var(--lm-radius,6px);padding:10px 16px;margin-bottom:12px;border:1px solid rgba(255,255,255,.1);text-align:center;">' +
                '<div style="font-size:11px;font-weight:700;color:' + t.tc2 + ';text-transform:uppercase;margin-bottom:4px;">' + _ue('lmx.ui.atLeast') + '</div>' +
                '<div style="font-size:16px;font-weight:900;color:#f57f17;display:flex;align-items:center;justify-content:center;gap:8px;">' +
                    '<span style="display:inline-block;width:14px;height:14px;border-radius:50%;border:3px solid #ffb300;background:rgba(255,179,0,0.15);"></span>' +
                    '<span>' + specialPiecesText + '</span></div></div>' : '';

        modal.innerHTML =
            '<div class="lm-modal-container" style="background:' + t.pc + ';border-radius:var(--lm-radius,6px);width:440px;padding:24px;position:relative;box-shadow:0 12px 48px rgba(0,0,0,.5);text-align:center;border:1px solid ' + t.pc2 + ';border-top:3px solid ' + t.mc + ';">' + // i18n-ok: CSS, not text
                '<button type="button" onclick="document.getElementById(\'lm-potion-detail-modal\').remove();" style="position:absolute;right:16px;top:16px;background:rgba(255,255,255,.05);border:none;font-size:22px;color:' + t.tc2 + ';cursor:pointer;font-weight:400;width:28px;height:28px;border-radius:var(--lm-radius,6px);display:flex;align-items:center;justify-content:center;">&times;</button>' +
                '<div style="font-size:22px;font-weight:900;color:' + t.mc + ';margin-bottom:16px;">' + name + '</div>' +
                '<div style="background:' + t.pc2 + ';border-radius:var(--lm-radius,6px);padding:20px;margin-bottom:18px;">' +
                    '<div style="width:90px;height:90px;border-radius:50%;margin:0 auto 14px;display:flex;align-items:center;justify-content:center;font-size:42px;background:radial-gradient(circle,' + potionColor + '22,' + potionColor + '44);border:3px solid ' + potionColor + ';box-shadow:0 4px 12px rgba(0,0,0,.12);">\uD83E\uDDEA</div>' + // i18n-ok: emoji icon and CSS; the texts come from the packs
                    '<div style="display:flex;justify-content:center;gap:20px;margin-bottom:12px;">' +
                        '<div style="text-align:center;"><div style="font-size:11px;font-weight:700;color:' + t.tc2 + ';text-transform:uppercase;">' + _ue('lmx.ui.coins') + '</div><div style="font-size:16px;font-weight:900;color:' + t.tc + ';">' + coinText + '</div></div>' +
                        '<div style="text-align:center;"><div style="font-size:11px;font-weight:700;color:' + t.tc2 + ';text-transform:uppercase;">' + _ue('lmx.ui.skinPieces') + '</div><div style="font-size:16px;font-weight:900;color:' + t.tc + ';">' + skinPiecesText + '</div></div>' +
                    '</div>' + specialHtml +
                '</div>' +
                '<div style="font-size:13px;font-weight:700;color:' + t.tc2 + ';margin-bottom:8px;">' + _ue('lmx.ui.priceIs', [priceText]) + '</div>' +
            '</div>';

        document.body.appendChild(modal);
        return true;
    }

    /** @returns {false | void} false: the room has the shop off */
    function showPremiumPotionsModal(): false | void {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
        if (!LM.theme || !LM.theme.getModalTheme || !LM.theme.formatPrice || !LM.ui || !LM.ui.createModalOverlay || !LM.ui.createStoreHeader) throw new Error('potions-store.js: theme/modal-chrome.js loads first');
        var formatPrice = LM.theme.formatPrice;
        var t = LM.theme.getModalTheme();

        var modal = LM.ui.createModalOverlay('lm-premium-potions-modal', 1000000);
        var catalog = typeof window.getAgarPremiumPotionCatalog === 'function'
            ? window.getAgarPremiumPotionCatalog() : [];

        var shell = document.createElement('div');
        shell.className = 'lm-modal-container';
        shell.style.cssText =
            'background:' + t.bg + ';border-radius:var(--lm-radius,6px);width:720px;max-width:94vw;' +
            'padding:0;overflow:hidden;box-shadow:0 8px 32px rgba(0,0,0,.5);' +
            'border:1px solid ' + t.border + ';border-top:3px solid ' + t.mc + ';';

        shell.appendChild(LM.ui.createStoreHeader({
            theme: t,
            title: _ur('lmx.ui.premiumPotions'),
            onBack: function () {
                modal.remove();
                if (typeof window.showShopModal === 'function') window.showShopModal();
            },
            onClose: function () { modal.remove(); }
        }));

        var infoBar = document.createElement('div');
        infoBar.style.cssText =
            'margin:16px 20px 0;background:' + t.panelBg + ';border-radius:var(--lm-radius,6px);' +
            'padding:12px;text-align:center;font-size:13px;font-weight:700;color:' + t.tc2 + ';';
        infoBar.textContent = _ur('lmx.ui.potionsOpenNow');
        shell.appendChild(infoBar);

        var cardsHtml = '';
        if (catalog.length === 0) {
            cardsHtml = '<div style="padding:35px;text-align:center;color:' + t.tc2 + ';font-size:14px;width:100%;">' + _ue('lmx.ui.noPotionCatalogue') + '</div>';
        } else {
            catalog.forEach(/** @param {LmPremiumPotionInfo} info */ function (info: LmPremiumPotionInfo) {
                var pid = info.productId;
                var colors = TIER_COLORS[pid] || { bg: 'rgba(150,150,150,0.1)', border: '#999', gradient: 'linear-gradient(180deg,#bbb,#888)' };
                var priceText = formatPrice(info.price, info.currency, _ue('lmx.ui.unavailable'));
                var baseName = formatPotionBaseName(pid);

                var canAfford = info.purchaseId && info.price != null && typeof window._lmGetCurrencyBalance === 'function'
                    ? (window._lmGetCurrencyBalance(info.currency) >= Number(info.price))
                    : true;
                var buyDisabled = (!info.purchaseId || !canAfford) ? ' disabled' : '';

                cardsHtml +=
                    '<div style="position:relative;flex:1;min-width:140px;max-width:180px;border-radius:var(--lm-radius,6px);padding:16px 12px;border:2px solid ' + colors.border + ';background:' + colors.bg + ';display:flex;flex-direction:column;align-items:center;text-align:center;">' +
                        '<button class="lm-premium-potion-info" data-product-id="' + _esc(pid) + '" style="position:absolute;right:8px;top:8px;width:22px;height:22px;border-radius:50%;background:#00d3ff;color:#fff;border:none;font-weight:900;cursor:pointer;font-size:12px;" title="' + _ue('lmx.ui.potionInfo') + '">?</button>' +
                        '<div style="width:80px;height:80px;border-radius:50%;margin:8px 0 10px;display:flex;align-items:center;justify-content:center;font-size:38px;background:radial-gradient(circle,' + colors.border + '22,' + colors.border + '44);border:3px solid ' + colors.border + ';box-shadow:0 4px 12px rgba(0,0,0,.12);">\uD83E\uDDEA</div>' + // i18n-ok: emoji icon and CSS; the texts come from the packs
                        '<div style="font-size:15px;font-weight:900;color:' + t.tc + ';margin-bottom:4px;">' + _esc(baseName) + '</div>' +
                        '<button class="btn lm-buy-premium-potion" data-product-id="' + _esc(pid) + '" style="background:' + colors.gradient + ';color:#fff;font-weight:900;font-size:14px;padding:10px 0;border-radius:var(--lm-radius,6px);border:none;' + (buyDisabled ? 'opacity:.45;cursor:not-allowed;filter:grayscale(40%);' : 'cursor:pointer;') + 'width:100%;margin-top:auto;box-shadow:0 3px 8px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;gap:6px;"' + buyDisabled + '>' + priceText + '</button>' +
                    '</div>';
            });
        }

        var cardsWrap = document.createElement('div');
        cardsWrap.style.cssText = 'padding:20px;display:flex;gap:14px;background:' + t.bg + ';flex-wrap:wrap;justify-content:center;';
        cardsWrap.innerHTML = cardsHtml;
        shell.appendChild(cardsWrap);

        modal.addEventListener('click', function (e) {
            /* a click lands on an element */
            var infoBtn = /** @type {Element} */ ((e.target) as Element).closest('.lm-premium-potion-info');
            if (infoBtn) {
                showPotionDetailModal(infoBtn.getAttribute('data-product-id') || '');
                return;
            }

            var btn = /** @type {HTMLButtonElement | null} */ ((/** @type {Element} */ ((e.target) as Element).closest('.lm-buy-premium-potion')) as HTMLButtonElement | null); /* the buy <button>s */
            if (!btn || btn.disabled) return;

            var productId = String(btn.getAttribute('data-product-id') || '').trim();
            if (!productId || typeof window.buyAgarPremiumPotion !== 'function') return;

            /** @type {LmPremiumPotionInfo | null} */
            var potionInfo: LmPremiumPotionInfo | null = typeof window.getAgarPremiumPotionInfo === 'function'
                ? window.getAgarPremiumPotionInfo(productId) : null;

            if (!potionInfo || !potionInfo.purchaseId) {
                if (window.toastr) toastr.warning('<b>[' + _ue('lmx.ui.tagPotion') + ']:</b> ' + _ue('lmx.ui.purchaseConfigUnavailable'));
                return false;
            }

            var purchaseId = String(potionInfo.purchaseId).trim();
            if (typeof window._lmHasPendingSoftPurchase === 'function' &&
                window._lmHasPendingSoftPurchase(purchaseId)) {
                if (window.toastr) toastr.info('<b>[' + _ue('lmx.ui.tagPotion') + ']:</b> ' + _ue('lmx.ui.purchasePending'));
                return false;
            }

            var originalHtml = btn.innerHTML;
            btn.disabled = true;
            btn.style.opacity = '.55';
            btn.style.cursor = 'not-allowed';
            btn.textContent = _ur('lmx.ui.buying');

            /* btn: tested above, a var the closure does not see narrowed */
            var restorePotionBtn = function () {
                /** @type {HTMLButtonElement} */ ((btn) as HTMLButtonElement).disabled = false;
                /** @type {HTMLButtonElement} */ ((btn) as HTMLButtonElement).style.opacity = '1';
                /** @type {HTMLButtonElement} */ ((btn) as HTMLButtonElement).style.cursor = 'pointer';
                /** @type {HTMLButtonElement} */ ((btn) as HTMLButtonElement).innerHTML = originalHtml;
            };

            /* the settle poller of modal-chrome.js; without it the button comes back at once */
            if (!window.buyAgarPremiumPotion(productId) || !LM.ui || !LM.ui.restoreWhenPurchaseSettled) {
                restorePotionBtn();
            } else {
                LM.ui.restoreWhenPurchaseSettled(purchaseId, restorePotionBtn);
            }
            return false;
        });

        modal.appendChild(shell);
        document.body.appendChild(modal);
    }

    document.addEventListener('lm-premium-potion-purchase-finished', function () {
        if (document.getElementById('lm-premium-potions-modal')) {
            showPremiumPotionsModal();
        }
    });

    LM.store.showPotionDetailModal   = showPotionDetailModal;
    LM.store.showPremiumPotionsModal = showPremiumPotionsModal;

    window.showPotionDetailModal   = showPotionDetailModal;
    window.showPremiumPotionsModal = showPremiumPotionsModal;
})();
