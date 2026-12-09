// @ts-check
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

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /* ---- Helpers (may come from other modules) ---- */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var lmShopMsg = (LM.shop && LM.shop.lmShopMsg) || function (_c, k) { return k; }; /* owner: shop-i18n.js */
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme: () => Partial<LmShopTheme> = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */
    /* the one skin URL resolver is LM.shop.resolveSkinAssetUrl (owner: skin-config-resolver.js, or its
     * window alias); this file never builds a URL itself, so without it the URL is '' */
    /** @param {unknown} productId @param {unknown} image @returns {string} '' none */
    function skinAssetUrl(productId: unknown, image: unknown): string {
        var resolve = (LM.shop && LM.shop.resolveSkinAssetUrl) || window.resolveSkinAssetUrl;
        return typeof resolve === 'function' ? resolve(productId, image) : '';
    }

    var _directEquipImg: { id: string; epoch: number; image: string } | null = null;
    var _untrustedStoredId: string | null = null;

    function _curAccountEpoch(): number {
        return (window.legendmod && window.legendmod._lmAccountResponseEpoch) || 0;
    }

    function _unequippedSkinTag(): string {
        return typeof window.getAgarUserSetting === 'function'
            ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty')
            : 'skin_empty';
    }

    function _isNoneEquipmentValue(v: unknown): boolean {
        return v === '' || v === 'skin_empty' || v === _unequippedSkinTag();
    }

    /** #146 RA-17-05: canonical normalized equipment accessor (unknown vs explicit none vs equipped).
     *  @returns {{ status: 'unknown' | 'none' | 'equipped'; id: string }} */
    function getEquippedSkinState(): { status: 'unknown' | 'none' | 'equipped'; id: string } {
        if (window.application && window.application.user) {
            var srvId = window.serverEquippedSkinId;
            if (typeof srvId === 'string') {
                return _isNoneEquipmentValue(srvId)
                    ? { status: 'none', id: '' }
                    : { status: 'equipped', id: srvId };
            }
            return { status: 'unknown', id: '' };
        }
        var storedId = window.lmUtil.lsGet('equippedSkinId');
        if (!storedId || _isNoneEquipmentValue(storedId)) {
            return { status: 'none', id: '' };
        }
        return { status: 'equipped', id: storedId };
    }

    /* ---- _SD_ACTIONS map + helpers ---- */
    /** @type {Record<string, string>} action name -> i18n key */
    var _SD_ACTIONS: Record<string, string> = {
        'open potions': 'lmx.sd.actOpenPotions', 'choose image file': 'lmx.sd.actChooseImage', 'upload custom skin': 'lmx.sd.actUploadSkin',
        'load custom skin URL': 'lmx.sd.actLoadUrl', 'upload and buy custom skin': 'lmx.sd.actUploadBuy', 'buy deal': 'lmx.sd.actBuyDeal',
        'purchase deal bundle': 'lmx.sd.actBuyBundle', 'activate boost': 'lmx.sd.actActivateBoost', 'equip skins': 'lmx.sd.actEquip',
        'unequip skins': 'lmx.sd.actUnequip', 'equip the skin': 'lmx.sd.actEquip', 'unequip the skin': 'lmx.sd.actUnequip',
        'delete the skin': 'lmx.sd.actDelete', 'buy premium potion': 'lmx.sd.actBuyPotion', 'buy VIP subscription': 'lmx.sd.actBuyVip',
        'claim promo reward': 'lmx.sd.actClaimPromo'
    };

    /** @param {string | undefined} action an _SD_ACTIONS name @returns {string} '' unknown */
    function _sdActionLabel(action: string | undefined): string {
        var k = action && Object.prototype.hasOwnProperty.call(_SD_ACTIONS, action) ? _SD_ACTIONS[action] : null;
        return k ? _lmsdT(k) : '';
    }

    /** @param {string} label an _SD_ACTIONS name @returns {boolean} */
    function _sdAccountReadyFor(label: string): boolean {
        if (typeof window.lmAccountReady === 'function' && !window.lmAccountReady()) {
            if (window.toastr) toastr.warning(lmShopMsg('shop', 'lmx.sd.loginNotConfirmed', [_sdActionLabel(label)]));
            return false;
        }
        return true;
    }

    /* #146 LM-CONCEPT-SKIN-01: sends the equip request (opcode 80, changeSkin) first; a missing, throwing
     * or refusing changeSkin (false: no connection or login yet) is told and the caller commits nothing,
     * so the shop keeps the last skin the server confirmed. An older override that returns nothing counts
     * as sent. @param {string} productId @returns {boolean} */
    function _sdSendEquip(productId: string): boolean {
        var sent: boolean = false;
        if (typeof window.changeSkin === 'function') {
            try {
                sent = window.changeSkin(productId) !== false;
            } catch (e) {
                console.warn('[SKIN] changeSkin call exception:', e);
                sent = false;
            }
        }
        if (!sent && window.toastr) toastr.error(lmShopMsg('shop', 'lmx.sd.equipSendFailed'));
        return sent;
    }

    /* ---- equipSkin ---- */
    /** @param {string} productId @param {string} [imageName] */
    function equipSkin(productId: string, imageName?: string) {
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('equip skins')) {
            return;
        }
        if (!_sdAccountReadyFor('equip the skin')) return;
        if (!_sdSendEquip(productId)) return;

        /* a full or blocked storage must not stop the shop update below; the id and its image are one
         * pair: without a new image the old one (another skin's) is dropped (#146 LM-CONCEPT-SKIN-03) */
        var prevId = window.lmUtil.lsGet('equippedSkinId');
        /* #146 RA-17-05: do not pair the new id with a previous image, even on a partial storage failure. */
        var pairOk = false;
        try {
            if (prevId !== productId) localStorage.removeItem('equippedSkinImage');
            if (window.lmUtil.lsSet('equippedSkinId', productId)) {
                pairOk = imageName ? !!window.lmUtil.lsSet('equippedSkinImage', imageName) : true;
            }
        } catch (e) { pairOk = false; }
        if (!pairOk) _untrustedStoredId = productId;
        else if (_untrustedStoredId === productId) _untrustedStoredId = null;

        _directEquipImg = imageName ? { id: productId, epoch: _curAccountEpoch(), image: imageName } : null;
        window.serverEquippedSkinId = productId;

        if (window.ogario && imageName) {
            window.ogario.customSkinUrl = skinAssetUrl(productId, imageName);
        }

        var displayName = productId.replace('skin_', '').replace(/_/g, ' ').replace(/\b\w/g, /** @param {string} c */ function(c: string) { return c.toUpperCase(); });
        console.log('[SKIN]: Equipped ' + displayName);

        updateEquippedSkinUI();
    }

    /* ---- unequipSkin ---- */
    function unequipSkin() {
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('unequip skins')) {
            return;
        }
        if (!_sdAccountReadyFor('unequip the skin')) return;
        if (!_sdSendEquip('skin_empty')) return; /* #146 LM-CONCEPT-SKIN-01 */

        _directEquipImg = null;
        _untrustedStoredId = null;
        /* the request is sent first; a blocked storage must not stop the commit below (#146 LM-SHOP-OP-01) */
        try { localStorage.removeItem('equippedSkinId'); } catch (e) { }
        try { localStorage.removeItem('equippedSkinImage'); } catch (e) { }

        window.serverEquippedSkinId = '';

        if (window.ogario) {
            window.ogario.customSkinUrl = '';
        }

        console.log('[SKIN]: Unequipped skin');

        updateEquippedSkinUI();
    }

    /* ---- syncEquippedSkinFromServer ---- */
    function syncEquippedSkinFromServer() {
        if (!window.application || !window.application.user) return;

        var pendingEquipEpoch = (window as { _lmSkinEquipEpoch?: number })._lmSkinEquipEpoch;
        var sameEquipEpoch = pendingEquipEpoch === undefined || pendingEquipEpoch === _curAccountEpoch();
        var recentEquipAge = (window._lmSkinEquipTime) ? (Date.now() - window._lmSkinEquipTime) : Infinity;
        if (window._lmSkinEquipId && sameEquipEpoch && recentEquipAge >= 0 && recentEquipAge < 10000) {
            return;
        }

        var serverSkinId = window.serverEquippedSkinId;
        if (serverSkinId === undefined || serverSkinId === null) {
            _directEquipImg = null;
            return;
        }

        if (_isNoneEquipmentValue(serverSkinId)) {
            _directEquipImg = null;
            _untrustedStoredId = null;
            /* lmUtil.lsGet: null when the storage is blocked (a read that threw stopped the banner
             * and the skin grid, renderSkinPage) */
            if (window.lmUtil.lsGet('equippedSkinId')) {
                try { localStorage.removeItem('equippedSkinId'); } catch (e) { }
                try { localStorage.removeItem('equippedSkinImage'); } catch (e) { }
                console.log('[SKIN] Server says no skin equipped, cleared localStorage');
            }
            return;
        }

        if (_directEquipImg && (_directEquipImg.id !== serverSkinId || _directEquipImg.epoch !== _curAccountEpoch())) {
            _directEquipImg = null;
        }

        /* the stored image belongs to the stored id: a new id drops it, and a missing image is looked up
         * again once the skin config has it, even for an unchanged id (the settings packet,
         * updateUserSettings, stores the id first) (#146 LM-CONCEPT-SKIN-03) */
        var idChanged = serverSkinId !== window.lmUtil.lsGet('equippedSkinId');
        if (idChanged || !window.lmUtil.lsGet('equippedSkinImage')) {
            if (idChanged) {
                /* Keep the old id/image association if deleting the old image or writing the id fails. */
                try { localStorage.removeItem('equippedSkinImage'); } catch (e) { _untrustedStoredId = serverSkinId; return; }
                if (!window.lmUtil.lsSet('equippedSkinId', serverSkinId)) { _untrustedStoredId = serverSkinId; return; }
                if (_untrustedStoredId === serverSkinId) _untrustedStoredId = null;
            }

            var skinData = (LM.shop && typeof LM.shop.findSkinInConfig === 'function') ? LM.shop.findSkinInConfig(serverSkinId) : null;
            if (skinData && skinData.image) {
                window.lmUtil.lsSet('equippedSkinImage', skinData.image);
            }

            if (idChanged) console.log('[SKIN] Synced server equipped skin to localStorage:', serverSkinId);
        }
    }

    /* ---- updateEquippedSkinUI ---- */
    function updateEquippedSkinUI() {
        syncEquippedSkinFromServer();
        var t = getShopTheme();

        /* #146 RA-17-05: use canonical runtime equipment state (unknown vs explicit none vs equipped).
         * Storage is a best-effort cache only; runtime unknown never falls back to unscoped storage. */
        var eqState = getEquippedSkinState();
        var equippedId = eqState.status === 'equipped' ? eqState.id : '';
        var storedId = window.lmUtil.lsGet('equippedSkinId');
        var equippedImg = (equippedId && equippedId === storedId && _untrustedStoredId !== equippedId)
            ? window.lmUtil.lsGet('equippedSkinImage') : null;

        var bannerName = $('#activeSkinName');
        var bannerImg = $('#activeSkinImg');
        var unequipBtn = $('#unequipSkinBtn');

        if (equippedId) {
            var displayName = equippedId.indexOf('skin_custom_') === 0
                ? _lmsdT('lmx.sd.customSkin')
                : equippedId.replace('skin_', '').replace(/_/g, ' ').replace(/\b\w/g, /** @param {string} c */ function(c: string) { return c.toUpperCase(); });
            bannerName.text(displayName);

            var skinData = (LM.shop && typeof LM.shop.findSkinInConfig === 'function') ? LM.shop.findSkinInConfig(equippedId) : null;
            var imgSrc = '';
            var cellColor = '';

            if (skinData) {
                imgSrc = skinAssetUrl(equippedId, skinData.image);
                if (skinData.cellColor) {
                    cellColor = skinData.cellColor;
                }
            } else if (equippedId.indexOf('skin_custom_') === 0) {
                imgSrc = skinAssetUrl(equippedId, equippedId + '.png');
            }

            if (!imgSrc && _directEquipImg && _directEquipImg.id === equippedId && _directEquipImg.epoch === _curAccountEpoch()) {
                imgSrc = skinAssetUrl(equippedId, _directEquipImg.image);
            }
            if (!imgSrc && equippedImg) {
                imgSrc = skinAssetUrl(equippedId, equippedImg);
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
            bannerName.text(eqState.status === 'unknown' ? _lmsdT('lmx.sd.unknown') : _lmsdT('lmx.sd.noneDefaultSkin'));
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
            $('.skin-card').filter(/** @this {Element} */ function (this: Element) { return this.getAttribute('data-product-id') === String(equippedId); }).each(/** @this {Element} */ function(this: Element) {
                $(this).addClass('equipped');
                $(this).find('.skin-btn-equip').text(_lmsdT('lmx.sd.equippedShort'));
            });
        }
    }

    /* ---- deleteCustomSkin ---- */
    /** @param {string} skinId */
    function deleteCustomSkin(skinId: string) {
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

        var cardBtn = $('.skin-card').filter(/** @this {Element} */ function (this: Element) { return this.getAttribute('data-product-id') === String(skinId); }).find('.skin-btn-delete, .skin-btn-buy');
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
                /* a refused send (false: login not confirmed, socket closed) is told and the card
                 * is usable again at once, with no pending timer (#146 LM-CONCEPT-SKIN-02) */
                if (window.core.proxyMobileData(buffer) !== true) {
                    toastr && toastr.error(lmShopMsg('error', 'lmx.sd.deleteSendFailed'));
                    cardBtn.prop('disabled', false).css({ opacity: 1, pointerEvents: 'auto' }).text(_lmsdT('lmx.sd.delete'));
                    return;
                }
                console.log('[SKIN] Sent delete request for ' + skinId);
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
        /* one recovery timer per skin: the response for another skin (proto-skins.js) clears only its own,
         * a pending delete keeps its recovery (#146 LM-SHOP-OP-02 / RA-17-01) */
        var timers = window._lmSkinDeleteTimers || (window._lmSkinDeleteTimers = {});
        var prevTimer = timers[skinId];
        if (prevTimer !== undefined) clearTimeout(prevTimer);
        var timer = timers[skinId] = setTimeout(function() {
            var cur = window._lmSkinDeleteTimers;
            if (!cur || cur[skinId] !== timer) return;
            delete cur[skinId];
            cardBtn.prop('disabled', false).css({ opacity: 1, pointerEvents: 'auto' }).text(_lmsdT('lmx.sd.delete'));
        }, 10000);
        try {
            toastr && toastr.info(lmShopMsg('server', 'lmx.sd.deleteSent'));
        } catch (noticeErr) {
            console.warn('[SKIN] Delete sent notice error:', noticeErr);
        }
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
    (LM.shop as typeof LM.shop & { _getEquippedSkinState?: typeof getEquippedSkinState })._getEquippedSkinState = getEquippedSkinState;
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

    /* The engine announces a changed skin list (world/proto-economy.js and proto-skins.js: purchase,
     * wallet update, soft purchase 71, skin created 151) and the shop refreshes its grid (DEP-D3b);
     * window.refreshSkinGrid stays for the public API. _lmHooks: engine/core/boot/lib-guard.js,
     * loaded before every module */
    if (window._lmHooks) window._lmHooks.on('shopSkinsChanged', function () { refreshSkinGrid(); });
    /* the server's equipped skin changed (account/user-settings.js, setting 1): the shop shows it
     * (DEP-D3a); window.updateEquippedSkinUI stays for the public API */
    if (window._lmHooks) window._lmHooks.on('equippedSkinChanged', function () { updateEquippedSkinUI(); });
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('accountDomainRuntimeReset', function () {
            _directEquipImg = null;
            _untrustedStoredId = null;
            var timers = window._lmSkinDeleteTimers;
            if (timers) {
                Object.keys(timers).forEach(function (k) {
                    if (timers![k] !== undefined) clearTimeout(timers![k]);
                });
                window._lmSkinDeleteTimers = {};
            }
            try { updateEquippedSkinUI(); } catch (e) { }
        });
    }
})();
