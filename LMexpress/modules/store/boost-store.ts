// @ts-check
/* Legend Mod — Config-Driven Boost & Rush Boost Storefronts.
 *
 * Actions: buyConfiguredBoost(productId), useConfiguredBoost(productId), buyAgarRushBoost(productId)
 *
 * Exposes on LM.store:
 *   getBoostInventory, getBoostOwnedCount, getRushBoostOwnedCount,
 *   showConfiguredBoostModal, showXPBoostModal, showMassBoostModal,
 *   showRushBoostModal, refreshOpenBoostShop, refreshOpenRushShop
 */
(function () {
    'use strict';
    if (window._lmBoostStoreLoaded) return;
    window._lmBoostStoreLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.store present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { store: window.LM.store || {} });

    var _ur = window._lmUR || String;
    var _ue = window._lmUE || String;

    /* #146 LM-C16: the XP / mass and Rush catalogues: two columns as before where a card has room
     * (wider than 220px), one below that (a 320px phone in portrait: the Use button and the icon ran
     * past their card into the next one) */
    var CATALOG_GRID = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(max(min(100%,220px),calc(50% - 7px)),1fr));gap:14px;';

    /** @returns {Record<string, unknown>} application.user.boosts: product id -> count */
    function getBoostInventory(): Record<string, unknown> {
        if (window.application && window.application.user && window.application.user.boosts) {
            return window.application.user.boosts;
        }
        if (window.LM && window.LM.user && window.LM.user.boosts) {
            return window.LM.user.boosts;
        }
        return {};
    }

    /** @param {string} productId @returns {number} */
    function getBoostOwnedCount(productId: string): number {
        return Math.max(0, Number(getBoostInventory()[productId]) || 0);
    }

    /** @param {string} productId @returns {number} */
    function getRushBoostOwnedCount(productId: string): number {
        var inventory =
            (window.application && window.application.user && window.application.user.rushBoosts) ||
            (window.LM && window.LM.user && window.LM.user.rushBoosts) ||
            {};
        return Math.max(0, Number(inventory[productId]) || 0);
    }

    /** Shared click handler for soft-purchased boost/rush buttons.
     * @param {HTMLButtonElement} btn @param {string} purchaseId @param {string} idleLabel
     * @param {() => boolean} onBuy true: the purchase was sent */
    function bindSoftPurchaseClick(btn: HTMLButtonElement, purchaseId: string, idleLabel: string, onBuy: () => boolean) {
        btn.onclick = function () {
            if (!purchaseId || typeof onBuy !== 'function') return false;

            if (typeof window._lmHasPendingSoftPurchase === 'function' &&
                window._lmHasPendingSoftPurchase(purchaseId)) {
                if (window.toastr) toastr.info(_ue('lmx.ui.purchasePending'));
                return false;
            }

            btn.disabled = true;
            btn.textContent = _ur('lmx.ui.buying');

            var restore = function () {
                btn.disabled = false;
                btn.textContent = idleLabel;
            };

            /* the settle poller of modal-chrome.js; without it the button comes back at once */
            if (!onBuy() || !LM.ui || !LM.ui.restoreWhenPurchaseSettled) {
                restore();
            } else {
                LM.ui.restoreWhenPurchaseSettled(purchaseId, restore);
            }
            return false;
        };
    }

    /** @param {unknown} boostType 'xp' or 'mass' @returns {boolean} false: the shop is off or the type unknown */
    function showConfiguredBoostModal(boostType: unknown): boolean {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
        boostType = String(boostType || '').toLowerCase();

        if (boostType !== 'xp' && boostType !== 'mass') {
            console.warn('[LM BOOST SHOP] Invalid boost type:', boostType);
            return false;
        }

        if (!LM.theme || !LM.theme.getModalTheme || !LM.theme.formatPrice || !LM.ui || !LM.ui.createModalOverlay || !LM.ui.createStoreHeader) throw new Error('boost-store.js: theme/modal-chrome.js loads first');
        var formatPrice = LM.theme.formatPrice;
        var t = LM.theme.getModalTheme();
        var modalId = boostType === 'xp' ? 'lm-xp-boost-modal' : 'lm-mass-boost-modal';
        var modal = LM.ui.createModalOverlay(modalId, 1000000);
        modal.dataset['boostType'] = boostType;

        var catalog = typeof window.getAgarBoostCatalog === 'function'
            ? window.getAgarBoostCatalog().filter(/** @param {LmBoostInfo | null} item */ function (item: LmBoostInfo | null) { return item && item.type === boostType; })
            : [];

        catalog.sort(/** @param {LmBoostInfo} a @param {LmBoostInfo} b */ function (a: LmBoostInfo, b: LmBoostInfo) {
            var pa = (a.categoryPosition != null) ? a.categoryPosition : 99;
            var pb = (b.categoryPosition != null) ? b.categoryPosition : 99;
            if (pa !== pb) return pa - pb;
            if (a.multiplier !== b.multiplier) return a.multiplier - b.multiplier;
            return (a.durationMins || 0) - (b.durationMins || 0);
        });

        var shell = document.createElement('div');
        shell.className = 'lm-modal-container';
        shell.style.cssText =
            'background:' + t.bg + ';border-radius:16px;width:720px;max-width:94vw;' +
            'padding:0;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.6);';

        shell.appendChild(LM.ui.createStoreHeader({
            theme: t,
            title: boostType === 'xp' ? _ur('lmx.ui.xpBoost') : _ur('lmx.ui.startingMassBoost'),
            onBack: function () {
                modal.remove();
                if (typeof window.showShopModal === 'function') window.showShopModal();
            },
            onClose: function () { modal.remove(); }
        }));

        var body = document.createElement('div');
        body.style.cssText = 'padding:22px;background:' + t.panelBg + ';max-height:68vh;overflow-y:auto;';

        if (catalog.length === 0) {
            var empty = document.createElement('div');
            empty.style.cssText = 'padding:35px;text-align:center;color:' + t.tc2 + ';font-size:14px;';
            empty.textContent = _ur('lmx.ui.noBoostCatalogue');
            body.appendChild(empty);
        } else {
            var grid = document.createElement('div');
            grid.style.cssText = CATALOG_GRID;

            catalog.forEach(/** @param {LmBoostInfo} info */ function (info: LmBoostInfo) {
                var owned = getBoostOwnedCount(info.productId);
                var duration = typeof window.formatAgarDurationSeconds === 'function'
                    ? window.formatAgarDurationSeconds((Number(info.durationMins) || 0) * 60, true)
                    : _ur('lmx.ui.durM', [info.durationMins]);
                var priceText = formatPrice(info.price, info.currency, _ur('lmx.ui.unavailable'));

                var card = document.createElement('div');
                card.style.cssText =
                    'position:relative;background:' + t.cardBg + ';border-radius:var(--lm-radius,6px);' +
                    'padding:17px;border:1px solid ' + t.border + ';display:flex;flex-direction:column;min-height:215px;';

                card.dataset['productId'] = info.productId || '';
                if (info.categoryTitle) card.dataset['categoryTitle'] = info.categoryTitle;
                if (info.categoryDescription) card.dataset['categoryDescription'] = info.categoryDescription;
                if (info.categoryImage) card.dataset['categoryImage'] = info.categoryImage;
                if (info.categoryPosition != null) (card.dataset as Record<string, unknown>)['categoryPosition'] = /** @type {unknown} */ ((info.categoryPosition) as unknown); /* dataset turns the number into text (any: it types the value as a string) */

                if (info.bestDeal) {
                    var bestTag = document.createElement('div');
                    bestTag.textContent = '\u2605 ' + _ur('lmx.ui.best');
                    bestTag.style.cssText =
                        'position:absolute;top:10px;left:10px;background:#ff9800;color:#fff;' +
                        'padding:3px 7px;border-radius:var(--lm-radius,6px);font-size:9px;font-weight:900;';
                    card.appendChild(bestTag);
                }

                var visual = document.createElement('div');
                visual.style.cssText =
                    'margin:18px auto 8px;width:88px;height:88px;border-radius:50%;display:flex;align-items:center;' +
                    'justify-content:center;font-size:42px;font-weight:900;background:' +
                    (info.type === 'xp' ? 'radial-gradient(circle,#fff176,#ffb300)' : 'radial-gradient(circle,#29b6f6,#0288d1)') +
                    ';color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18);';
                visual.textContent = info.type === 'xp' ? '\u2B50' : 'M';
                card.appendChild(visual);

                var title = document.createElement('div');
                title.style.cssText = 'text-align:center;font-size:17px;font-weight:900;color:' + t.tc1 + ';';
                title.textContent = _ur(info.type === 'xp' ? 'lmx.ui.boostXp' : 'lmx.ui.boostMass', [info.multiplier]);
                card.appendChild(title);

                var durEl = document.createElement('div');
                durEl.style.cssText = 'text-align:center;font-size:12px;font-weight:700;color:' + t.tc2 + ';margin-top:3px;';
                durEl.textContent = duration;
                card.appendChild(durEl);

                var ownedEl = document.createElement('div');
                ownedEl.className = 'lm-boost-owned-label';
                ownedEl.dataset['productId'] = info.productId;
                ownedEl.style.cssText = 'text-align:center;font-size:11px;font-weight:800;color:' + t.tc2 + ';margin:8px 0;';
                ownedEl.textContent = _ur('lmx.ui.ownedCount', [owned]);
                card.appendChild(ownedEl);

                var actions = document.createElement('div');
                actions.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:auto;';

                var buyLabel = _ur('lmx.ui.buyPrice', [priceText]);
                var buyBtn = document.createElement('button');
                buyBtn.type = 'button';
                buyBtn.style.cssText =
                    'border:0;border-radius:var(--lm-radius,6px);padding:8px 6px;font-size:12px;' +
                    'font-weight:900;cursor:pointer;background:linear-gradient(180deg,#8bc34a,#689f38);color:#fff;';
                buyBtn.textContent = buyLabel;

                if (!info.purchaseId) {
                    buyBtn.disabled = true;
                    buyBtn.style.opacity = '.4';
                }

                bindSoftPurchaseClick(buyBtn, info.purchaseId, buyLabel, function () {
                    return typeof window.buyConfiguredBoost === 'function' && window.buyConfiguredBoost(info.productId);
                });

                var useBtn = document.createElement('button');
                useBtn.type = 'button';
                useBtn.style.cssText =
                    'border:0;border-radius:var(--lm-radius,6px);padding:8px 6px;font-size:12px;' +
                    'font-weight:900;cursor:pointer;background:linear-gradient(180deg,#29b6f6,#0288d1);color:#fff;';
                useBtn.textContent = _ur('lmx.ui.use');

                if (owned <= 0) {
                    useBtn.disabled = true;
                    useBtn.style.opacity = '.4';
                    useBtn.style.cursor = 'not-allowed';
                }

                useBtn.onclick = function () {
                    if (getBoostOwnedCount(info.productId) <= 0) {
                        if (window.toastr) {
                            toastr.warning('<b>[' + _ue('lmx.ui.tagBoost') + ']:</b> ' + _ue('lmx.ui.boostNotOwned'));
                        }
                        return false;
                    }
                    if (typeof window.useConfiguredBoost === 'function') {
                        window.useConfiguredBoost(info.productId);
                    }
                    return false;
                };

                actions.appendChild(buyBtn);
                actions.appendChild(useBtn);
                card.appendChild(actions);
                grid.appendChild(card);
            });

            body.appendChild(grid);
        }

        shell.appendChild(body);
        modal.appendChild(shell);
        document.body.appendChild(modal);
        return true;
    }

    function showXPBoostModal()   { return showConfiguredBoostModal('xp'); }
    function showMassBoostModal() { return showConfiguredBoostModal('mass'); }

    /** @returns {boolean} */
    function showRushBoostModal(): boolean {
        if (!LM.theme || !LM.theme.getModalTheme || !LM.theme.formatPrice || !LM.ui || !LM.ui.createModalOverlay || !LM.ui.createStoreHeader) throw new Error('boost-store.js: theme/modal-chrome.js loads first');
        var formatPrice = LM.theme.formatPrice;
        var t = LM.theme.getModalTheme();
        var modal = LM.ui.createModalOverlay('lm-rush-boost-modal', 1000000);

        var catalog = typeof window.getAgarRushBoostCatalog === 'function'
            ? window.getAgarRushBoostCatalog() : [];
        catalog = catalog.filter(/** @param {LmRushBoostInfo | null} info */ function (info: LmRushBoostInfo | null) {
            if (!info) return false;
            var vis = String(info.visibility || '').toLowerCase();
            return (!vis || vis === 'default' || vis === 'visible');
        });

        var shell = document.createElement('div');
        shell.className = 'lm-modal-container';
        shell.style.cssText =
            'background:' + t.bg + ';border-radius:16px;width:650px;max-width:94vw;' +
            'padding:0;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.6);';

        shell.appendChild(LM.ui.createStoreHeader({
            theme: t,
            title: _ur('lmx.ui.rushBoost'),
            backColor: '#ff5722',
            showDna: false,
            onBack: function () {
                modal.remove();
                if (typeof window.showShopModal === 'function') window.showShopModal();
            },
            onClose: function () { modal.remove(); }
        }));

        var body = document.createElement('div');
        body.style.cssText = 'padding:22px;background:' + t.panelBg + ';max-height:68vh;overflow-y:auto;';

        if (catalog.length === 0) {
            var emptyEl = document.createElement('div');
            emptyEl.style.cssText = 'padding:35px;text-align:center;color:' + t.tc2 + ';font-size:14px;';
            emptyEl.textContent = _ur('lmx.ui.noRushCatalogue');
            body.appendChild(emptyEl);
        } else {
            var gridEl = document.createElement('div');
            gridEl.style.cssText = CATALOG_GRID;

            catalog.forEach(/** @param {LmRushBoostInfo} info */ function (info: LmRushBoostInfo) {
                var owned = getRushBoostOwnedCount(info.productId);
                var priceText = formatPrice(info.price, info.currency, _ur('lmx.ui.unavailable'));

                var card = document.createElement('div');
                card.style.cssText =
                    'position:relative;background:' + t.cardBg + ';border-radius:var(--lm-radius,6px);' +
                    'padding:17px;border:1px solid ' + t.border + ';display:flex;flex-direction:column;min-height:190px;';

                var vis = document.createElement('div');
                vis.style.cssText =
                    'margin:14px auto 8px;width:88px;height:88px;border-radius:50%;display:flex;align-items:center;' +
                    'justify-content:center;font-size:36px;font-weight:900;background:radial-gradient(circle,#ff8a65,#e64a19);' +
                    'color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18);';
                vis.textContent = '\uD83D\uDE80';
                card.appendChild(vis);

                var titleEl = document.createElement('div');
                titleEl.style.cssText = 'text-align:center;font-size:17px;font-weight:900;color:' + t.tc1 + ';';
                titleEl.textContent = _ur('lmx.ui.rushStartingMass', [info.addition]);
                card.appendChild(titleEl);

                var ownedLabel = document.createElement('div');
                ownedLabel.className = 'lm-rush-owned-label';
                ownedLabel.dataset['productId'] = info.productId;
                ownedLabel.style.cssText = 'text-align:center;font-size:11px;font-weight:800;color:' + t.tc2 + ';margin:8px 0;';
                ownedLabel.textContent = _ur('lmx.ui.ownedCount', [owned]);
                card.appendChild(ownedLabel);

                var posLabel = document.createElement('div');
                posLabel.style.cssText = 'text-align:center;font-size:10px;color:' + t.tc2 + ';margin-bottom:6px;';
                posLabel.textContent = info.position ? _ur('lmx.ui.positionIs', [info.position]) : '';
                card.appendChild(posLabel);

                var buyLabel = _ur('lmx.ui.buyPrice', [priceText]);
                var buyRush = document.createElement('button');
                buyRush.type = 'button';
                buyRush.style.cssText =
                    'border:0;border-radius:var(--lm-radius,6px);padding:10px 6px;font-size:13px;' +
                    'font-weight:900;cursor:pointer;width:100%;margin-top:auto;' +
                    'background:linear-gradient(180deg,#ff7043,#d84315);color:#fff;';
                buyRush.textContent = buyLabel;

                if (!info.purchaseId) {
                    buyRush.disabled = true;
                    buyRush.style.opacity = '.4';
                }

                bindSoftPurchaseClick(buyRush, info.purchaseId, buyLabel, function () {
                    return typeof window.buyAgarRushBoost === 'function' && window.buyAgarRushBoost(info.productId);
                });

                card.appendChild(buyRush);
                gridEl.appendChild(card);
            });

            body.appendChild(gridEl);
        }

        shell.appendChild(body);
        modal.appendChild(shell);
        document.body.appendChild(modal);
        return true;
    }

    function refreshOpenBoostShop() {
        if (document.getElementById('lm-xp-boost-modal')) {
            showConfiguredBoostModal('xp');
            return;
        }
        if (document.getElementById('lm-mass-boost-modal')) {
            showConfiguredBoostModal('mass');
        }
    }

    function refreshOpenRushShop() {
        if (document.getElementById('lm-rush-boost-modal')) {
            showRushBoostModal();
        }
    }

    document.addEventListener('lm-boost-inventory-updated', refreshOpenBoostShop);
    document.addEventListener('lm-configured-boost-purchased', refreshOpenBoostShop);
    document.addEventListener('lm-rush-inventory-updated', refreshOpenRushShop);
    document.addEventListener('lm-rush-boost-purchased', refreshOpenRushShop);

    LM.store.getBoostInventory        = getBoostInventory;
    LM.store.getBoostOwnedCount       = getBoostOwnedCount;
    LM.store.getRushBoostOwnedCount   = getRushBoostOwnedCount;
    LM.store.showConfiguredBoostModal = showConfiguredBoostModal;
    LM.store.showXPBoostModal         = showXPBoostModal;
    LM.store.showMassBoostModal       = showMassBoostModal;
    LM.store.showRushBoostModal       = showRushBoostModal;
    LM.store.refreshOpenBoostShop     = refreshOpenBoostShop;
    LM.store.refreshOpenRushShop      = refreshOpenRushShop;

    window._lmGetBoostInventory      = getBoostInventory;
    window._lmGetBoostOwnedCount     = getBoostOwnedCount;
    window._lmGetRushBoostOwnedCount = getRushBoostOwnedCount;
    window.showConfiguredBoostModal  = showConfiguredBoostModal;
    window.showXPBoostModal          = showXPBoostModal;
    window.showMassBoostModal        = showMassBoostModal;
    window.showRushBoostModal        = showRushBoostModal;
    window._lmRefreshOpenBoostShop   = refreshOpenBoostShop;
    window._lmRefreshOpenRushShop    = refreshOpenRushShop;
})();
