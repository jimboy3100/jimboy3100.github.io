// @ts-check
/* Legend Mod — Shop Hub & Category Router.
 *
 * Exposes on LM.store:
 *   showShopModal()
 *   onShopCategoryClick(catId)
 *   openShop(category)
 *
 * Backward-compat globals: window.showShopModal, window.onShopCategoryClick, window.openShop
 */
(function () {
    'use strict';
    if (window._lmShopHubLoaded) return;
    window._lmShopHubLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.store present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { store: window.LM.store || {} });

    var _ue = window._lmUE || String;

    /** @type {LmStoreCategory[]} the tiles of the open shop hub */
    var activeCategories: LmStoreCategory[] = [];

    /** @param {string} catId */
    function onShopCategoryClick(catId: string) {
        for (var i = 0; i < activeCategories.length; i++) {
            if (activeCategories[i].id === catId && typeof activeCategories[i].action === 'function') {
                activeCategories[i].action();
                return;
            }
        }
    }

    /** @param {string} tab */
    function openSpecialDeals(tab: string) {
        /* Skins always goes through the login gate; Coins / DNA / deals open the loaded shop as it
         * is (logged out: its logged-out state, SpecialDeals > startShopLoginSync) and only load it
         * through BeforeSpecialDeals when it is not there yet */
        if (typeof window.BeforeSpecialDeals === 'function' && tab === 'skins') {
            window.BeforeSpecialDeals(tab);
        } else if (typeof window.SpecialDeals === 'function') {
            window.SpecialDeals(tab);
        } else if (typeof window.BeforeSpecialDeals === 'function') {
            window.BeforeSpecialDeals(tab);
        }
    }

    /** @returns {false | void} false: the room has the shop off (an onclick handler, the value is not used) */
    function showShopModal(): false | void {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
        if (!LM.theme || !LM.theme.getModalTheme || !LM.theme.getWalletBalances || !LM.ui || !LM.ui.createModalOverlay) throw new Error('shop-hub.js: theme/modal-chrome.js loads first');
        var t = LM.theme.getModalTheme();
        var bal = LM.theme.getWalletBalances();

        var modal = LM.ui.createModalOverlay('lm-main-shop-modal', 100000);
        /** @param {() => void} fn */
        var closeAndRun = function (fn: () => void) {
            return function () {
                var el = document.getElementById('lm-main-shop-modal');
                if (el) el.remove();
                fn();
            };
        };

        activeCategories = [
            {
                id: 'coins',
                name: _ue('lmx.ui.coins'),
                gradient: 'linear-gradient(180deg, #8bc34a 0%, #689f38 100%)', // i18n-ok: CSS, not text
                icon: '🪙',
                bgGraphic: 'linear-gradient(135deg, rgba(255,215,0,0.2) 0%, rgba(255,160,0,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () { openSpecialDeals('deals'); })
            },
            {
                id: 'dna',
                name: _ue('lmx.ui.dna'),
                gradient: 'linear-gradient(180deg, #9ccc65 0%, #7cb342 100%)', // i18n-ok: CSS, not text
                icon: '🧬',
                bgGraphic: 'linear-gradient(135deg, rgba(0,229,255,0.2) 0%, rgba(0,230,118,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () { openSpecialDeals('deals'); })
            },
            {
                id: 'flasks',
                name: _ue('lmx.ui.premiumPotions'),
                gradient: 'linear-gradient(180deg, #ec407a 0%, #c2185b 100%)', // i18n-ok: CSS, not text
                icon: '🧪',
                bgGraphic: 'linear-gradient(135deg, rgba(233,30,99,0.2) 0%, rgba(156,39,176,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () {
                    if (typeof window.showPremiumPotionsModal === 'function') window.showPremiumPotionsModal();
                    else if (typeof window.showPotionsHelpModal === 'function') window.showPotionsHelpModal('rewards');
                })
            },
            {
                id: 'skins',
                name: _ue('agario.page_main_menu_skins'),
                gradient: 'linear-gradient(180deg, #fdd835 0%, #f57f17 100%)', // i18n-ok: CSS, not text
                icon: '🎭',
                bgGraphic: 'linear-gradient(135deg, rgba(255,193,7,0.2) 0%, rgba(255,87,34,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () { openSpecialDeals('skins'); })
            },
            {
                id: 'mass',
                name: _ue('lmx.ui.massBoost'),
                gradient: 'linear-gradient(180deg, #ff9800 0%, #e65100 100%)', // i18n-ok: CSS, not text
                icon: 'Ⓜ️',
                bgGraphic: 'linear-gradient(135deg, rgba(0,176,255,0.2) 0%, rgba(41,121,255,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () {
                    if (typeof window.showMassBoostModal === 'function') window.showMassBoostModal();
                    else if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown();
                })
            },
            {
                id: 'xp',
                name: _ue('lmx.ui.xpBoost'),
                gradient: 'linear-gradient(180deg, #26c6da 0%, #00838f 100%)', // i18n-ok: CSS, not text
                icon: '⭐',
                bgGraphic: 'linear-gradient(135deg, rgba(255,235,59,0.2) 0%, rgba(255,152,0,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () {
                    if (typeof window.showXPBoostModal === 'function') window.showXPBoostModal();
                    else if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown();
                })
            },
            {
                id: 'rush',
                name: _ue('lmx.ui.rushBoost'),
                gradient: 'linear-gradient(180deg, #ff7043 0%, #d84315 100%)', // i18n-ok: CSS, not text
                icon: '🚀',
                bgGraphic: 'linear-gradient(135deg, rgba(255,87,34,0.2) 0%, rgba(230,74,25,0.4) 100%)', // i18n-ok: CSS, not text
                action: closeAndRun(function () {
                    if (typeof window.showRushBoostModal === 'function') window.showRushBoostModal();
                })
            }
        ];

        var gridHtml = '';
        activeCategories.forEach(function (cat) {
            gridHtml +=
                '<div id="shop-card-' + cat.id + '" onclick="window.onShopCategoryClick(\'' + cat.id + '\');" ' +
                    'style="position:relative;height:135px;border-radius:var(--lm-radius,6px);overflow:hidden;border:2px solid rgba(255,255,255,0.3);' +
                    'background:' + cat.bgGraphic + ';cursor:pointer;transition:all 0.2s;box-shadow:0 4px 12px rgba(0,0,0,0.3);' +
                    'display:flex;flex-direction:column;justify-content:space-between;">' +
                    '<div style="flex:1;display:flex;align-items:center;justify-content:center;font-size:48px;text-shadow:0 4px 10px rgba(0,0,0,0.3);">' +
                        cat.icon +
                    '</div>' +
                    '<div style="background:' + cat.gradient + ';padding:8px 10px;text-align:center;font-weight:900;font-size:15px;color:#fff;' +
                        'text-shadow:0 1px 3px rgba(0,0,0,0.6);text-transform:uppercase;letter-spacing:0.5px;">' +
                        cat.name +
                    '</div>' +
                '</div>';
        });

        modal.innerHTML =
            '<div class="lm-modal-container" style="background:' + t.pc + ';border-radius:var(--lm-radius,6px);width:660px;padding:0;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,0.6);border:1px solid ' + t.pc2 + ';border-top:3px solid ' + t.mc + ';">' + // i18n-ok: CSS, not text
                '<div style="padding:16px 24px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ' + t.pc2 + ';background:var(--lm-w-head,linear-gradient(180deg,' + t.pc2 + ' 0%,' + t.pc + ' 100%));">' +
                    '<div style="font-size:20px;font-weight:900;color:' + t.mc + ';letter-spacing:1px;text-transform:uppercase;">' + _ue('shop') + '</div>' +
                    '<div style="display:flex;align-items:center;gap:12px;">' +
                        '<div style="background:rgba(0,0,0,0.3);border:2px solid #8bc34a;padding:4px 12px;border-radius:20px;font-size:13px;font-weight:800;color:#8bc34a;display:flex;align-items:center;gap:6px;">' +
                            '<span>🧬 ' + bal.dna.toLocaleString() + '</span>' +
                            '<span role="button" title="' + _ue('lmx.ui.getMore') + '" onclick="var m=document.getElementById(\'lm-main-shop-modal\');if(m)m.remove();if(window.openShop)window.openShop(\'dna\');" style="background:#8bc34a;color:#fff;width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:900;cursor:pointer;">+</span>' +
                        '</div>' +
                        '<div style="background:rgba(0,0,0,0.3);border:2px solid #fbc02d;padding:4px 12px;border-radius:20px;font-size:13px;font-weight:800;color:#fbc02d;display:flex;align-items:center;gap:6px;">' +
                            '<span>💰 ' + bal.coins.toLocaleString() + '</span>' +
                            '<span role="button" title="' + _ue('lmx.ui.getMore') + '" onclick="var m=document.getElementById(\'lm-main-shop-modal\');if(m)m.remove();if(window.openShop)window.openShop(\'coins\');" style="background:#fbc02d;color:#fff;width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:900;cursor:pointer;">+</span>' +
                        '</div>' +
                        '<button onclick="document.getElementById(\'lm-main-shop-modal\').remove();" style="background:rgba(255,255,255,0.05);border:none;font-size:22px;color:' + t.tc2 + ';cursor:pointer;font-weight:400;margin-left:8px;width:28px;height:28px;border-radius:var(--lm-radius,6px);display:flex;align-items:center;justify-content:center;">&times;</button>' +
                    '</div>' +
                '</div>' +
                '<div style="padding:20px;display:grid;grid-template-columns:repeat(3,1fr);gap:16px;background:rgba(0,0,0,0.15);">' +
                    gridHtml +
                '</div>' +
            '</div>';

        document.body.appendChild(modal);
    }

    /** @param {unknown} cat a category: potions, flasks, coins, dna, deals, skins, xp, mass, rush (others: the hub)
     *  @returns {false | void} false: the room has the shop off */
    function openShop(cat: unknown): false | void {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return false;
        cat = String(cat || '').trim().toLowerCase();

        if (cat === 'potions' || cat === 'flasks') {
            if (typeof window.showPremiumPotionsModal === 'function') window.showPremiumPotionsModal();
            else if (typeof window.showPotionsHelpModal === 'function') window.showPotionsHelpModal('rewards');
            return;
        }
        if (cat === 'coins' || cat === 'dna' || cat === 'deals') {
            openSpecialDeals('deals');
            return;
        }
        if (cat === 'skins') {
            openSpecialDeals('skins');
            return;
        }
        if (cat === 'xp' || cat === 'mass') {
            if (typeof window.showConfiguredBoostModal === 'function') window.showConfiguredBoostModal(cat);
            return;
        }
        if (cat === 'rush') {
            if (typeof window.showRushBoostModal === 'function') window.showRushBoostModal();
            return;
        }
        showShopModal();
    }

    LM.store.showShopModal       = showShopModal;
    LM.store.onShopCategoryClick = onShopCategoryClick;
    LM.store.openShop            = openShop;

    window.showShopModal       = showShopModal;
    window.onShopCategoryClick = onShopCategoryClick;
    window.openShop            = openShop;
})();
