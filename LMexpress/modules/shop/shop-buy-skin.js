/**
 * shop-buy-skin.js
 *
 * Extracted from skinsAndDeals.js — skin purchase flow with confirmation modal.
 *
 * Functions:
 *   buySkin(productId)                        – Complex skin purchase flow with confirmation modal
 *   _executeSkinPurchase(productId, purchaseInfo) – Actual purchase execution after confirmation
 */
(function () {
    'use strict';
    if (window._lmShopBuySkinLoaded) return;
    window._lmShopBuySkinLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.shop = LM.shop || {};

    /* ───── helper bridges ───── */

    function _lmsdT() {
        if (LM.shop && typeof LM.shop._lmsdT === 'function') return LM.shop._lmsdT.apply(null, arguments);
        if (typeof window._lmsdT === 'function') return window._lmsdT.apply(null, arguments);
        return arguments[0] || '';
    }

    function _lmsdE() {
        if (LM.shop && typeof LM.shop._lmsdE === 'function') return LM.shop._lmsdE.apply(null, arguments);
        if (typeof window._lmsdE === 'function') return window._lmsdE.apply(null, arguments);
        return arguments[0] || '';
    }

    function lmShopMsg(prefix, key) {
        if (LM.shop && typeof LM.shop.lmShopMsg === 'function') return LM.shop.lmShopMsg(prefix, key);
        if (typeof window.lmShopMsg === 'function') return window.lmShopMsg(prefix, key);
        return key || '';
    }

    function getShopTheme() {
        if (LM.shop && typeof LM.shop.getShopTheme === 'function') return LM.shop.getShopTheme();
        if (typeof window.getShopTheme === 'function') return window.getShopTheme();
        return {};
    }

    function getSkinPurchaseInfo(productId, skinData) {
        if (LM.shop && typeof LM.shop.getSkinPurchaseInfo === 'function') return LM.shop.getSkinPurchaseInfo(productId, skinData);
        if (typeof window.getSkinPurchaseInfo === 'function') return window.getSkinPurchaseInfo(productId, skinData);
        return {};
    }

    function findSkinInConfig(productId) {
        if (LM.shop && typeof LM.shop.findSkinInConfig === 'function') return LM.shop.findSkinInConfig(productId);
        if (typeof window.findSkinInConfig === 'function') return window.findSkinInConfig(productId);
        return null;
    }

    function resolveSkinAssetUrl(productId, imageFile) {
        if (LM.shop && typeof LM.shop.resolveSkinAssetUrl === 'function') return LM.shop.resolveSkinAssetUrl(productId, imageFile);
        if (typeof window.resolveSkinAssetUrl === 'function') return window.resolveSkinAssetUrl(productId, imageFile);
        return '';
    }

    function getSkinPrice(productId) {
        if (LM.shop && typeof LM.shop.getSkinPrice === 'function') return LM.shop.getSkinPrice(productId);
        if (typeof window.getSkinPrice === 'function') return window.getSkinPrice(productId);
        return null;
    }

    function setSkinBuyButtonPending(productId, pending) {
        if (LM.shop && typeof LM.shop.setSkinBuyButtonPending === 'function') return LM.shop.setSkinBuyButtonPending(productId, pending);
        if (typeof window.setSkinBuyButtonPending === 'function') return window.setSkinBuyButtonPending(productId, pending);
    }

    function equipSkin(productId) {
        if (LM.shop && typeof LM.shop.equipSkin === 'function') return LM.shop.equipSkin(productId);
        if (typeof window.equipSkin === 'function') return window.equipSkin(productId);
    }

    function _sdEscHtml(str) {
        if (LM.shop && typeof LM.shop._sdEscHtml === 'function') return LM.shop._sdEscHtml(str);
        if (typeof window._sdEscHtml === 'function') return window._sdEscHtml(str);
        return String(str || '');
    }

    function _sdAccountReadyFor(feature) {
        if (LM.shop && typeof LM.shop._sdAccountReadyFor === 'function') return LM.shop._sdAccountReadyFor(feature);
        if (typeof window._sdAccountReadyFor === 'function') return window._sdAccountReadyFor(feature);
        return false;
    }

    function _lmPurchaseAllowedForShownConfig() {
        if (LM.shop && typeof LM.shop._lmPurchaseAllowedForShownConfig === 'function') return LM.shop._lmPurchaseAllowedForShownConfig();
        if (typeof window._lmPurchaseAllowedForShownConfig === 'function') return window._lmPurchaseAllowedForShownConfig();
        return true;
    }

    function renderDealSkinMiniIcons() {
        if (LM.shop && typeof LM.shop.renderDealSkinMiniIcons === 'function') return LM.shop.renderDealSkinMiniIcons.apply(null, arguments);
        if (typeof window.renderDealSkinMiniIcons === 'function') return window.renderDealSkinMiniIcons.apply(null, arguments);
    }

    function getSkinDealPacks() {
        if (LM.shop && typeof LM.shop.getSkinDealPacks === 'function') return LM.shop.getSkinDealPacks.apply(null, arguments);
        if (typeof window.getSkinDealPacks === 'function') return window.getSkinDealPacks.apply(null, arguments);
        return [];
    }

    /* ───── buySkin ───── */

    function buySkin(productId) {
        productId =
            String(productId || '')
                .trim();

        if (!productId) {
            toastr.error(
                lmShopMsg('shop', 'lmx.sd.badSkinId')
            );

            return false;
        }

        if (!window.loggedIn) {
            toastr.error(
                lmShopMsg('shop', 'lmx.sd.needLoginSkins')
            );

            return false;
        }

        if (!window.agarioEncodedUID) {
            toastr.error(
                lmShopMsg('shop', 'lmx.sd.noPaymentUid')
            );

            return false;
        }

        if (
            !(
                window.core &&
                typeof window.core
                    .proxyMobileData ===
                    'function'
            )
        ) {
            toastr.error(
                lmShopMsg('shop', 'lmx.sd.noConnJoin')
            );

            return false;
        }

        var skinData =
            findSkinInConfig(
                productId
            );

        var purchaseInfo =
            getSkinPurchaseInfo(
                productId,
                skinData
            );

        if (
            !purchaseInfo
                .purchasable ||
            !purchaseInfo
                .purchaseId
        ) {
            console.warn(
                '[SHOP] Skin is not directly purchasable:',
                {
                    productId:
                        productId,

                    purchaseInfo:
                        purchaseInfo
                }
            );

            toastr.warning(
                '<b>' + _lmsdE('lmx.sd.tagShop') + ':</b> ' +
                _sdEscHtml(
                    purchaseInfo.reason ||
                    _lmsdT('lmx.sd.notDirect')
                )
            );

            return false;
        }

        if (
            typeof window
                ._lmHasPendingSoftPurchase ===
                'function' &&
            window
                ._lmHasPendingSoftPurchase(
                    purchaseInfo
                        .purchaseId
                )
        ) {
            toastr.warning(
                lmShopMsg('shop', 'lmx.sd.alreadyPending')
            );

            return false;
        }

        var displayName =
            productId
                .replace(
                    /^skin_/,
                    ''
                )
                .replace(
                    /_/g,
                    ' '
                )
                .replace(
                    /\b\w/g,
                    function (
                        character
                    ) {
                        return character
                            .toUpperCase();
                    }
                );

        var imageFile =
            skinData &&
            skinData.image
                ? skinData.image
                : '';

        if (
            imageFile ===
                'uses_spine' &&
            window.SpineSkinMap &&
            window.SpineSkinMap[
                productId
            ]
        ) {
            imageFile =
                window.SpineSkinMap[
                    productId
                ] +
                '.png';
        }

        var skinImageUrl =
            resolveSkinAssetUrl(
                productId,
                imageFile
            );

        if (!skinImageUrl) {
            skinImageUrl =
                'https://www.legendmod.ml/LMexpress/assets/icons/icondeal2.png';
        }

        var cellColor =
            String(
                skinData &&
                skinData.cellColor
                    ? skinData.cellColor
                    : '0x88888800'
            )
                .replace(
                    /^0x/i,
                    ''
                )
                .replace(
                    /[^0-9a-f]/gi,
                    ''
                );

        while (
            cellColor.length < 6
        ) {
            cellColor =
                '0' + cellColor;
        }

        var red =
            parseInt(
                cellColor.substring(
                    0,
                    2
                ),
                16
            );

        var green =
            parseInt(
                cellColor.substring(
                    2,
                    4
                ),
                16
            );

        var blue =
            parseInt(
                cellColor.substring(
                    4,
                    6
                ),
                16
            );

        if (!Number.isFinite(red)) {
            red = 136;
        }

        if (!Number.isFinite(green)) {
            green = 136;
        }

        if (!Number.isFinite(blue)) {
            blue = 136;
        }

        var ringColor =
            'rgb(' +
            red +
            ',' +
            green +
            ',' +
            blue +
            ')';

        var currentBalance = null;

        if (
            window.application &&
            window.application.user
        ) {
            if (
                purchaseInfo.currency ===
                'dna'
            ) {
                currentBalance =
                    Number(
                        window.application
                            .user.dna
                    ) || 0;
            } else if (
                purchaseInfo.currency ===
                'coin'
            ) {
                currentBalance =
                    Number(
                        window.application
                            .user.coins
                    ) || 0;
            }
        }

        var insufficientBalance =
            (
                purchaseInfo.amount !==
                    null &&
                purchaseInfo.amount > 0 &&
                currentBalance !== null &&
                currentBalance <
                    purchaseInfo.amount
            );

        var oldModal =
            document.getElementById(
                'skin-confirm-modal'
            );

        if (oldModal) {
            oldModal.remove();
        }

        var theme =
            getShopTheme();

        var modal =
            document.createElement(
                'div'
            );

        modal.id =
            'skin-confirm-modal';

        modal.style.cssText =
            'position:fixed;' +
            'inset:0;' +
            'z-index:999990;' +
            'display:flex;' +
            'align-items:center;' +
            'justify-content:center;' +
            'background:rgba(0,0,0,0.7);' +
            'backdrop-filter:blur(4px);' +
            'pointer-events:auto;';

        /*
         * The HTML below is static.
         * Product/config values are assigned later using textContent or attributes.
         */
        modal.innerHTML =
            '<div id="skin-confirm-panel" ' +
                'style="border-radius:var(--lm-radius,6px);width:340px;' +
                'box-shadow:0 20px 60px rgba(0,0,0,0.6);' +
                'overflow:hidden;font-family:\'Roboto Condensed\',sans-serif;">' +

                '<div id="skin-confirm-header" ' +
                    'style="padding:14px 20px;text-align:center;' +
                    'border-bottom:1px solid rgba(255,255,255,0.1);">' +

                    '<div id="skin-confirm-title" ' +
                        'style="font-size:16px;font-weight:900;' +
                        'text-transform:uppercase;letter-spacing:1px;">' +
                        _lmsdE('lmx.sd.confirmPurchase') +
                    '</div>' +
                '</div>' +

                '<div style="padding:20px;text-align:center;">' +
                    '<div id="skin-confirm-ring" ' +
                        'style="width:90px;height:90px;border-radius:50%;' +
                        'margin:0 auto 12px;display:flex;align-items:center;' +
                        'justify-content:center;border:3px solid rgba(255,255,255,0.15);">' +

                        '<img id="skin-confirm-image" ' +
                            'style="width:72px;height:72px;border-radius:50%;object-fit:cover;">' +
                    '</div>' +

                    '<div id="skin-confirm-name" ' +
                        'style="font-size:15px;font-weight:800;margin-bottom:14px;">' +
                    '</div>' +

                    '<div id="skin-confirm-cost-box" ' +
                        'style="padding:10px 16px;border-radius:var(--lm-radius,6px);' +
                        'background:rgba(255,255,255,0.05);' +
                        'border:1px solid rgba(255,255,255,0.08);' +
                        'margin-bottom:8px;">' +

                        '<div id="skin-confirm-cost" ' +
                            'style="font-size:22px;font-weight:900;">' +
                        '</div>' +

                        '<div id="skin-confirm-balance" ' +
                            'style="font-size:11px;margin-top:2px;">' +
                        '</div>' +
                    '</div>' +

                    '<div id="skin-confirm-warning" ' +
                        'style="display:none;color:#ff9800;font-size:12px;' +
                        'font-weight:700;margin-top:8px;padding:6px 12px;' +
                        'border-radius:var(--lm-radius,6px);background:rgba(255,152,0,0.12);' +
                        'border:1px solid rgba(255,152,0,0.3);">' +
                    '</div>' +
                '</div>' +

                '<div id="skin-confirm-footer" ' +
                    'style="display:flex;gap:10px;padding:12px 20px;' +
                    'border-top:1px solid rgba(255,255,255,0.1);">' +

                    '<button id="skin-confirm-cancel" type="button" ' +
                        'style="flex:1;padding:10px;border-radius:var(--lm-radius,6px);' +
                        'font-weight:800;font-size:14px;cursor:pointer;' +
                        'background:rgba(255,255,255,0.08);' +
                        'border:1px solid rgba(255,255,255,0.15);">' +
                        _lmsdE('agario.page_menu_shop_cancel') +
                    '</button>' +

                    '<button id="skin-confirm-buy" type="button" ' +
                        'style="flex:1;padding:10px;border-radius:var(--lm-radius,6px);' +
                        'font-weight:900;font-size:14px;border:none;">' +
                        _lmsdE('lmx.sd.buyNow') +
                    '</button>' +
                '</div>' +
            '</div>';

        document.body.appendChild(
            modal
        );

        var panel =
            document.getElementById(
                'skin-confirm-panel'
            );

        var header =
            document.getElementById(
                'skin-confirm-header'
            );

        var title =
            document.getElementById(
                'skin-confirm-title'
            );

        var ring =
            document.getElementById(
                'skin-confirm-ring'
            );

        var image =
            document.getElementById(
                'skin-confirm-image'
            );

        var nameElement =
            document.getElementById(
                'skin-confirm-name'
            );

        var costElement =
            document.getElementById(
                'skin-confirm-cost'
            );

        var balanceElement =
            document.getElementById(
                'skin-confirm-balance'
            );

        var warningElement =
            document.getElementById(
                'skin-confirm-warning'
            );

        var footer =
            document.getElementById(
                'skin-confirm-footer'
            );

        var cancelButton =
            document.getElementById(
                'skin-confirm-cancel'
            );

        var buyButton =
            document.getElementById(
                'skin-confirm-buy'
            );

        panel.style.background =
            theme.pc;

        panel.style.border =
            '2px solid ' +
            theme.mc;

        header.style.background =
            theme.pc2;

        footer.style.background =
            theme.pc2;

        title.style.color =
            theme.mc;

        nameElement.style.color =
            theme.tc;

        costElement.style.color =
            theme.tc;

        balanceElement.style.color =
            theme.tc2;

        cancelButton.style.color =
            theme.tc;

        buyButton.style.background =
            theme.b1;

        buyButton.style.color =
            theme.btc;

        ring.style.background =
            ringColor;

        ring.style.boxShadow =
            '0 0 20px ' +
            ringColor;

        image.src =
            skinImageUrl;

        image.alt =
            displayName;

        image.addEventListener(
            'error',
            function () {
                this.style.opacity =
                    '0';
            }
        );

        nameElement.textContent =
            displayName;

        if (
            purchaseInfo.amount !==
            null
        ) {
            /* the balance and warning texts per currency (each language words them its own way) */
            var balanceKey = purchaseInfo.currency === 'dna' ? 'lmx.sd.balanceDna'
                : purchaseInfo.currency === 'coin' ? 'lmx.sd.balanceCoins' : 'lmx.sd.balanceOther';
            var notEnoughKey = purchaseInfo.currency === 'dna' ? 'lmx.sd.notEnoughDna'
                : purchaseInfo.currency === 'coin' ? 'lmx.sd.notEnoughCoins' : 'lmx.sd.notEnoughOther';

            var currencyIcon =
                purchaseInfo.currency ===
                'dna'
                    ? '🧬'
                    : purchaseInfo
                        .currency ===
                        'coin'
                        ? '🪙'
                        : '';

            costElement.textContent =
                purchaseInfo.amount.toLocaleString() +
                (currencyIcon
                    ? ' ' + currencyIcon
                    : '');

            if (
                currentBalance !== null
            ) {
                balanceElement.textContent =
                    _lmsdT(balanceKey, [currentBalance.toLocaleString()]);
            } else {
                balanceElement.textContent =
                    '';
            }

            if (insufficientBalance) {
                warningElement.style.display =
                    'block';

                warningElement.textContent =
                    '⚠️ ' + _lmsdT(notEnoughKey);
            }
        } else {
            costElement.textContent =
                _lmsdT('lmx.sd.available');

            balanceElement.textContent =
                '';
        }

        function closeModal() {
            if (
                modal &&
                modal.parentNode
            ) {
                modal.parentNode.removeChild(
                    modal
                );
            }
        }

        function onCancel(event) {
            if (event) {
                event.preventDefault();

                event.stopPropagation();
            }

            closeModal();
        }

        function onConfirm(event) {
            if (event) {
                event.preventDefault();

                event.stopPropagation();
            }

            closeModal();

            _executeSkinPurchase(
                productId,
                purchaseInfo
            );
        }

        modal.addEventListener(
            'click',
            function (event) {
                if (
                    event.target ===
                    modal
                ) {
                    onCancel(event);
                }
            }
        );

        cancelButton.addEventListener(
            'click',
            onCancel
        );

        buyButton.addEventListener(
            'click',
            onConfirm
        );

        return true;
    }

    /* ───── _executeSkinPurchase ───── */

    /**
     * Execute the actual skin purchase after confirmation.
     *
     * It uses the correlated soft-purchase handler added in Part 1.
     */
    function _executeSkinPurchase(
        productId,
        purchaseInfo
    ) {
        if (
            !purchaseInfo ||
            !purchaseInfo.purchasable ||
            !purchaseInfo.purchaseId
        ) {
            toastr.error(
                lmShopMsg('shop', 'lmx.sd.notDirectAvail')
            );

            return false;
        }

        if (
            !(
                window.application &&
                typeof window.application
                    .softPurchase ===
                    'function'
            )
        ) {
            toastr.error(
                lmShopMsg('shop', 'lmx.sd.noPurchaseApi')
            );

            return false;
        }

        setSkinBuyButtonPending(
            productId,
            true
        );

        console.log(
            '[SHOP] Requesting strict skin purchase:',
            {
                productId:
                    productId,

                purchaseId:
                    purchaseInfo
                        .purchaseId,

                amount:
                    purchaseInfo.amount,

                currency:
                    purchaseInfo.currency
            }
        );

        /*
         * window.softPurchase registers these callbacks for the matching opcode 71
         * reply (application.softPurchase only sends and dropped the callback),
         * and refuses a second request while this purchase is still pending.
         */
        var requested =
            typeof window.softPurchase === 'function' &&
            window.softPurchase(
                purchaseInfo.purchaseId,
                {
                    kind: 'skin',

                    onSuccess: function () {
                        setSkinBuyButtonPending(productId, false);
                        toastr.success(lmShopMsg('shop', 'lmx.sd.purchaseOk'));
                        equipSkin(productId);
                        if (typeof window.renderSkinPage === 'function') {
                            window.renderSkinPage(false);
                        }
                    },

                    onFailure: function (resultCode) {
                        setSkinBuyButtonPending(productId, false);
                        toastr.error(
                            lmShopMsg('shop', resultCode === 2 ? 'lmx.sd.purchaseNoFunds' : 'lmx.sd.purchaseFailed')
                        );
                    },

                    onTimeout: function () {
                        setSkinBuyButtonPending(productId, false);
                        toastr.error(lmShopMsg('shop', 'lmx.sd.purchaseUnconfirmed'));
                    }
                }
            ) === true;

        if (!requested) {
            setSkinBuyButtonPending(
                productId,
                false
            );

            toastr.error(
                lmShopMsg('shop', 'lmx.sd.purchaseSendFailed')
            );

            return false;
        }

        return true;
    }

    /* ───── register on LM.shop ───── */

    LM.shop.buySkin = buySkin;
    LM.shop._executeSkinPurchase = _executeSkinPurchase;

    /* ───── backward-compat window globals ───── */

    if (typeof window.buySkin === 'undefined') {
        window.buySkin = buySkin;
    }

    if (typeof window._executeSkinPurchase === 'undefined') {
        window._executeSkinPurchase = _executeSkinPurchase;
    }
})();
