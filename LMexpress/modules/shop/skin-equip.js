/* skin-equip.js — Skin equip, unequip, delete and UI sync.
 *
 * Extracts: equipSkin, unequipSkin, updateEquippedSkinUI,
 *           syncEquippedSkinFromServer, deleteCustomSkin,
 *           openCustomSkinUploader, refreshSkinGrid,
 *           _sdActionLabel, _sdAccountReadyFor.
 *
 * Manages the skin equip/unequip lifecycle: sends opcode 80 via
 * window.changeSkin, syncs server state to localStorage, updates
 * the equipped-skin banner and grid badges, and handles custom
 * skin deletion via opcode 152.
 */
(function () {
    'use strict';
    if (window._lmSkinEquipLoaded) return;
    window._lmSkinEquipLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.shop = LM.shop || {};

    /* ---- Helpers (may come from other modules) ---- */
    function _lmsdT(key) {
        if (LM.shop && typeof LM.shop._lmsdT === 'function') return LM.shop._lmsdT(key);
        if (typeof window._lmsdT === 'function') return window._lmsdT(key);
        return key;
    }
    function _lmsdE(key, args) {
        if (LM.shop && typeof LM.shop._lmsdE === 'function') return LM.shop._lmsdE(key, args);
        if (typeof window._lmsdE === 'function') return window._lmsdE(key, args);
        return key;
    }
    function lmShopMsg(cat, key, args) {
        if (typeof window.lmShopMsg === 'function') return window.lmShopMsg(cat, key, args);
        return key;
    }
    function getShopTheme() {
        if (LM.shop && typeof LM.shop.getShopTheme === 'function') return LM.shop.getShopTheme();
        if (typeof window.getShopTheme === 'function') return window.getShopTheme();
        return { mc: '#fff', pc: 'transparent' };
    }
    function findSkinInConfig(productId) {
        if (LM.shop && typeof LM.shop.findSkinInConfig === 'function') return LM.shop.findSkinInConfig(productId);
        if (typeof window.findSkinInConfig === 'function') return window.findSkinInConfig(productId);
        return null;
    }
    function resolveSkinAssetUrl(productId, image) {
        if (LM.shop && typeof LM.shop.resolveSkinAssetUrl === 'function') return LM.shop.resolveSkinAssetUrl(productId, image);
        if (typeof window.resolveSkinAssetUrl === 'function') return window.resolveSkinAssetUrl(productId, image);
        var cdnBase = (typeof window.LM_CDN_BASE === 'function') ? window.LM_CDN_BASE() : '';
        return cdnBase + (image || '');
    }

    /* ---- _SD_ACTIONS map + helpers ---- */
    var _SD_ACTIONS = {
        'open potions': 'lmx.sd.actOpenPotions', 'choose image file': 'lmx.sd.actChooseImage', 'upload custom skin': 'lmx.sd.actUploadSkin',
        'load custom skin URL': 'lmx.sd.actLoadUrl', 'upload and buy custom skin': 'lmx.sd.actUploadBuy', 'buy deal': 'lmx.sd.actBuyDeal',
        'purchase deal bundle': 'lmx.sd.actBuyBundle', 'activate boost': 'lmx.sd.actActivateBoost', 'equip skins': 'lmx.sd.actEquip',
        'unequip skins': 'lmx.sd.actUnequip', 'equip the skin': 'lmx.sd.actEquip', 'unequip the skin': 'lmx.sd.actUnequip',
        'delete the skin': 'lmx.sd.actDelete', 'buy premium potion': 'lmx.sd.actBuyPotion', 'buy VIP subscription': 'lmx.sd.actBuyVip',
        'claim promo reward': 'lmx.sd.actClaimPromo'
    };

    function _sdActionLabel(action) {
        var k = action && Object.prototype.hasOwnProperty.call(_SD_ACTIONS, action) ? _SD_ACTIONS[action] : null;
        return k ? _lmsdT(k) : '';
    }

    function _sdAccountReadyFor(label) {
        if (typeof window.lmAccountReady === 'function' && !window.lmAccountReady()) {
            if (window.toastr) toastr.warning(lmShopMsg('shop', 'lmx.sd.loginNotConfirmed', [_sdActionLabel(label)]));
            return false;
        }
        return true;
    }

    /* ---- equipSkin ---- */
    function equipSkin(productId, imageName) {
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('equip skins')) {
            return;
        }
        if (!_sdAccountReadyFor('equip the skin')) return;

        localStorage.setItem('equippedSkinId', productId);
        if (imageName) localStorage.setItem('equippedSkinImage', imageName);

        window.serverEquippedSkinId = productId;

        if (typeof window.changeSkin === 'function') {
            try {
                window.changeSkin(productId);
            } catch (e) {
                console.warn('[SKIN] changeSkin call exception:', e);
            }
        }

        if (window.ogario && imageName) {
            window.ogario.customSkinUrl = resolveSkinAssetUrl(productId, imageName);
        }

        var displayName = productId.replace('skin_', '').replace(/_/g, ' ').replace(/\b\w/g, function(c) { return c.toUpperCase(); });
        console.log('[SKIN]: Equipped ' + displayName);

        updateEquippedSkinUI();
    }

    /* ---- unequipSkin ---- */
    function unequipSkin() {
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('unequip skins')) {
            return;
        }
        if (!_sdAccountReadyFor('unequip the skin')) return;

        localStorage.removeItem('equippedSkinId');
        localStorage.removeItem('equippedSkinImage');

        window.serverEquippedSkinId = '';

        if (typeof window.changeSkin === 'function') {
            try { window.changeSkin('skin_empty'); } catch (e) {}
        }
        if (window.ogario) {
            window.ogario.customSkinUrl = '';
        }

        console.log('[SKIN]: Unequipped skin');

        updateEquippedSkinUI();
    }

    /* ---- syncEquippedSkinFromServer ---- */
    function syncEquippedSkinFromServer() {
        if (!window.application || !window.application.user) return;

        var recentEquipAge = (window._lmSkinEquipTime) ? (Date.now() - window._lmSkinEquipTime) : Infinity;
        if (window._lmSkinEquipId && recentEquipAge < 10000) {
            return;
        }

        var serverSkinId = window.serverEquippedSkinId;
        if (serverSkinId === undefined || serverSkinId === null) return;

        var configuredUnequippedSkinTag =
            typeof window.getAgarUserSetting === 'function'
                ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty')
                : 'skin_empty';

        if (serverSkinId === '' || serverSkinId === configuredUnequippedSkinTag) {
            if (localStorage.getItem('equippedSkinId')) {
                localStorage.removeItem('equippedSkinId');
                localStorage.removeItem('equippedSkinImage');
                console.log('[SKIN] Server says no skin equipped, cleared localStorage');
            }
            return;
        }

        if (serverSkinId !== localStorage.getItem('equippedSkinId')) {
            localStorage.setItem('equippedSkinId', serverSkinId);

            var skinData = findSkinInConfig(serverSkinId);
            if (skinData && skinData.image) {
                localStorage.setItem('equippedSkinImage', skinData.image);
            }

            console.log('[SKIN] Synced server equipped skin to localStorage:', serverSkinId);
        }
    }

    /* ---- updateEquippedSkinUI ---- */
    function updateEquippedSkinUI() {
        syncEquippedSkinFromServer();
        var t = getShopTheme();

        var equippedId = localStorage.getItem('equippedSkinId');
        var equippedImg = localStorage.getItem('equippedSkinImage');

        var bannerName = $('#activeSkinName');
        var bannerImg = $('#activeSkinImg');
        var unequipBtn = $('#unequipSkinBtn');

        if (equippedId && equippedId !== 'skin_empty' && equippedId !== '') {
            var displayName = equippedId.indexOf('skin_custom_') === 0
                ? _lmsdT('lmx.sd.customSkin')
                : equippedId.replace('skin_', '').replace(/_/g, ' ').replace(/\b\w/g, function(c) { return c.toUpperCase(); });
            bannerName.text(displayName);

            var skinData = findSkinInConfig(equippedId);
            var imgSrc = '';
            var cellColor = '';

            if (skinData) {
                imgSrc = resolveSkinAssetUrl(equippedId, skinData.image);
                if (skinData.cellColor) {
                    cellColor = skinData.cellColor;
                }
            } else if (equippedId.indexOf('skin_custom_') === 0) {
                imgSrc = resolveSkinAssetUrl(equippedId, equippedId + '.png');
            }

            if (!imgSrc && equippedImg) {
                imgSrc = resolveSkinAssetUrl(equippedId, equippedImg);
            }
            if (!imgSrc) {
                imgSrc = 'https://www.legendmod.ml/LMexpress/assets/icons/icondeal2.png';
            }

            bannerImg.attr('src', imgSrc);

            if (cellColor) {
                var hex = cellColor.replace('0x', '');
                while (hex.length < 6) hex = '0' + hex;
                var r = parseInt(hex.substring(0, 2), 16);
                var g = parseInt(hex.substring(2, 4), 16);
                var b = parseInt(hex.substring(4, 6), 16);
                var cssColor = 'rgb(' + r + ',' + g + ',' + b + ')';
                bannerImg.css({
                    'border-color': cssColor,
                    'background-color': cssColor,
                    'box-shadow': '0 0 8px ' + cssColor
                });
            } else {
                bannerImg.css({
                    'border-color': t.mc,
                    'background-color': t.pc,
                    'box-shadow': 'none'
                });
            }

            unequipBtn.show();
        } else {
            bannerName.text(_lmsdT('lmx.sd.noneDefaultSkin'));
            bannerImg.attr('src', 'https://www.legendmod.ml/LMexpress/assets/icons/icondeal2.png');
            bannerImg.css({
                'border-color': t.mc,
                'background-color': t.pc,
                'box-shadow': 'none'
            });
            unequipBtn.hide();
        }

        // Highlight cards in the grid
        $('.skin-card').removeClass('equipped');
        $('.skin-card .equipped-badge').remove();
        $('.skin-card .skin-btn-equip').text(_lmsdT('lmx.sd.equip'));

        if (equippedId) {
            /* attribute compare, not a selector string: a quote or ] in a server id threw */
            $('.skin-card').filter(function () { return this.getAttribute('data-product-id') === String(equippedId); }).each(function() {
                $(this).addClass('equipped');
                $(this).find('.skin-btn-equip').text(_lmsdT('lmx.sd.equippedShort'));
            });
        }
    }

    /* ---- deleteCustomSkin ---- */
    function deleteCustomSkin(skinId) {
        if (!window.loggedIn) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.needLoginDelete'));
            return;
        }
        if (!skinId || !skinId.includes('custom_')) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.onlyCustomDelete'));
            return;
        }
        if (!(window.core && window.core.proxyMobileData)) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.noConnJoin'));
            return;
        }
        if (!_sdAccountReadyFor('delete the skin')) return;

        var cardBtn = $('.skin-card').filter(function () { return this.getAttribute('data-product-id') === String(skinId); }).find('.skin-btn-delete, .skin-btn-buy');
        cardBtn.prop('disabled', true).css({ opacity: 0.5, pointerEvents: 'none' }).text(_lmsdT('lmx.sd.deleting'));

        if (window.mesega) {
            try {
                var buffer = window.mesega.encode({
                    contentType: 1,
                    uncompressedData: {
                        type: 152,
                        userSkinsDeleteField: {
                            skinId: skinId
                        }
                    }
                }).finish();
                window.core.proxyMobileData(buffer);
                console.log('[SKIN] Sent delete request for ' + skinId);
                toastr && toastr.info(lmShopMsg('server', 'lmx.sd.deleteSent'));
            } catch (e) {
                console.error('[SKIN] Delete encode error:', e);
                toastr && toastr.error(lmShopMsg('error', 'lmx.sd.deleteEncodeFailed'));
                cardBtn.prop('disabled', false).css({ opacity: 1, pointerEvents: 'auto' }).text(_lmsdT('lmx.sd.delete'));
                return;
            }
        } else {
            toastr && toastr.error(lmShopMsg('error', 'lmx.sd.protobufMissing'));
            cardBtn.prop('disabled', false).css({ opacity: 1, pointerEvents: 'auto' }).text(_lmsdT('lmx.sd.delete'));
            return;
        }
        window._deleteTimeout = setTimeout(function() {
            cardBtn.prop('disabled', false).css({ opacity: 1, pointerEvents: 'auto' }).text(_lmsdT('lmx.sd.delete'));
        }, 10000);
    }

    /* ---- openCustomSkinUploader ---- */
    function openCustomSkinUploader() {
        if (window.application && typeof window.application.setupSkinUploadInterface === 'function') {
            window.application.setupSkinUploadInterface();
        }
        if ($('#custom-skin-uploader').length) {
            $('#custom-skin-uploader').fadeIn(200);
        } else {
            $('.quick-custom-skin').trigger('click');
        }
    }

    /* ---- refreshSkinGrid ---- */
    function refreshSkinGrid() {
        if (typeof window._skinShopRefresh === 'function') {
            window._skinShopRefresh();
            console.log('[SKIN SHOP] Grid refreshed');
        } else {
            console.log('[SKIN SHOP] Grid refresh deferred (shop not initialized)');
        }
        updateEquippedSkinUI();
    }

    /* ---- Register on namespace ---- */
    LM.shop._sdActionLabel           = _sdActionLabel;
    LM.shop._sdAccountReadyFor       = _sdAccountReadyFor;
    LM.shop.equipSkin                 = equipSkin;
    LM.shop.unequipSkin               = unequipSkin;
    LM.shop.updateEquippedSkinUI      = updateEquippedSkinUI;
    LM.shop.syncEquippedSkinFromServer = syncEquippedSkinFromServer;
    LM.shop.deleteCustomSkin          = deleteCustomSkin;
    LM.shop.openCustomSkinUploader    = openCustomSkinUploader;
    LM.shop.refreshSkinGrid           = refreshSkinGrid;

    /* Backward-compat window globals */
    if (typeof window._sdActionLabel === 'undefined') window._sdActionLabel = _sdActionLabel;
    if (typeof window._sdAccountReadyFor === 'undefined') window._sdAccountReadyFor = _sdAccountReadyFor;
    if (typeof window.equipSkin === 'undefined') window.equipSkin = equipSkin;
    if (typeof window.unequipSkin === 'undefined') window.unequipSkin = unequipSkin;
    if (typeof window.updateEquippedSkinUI === 'undefined') window.updateEquippedSkinUI = updateEquippedSkinUI;
    if (typeof window.syncEquippedSkinFromServer === 'undefined') window.syncEquippedSkinFromServer = syncEquippedSkinFromServer;
    if (typeof window.deleteCustomSkin === 'undefined') window.deleteCustomSkin = deleteCustomSkin;
    if (typeof window.openCustomSkinUploader === 'undefined') window.openCustomSkinUploader = openCustomSkinUploader;
    if (typeof window.refreshSkinGrid === 'undefined') window.refreshSkinGrid = refreshSkinGrid;
})();
