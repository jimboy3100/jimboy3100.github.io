// @ts-check
/* shop-modal.js — Main SpecialDeals shop modal, CSS injection, tabs & dialog bindings.
 *
 * Extracted from skinsAndDeals.js (`SpecialDeals` + top-level shop bootstrap).
 *
 * Exposes on LM.shop and window:
 *   SpecialDeals(defaultTab)
 *   closeSpecialShopModal()
 *   LM.shop.bootstrap()
 */
(function () {
    'use strict';
    if (window._lmShopModalLoaded) return;
    window._lmShopModalLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _t(key: string, vars?: LmShopI18nVars): string {
        return typeof window._lmsdT === 'function' ? window._lmsdT(key, vars) : String(key);
    }

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _sdEscHtml(key: string, vars?: LmShopI18nVars): string {
        return typeof window._lmsdE === 'function' ? window._lmsdE(key, vars) : esc(_t(key, vars));
    }

    /* plain text for HTML (text or a quoted attribute value; html-escape.js loads before shop-modal.js) */
    if (!LM.utils || !LM.utils.escapeHtml) throw new Error('shop-modal.js: utils/html-escape.js loads first');
    var esc = LM.utils.escapeHtml;

    /** @param {string} tag @param {string} key @param {LmShopI18nVars} [vars] @param {boolean} [html] @returns {string} */
    function _msg(tag: string, key: string, vars?: LmShopI18nVars, html?: boolean): string {
        return typeof window.lmShopMsg === 'function' ? window.lmShopMsg(tag, key, vars, html) : _t(key, vars);
    }

    /** @returns {LmShopTheme} */
    function _theme(): LmShopTheme {
        return typeof window.getShopTheme === 'function'
            ? window.getShopTheme()
            : {
                mc: '#01d9cc', pc: '#00243e', pc2: '#002f52',
                tc: '#ffffff', tc2: '#8096a7', b1: '#018cf6',
                b1h: '#0176ce', b2: '#00b9e8', b3: '#8d5fe6',
                b4: '#bf00aa', b4h: '#a80096', btc: '#ffffff'
            };
    }

    /** @param {LmShopTheme} t */
    function injectShopStyles(t: LmShopTheme) {
        var prev = document.getElementById('skinShopStyles');
        if (prev) prev.remove();

        /* #200: the window has the main menu panel's look (ui-kit.js --lm-w-bg: the menu picture over
         * the panel colour; --lm-w-head: the title bar), as the other Legend Mod windows */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        var styleEl = document.createElement('style');
        styleEl.id = 'skinShopStyles';
        styleEl.textContent = [
            '#specialShopModal .modal-content { background: var(--lm-w-bg, ' + t.pc + ') !important; color: ' + t.tc + ' !important; border: 1px solid ' + t.pc2 + ' !important; border-top: 3px solid ' + t.mc + ' !important; border-radius:var(--lm-radius,6px) !important; box-shadow: 0 8px 32px rgba(0,0,0,0.5) !important; resize: both; overflow: hidden; min-width: 340px; min-height: 300px; }', // i18n-ok: CSS
            '#specialShopModal .modal-header { border-bottom: 1px solid ' + t.pc2 + '; min-height: 0; padding: 10px 52px 8px; text-align: center; position: relative; background: var(--lm-w-head, linear-gradient(180deg, ' + t.pc2 + ' 0%, ' + t.pc + ' 100%)); }', // i18n-ok: CSS
            '#CloseSpecialDeals { position: absolute; top: 6px; right: 10px; float: none; margin: 0 !important; z-index: 1050; opacity: 1; color: ' + t.tc2 + ' !important; font-size: 18px; line-height: 1; cursor: pointer; padding: 0; border: none; background: rgba(255,255,255,.05); transition: all 0.2s; outline: none; min-width: 28px; min-height: 28px; display: flex; align-items: center; justify-content: center; border-radius:var(--lm-radius,6px); font-weight: 400; }', // i18n-ok: CSS
            '#CloseSpecialDeals:hover { color: ' + t.tc + ' !important; background: rgba(255,255,255,.12); }', // i18n-ok: CSS
            '#FAQSpecialDeals { position: absolute; top: 6px; left: 10px; float: none; margin: 0 !important; min-width: 28px; min-height: 28px; display: flex; align-items: center; justify-content: center; border-radius:var(--lm-radius,6px); background: rgba(255,255,255,.05) !important; font-size: 14px !important; z-index: 1050; opacity: 0.85; color: ' + t.mc + ' !important; font-size: 18px; line-height: 1; cursor: pointer; padding: 2px 8px; border: none; transition: all 0.2s; outline: none; }', // i18n-ok: CSS
            '#FAQSpecialDeals:hover { opacity: 1; color: ' + t.mc + ' !important; transform: scale(1.15); filter: brightness(1.3); }', // i18n-ok: CSS
            '#specialShopModal .shop-tabs { display: flex; border-bottom: 2px solid ' + t.pc2 + '; margin: 0 -15px; padding: 0 15px; background: rgba(0,0,0,0.2); }',
            '#specialShopModal .shop-tab { flex: 1; text-align: center; padding: 10px 0; cursor: pointer; font-family: "Roboto Condensed", sans-serif; font-size: 14px; font-weight: 700; color: ' + t.tc2 + ' !important; border-bottom: 3px solid transparent; transition: all 0.2s; text-transform: uppercase; letter-spacing: 1px; }',
            '#specialShopModal .shop-tab:hover { color: ' + t.mc + ' !important; background: rgba(0,0,0,0.15); }',
            '#specialShopModal .shop-tab.active { color: ' + t.mc + ' !important; border-bottom-color: ' + t.mc + ' !important; background: rgba(0,0,0,0.1); }',
            '#specialShopModal .tab-pane { display: none; }',
            '#specialShopModal .tab-pane.active { display: block; }',
            '.active-skin-banner { display: flex; align-items: center; background: ' + t.pc2 + '; border: 1px solid ' + t.mc + '; border-radius:var(--lm-radius,6px); padding: 8px 12px; margin-bottom: 10px; }',
            '.active-skin-banner img { width: 44px; height: 44px; border-radius: 50%; margin-right: 12px; border: 2px solid ' + t.mc + '; object-fit: cover; background: ' + t.pc + '; }',
            '.active-skin-banner .info { flex: 1; }',
            '.active-skin-banner .info .title { font-size: 10px; color: ' + t.mc + '; text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px; }',
            '.active-skin-banner .info .name { font-size: 14px; font-weight: 700; color: ' + t.tc + '; font-family: "Roboto Condensed", sans-serif; }',
            '.active-skin-banner .unequip-btn { background: rgba(255,87,34,0.2); border: 1px solid ' + t.b4 + '; color: ' + t.b4 + '; padding: 4px 10px; font-size: 11px; font-weight: 700; border-radius:var(--lm-radius,6px); cursor: pointer; }',
            '.active-skin-banner .unequip-btn:hover { background: ' + t.b4 + '; color: ' + t.btc + '; }',
            '#skinSearchBar, #dealsSearchBar { width: 100%; padding: 8px 12px; margin-bottom: 10px; border: 1px solid ' + t.pc2 + '; border-radius:var(--lm-radius-s,4px); background: rgba(0,0,0,0.4); color: ' + t.tc + '; font-size: 14px; outline: none; box-sizing: border-box; }',
            '#skinSearchBar:focus, #dealsSearchBar:focus { border-color: ' + t.mc + '; box-shadow: 0 0 5px ' + t.mc + '44; }',
            '#skinSearchBar::placeholder, #dealsSearchBar::placeholder { color: ' + t.tc2 + '; }',
            '.skin-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; max-height: 50vh; overflow-y: auto; padding: 4px; }',
            '.skin-grid::-webkit-scrollbar { width: 6px; }',
            /* #146 LM-C05: the 300px minimum height no taller than the screen either (below 316px it beat the maximum) */
            '#specialShopModal .modal-content { max-height: calc(100vh - 16px); overflow-y: auto; min-width: min(340px, 100%); min-height: min(300px, calc(100vh - 16px)); }',
            '.skin-grid { max-height: min(50vh, max(160px, calc(100vh - 400px))); }',
            '@media (max-width: 480px) { .skin-filter-bar { flex-wrap: wrap; } .skin-filter-btn { white-space: normal; min-width: 0; } .shop-tab { letter-spacing: 0; font-size: 12px; } }',
            '.skin-grid::-webkit-scrollbar-track { background: rgba(0,0,0,0.2); border-radius:var(--lm-radius-s,4px); }',
            '.skin-grid::-webkit-scrollbar-thumb { background: ' + t.pc2 + '; border-radius:var(--lm-radius-s,4px); }',
            '.skin-grid::-webkit-scrollbar-thumb:hover { background: ' + t.tc2 + '; }',
            '.skin-card { position: relative; background: rgba(0,0,0,0.3); border: 2px solid rgba(255,255,255,0.1); border-radius:var(--lm-radius,6px); padding: 6px; text-align: center; cursor: pointer; transition: all 0.2s; overflow: hidden; height: 115px; box-sizing: border-box; }',
            '.skin-card:hover { border-color: ' + t.mc + '; transform: translateY(-2px); box-shadow: 0 4px 12px ' + t.mc + '33; }',
            '.skin-card.equipped { border-color: ' + t.b2 + ' !important; background: ' + t.b2 + '1e !important; box-shadow: 0 0 10px ' + t.b2 + '4d !important; }',
            '.skin-card.owned-card { border-color: ' + t.b3 + '66; background: ' + t.b3 + '0f; }',
            '.skin-card .equipped-badge { position: absolute; top: 4px; left: 4px; background: ' + t.b2 + '; color: #000; font-size: 8px; font-weight: 800; padding: 1px 5px; border-radius:var(--lm-radius,6px); text-transform: uppercase; z-index: 3; box-shadow: 0 1px 3px rgba(0,0,0,0.4); }',
            '.skin-card .owned-badge { position: absolute; top: 4px; left: 4px; background: ' + t.b3 + '; color: #000; font-size: 8px; font-weight: 800; padding: 1px 5px; border-radius:var(--lm-radius,6px); text-transform: uppercase; z-index: 3; box-shadow: 0 1px 3px rgba(0,0,0,0.4); }',
            '.skin-card .skin-cell-wrap { position: relative; width: 64px; height: 64px; margin: 2px auto; }',
            '.skin-card .skin-color { width: 64px; height: 64px; border-radius: 50%; position: absolute; top: 0; left: 0; border: 2px solid rgba(255,255,255,0.15); box-shadow: inset 0 0 10px rgba(0,0,0,0.3); }',
            '.skin-card img { width: 60px; height: 60px; border-radius: 50%; object-fit: cover; display: block; position: absolute; top: 2px; left: 2px; z-index: 1; }',
            '.skin-card .skin-name { font-size: 10px; color: ' + t.tc2 + '; font-family: "Roboto Condensed", sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }',
            '.skin-card .skin-price-tag { font-size: 10px; font-weight: 800; font-family: "Roboto Condensed", sans-serif; margin-top: 1px; text-align: center; }',
            '.skin-card:hover .skin-name { color: ' + t.tc + '; }',
            '.skin-card-actions { position: absolute; bottom: 0; left: 0; right: 0; display: flex; opacity: 0; transition: opacity 0.2s; }',
            '.skin-card:hover .skin-card-actions, .skin-card.equipped .skin-card-actions { opacity: 1; }',
            /* touch screens have no hover: the buttons stay tappable, so they are shown (a tap on an unseen Delete asked to delete the skin) */
            '@media (hover: none) { .skin-card-actions { opacity: 1; } }',
            '.skin-btn-equip { flex: 1; background: ' + t.b1 + '; color: ' + t.btc + '; border: none; padding: 4px 0; font-size: 10px; font-weight: 700; font-family: "Roboto Condensed", sans-serif; cursor: pointer; text-transform: uppercase; }',
            '.skin-card.equipped .skin-btn-equip { background: ' + t.b2 + '; color: #000; }',
            '.skin-btn-buy { flex: 1; background: ' + t.b3 + '; color: ' + t.btc + '; border: none; padding: 4px 0; font-size: 10px; font-weight: 700; font-family: "Roboto Condensed", sans-serif; cursor: pointer; text-transform: uppercase; }',
            '.skin-btn-buy:hover { background: ' + t.b3 + '; filter: brightness(1.2); }',
            '.skin-btn-owned { flex: 1; background: ' + t.b3 + '33; color: ' + t.b3 + '; border: none; padding: 4px 0; font-size: 10px; font-weight: 700; font-family: "Roboto Condensed", sans-serif; cursor: default; text-transform: uppercase; }',
            '.skin-stats { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding: 6px 0; border-top: 1px solid ' + t.pc2 + '; font-size: 12px; color: ' + t.tc2 + '; font-family: "Roboto Condensed", sans-serif; }',
            '.skin-stats span { color: ' + t.mc + '; font-weight: 700; }',
            '.skin-load-more { width: 100%; padding: 8px; margin-top: 8px; background: ' + t.b1 + '26; border: 1px solid ' + t.b1 + '4d; border-radius:var(--lm-radius-s,4px); color: ' + t.b1 + '; font-family: "Roboto Condensed", sans-serif; font-size: 13px; font-weight: 700; cursor: pointer; text-transform: uppercase; transition: all 0.2s; }',
            '.skin-load-more:hover { background: ' + t.b1 + '40; color: ' + t.mc + '; }',
            '#specialShopModal input.form-control, #specialShopModal select.form-control { background: ' + t.pc2 + ' !important; color: ' + t.tc + ' !important; border: 1px solid ' + t.pc2 + ' !important; }',
            '#specialShopModal #buy_starterpack { background: rgba(0,0,0,0.3); border: 1px solid ' + t.pc2 + '; border-left: 4px solid ' + t.mc + '; padding: 10px; border-radius:var(--lm-radius,6px); color: ' + t.tc + '; }',
            '#specialShopModal #buy_starterpack:hover { background: ' + t.mc + '26; border-color: ' + t.mc + '; }',
            '#specialShopModal #buy_starterpack h4, #specialShopModal #buy_starterpack h5 { color: ' + t.mc + '; }',
            '#specialShopModal #buy_starterpack:hover h4 { color: ' + t.mc + '; filter: brightness(1.3); }',
            '.skin-grid-loading { grid-column: 1/-1; text-align: center; padding: 40px; color: ' + t.tc2 + '; font-size: 13px; }',
            '.skin-grid-loading .spinner { display: inline-block; width: 28px; height: 28px; border: 3px solid ' + t.mc + '4d; border-top-color: ' + t.mc + '; border-radius: 50%; animation: skinSpin 0.8s linear infinite; margin-bottom: 8px; }',
            '@keyframes skinSpin { to { transform: rotate(360deg); } }',
            '.upload-drop-zone { border: 2px dashed ' + t.pc2 + '; border-radius:var(--lm-radius,6px); padding: 8px; margin-bottom: 8px; transition: all 0.2s; background: rgba(0,0,0,0.2); }',
            '.upload-drop-zone.drag-over { border-color: ' + t.mc + '; background: ' + t.mc + '14; }',
            '.upload-clear-btn { background: ' + t.b4 + '33; border: 1px solid ' + t.b4 + '; color: ' + t.b4 + '; padding: 3px 12px; font-size: 10px; font-weight: 700; border-radius:var(--lm-radius-s,4px); cursor: pointer; margin-top: 6px; }',
            '.upload-clear-btn:hover { background: ' + t.b4 + '; color: ' + t.btc + '; }',
            '.deal-card:hover { border-color: ' + t.mc + ' !important; background: ' + t.mc + '14 !important; }',
            '.deal-buy-btn:hover { background: ' + t.b1h + ' !important; transform: scale(1.05); }',
            '#dealsGrid::-webkit-scrollbar { width: 6px; }',
            '#dealsGrid::-webkit-scrollbar-track { background: rgba(0,0,0,0.2); border-radius:var(--lm-radius,6px); }',
            '#dealsGrid::-webkit-scrollbar-thumb { background: ' + t.pc2 + '; border-radius:var(--lm-radius,6px); }',
            '#dealsGrid::-webkit-scrollbar-thumb:hover { background: ' + t.tc2 + '; }'
        ].join('\n');
        document.head.appendChild(styleEl);
    }

    var configPopulateTimer = 0;
    function stopShopViewWork() {
        if (configPopulateTimer) clearTimeout(configPopulateTimer);
        configPopulateTimer = 0;
        if (typeof LM.shop.stopSkinGridImages === 'function') LM.shop.stopSkinGridImages();
        else if (window._skinShopImageObserver) {
            window._skinShopImageObserver.disconnect();
            window._skinShopImageObserver = null;
        }
        if (window._shopLoginCheckInterval) {
            clearInterval(window._shopLoginCheckInterval);
            window._shopLoginCheckInterval = null;
        }
        if (window._skinSearchTimer) {
            clearTimeout(window._skinSearchTimer);
            window._skinSearchTimer = null;
        }
        if (LM.shop && typeof LM.shop.stopLibrarySearch === 'function') {
            LM.shop.stopLibrarySearch();
        }
        if (typeof window._lmStopPromoRefresh === 'function') {
            window._lmStopPromoRefresh();
        } else if (LM.shop && typeof LM.shop._lmStopPromoRefresh === 'function') {
            LM.shop._lmStopPromoRefresh();
        }

    }

    function populateShopConfigChoices() {
        if (configPopulateTimer) clearTimeout(configPopulateTimer);
        configPopulateTimer = 0;
        if (window.GameConfiguration && window.GameConfiguration.gameConfig) {
            try { if (typeof window.populateLibConfig === 'function') window.populateLibConfig(); } catch (e) { console.warn('[Shop] populateLibConfig error:', e); }
        } else {
            var configOwner = document.getElementById('specialShopModal');
            var configTimer = setTimeout(function () {
                if (configPopulateTimer !== configTimer) return;
                configPopulateTimer = 0;
                if (!configOwner || document.getElementById('specialShopModal') !== configOwner ||
                    configOwner.style.display === 'none') return;
                try { if (typeof window.populateLibConfig === 'function') window.populateLibConfig(); } catch (e) { console.warn('[Shop] populateLibConfig error:', e); }
            }, 800);
            configPopulateTimer = configTimer;
        }
    }

    /* the border colour picker's popup (appended to the body by the plugin) closes with the window and on a tab change */
    function hideSkinColorPicker() {
        try { var p = $('#specialShopModal .legendSkinColor-picker'); if (p.length && p.data('colorpicker')) p.colorpicker('hide'); } catch (e) { }
    }

    function closeSpecialShopModal() {
        stopShopViewWork();
        hideSkinColorPicker();
        var modal = document.getElementById('specialShopModal');
        if (modal) {
            var activeElement = document.activeElement;
            if (activeElement && modal.contains(activeElement)) {
                /** @type {HTMLElement} */ ((activeElement) as HTMLElement).blur(); /* a focused element of the modal (HTML or SVG, both have blur) */
            }
        }

        $('#specialShopModal').hide().removeClass('in').attr('aria-hidden', 'true');
        $('body').removeClass('modal-open');

        var focusTarget = document.getElementById('lm-special-deals-btn') ||
                          document.getElementById('SpecialDealsBtn') ||
                          document.body;
        if (focusTarget && typeof focusTarget.focus === 'function') {
            focusTarget.focus({ preventScroll: true });
        }
    }

    /** @param {string} [defaultTab] skins (default), upload or deals @returns {false | void} false: the room has the shop off */
    function SpecialDeals(defaultTab?: string): false | void {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) { window._pendingShopTab = null; return false; }
        if (!defaultTab && window._pendingShopTab) defaultTab = window._pendingShopTab;
        window._pendingShopTab = null; defaultTab = defaultTab || 'skins';
        var existingShopModal = document.getElementById('specialShopModal');
        if (existingShopModal) {
            /* #200 review UI200-R01: the theme of now (it may have changed while the window was closed) */
            injectShopStyles(_theme());
            $('#specialShopModal').show().addClass('in').attr('aria-hidden', 'false'); $('body').addClass('modal-open');
            var configSelect = existingShopModal.querySelector<HTMLSelectElement>('#ss-select-agarVersionDestinations');
            if (configSelect && !configSelect.options.length) populateShopConfigChoices();
            if (typeof window.startShopLoginSync === 'function') window.startShopLoginSync();
            else if (typeof window.updateShopLoginState === 'function') window.updateShopLoginState();
            var requestedTab = $('#specialShopModal .shop-tab[data-tab="' + defaultTab + '"]');
            if (requestedTab.length) requestedTab.trigger('click');
            if (typeof window._lmStartPromoRefresh === 'function') window._lmStartPromoRefresh();
            return;
        }
        stopShopViewWork(); window._skinShopBuilt = false; window._dealsShopBuilt = false;
        window._lmSkinEncodeJobId = (window._lmSkinEncodeJobId || 0) + 1;
        if (typeof LM.shop.setProcessedSkinBuffer === 'function') LM.shop.setProcessedSkinBuffer(null);
        if (!window.agarioEncodedUID) { if (window.toastr) toastr.warning(_msg('shop', 'lmx.sd.uidNotReady')); return; }
        var t = _theme(), isDeals = (defaultTab === 'deals'), isUpload = (defaultTab === 'upload'), isSkins = (!isDeals && !isUpload);
        injectShopStyles(t);

        $('#helloContainer').after(
            '<div class="modal fade in" id="specialShopModal" aria-hidden="false" style="display: block;">' +
            '<div class="modal-backdrop fade in"></div>' +
            '<div class="modal-dialog" style="position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 560px; max-width: 90vw; margin: 0;">' +
            '<div class="modal-content">' +

            '<div id="CloseSpecialDeals2" class="modal-header">' +
            '<button id="CloseSpecialDeals" type="button" class="close" title="' + _sdEscHtml('close') + '" data-i18n-title="close" onclick="window.closeSpecialShopModal(); return false;"><span aria-hidden="true">&times;</span><span class="sr-only" data-i18n="close">' + _sdEscHtml('close') + '</span></button>' +
            '<button id="FAQSpecialDeals" type="button" class="close" title="' + _sdEscHtml('lmx.sd.helpFaq') + '" data-i18n-title="lmx.sd.helpFaq"><span aria-hidden="true"><b>?</b></span><span class="sr-only" data-i18n="help">' + _sdEscHtml('help') + '</span></button>' +
            '<h4 class="modal-title" style="font-weight: 700; color: ' + esc(t.mc) + '; font-size: 16px; letter-spacing: 1px; text-transform: uppercase;">' +
            (isDeals
                ? '<i class="fa fa-briefcase"></i> <span data-i18n="lmx.sd.titleDeals">' + _sdEscHtml('lmx.sd.titleDeals') + '</span>'
                : (isUpload
                    ? '<i class="fa fa-upload"></i> <span data-i18n="lmx.sd.tabUpload">' + _sdEscHtml('lmx.sd.tabUpload') + '</span>'
                    : '<i class="fa fa-paint-brush"></i> <span data-i18n="lmx.sd.tabSkins">' + _sdEscHtml('lmx.sd.tabSkins') + '</span>')) +
            '</h4>' +
            '</div>' +

            '<div class="shop-tabs">' +
            '<div class="' + (isSkins ? 'shop-tab active' : 'shop-tab') + '" data-tab="skins"><i class="fa fa-paint-brush"></i> <span data-i18n="lmx.sd.tabSkins">' + _sdEscHtml('lmx.sd.tabSkins') + '</span></div>' +
            '<div class="' + (isUpload ? 'shop-tab active' : 'shop-tab') + '" data-tab="upload"><i class="fa fa-upload"></i> <span data-i18n="lmx.sd.tabUpload">' + _sdEscHtml('lmx.sd.tabUpload') + '</span></div>' +
            '<div class="' + (isDeals ? 'shop-tab active' : 'shop-tab') + '" data-tab="deals"><i class="fa fa-briefcase"></i> <span data-i18n="lmx.sd.tabDeals">' + _sdEscHtml('lmx.sd.tabDeals') + '</span></div>' +
            '</div>' +

            '<div class="' + (isSkins ? 'tab-pane active' : 'tab-pane') + '" id="tab-skins">' +
                '<div class="modal-body">' +
                '<div class="active-skin-banner" id="activeSkinBanner">' +
                '<img id="activeSkinImg" src="" alt="' + _sdEscHtml('lmx.sd.activeSkin') + '" data-i18n-alt="lmx.sd.activeSkin" onerror="this.src=\'https://www.legendmod.ml/LMexpress/assets/icons/icondeal2.png\'">' +
                '<div class="info">' +
                '<div class="title">&#x2714; <span data-i18n="lmx.sd.equipped">' + _sdEscHtml('lmx.sd.equipped') + '</span></div>' +
                '<div class="name" id="activeSkinName">' + _sdEscHtml('lmx.sd.noneDefault') + '</div>' +
                '</div>' +
                '<button class="unequip-btn" id="unequipSkinBtn" onclick="unequipSkin();"><span data-i18n="lmx.sd.unequip">' + _sdEscHtml('lmx.sd.unequip') + '</span></button>' +
                '</div>' +
                '<div class="skin-filter-bar" style="display: flex; gap: 6px; margin-bottom: 10px;">' +
                '<button class="btn btn-xs skin-filter-btn active" data-filter="all" style="flex: 1; background: ' + esc(t.b1) + '; color: ' + esc(t.btc) + '; font-weight: 700; border: none; padding: 6px 0; border-radius:var(--lm-radius-s,4px);">' + _sdEscHtml('lmx.sd.allSkinsN', ['955+']) + '</button>' +
                '<button class="btn btn-xs skin-filter-btn" data-filter="owned" style="flex: 1; background: rgba(255,255,255,0.1); color: ' + esc(t.tc2) + '; font-weight: 700; border: 1px solid ' + esc(t.pc2) + '; padding: 6px 0; border-radius:var(--lm-radius-s,4px);">&#x2B50; ' + _sdEscHtml('lmx.sd.ownedSkins') + '</button>' +
                '<button class="btn btn-xs skin-filter-btn" data-filter="new" title="' + _sdEscHtml('lmx.sd.newSkinsTip') + '" data-i18n-title="lmx.sd.newSkinsTip" style="flex: 1; background: rgba(255,255,255,0.1); color: ' + esc(t.tc2) + '; font-weight: 700; border: 1px solid ' + esc(t.pc2) + '; padding: 6px 0; border-radius:var(--lm-radius-s,4px);">&#x1F195; ' + _sdEscHtml('lmx.sd.newSkins') + '</button>' +
                '<button class="btn btn-xs btn-warning" id="checkForOffersBtn" onclick="window._lmCheckForOffersManual()" title="' + _sdEscHtml('lmx.sd.offersTip') + '" data-i18n-title="lmx.sd.offersTip" style="flex: 0 0 auto; font-weight: 700; padding: 6px 10px; border-radius:var(--lm-radius-s,4px); font-size: 11px; cursor: pointer;">&#x1F514; <span data-i18n="lmx.sd.offers">' + _sdEscHtml('lmx.sd.offers') + '</span></button>' +
                '</div>' +
                '<input type="text" id="skinSearchBar" placeholder="&#x1F50D; ' + _sdEscHtml('lmx.sd.search') + '">' +
                '<div class="skin-grid" id="skinGrid"></div>' +
                '<div class="skin-stats"></div>' +
                '<button type="button" class="skin-load-more" id="skinLoadMore" style="display:none;">' + _sdEscHtml('lmx.sd.more') + '</button>' +
                '</div>' +
            '</div>' +

            '<div class="' + (isUpload ? 'tab-pane active' : 'tab-pane') + '" id="tab-upload">' +
                '<div class="modal-body" style="text-align: center;">' +
                '<h5 style="color: ' + esc(t.mc) + '; font-weight: 700; margin-top: 0;"><span data-i18n="lmx.sd.uploadTitle">' + _sdEscHtml('lmx.sd.uploadTitle') + '</span></h5>' +
                '<div id="userDnaBalanceDisplay" style="font-size: 12px; color: ' + esc(t.mc) + '; font-weight: 700; margin-bottom: 8px; background: rgba(0,0,0,0.3); display: inline-block; padding: 3px 10px; border-radius:var(--lm-radius,6px); border: 1px solid ' + esc(t.mc) + '4d;">🧬 <span data-i18n="lmx.sd.dnaLabel">' + _sdEscHtml('lmx.sd.dnaLabel') + '</span> <span id="dnaCountModal">0</span> &nbsp;|&nbsp; 💰 <span data-i18n="lmx.sd.coinsLabel">' + _sdEscHtml('lmx.sd.coinsLabel') + '</span> <span id="coinsCountModal">0</span></div>' +
                '<div class="upload-drop-zone" id="uploadDropZone">' +
                '<p style="color: ' + esc(t.tc2) + '; font-size: 11px; margin-bottom: 12px;"><span data-i18n="lmx.sd.uploadInfo">' + _sdEscHtml('lmx.sd.uploadInfo') + '</span></p>' +
                '<div style="display: flex; gap: 8px; margin-bottom: 12px; max-width: 360px; margin-left: auto; margin-right: auto;">' +
                '<input id="legendSkinNameModal" class="form-control" placeholder="' + _sdEscHtml('lmx.sd.skinNamePh') + '" data-i18n-placeholder="lmx.sd.skinNamePh" style="width: 55%;" maxlength="15" required aria-required="true" autocomplete="off">' +
                /* the skin's border colour: the picker swatch and a HEX field always shown (a player's request 2026-12-15:
                 * type an exact colour); both write the one value uploaded (#legendSkinColorModal). The picker owns only
                 * that value (its input option), and the generic HEX field of the pickers' popups stays out (data-lm-own-hex).
                 * #271 SC-R06: no maxlength, so a longer paste (#FF573380) is seen whole and refused, never cut to a colour */
                '<div class="input-group legendSkinColor-picker" data-lm-own-hex="1" style="width: 45%; display: flex;">' +
                '<input id="legendSkinColorModal" type="hidden" value="#FFFF00">' +
                '<span class="input-group-addon" style="cursor:pointer; background: ' + esc(t.pc) + '; border: 1px solid ' + esc(t.pc2) + '; border-radius:var(--lm-radius-s,4px);"><i style="background-color: #FFFF00;"></i></span>' +
                '<input id="legendSkinColorHex" type="text" class="form-control" value="#FFFF00" spellcheck="false" autocomplete="off" aria-describedby="legendSkinColorMsg" style="min-width: 0; font-family: monospace; text-transform: uppercase;">' +
                '</div>' +
                '</div>' +
                '<label for="legendSkinColorHex" style="display: block; font-size: 11px; font-weight: 400; margin: -8px 0 0; color: ' + esc(t.tc2) + ';"><span data-i18n="lmx.sd.hexColor">' + _sdEscHtml('lmx.sd.hexColor') + '</span></label>' +
                '<div id="legendSkinColorMsg" role="status" aria-live="polite" style="font-size: 11px; min-height: 0; margin-bottom: 8px; color: #d9534f;"></div>' +
                '<p style="font-size: 11px; margin: 0 auto 8px; max-width: 360px; color: ' + esc(t.tc2) + ';" data-i18n="lmx.sd.mobileBorderNotice">' + _sdEscHtml('lmx.sd.mobileBorderNotice') + '</p>' +
                '<div style="font-size: 11px; max-width: 360px; margin: 0 auto 8px; color: ' + esc(t.tc2) + ';">' +
                '<label for="legendSkinEmbedBorder"><input type="checkbox" id="legendSkinEmbedBorder" aria-describedby="legendSkinEmbedBorderHelp"> <span data-i18n="lmx.sd.embedBorder">' + _sdEscHtml('lmx.sd.embedBorder') + '</span></label>' +
                '<div id="legendSkinEmbedBorderHelp" data-i18n="lmx.sd.embedBorderHelp">' + _sdEscHtml('lmx.sd.embedBorderHelp') + '</div>' +
                '<button type="button" class="btn btn-sm" id="legendApplyImageBorder" style="background: ' + esc(t.b2) + '; color: ' + esc(t.btc) + '; margin-top: 4px;"><span data-i18n="lmx.sd.applyImageBorder">' + _sdEscHtml('lmx.sd.applyImageBorder') + '</span></button></div>' +
                '<div style="text-align: center; margin-bottom: 12px;">' +
                '<canvas id="legendCanvasModal" width="512" height="512" style="width: 140px; height: 140px; border-radius: 50%; border: 3px solid #FFFF00; background-color: #000; box-shadow: 0 0 12px ' + esc(t.mc) + '4d;"></canvas>' +
                '</div>' +
                '<label for="legendUploadInputModal" class="btn" id="legendChooseFileBtn" style="background: ' + esc(t.b2) + '; color: ' + esc(t.btc) + '; margin-bottom: 8px; width: 220px; font-weight: 800; font-size: 12px; border: none; border-radius:var(--lm-radius,6px); padding: 8px 16px; cursor: pointer; text-transform: uppercase; letter-spacing: 0.5px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); transition: all 0.2s; display: inline-block;">&#x1F4C2; <span data-i18n="lmx.sd.chooseFile">' + _sdEscHtml('lmx.sd.chooseFile') + '</span></label>' +
                '<input type="file" id="legendUploadInputModal" accept="image/*" style="display:none;" />' +
                '<div style="display: flex; gap: 4px; max-width: 320px; margin: 0 auto 8px; align-items: center;">' +
                '<input type="text" id="legendSkinUrlInput" class="form-control" placeholder="' + _sdEscHtml('lmx.sd.urlPh') + '" data-i18n-placeholder="lmx.sd.urlPh" style="flex: 1; height: 32px; font-size: 11px; border: 1px solid ' + esc(t.pc2) + '; background: rgba(0,0,0,0.3); color: ' + esc(t.tc) + ';">' +
                '<button id="legendLoadUrlBtn" class="btn" style="background: ' + esc(t.b2) + '; color: ' + esc(t.btc) + '; font-weight: 800; font-size: 11px; border: none; border-radius:var(--lm-radius,6px); padding: 6px 14px; white-space: nowrap; cursor: pointer; text-transform: uppercase; letter-spacing: 0.5px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); transition: all 0.2s;"><span data-i18n="lmx.sd.load">' + _sdEscHtml('lmx.sd.load') + '</span></button>' +
                '</div>' +
                '<button id="legendSaveBtnModal" class="btn" disabled style="background: ' + esc(t.b2) + '; color: ' + esc(t.btc) + '; width: 220px; font-weight: 800; font-size: 12px; border: none; border-radius:var(--lm-radius,6px); padding: 8px 16px; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.5px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); transition: all 0.2s;">' + (typeof window.getSkinUploadButtonLabel === 'function' ? esc(window.getSkinUploadButtonLabel()) : _sdEscHtml('lmx.sd.uploadBuy')) + '</button>' +
                '<br><button id="legendClearBtn" class="upload-clear-btn" style="display:none;">&#x2716; <span data-i18n="lmx.sd.clearImage">' + _sdEscHtml('lmx.sd.clearImage') + '</span></button>' +
                '<div id="legendStatusModal" style="font-size: 11px; margin-top: 6px; color: ' + esc(t.tc2) + ';">' + _sdEscHtml('lmx.sd.uploadHint') + '</div>' +
                '</div>' +
                '</div>' +
            '</div>' +

            '<div class="' + (isDeals ? 'tab-pane active' : 'tab-pane') + '" id="tab-deals">' +
                '<div class="modal-body">' +
                '<div id="dealsBalanceBar" style="font-size: 12px; color: ' + esc(t.mc) + '; font-weight: 700; margin-bottom: 10px; background: rgba(0,0,0,0.3); text-align: center; padding: 5px 12px; border-radius:var(--lm-radius,6px); border: 1px solid ' + esc(t.mc) + '4d;">' +
                '🧬 <span data-i18n="lmx.sd.dnaLabel">' + _sdEscHtml('lmx.sd.dnaLabel') + '</span> <span id="dealsDnaCount">0</span> &nbsp;|&nbsp; 💰 <span data-i18n="lmx.sd.coinsLabel">' + _sdEscHtml('lmx.sd.coinsLabel') + '</span> <span id="dealsCoinsCount">0</span></div>' +
                '<input type="text" id="dealsSearchBar" placeholder="&#x1F50D; ' + _sdEscHtml('lmx.sd.search') + '">' +
                '<div id="dealsGrid" style="max-height: 260px; overflow-y: auto; margin-bottom: 10px;"></div>' +
                '<details style="margin-top: 8px; border-top: 1px solid ' + esc(t.pc2) + '; padding-top: 8px;">' +
                '<summary style="cursor: pointer; color: ' + esc(t.tc2) + '; font-size: 12px; font-weight: 700;">⚙️ <span data-i18n="lmx.sd.advanced">' + _sdEscHtml('lmx.sd.advanced') + '</span></summary>' +
                '<div style="margin-top: 8px;">' +
                '<input type="text" class="form-control" id="agario_uid_input" placeholder="' + _sdEscHtml('lmx.sd.encodedUid') + '" data-i18n-placeholder="lmx.sd.encodedUid" style="width: 85%; display: inline-block; margin-bottom: 6px;">' +
                '<div class="custom-checkbox" style="display: inline-block; margin-left: 10px; vertical-align: sub;"> <span data-i18n="lmx.sd.friendUid">' + _sdEscHtml('lmx.sd.friendUid') + '</span> <input id="checkBoxLockUID" type="checkbox" style="width: 20px; height: 20px"><label for="cb1"></label></div>' +
                '<div style="display: flex; gap: 6px; margin-bottom: 6px;">' +
                '<select id="BuyDealCurrency" class="form-control" style="width: 25%;"><option value="USD">USD</option><option value="EUR">EUR</option></select>' +
                '<select id="ss-select-agarVersionDestinations" class="form-control" style="width: 35%;"></select>' +
                '<span style="color: ' + esc(t.tc2) + '; font-size: 11px; line-height: 34px;">' + esc(Premadeletter117) + '</span>' +
                '</div>' +
                '<input type="text" class="form-control" id="GameConfigurationUrl" value="' + esc(window.MiniclipConfigDestination) + '" placeholder="GameConfiguration.json URL" style="width: 100%; margin-bottom: 6px;">' + // i18n-ok: JSON key
                '<p class="alert-warning text-center" style="font-size: 11px; padding: 6px; border-radius:var(--lm-radius-s,4px);">' + esc(Premadeletter116) + '<br>UID: <span class="alert-success" id="exp-uid" style="font-size: 2px;">' + esc(window.agarioEncodedUID) + '</span> <font color="red" onclick=copy(window.agarioEncodedUID);><b><u>' + esc(Premadeletter114) + '</u></b></font></p>' + // i18n-ok: "UID" is the same technical term in every language
                '</div>' +
                '</details>' +
                '</div>' +
            '</div>' +

            '</div></div></div>'
        );

        $('#specialShopModal .skin-stats').html(_sdEscHtml('lmx.sd.statsLine', ['\u0001', '\u0002']).replace('\u0001', '<span id="skinCount">0</span>').replace('\u0002', '<span id="skinTotal">0</span>'));

        $('#agario_uid_input').val(window.agarioEncodedUID);

        /* the colour the skin's metadata gets for #RRGGBB ('' when not valid): application.skinMetaColorHex, the upload's own rule */
        var skinColorMeta = function (hex: string): string {
            var A = window.application;
            if (A && typeof A.skinMetaColorHex === 'function') return A.skinMetaColorHex(hex);
            return /^#[0-9A-F]{6}$/i.test(hex) ? hex.toUpperCase() : '';
        };
        /* the field's state: valid (no mark), not valid (red edge, aria-invalid, the inline error) */
        var skinColorMark = function (ok: boolean) {
            var f = $('#legendSkinColorHex');
            if (ok) f.css('border-color', '').removeAttr('aria-invalid');
            else f.css('border-color', '#d9534f').attr('aria-invalid', 'true');
        };
        /* the one place the skin colour is set: the value uploaded, the preview border, the swatch and the HEX field. The
         * colour uploaded is shown as it is (black is #000001, application.skinMetaColorHex), with one line saying so */
        var skinColorUsed = '#FFFF00';
        var skinColorSet = function (hex: string, fromField: boolean) {
            var want = hex.toUpperCase(), used = skinColorMeta(want);
            if (!used) return;
            skinColorUsed = used;
            $('#legendSkinColorModal').val(used);
            var embed = document.getElementById('legendSkinEmbedBorder') as HTMLInputElement | null;
            $('#legendCanvasModal').css('border-color', embed && embed.checked ? '#000001' : used);
            $('.legendSkinColor-picker .input-group-addon i').css('background-color', used);
            if (!fromField) { $('#legendSkinColorHex').val(used); skinColorMark(true); }
            $('#legendSkinColorMsg').css('color', String(t.tc2)).html(used !== want ? _sdEscHtml('lmx.sd.hexBlack') : '');
        };
        /* a change the field itself asked for (its setValue below) leaves the field as typed; any other change (a drag,
         * also with the field focused) writes the field */
        var skinColorTyping = false;
        var picker = $('.legendSkinColor-picker').colorpicker({ format: 'hex', input: '#legendSkinColorModal' }).on('changeColor.colorpicker', /** @param {{ color: { toHex(): string } }} e the colorpicker event */ function (e: { color: { toHex(): string } }) {
            skinColorSet(e.color.toHex(), skinColorTyping);
        }).on('hidePicker.colorpicker', function () {
            /* #271 SC-R05: the plugin's hide() writes its own colour again (lowercase, black as #000000) without a
             * changeColor: the value uploaded and the swatch go back to the colour in use; the field and its mark stay */
            $('#legendSkinColorModal').val(skinColorUsed);
            $('.legendSkinColor-picker .input-group-addon i').css('background-color', skinColorUsed);
        });
        /* typed HEX (#RGB or #RRGGBB, the # optional): a valid colour is used at once. One that is not valid stays in the
         * field as typed and marked (the last valid colour stays the one uploaded) until it is corrected or the picker
         * sets another colour: an upload is refused while it is marked (shop-uploader) */
        $('#legendSkinColorHex').on('input', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
            var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(this.value.trim());
            if (!m) { skinColorMark(false); $('#legendSkinColorMsg').css('color', '#d9534f').html(_sdEscHtml('lmx.sd.hexInvalid')); return; }
            var h = m[1]!;
            if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
            skinColorMark(true);
            skinColorSet('#' + h, true);
            skinColorTyping = true;
            /* the colour as typed: the picker's echo sets the same (black: #000001 with its line) */
            try { picker.colorpicker('setValue', '#' + h); } catch (e) { } finally { skinColorTyping = false; }
        }).on('keydown', /** @this {HTMLInputElement} */ function (this: HTMLInputElement, e: { key?: string; preventDefault(): void }) {
            /* Enter takes a valid colour (leaves the field), nothing else (no upload) */
            if (e.key === 'Enter') { e.preventDefault(); if (this.getAttribute('aria-invalid') !== 'true') this.blur(); }
        }).on('blur', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
            /* a valid colour is shown as it is uploaded (#ABC as #AABBCC); one not valid stays as typed */
            if (this.getAttribute('aria-invalid') !== 'true') $(this).val(String($('#legendSkinColorModal').val() || '#FFFF00').toUpperCase());
        });

        if (typeof window.LoadGameConfiguration === 'function') {
            window.LoadGameConfiguration();
        }

        var $dlg = $('#specialShopModal .modal-dialog');
        if ($.fn['draggable']) {
            $dlg.draggable({
                handle: '.modal-header',
                cancel: '.close, button, a',
                containment: 'window',
                start: /** @this {HTMLElement} @param {Event} _event @param {{ position: { top: number, left: number } }} ui jQuery UI's drag state */ function (this: HTMLElement, _event: Event, ui: { position: { top: number, left: number } }) {
                    var el = $(this);
                    if (el.css('transform') && el.css('transform') !== 'none') {
                        var rect = (el[0] as HTMLElement).getBoundingClientRect(); /* el is $(this), the dialog */
                        el.css({ top: rect.top + 'px', left: rect.left + 'px', transform: 'none' });
                        ui.position.top = rect.top;
                        ui.position.left = rect.left;
                    }
                }
            });
        }
        if ($.fn['resizable']) {
            /* #146 LM-C05: the bounds of the screen of the moment (taken again as a resize starts, so
             * after a rotation too), the minimum never above the maximum (at 320x280 it was 340x300
             * against 280x240) */
            var sizeBounds = function () {
                var maxW = Math.max(160, Math.min(window.innerWidth - 40, 900)), maxH = Math.max(160, window.innerHeight - 40);
                return { minWidth: Math.min(340, maxW), minHeight: Math.min(300, maxH), maxWidth: maxW, maxHeight: maxH };
            };
            $dlg.resizable(Object.assign(sizeBounds(), {
                handles: 'se',
                start: function (this: HTMLElement) {
                    $(this).resizable('option', sizeBounds());
                    var el = $(this);
                    if (el.css('transform') && el.css('transform') !== 'none') {
                        var rect = (el[0] as HTMLElement).getBoundingClientRect(); /* el is $(this), the dialog */
                        el.css({ top: rect.top + 'px', left: rect.left + 'px', transform: 'none' });
                    }
                }
            }));
        }

        populateShopConfigChoices();

        if (typeof window.startShopLoginSync === 'function') {
            window.startShopLoginSync();
        }

        $('#specialShopModal').on('hidden.bs.modal', function (this: HTMLElement) {
            if (document.getElementById('specialShopModal') === this && this.style.display === 'none') stopShopViewWork();
        });

        if (typeof LM.shop.bindShopUploaderEvents === 'function') {
            LM.shop.bindShopUploaderEvents();
        }

        $(document).off('click', '#specialShopModal .shop-tab').on('click', '#specialShopModal .shop-tab', /** @this {HTMLElement} @param {Event} e */ function (this: HTMLElement, e: Event) {
            e.preventDefault();
            e.stopPropagation();
            var tab = $(this).attr('data-tab') || $(this).data('tab');
            hideSkinColorPicker();
            $('#specialShopModal .shop-tab').removeClass('active');
            $(this).addClass('active');
            $('#specialShopModal .tab-pane').removeClass('active');
            $('#specialShopModal #tab-' + tab).addClass('active');

            var headerTitle = $('#specialShopModal .modal-title');
            if (tab === 'deals') {
                headerTitle.html('<i class="fa fa-briefcase"></i> <span data-i18n="lmx.sd.titleDeals">' + _sdEscHtml('lmx.sd.titleDeals') + '</span>');
            } else if (tab === 'upload') {
                headerTitle.html('<i class="fa fa-upload"></i> <span data-i18n="lmx.sd.tabUpload">' + _sdEscHtml('lmx.sd.tabUpload') + '</span>');
            } else {
                headerTitle.html('<i class="fa fa-paint-brush"></i> <span data-i18n="lmx.sd.tabSkins">' + _sdEscHtml('lmx.sd.tabSkins') + '</span>');
            }

            if (tab !== 'skins' && typeof LM.shop.stopSkinGridImages === 'function') LM.shop.stopSkinGridImages();
            if (tab === 'skins') {
                if (!window.GameConfiguration || !window.GameConfiguration.gameConfig) {
                    if (typeof window.LoadGameConfiguration === 'function') window.LoadGameConfiguration();
                } else if (!window._skinShopBuilt) {
                    if (typeof window.populateSkins === 'function') window.populateSkins();
                } else {
                    if (typeof window.resumeSkinGridImages === 'function') window.resumeSkinGridImages();
                    if (typeof window.updateEquippedSkinUI === 'function') window.updateEquippedSkinUI();
                }
            }
            if (tab === 'upload') {
                if (typeof window.updateUploadBalance === 'function') window.updateUploadBalance();
                var mainSkinUrl = $('#skin').val() as string; /* #skin is a text <input> */
                if (mainSkinUrl && mainSkinUrl.length > 5 && !$('#legendSkinUrlInput').val()) {
                    $('#legendSkinUrlInput').val(mainSkinUrl);
                }
            }
            if (tab === 'deals') {
                if (!window._dealsShopBuilt && typeof window.populateDealsGrid === 'function') {
                    window.populateDealsGrid();
                }
                if (typeof window.updateDealsBalance === 'function') window.updateDealsBalance();
            }
            if (typeof window.updateShopLoginState === 'function') window.updateShopLoginState();
        });

        if (defaultTab) {
            $('#specialShopModal .shop-tab[data-tab="' + defaultTab + '"]').trigger('click');
        }

        if (typeof window._lmStartPromoRefresh === 'function') {
            window._lmStartPromoRefresh();
        }

        /* a version or URL picked here changes the config source through its one owner (setConfigSource,
         * shop-config-loader.js, loaded with this file by skinsAndDeals.js; #266 FX-SHOP-11 / FX-SHOP-12) */
        var setSource = function (url: string, loadingHtml: string): void {
            var grid = document.getElementById('dealsGrid');
            if (grid) {
                grid.innerHTML = '<div style="text-align: center; color: ' + esc(_theme().tc2) + '; padding: 20px;"><i class="fa fa-spinner fa-spin fa-2x"></i><br><br>' + loadingHtml + '</div>';
            }
            if (window.LM && window.LM.shop && typeof window.LM.shop.setConfigSource === 'function') window.LM.shop.setConfigSource(url);
        };

        $('#ss-select-agarVersionDestinations').change(function () {
            var selectedVer = $('#ss-select-agarVersionDestinations').val();
            var newUrl = window.LM_CONFIG_CDN + '/' + selectedVer + 'GameConfiguration.json';
            $('#GameConfigurationUrl').val(newUrl);
            setSource(newUrl, _sdEscHtml('lmx.sd.loadingVersion', [selectedVer]));
        });

        $('#GameConfigurationUrl').blur(function () {
            var newUrl = $('#GameConfigurationUrl').val();
            if (!newUrl || newUrl === window.MiniclipConfigDestination) return;
            setSource(String(newUrl), _sdEscHtml('lmx.sd.loadingCustom'));
        });

        $(document).off('click', '#CloseSpecialDeals, #specialShopModal .modal-backdrop')
            .on('click', '#CloseSpecialDeals, #specialShopModal .modal-backdrop', /** @param {Event} [e] */ function (e?: Event) {
                if (e) {
                    e.preventDefault();
                    e.stopPropagation();
                }
                closeSpecialShopModal();
            });

        /* the Hotkeys window's "Close window" key (#233), through the shared window controller on the close route for
         * the page's life (LM.ui.windowControl, modal-chrome.js, #266 FX-UI-19), each with its own rule:
         * - the newest sub-window first (a skin pack, the deal's or the skin's Buy confirmation, shop-buy-skin.js):
         *   Esc closed the shop under it and left it open over the game with a working Buy button;
         * - then the special shop while it is shown (the press goes on, as before) */
        var lmUi = window.LM && window.LM.ui;
        if (!window._lmShopSubEsc && lmUi && typeof lmUi.windowControl === 'function') {
            window._lmShopSubEsc = true;
            var subOf = function (): HTMLElement | null { return ($('#skin-packs-modal, #deal-buy-confirm-modal, #skin-confirm-modal').last()[0] as HTMLElement | undefined) || null; };
            /* #276 A6-IN-04: the payment risk confirmation (shop-payment.js, opened over the shop later, its own controller
             * after these on the route) takes the press first: Esc closed the shop under it and left it open */
            var noRisk = function (): boolean { return !document.getElementById('iap-beta-risk-modal'); };
            lmUi.windowControl({ root: subOf, shown: function () { return true; }, close: function () { $(subOf() as HTMLElement).remove(); }, accept: noRisk, stack: false }).listen();
            lmUi.windowControl({
                root: function () { return document.getElementById('specialShopModal'); },
                shown: function () { return $('#specialShopModal').is(':visible'); },
                close: function () { closeSpecialShopModal(); },
                accept: noRisk, stack: false, passOn: true
            }).listen();
        }

        $('#FAQSpecialDeals').off('click').on('click', /** @param {Event} [e] */ function (e?: Event) {
            if (e) e.stopPropagation();
            window.open(typeof window.lmThemeUrl === 'function' ? window.lmThemeUrl('https://www.legendmod.ml/LMexpress/olddeals.html') : 'https://www.legendmod.ml/LMexpress/olddeals.html', '_blank');
        });

        $('#agario_uid_input').blur(function () {
            if (($('#agario_uid_input').val() as string).length > 50) { /* a text <input> */
                /** @type {HTMLInputElement} */ ((document.getElementById('checkBoxLockUID')) as HTMLInputElement).checked = true; /* the shop markup has it */
                toastr['info'](Premadeletter92).css('width', '250px');
                $('#exp-uid').text($('#agario_uid_input').val());
            } else {
                /** @type {HTMLInputElement} */ ((document.getElementById('checkBoxLockUID')) as HTMLInputElement).checked = false;
                toastr['info'](Premadeletter93).css('width', '210px');
                $('#exp-uid').text(window.agarioEncodedUID);
            }
        });

        $('#checkBoxLockUID').change(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
            if (this.checked) {
                var manualUID = String($('#agario_uid_input').val() || '').trim();
                if (manualUID.length > 10) {
                    $('#exp-uid').text(manualUID);
                    toastr['info'](_sdEscHtml('lmx.sd.usingFriendUid')).css('width', '250px');
                } else {
                    this.checked = false;
                    toastr['warning'](_sdEscHtml('lmx.sd.enterValidUid')).css('width', '210px');
                }
            } else {
                $('#exp-uid').text(window.agarioEncodedUID);
                toastr['info'](_sdEscHtml('lmx.sd.usingOwnUid')).css('width', '250px');
            }
        });

        $('#ss-select-purchases').on('change', /** @this {HTMLSelectElement} */ function (this: HTMLSelectElement) {
            $('.xpmt-skins2').css('background-image', '');
            $('.xpmt-skins').css('background-image', '');
            console.log(this.value);
            if (typeof window.findSDescription === 'function') window.findSDescription();
            var optText: string = $('#ss-select-purchases option:selected').text();
            if (optText.includes('dna') && !optText.includes('coins')) {
                $('.xpmt-money-stack').text(optText.substr(0, optText.indexOf('_')) + ' DNA');
            } else {
                $('.xpmt-money-stack').text(optText.substr(0, optText.indexOf('_')) + ' C');
            }
            $('#dealcost').text(optText.split('=').pop());

            var textcropped1 = optText.split('1_skin_').pop() as string; /* split() gives at least one part */
            var textcropped2 = optText;
            if (textcropped2.split('1_skin_', 2)[1]) {
                textcropped2 = 'skin_' + textcropped2.split('1_skin_', 2)[1].slice(0, -1);
            }
            textcropped1 = 'skin_' + textcropped1.substr(0, textcropped1.indexOf(' ')).replace(' ', '');
            textcropped1 = textcropped1.charAt(0) + textcropped1.slice(1);

            var modalGc: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
            var skinsList = modalGc['Gameplay - Equippable Skins'] || [];
            var i;
            for (i = 0; i < skinsList.length; i++) {
                if (skinsList[i]['productId'] == textcropped1) {
                    textcropped1 = skinsList[i]['image'];
                }
            }
            for (i = 0; i < skinsList.length; i++) {
                if (skinsList[i]['productId'] == textcropped2) {
                    textcropped2 = skinsList[i]['image'];
                }
            }
            if (textcropped1 == 'skin_jade_dragon') {
                textcropped1 = 'skin_Journey_JadeDragon.png';
            }
            if (textcropped2 && !textcropped2.includes('skin_')) {
                $('.xpmt-skins').css('background-image', 'url(' + window.MiniclipDestination + 'Blueberry_Face.png )'); // i18n-ok: filename
            } else if (textcropped2 && textcropped2.includes('skin_')) {
                $('.xpmt-skins').css('background-image', 'url("' + window.LM_CONFIG_CDN + '/' + window.agarversion + textcropped2 + '")');
            }
            $('.xpmt-skins2').css('background-image', 'url("' + window.LM_CONFIG_CDN + '/' + window.agarversion + textcropped1 + '")');
        });
    }

    function bootstrap() {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) {
            window._pendingShopTab = null;
            return;
        }
        if (window._specialDealsScriptLoading &&
            ((LM.auth && typeof LM.auth.hasValidUID === 'function' && !LM.auth.hasValidUID()) ||
             (typeof window.checkUserUID === 'function' && !window.checkUserUID()))) {
            window._pendingShopTab = null;
            return;
        }
        if (typeof LM.shop.initShopEnvironment === 'function') {
            LM.shop.initShopEnvironment();
        }
        SpecialDeals(window._pendingShopTab || 'skins');
        if (typeof window.AgarVersionDestinations === 'function') {
            window.AgarVersionDestinations();
        }
    }

    /* Early fallback so onclick="window.closeSpecialShopModal()" never throws */
    window.closeSpecialShopModal = closeSpecialShopModal;
    window.SpecialDeals = SpecialDeals;

    /* #200 review UI200-R01: a theme change while the shop exists restyles it (its rules mix the theme values with
     * transparency, which the live variables cannot) */
    if (window._lmHooks) window._lmHooks.on('themeChange', function () {
        if (document.getElementById('skinShopStyles')) injectShopStyles(_theme());
    });

    LM.shop._modalReady = true;
    LM.shop.closeSpecialShopModal = closeSpecialShopModal;
    LM.shop.SpecialDeals = SpecialDeals;
    LM.shop.bootstrap = bootstrap;

    if (window._lmShopAutoOpenOnLoad) {
        window._lmShopAutoOpenOnLoad = false;
        bootstrap();
    }
})();
