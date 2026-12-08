// @ts-check
/* shop-auth-state.js — Login, UID, connection validation, and live shop UI sync.
 *
 * Extracted from skinsAndDeals.js (`SpecialDeals` auth/state helpers + CDN env init).
 *
 * Exposes on LM.shop and window:
 *   initShopEnvironment()
 *   getProcessedSkinBuffer() / setProcessedSkinBuffer(buf)
 *   checkUserLoggedIn()
 *   checkUserUID()
 *   validateShopIntegrity(actionName)
 *   updateShopLoginState()
 *   startShopLoginSync()
 */
(function () {
    'use strict';
    if (window._lmShopAuthStateLoaded) return;
    window._lmShopAuthStateLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

    /* the encoded 512x512 PNG8 of the upload tab (shop-uploader.js handleEncodedPNG8), null: none */
    /** @type {Uint8Array | null} */
    var _processedBufferModal: Uint8Array | null = null;

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _t(key: string, vars?: LmShopI18nVars): string {
        if (typeof window._lmsdT === 'function') return window._lmsdT(key, vars);
        return window.lmT ? window.lmT(key, vars) : String(key);
    }

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _e(key: string, vars?: LmShopI18nVars): string {
        if (typeof window._lmsdE === 'function') return window._lmsdE(key, vars);
        return _t(key, vars);
    }

    /** @param {string} tag @param {string} key @param {LmShopI18nVars} [vars] @param {boolean} [html] @returns {string} */
    function _msg(tag: string, key: string, vars?: LmShopI18nVars, html?: boolean): string {
        if (typeof window.lmShopMsg === 'function') return window.lmShopMsg(tag, key, vars, html);
        return _t(key, vars);
    }

    function initShopEnvironment() {
        /* a library version or URL the user picked (shop-modal.js) stays the config destination: its
         * catalogue is still the one shown, and resetting only the URL made the shop treat that older
         * catalogue as live (_lmShopShowsLiveConfig), so its purchases skipped the live IAP check */
        var keepChosenConfig = !!window._lmShopConfigUrlChosen && !!window.MiniclipConfigDestination;
        if (typeof window.LM_CONFIG_URL === 'function' && !keepChosenConfig) {
            window.MiniclipConfigDestination = window.LM_CONFIG_URL();
        }
        if (typeof window.LM_CDN_BASE === 'function') {
            window.MiniclipDestination = window.LM_CDN_BASE();
        }
        if (window.agarversion) {
            var av = String(window.agarversion);
            if (!av.endsWith('/')) av += '/';
            if (!keepChosenConfig) window.MiniclipConfigDestination = window.LM_CONFIG_CDN + '/' + av + 'GameConfiguration.json';
            window.MiniclipDestination = window.LM_CONFIG_CDN + '/' + av;
        }
    }

    function getProcessedSkinBuffer() {
        return _processedBufferModal;
    }

    /** @param {Uint8Array | null} [buf] */
    function setProcessedSkinBuffer(buf?: Uint8Array | null) {
        _processedBufferModal = buf || null;
    }

    function checkUserLoggedIn() {
        if (LM.auth && typeof LM.auth.isLoggedIn === 'function') {
            return LM.auth.isLoggedIn();
        }
        if (window.loggedIn === true) return true;
        var u = (window.application && window.application.user) ||
                (window.legendmod && window.legendmod.user);
        if (!u) return false;
        if (u.authenticated === true) return true;
        if (u.userId !== undefined && u.userId !== null) {
            var userId = String(u.userId).trim();
            if (userId && userId !== '0' &&
                userId.toLowerCase() !== 'null' &&
                userId.toLowerCase() !== 'undefined') {
                return true;
            }
        }
        return false;
    }

    function checkUserUID() {
        if (LM.auth && typeof LM.auth.hasValidUID === 'function') {
            return LM.auth.hasValidUID();
        }
        if (!checkUserLoggedIn()) return false;
        if (typeof window.agarioUID !== 'string') return false;
        var uid = window.agarioUID.trim();
        if (!uid) return false;
        var norm = uid.toLowerCase();
        if (norm === '0' || norm === 'null' || norm === 'undefined' || uid.indexOf('$') !== -1) {
            return false;
        }
        return uid.length >= 8;
    }

    /** @param {string} [actionName] the action's i18n name (skin-equip.js _sdActionLabel) @returns {boolean} */
    function validateShopIntegrity(actionName?: string): boolean {
        var label = (typeof window._sdActionLabel === 'function')
            ? window._sdActionLabel(actionName)
            : (actionName || '');

        if (!checkUserLoggedIn()) {
            if (window.toastr) {
                toastr.error(_msg('shop', label ? 'lmx.sd.needLoginFor' : 'lmx.sd.needLogin', [label]));
            }
            return false;
        }

        if (!checkUserUID()) {
            if (window.toastr) {
                toastr.error(_msg('shop', 'lmx.sd.noUidFound'));
            }
            return false;
        }

        var hasGameConnection = !!(
            window.legendmod &&
            (window.legendmod.connectionOpened === true ||
             (typeof window.legendmod.isSocketOpen === 'function' && window.legendmod.isSocketOpen()))
        );
        if (!hasGameConnection) {
            if (window.toastr) {
                toastr.error(_msg('shop', label ? 'lmx.sd.noServerFor' : 'lmx.sd.noServer', [label]));
            }
            return false;
        }

        return true;
    }

    function updateShopLoginState() {
        var uploadBtn = $('#legendSaveBtnModal');
        var chooseLabel = $('#legendChooseFileBtn');
        var fileInput = $('#legendUploadInputModal');
        var skinNameInput = $('#legendSkinNameModal');
        var skinColorInput = $('#legendSkinColorModal');
        var isLoggedIn = checkUserLoggedIn();
        var hasUID = checkUserUID();
        var hasConnection = !!(
            window.legendmod &&
            (window.legendmod.connectionOpened === true ||
             (typeof window.legendmod.isSocketOpen === 'function' && window.legendmod.isSocketOpen()))
        );
        var allReady = isLoggedIn && hasUID && hasConnection;

        var dna = 0, coins = 0;
        if (isLoggedIn) {
            if (window.application && window.application.user) {
                dna = window.application.user.dna || 0;
                coins = window.application.user.coins || 0;
            }
            if (!dna && $('#dna').length) {
                var dText = ($('#dna').text() as string).replace(/[^0-9]/g, '');
                if (dText) dna = parseInt(dText, 10);
            }
            if (!coins && $('#coins').length) {
                var cText = ($('#coins').text() as string).replace(/[^0-9]/g, '');
                if (cText) coins = parseInt(cText, 10);
            }
            if (!dna && window.legendmod && window.legendmod.user) {
                dna = window.legendmod.user.dna || 0;
                coins = window.legendmod.user.coins || 0;
            }
        }
        $('#dnaCountModal').text(dna.toLocaleString());
        $('#coinsCountModal').text(coins.toLocaleString());

        var labelUploadState = window._lmSkinUploadState;
        if (uploadBtn.length && !(labelUploadState && labelUploadState.busy) && !window._lmSkinCreatePending) {
            var labelUser = (window.application && window.application.user) || {};
            var labelVip = typeof window.getAgarVipStatus === 'function' ? window.getAgarVipStatus() : null;
            var ownsUsableToken =
                (Number(labelUser.skinCreateTokens) || 0) > 0 ||
                ((Number(labelUser.skinCreateVIPTokens) || 0) > 0 && !!(labelVip && labelVip.active === true));
            uploadBtn.text(
                ownsUsableToken
                    ? _t('lmx.sd.uploadToken')
                    : (typeof window.getSkinUploadButtonLabel === 'function'
                        ? window.getSkinUploadButtonLabel()
                        : _t('lmx.sd.uploadBuy'))
            );
            if (labelUploadState) labelUploadState.originalButtonText = null;
        }

        if (allReady) {
            chooseLabel.css({ opacity: 1, pointerEvents: 'auto' });
            fileInput.prop('disabled', false);
            skinNameInput.prop('disabled', false).css('opacity', 1);
            skinColorInput.prop('disabled', false).css('opacity', 1);
            $('#legendSkinUrlInput').prop('disabled', false).css('opacity', 1);
            $('#legendLoadUrlBtn').prop('disabled', false).css({ opacity: 1, pointerEvents: 'auto' });
            $('#legendClearBtn').css({ opacity: 1, pointerEvents: 'auto' });

            var hasRequiredSkinName = $.trim(skinNameInput.val() || '').length > 0;
            var uploadBusy = !!(
                (window._lmSkinUploadState && window._lmSkinUploadState.busy) ||
                window._lmSkinCreatePending
            );

            if (uploadBusy) {
                uploadBtn
                    .prop('disabled', true)
                    .attr({ title: _t('lmx.sd.uploadBusy'), 'aria-label': _t('lmx.sd.uploadBusy') })
                    .css({ opacity: 0.5, cursor: 'not-allowed' });
            } else if (_processedBufferModal && hasRequiredSkinName) {
                uploadBtn
                    .prop('disabled', false)
                    .removeAttr('title aria-label')
                    .css({ opacity: 1, cursor: 'pointer' });
            } else {
                var uploadDisabledReason;
                if (_processedBufferModal && !hasRequiredSkinName) {
                    uploadDisabledReason = _t('lmx.sd.needName');
                } else if (!_processedBufferModal && hasRequiredSkinName) {
                    uploadDisabledReason = _t('lmx.sd.needImage');
                } else {
                    uploadDisabledReason = _t('lmx.sd.needImageName');
                }
                uploadBtn
                    .prop('disabled', true)
                    .attr({ title: uploadDisabledReason, 'aria-label': uploadDisabledReason })
                    .css({ opacity: 0.5, cursor: 'not-allowed' });
            }
        } else {
            uploadBtn.prop('disabled', true).css({ opacity: 0.4, cursor: 'not-allowed' });
            chooseLabel.css({ opacity: 0.4, pointerEvents: 'none' });
            fileInput.prop('disabled', true);
            skinNameInput.prop('disabled', true).css('opacity', 0.4);
            skinColorInput.prop('disabled', true).css('opacity', 0.4);
            $('#legendSkinUrlInput').prop('disabled', true).css('opacity', 0.4);
            $('#legendLoadUrlBtn').prop('disabled', true).css({ opacity: 0.4, pointerEvents: 'none' });
            $('#legendClearBtn').css({ opacity: 0.4, pointerEvents: 'none' });
        }

        var uploadBanner = document.getElementById('uploadLoginBanner');
        if (!uploadBanner) {
            var dropZone = document.getElementById('uploadDropZone');
            if (dropZone) {
                uploadBanner = document.createElement('div');
                uploadBanner.id = 'uploadLoginBanner';
                uploadBanner.style.cssText = 'display:none; text-align: center; padding: 8px 14px; margin-bottom: 10px; border-radius:var(--lm-radius,6px); background: rgba(255,152,0,0.15); border: 1px solid rgba(255,152,0,0.4); font-size: 11px; font-weight: 600; color: #ffb74d; font-family: "Roboto Condensed", sans-serif;';
                dropZone.insertBefore(uploadBanner, dropZone.firstChild);
            }
        }
        if (uploadBanner) {
            if (!allReady) {
                var ureasons = [];
                if (!isLoggedIn) ureasons.push(_e('lmx.sd.reasonLogin'));
                if (!hasUID) ureasons.push(_e('lmx.sd.reasonUid'));
                if (!hasConnection) ureasons.push(_e('lmx.sd.reasonJoin'));
                uploadBanner.innerHTML = '⚠️ ' + _t('lmx.sd.bannerUpload', [ureasons.join(' &bull; ')]);
                uploadBanner.style.display = 'block';
            } else {
                uploadBanner.style.display = 'none';
            }
        }

        var loginBanner = document.getElementById('shopLoginBanner');
        if (!loginBanner) {
            var grid = document.getElementById('skinGrid');
            if (grid && grid.parentNode) {
                loginBanner = document.createElement('div');
                loginBanner.id = 'shopLoginBanner';
                loginBanner.style.cssText = 'display:none; grid-column: 1/-1; text-align: center; padding: 10px 16px; margin-bottom: 8px; border-radius:var(--lm-radius,6px); background: rgba(255,152,0,0.15); border: 1px solid rgba(255,152,0,0.4); font-size: 12px; font-weight: 600; color: #ffb74d; font-family: "Roboto Condensed", sans-serif;';
                grid.parentNode.insertBefore(loginBanner, grid);
            }
        }
        if (loginBanner) {
            if (!allReady) {
                var reasons = [];
                if (!isLoggedIn) reasons.push(_e('lmx.sd.reasonLoginGF'));
                if (!hasUID) reasons.push(_e('lmx.sd.reasonUid'));
                if (!hasConnection) reasons.push(_e('lmx.sd.reasonJoinFirst'));
                var debugInfo = ' <span style="font-size:9px;opacity:0.6;">[L:' + (isLoggedIn ? 1 : 0) + ' U:' + (hasUID ? 1 : 0) + ' C:' + (hasConnection ? 1 : 0) + ' O:' + (window.legendmod ? (window.legendmod.connectionOpened ? 1 : 0) : 'X') + ' S:' + (window.legendmod && typeof window.legendmod.isSocketOpen === 'function' ? (window.legendmod.isSocketOpen() ? 1 : 0) : 'X') + ' T:' + (window.legendmod ? (window.legendmod.serverType || '?') : 'X') + ']</span>';
                loginBanner.innerHTML = '⚠️ ' + _t('lmx.sd.bannerBuy', [reasons.join(' &bull; ')]) + debugInfo;
                loginBanner.style.display = 'block';
            } else {
                loginBanner.style.display = 'none';
            }
        }

        /* a disabled Buy button (buying, reward or offer only: setSkinBuyButtonPending) keeps its own
         * dimmed look: this every-3-s pass made it look clickable again */
        if (!allReady) {
            $('.skin-btn-equip, .skin-btn-buy:not([disabled])').css({ opacity: 0.4, cursor: 'not-allowed', pointerEvents: 'none' });
            $('#unequipSkinBtn').css({ opacity: 0.4, cursor: 'not-allowed', pointerEvents: 'none' });
        } else {
            $('.skin-btn-equip, .skin-btn-buy:not([disabled])').css({ opacity: 1, cursor: 'pointer', pointerEvents: 'auto' });
            $('#unequipSkinBtn').css({ opacity: 1, cursor: 'pointer', pointerEvents: 'auto' });
        }

        if (!allReady) {
            $('.xpmt-buy-content').css({ opacity: 0.5, pointerEvents: 'none' });
            $('#ss-select-purchases, #BuyDealCurrency, #ss-select-agarVersionDestinations').prop('disabled', true).css('opacity', 0.5);
        } else {
            $('.xpmt-buy-content').css({ opacity: 1, pointerEvents: 'auto' });
            $('#ss-select-purchases, #BuyDealCurrency, #ss-select-agarVersionDestinations').prop('disabled', false).css('opacity', 1);
        }

        var menuBtnsEnabled = isLoggedIn && hasUID;
        var menuBtns = $('#SpecialDealsBtn, #lm-daily-deal-btn, #lm-leagues-btn, #buy-boost, #use-boost, #s-boost, #lm-claim-all-btn');
        menuBtns.prop('disabled', !menuBtnsEnabled);
        if (!menuBtnsEnabled) {
            menuBtns.css({ opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'none' })
                    .attr('title', _t('lmx.sd.menuLockedTip'));
        } else {
            menuBtns.css({ opacity: 1, cursor: 'pointer', pointerEvents: 'auto' })
                    .removeAttr('title');
        }

        var isOfficialAgario = !!(
            window.legendmod &&
            window.legendmod.connectionOpened === true &&
            window.legendmod.serverType === 'agario'
        );
        var skinsTab = $('.shop-tabs [data-tab="skins"]');
        if (!isOfficialAgario) {
            skinsTab.hide();
            if (skinsTab.hasClass('active')) {
                skinsTab.removeClass('active');
                $('#tab-skins').removeClass('active');
                $('.shop-tabs [data-tab="upload"]').addClass('active');
                $('#tab-upload').addClass('active');
                /* the Upload tab's own click (shop-modal.js): its title (the header said SKINS), balance and
                 * skin URL; its updateShopLoginState call stops here, the Skins tab is no longer active */
                $('#specialShopModal .shop-tab[data-tab="upload"]').trigger('click');
            }
        } else {
            skinsTab.show();
        }
    }

    function startShopLoginSync() {
        if (window._shopLoginCheckInterval) {
            clearInterval(window._shopLoginCheckInterval);
            window._shopLoginCheckInterval = null;
        }
        const shop = document.getElementById('specialShopModal');
        updateShopLoginState();
        if (!shop || document.getElementById('specialShopModal') !== shop || shop.style.display === 'none') return;
        var timer = setInterval(function () {
            if (window._shopLoginCheckInterval !== timer) return;
            if (document.getElementById('specialShopModal') !== shop || shop.style.display === 'none') {
                clearInterval(timer);
                window._shopLoginCheckInterval = null;
                return;
            }
            updateShopLoginState();
        }, 3000);
        window._shopLoginCheckInterval = timer;
    }

    /* ---- Namespace exports ---- */
    LM.shop.initShopEnvironment     = initShopEnvironment;
    LM.shop.getProcessedSkinBuffer  = getProcessedSkinBuffer;
    LM.shop.setProcessedSkinBuffer  = setProcessedSkinBuffer;
    LM.shop.checkUserLoggedIn       = checkUserLoggedIn;
    LM.shop.checkUserUID            = checkUserUID;
    LM.shop.validateShopIntegrity   = validateShopIntegrity;
    LM.shop.updateShopLoginState    = updateShopLoginState;
    LM.shop.startShopLoginSync      = startShopLoginSync;

    /* ---- Backward-compat globals ---- */
    window.checkUserLoggedIn     = checkUserLoggedIn;
    window.checkUserUID          = checkUserUID;
    window.validateShopIntegrity = validateShopIntegrity;
    window.updateShopLoginState  = updateShopLoginState;
    window.startShopLoginSync    = startShopLoginSync;

    /* The engine announces a changed login or wallet (agar-config/agar-identity.js, agar-actions.js,
     * world/economy-handlers.js) and the shop follows (DEP-D3a); window.updateShopLoginState stays for
     * the public API. _lmHooks: engine/core/boot/lib-guard.js, loaded before every module */
    if (window._lmHooks) window._lmHooks.on('shopAccountChanged', function () { updateShopLoginState(); });
})();
