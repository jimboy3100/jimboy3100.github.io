// @ts-check
/**
 * skin-grid-helpers.js
 * --------------------
 * Extracted helper functions for the skin-shop grid, pagination,
 * skin-pack modals, deal population, config fetching, and language hooks.
 *
 * Source: skinsAndDeals.js (lines referenced in comments below).
 * Does NOT modify the original file — the original copies remain authoritative
 * until callers are migrated.
 */
(function () {
    'use strict';
    if (window._lmSkinGridHelpersLoaded) return;
    window._lmSkinGridHelpersLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /* ------------------------------------------------------------------ */
    /*  Shared shop helpers: shop-i18n.js, shop-theme.js, deal-utils.js   */
    /* ------------------------------------------------------------------ */

    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */
    var lmShopMsg = (LM.shop && LM.shop.lmShopMsg) || function (c, k) { return k; }; /* owner: shop-i18n.js */
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */
    var _sdEscHtml = (LM.shop && LM.shop.escHtml) || function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }; /* owner: deal-utils.js */

    /* ------------------------------------------------------------------ */
    /*  1. loadSkinShopImage  (L6951-6966)                                */
    /* ------------------------------------------------------------------ */

    /** @param {HTMLImageElement | null} image */
    function loadSkinShopImage(image) {
        if (!image) return;

        var source =
            image.getAttribute(
                'data-src'
            );

        if (!source) return;

        image.removeAttribute(
            'data-src'
        );

        image.src = source;
    }

    /* ------------------------------------------------------------------ */
    /*  2. observeSkinShopImages  (L6968-7054)                            */
    /*     + window.resumeSkinGridImages wrapper (L7056-7063)             */
    /* ------------------------------------------------------------------ */

    /** @param {HTMLElement | null} grid */
    function observeSkinShopImages(grid) {
        if (!grid) return;

        if (
            window._skinShopImageObserver &&
            typeof window._skinShopImageObserver
                .disconnect === 'function'
        ) {
            window._skinShopImageObserver
                .disconnect();
        }

        /* the selector finds <img> only */
        var pendingImages = /** @type {NodeListOf<HTMLImageElement>} */ (
            grid.querySelectorAll(
                'img[data-src]'
            ));

        if (
            !('IntersectionObserver' in window)
        ) {
            for (
                var fallbackIndex = 0;
                fallbackIndex <
                    pendingImages.length;
                fallbackIndex++
            ) {
                loadSkinShopImage(
                    pendingImages[
                        fallbackIndex
                    ]
                );
            }

            /* the `in` test above narrows window to never here (the DOM types always have IntersectionObserver) */
            /** @type {Window} */ (window)._skinShopImageObserver =
                null;

            return;
        }

        window._skinShopImageObserver =
            new IntersectionObserver(
                function(entries, observer) {
                    for (
                        var entryIndex = 0;
                        entryIndex <
                            entries.length;
                        entryIndex++
                    ) {
                        var entry =
                            entries[entryIndex];

                        if (
                            entry.isIntersecting ||
                            entry.intersectionRatio > 0
                        ) {
                            observer.unobserve(
                                entry.target
                            );

                            loadSkinShopImage(/** @type {HTMLImageElement} */ (
                                entry.target
                            )); /* observed below: pendingImages */
                        }
                    }
                },
                {
                    root: grid,
                    rootMargin:
                        '180px 0px',
                    threshold: 0.01
                }
            );

        for (
            var imageIndex = 0;
            imageIndex <
                pendingImages.length;
            imageIndex++
        ) {
            window._skinShopImageObserver
                .observe(
                    pendingImages[
                        imageIndex
                    ]
                );
        }
    }

    window.resumeSkinGridImages =
        function resumeSkinGridImages() {
            observeSkinShopImages(
                document.getElementById(
                    'skinGrid'
                )
            );
        };

    /* ------------------------------------------------------------------ */
    /*  3. updatePaginationUI  (L7065-7091)                               */
    /*     Reads the paging state of skin-shop-core.js (its one owner),   */
    /*     exposed as LM.shop._skinShopFiltered / _skinShopLoadedPages /  */
    /*     _skinShopPerPage. Nothing sets window.skinShopFiltered.        */
    /* ------------------------------------------------------------------ */

    function updatePaginationUI() {
        var shop = /** @type {LmShop} */ (LM.shop || {});
        /** @type {LmShopSkinEntry[]} */
        var skinShopFiltered   = Array.isArray(shop._skinShopFiltered) ? shop._skinShopFiltered : [];
        var skinShopLoadedPages = typeof shop._skinShopLoadedPages === 'number' ? shop._skinShopLoadedPages : 1;
        var skinShopPerPage    = typeof shop._skinShopPerPage === 'number' ? shop._skinShopPerPage : 60;

        var grid = document.getElementById('skinGrid');
        var total = skinShopFiltered ? skinShopFiltered.length : 0;
        var renderedCount = grid
            ? grid.querySelectorAll('.skin-card').length
            : Math.min(skinShopLoadedPages * skinShopPerPage, total);
        $('#skinCount').text(renderedCount);
        $('#skinTotal').text(total);

        var loadMoreButton = $('#skinLoadMore');

        if (renderedCount < total) {
            loadMoreButton
                .prop('disabled', false)
                .removeAttr('disabled')
                .attr('aria-disabled', 'false')
                .css('display', 'block')
                .show()
                .text(
                    _lmsdT('lmx.sd.moreLeft', [total - renderedCount])
                );
        } else {
            loadMoreButton.hide();
        }
    }

    /* ------------------------------------------------------------------ */
    /*  4. _showSkinPacksModal  (L2932-2976)                              */
    /* ------------------------------------------------------------------ */

    /** @param {string} skinName @param {string} productId */
    function _showSkinPacksModal(skinName, productId) {
        var getSkinDealPacks = typeof LM.shop.getSkinDealPacks === 'function'
            ? LM.shop.getSkinDealPacks
            : (typeof window.getSkinDealPacks === 'function' ? window.getSkinDealPacks : null);
        var renderDealSkinMiniIcons = typeof LM.shop.renderDealSkinMiniIcons === 'function'
            ? LM.shop.renderDealSkinMiniIcons
            : (typeof window.renderDealSkinMiniIcons === 'function' ? window.renderDealSkinMiniIcons : null);
        var buyDealIAP = typeof LM.shop.buyDealIAP === 'function'
            ? LM.shop.buyDealIAP
            : (typeof window.buyDealIAP === 'function' ? window.buyDealIAP : null);

        if (!getSkinDealPacks) return;
        var packs = getSkinDealPacks(productId);
        if (!packs.length) return;

        var t = getShopTheme();
        /* shop-deal-card.js and shop-modal-factory.js load before this file (skinsAndDeals.js list) */
        var _dc = /** @type {NonNullable<LmShop['dealCard']>} */ (LM.shop.dealCard), _db = /** @type {NonNullable<LmShop['dealBuyButton']>} */ (LM.shop.dealBuyButton);
        var rows = '';
        for (var i = 0; i < packs.length; i++) {
            var p = packs[i];
            rows += _dc({
                theme: t, borderColor: t.pc2, transition: false,
                iconHtml: '',
                titleHtml: _sdEscHtml(p.desc),
                subtitleHtml: renderDealSkinMiniIcons ? renderDealSkinMiniIcons(p.bundleId, 8) : '',
                priceHtml: '<div style="font-size:14px;font-weight:700;color:' + t.mc + ';">' + _sdEscHtml(p.price) + '</div>',
                buttonHtml: _db({ label: _lmsdE('lmx.sd.buy'), bg: t.b1, color: t.btc, attrs: 'type="button" data-pack-index="' + i + '"', classes: 'deal-buy-btn' })
            });
        }

        var modal = /** @type {NonNullable<LmShop['createModal']>} */ (LM.shop.createModal)('skin-packs-modal', {
            theme: t,
            width: '420px',
            headerHtml: '&#x1F381; ' + _lmsdE('lmx.sd.packsWith', [skinName]),
            bodyHtml: rows,
            bodyPadding: '14px 16px',
            footerButtons: [
                { id: 'skin-packs-close', label: _lmsdE('close'), style: 'ghost', action: 'close' }
            ]
        });

        /* Override body max-height for scrollable pack list */
        var bodyDiv = /** @type {HTMLElement | null} */ (modal.querySelector('.lm-modal-container > div:nth-child(2)'));
        if (bodyDiv) bodyDiv.style.maxHeight = '60vh';
        if (bodyDiv) bodyDiv.style.overflowY = 'auto';

        modal.addEventListener('click', function (e) {
            /* a click lands on an element (closest is tested) */
            var btn = e.target && /** @type {Element} */ (e.target).closest ? /** @type {Element} */ (e.target).closest('[data-pack-index]') : null;
            if (!btn || !modal.contains(btn)) return;
            e.preventDefault();
            e.stopPropagation();
            var pack = packs[Number(btn.getAttribute('data-pack-index'))];
            modal.remove();
            if (pack && buyDealIAP) buyDealIAP(pack.id, pack.desc);
        });
    }

    /* ------------------------------------------------------------------ */
    /*  5. setNewSkinPackButton  (L3183-3238)                             */
    /* ------------------------------------------------------------------ */

    /** @param {HTMLButtonElement} button @param {string} productId @param {string} displayName @param {LmSkinPurchaseInfo} purchaseInfo */
    function setNewSkinPackButton(button, productId, displayName, purchaseInfo) {
        var getSkinDealPacks = typeof LM.shop.getSkinDealPacks === 'function'
            ? LM.shop.getSkinDealPacks
            : (typeof window.getSkinDealPacks === 'function' ? window.getSkinDealPacks : null);
        var _lmPromoHasSkin = typeof LM.shop._lmPromoHasSkin === 'function'
            ? LM.shop._lmPromoHasSkin
            : (typeof window._lmPromoHasSkin === 'function' ? window._lmPromoHasSkin : null);

        /* Tag button with its productId for the periodic promo refresh to find it */
        button.setAttribute('data-product-id', productId);

        /* The INAPP branch of renderSkinPage already wired this button to the promo:
         * a second listener ran the offer (or purchase) twice per click. */
        if (button.getAttribute('data-purchase-state') === 'promo-active') return;

        /* Check if this skin is in an active live promotion first. */
        var _promo = window._lmOfficialPromotion;
        var _promoHasSkin = _lmPromoHasSkin ? _lmPromoHasSkin(_promo, productId) : false;
        if (_promoHasSkin) {
            button.setAttribute('data-purchase-state', 'promo-active');
            button.removeAttribute('data-promo-only');
            button.textContent = '\uD83C\uDF81 ' + _lmsdT('lmx.sd.activeOffer');
            button.disabled = false;
            button.style.opacity = '1';
            button.style.cursor = 'pointer';
            button.style.pointerEvents = 'auto';
            button.style.background = '#ff9800';
            button.title = _lmsdT('lmx.sd.activeOfferTip');
            button.addEventListener('click', (function (cb) {
                return /** @param {Event} evt */ function (evt) {
                    evt.preventDefault();
                    evt.stopPropagation();
                    try { cb(); } catch (e) { console.warn('[SHOP] Promo callback error:', e); }
                };
            })(_promo.callback));
            return;
        }

        if (!getSkinDealPacks) return;
        var packs = getSkinDealPacks(productId);
        if (!packs.length) {
            if (purchaseInfo.type !== 'REWARD') {
                button.textContent = _lmsdT('lmx.sd.promoOnly');
                button.setAttribute('data-promo-only', '1');
                button.title = _lmsdT('lmx.sd.promoOnlyTipLong');
            }
            return;
        }
        button.setAttribute('data-skin-action', 'pack');
        button.setAttribute('data-purchase-state', 'pack');
        /* a pack button no longer is "Promo only": the 60 s promo refresh (shop-promo.js) added a
         * second click listener to a button that kept the mark */
        button.removeAttribute('data-promo-only');
        button.disabled = false;
        button.style.opacity = '1';
        button.style.cursor = 'pointer';
        button.style.pointerEvents = 'auto';
        button.textContent = packs.length > 1
            ? _lmsdT('lmx.sd.packsN', [packs.length])
            : (packs[0].price === _lmsdT('lmx.sd.priceAtCheckout') ? _lmsdT('lmx.sd.pack') : _lmsdT('lmx.sd.packPrice', [packs[0].price]));
        button.title = packs.map(/** @param {LmShopDealPack} p */ function (p) { return p.desc + ' - ' + p.price; }).join('\n');
        button.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            _showSkinPacksModal(displayName, productId);
        });
    }

    /* ------------------------------------------------------------------ */
    /*  6. populateSDlines  (L8768-8773)                                  */
    /* ------------------------------------------------------------------ */

    /** @param {HTMLSelectElement} select @param {number} i an index of the config's IAP rows */
    function populateSDlines(select, i) {
        var item = GameConfiguration.gameConfig["Wallet - In-App Purchases"][i];
        /** @type {Record<string, string>} tier -> USD */
        var priceMap = { '2': '1.99', '5': '4.99', '10': '9.99', '20': '19.99', '50': '49.99', '60': '99.99' };
        var price = priceMap[item.priceTier];
        var label = price ? item.bundleId + ' = ' + price + ' $' : item.bundleId;
        select.options[select.options.length] = new Option(label, item.id, item.id);
    }

    /* ------------------------------------------------------------------ */
    /*  7. populateSD  (L8775-8802)                                       */
    /* ------------------------------------------------------------------ */

    function populateSD() {
        var agarVersionSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById("ss-select-agarVersionDestinations"));

        var select = /** @type {HTMLSelectElement | null} */ (document.getElementById("ss-select-purchases"));
        if (!select || !agarVersionSelect) return; // Element no longer exists in new deals UI
        if (agarVersionSelect.options && agarVersionSelect.options[0] && agarVersionSelect.value !== agarVersionSelect.options[0].value) {
            // Check if an option with the same text already exists

            /** @type {Record<string, boolean>} */
            var existingIds = {};
            for (var j = 0; j < window.selectVariable.length; j++) {
                existingIds[window.selectVariable[j].value] = true;
            }
            for (var ik = 0; ik < GameConfiguration.gameConfig["Wallet - In-App Purchases"].length; ik++) {
                var iapItem = GameConfiguration.gameConfig["Wallet - In-App Purchases"][ik];
                if (!existingIds[iapItem.id]) {
                    populateSDlines(select, ik);
                }
            }
        }
        else { //if selected value of #ss-select-agarVersionDestinations is the latest
            if (!window.selectVariable) window.selectVariable = select.options;
            for (var iq = 0; iq < GameConfiguration.gameConfig["Wallet - In-App Purchases"].length; iq++) {
                populateSDlines(select, iq);
            }
        }
        if ($('#ss-select-purchases').children().length == 0)
            $('#ss-select-purchases').append('<option value="" selected>' + _lmsdE('lmx.sd.nothingOld') + '</option>');
    }

    /* ------------------------------------------------------------------ */
    /*  8. findSDescription  (L8804-8821)                                 */
    /* ------------------------------------------------------------------ */

    function findSDescription() {
        var selectedText = $("#ss-select-purchases option:selected").text();
        var findSDiconlocationString2 = selectedText.split('=').pop();
        findSDiconlocationString2 = selectedText.replace(findSDiconlocationString2, '').replace(' =', '');
        for (var i = 0; i < GameConfiguration.gameConfig["Visual - Bundles"].length; i++) {
            if (GameConfiguration.gameConfig["Visual - Bundles"][i].bundleId == findSDiconlocationString2) {
                var desc = GameConfiguration.gameConfig["Visual - Bundles"][i].description;
                if (typeof desc === 'string' && desc !== 'na') {
                    $("#dealtype").text(desc.replace(/_/g, ' ').replace(' name', ''));
                } else {
                    var fallback = $('#ss-select-purchases').val().replace('com.miniclip.agar.io.', '');
                    $("#dealtype").text(fallback.charAt(0).toUpperCase() + fallback.slice(1));
                }
                return;
            }
        }
        $("#dealtype").text(_lmsdT('lmx.sd.unknown'));
    }

    /* ------------------------------------------------------------------ */
    /*  9. getSkinPurchaseId  (L8744-8767)                                */
    /* ------------------------------------------------------------------ */

    /** @param {unknown} productId @returns {string | null} null: no soft purchase route */
    function getSkinPurchaseId(productId) {
        var getSkinPurchaseInfo = typeof LM.shop.getSkinPurchaseInfo === 'function'
            ? LM.shop.getSkinPurchaseInfo
            : (typeof window.getSkinPurchaseInfo === 'function' ? window.getSkinPurchaseInfo : null);

        if (!getSkinPurchaseInfo) return null;

        var info =
            getSkinPurchaseInfo(
                productId,
                typeof window
                    .findSkinInConfig ===
                    'function'
                    ? window
                        .findSkinInConfig(
                            productId
                        )
                    : null
            );

        return info.purchasable
            ? info.purchaseId
            : null;
    }

    /* ------------------------------------------------------------------ */
    /*  10. _lmsdLangChanged  (L9115-9131, including hook at L9128-9131)  */
    /* ------------------------------------------------------------------ */

    function _lmsdLangChanged() {
        if (!document.getElementById('specialShopModal')) return;
        var populateDealsGrid = typeof LM.shop.populateDealsGrid === 'function'
            ? LM.shop.populateDealsGrid
            : (typeof window.populateDealsGrid === 'function' ? window.populateDealsGrid : null);
        var updateEquippedSkinUI = typeof LM.shop.updateEquippedSkinUI === 'function'
            ? LM.shop.updateEquippedSkinUI
            : (typeof window.updateEquippedSkinUI === 'function' ? window.updateEquippedSkinUI : null);

        var steps = [
            function () { if (typeof window._skinShopRefresh === 'function') window._skinShopRefresh(); },
            function () { if (typeof window._lmsdFilterLabels === 'function') window._lmsdFilterLabels(); },
            function () { if (updateEquippedSkinUI) updateEquippedSkinUI(); },
            function () { if (document.getElementById('dealsGrid') && window.GameConfiguration && populateDealsGrid) populateDealsGrid(); },
            function () { if (typeof window.updateShopLoginState === 'function') window.updateShopLoginState(); }
        ];
        for (var i = 0; i < steps.length; i++) {
            try { steps[i](); } catch (err) { console.warn('[SHOP] language refresh:', err); }
        }
    }

    /* Hook into LMi18n language change events */
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function' && !window._lmsdLangHooked) {
        window._lmsdLangHooked = true;
        window.LMi18n.onChange(_lmsdLangChanged);
    }

    /* ------------------------------------------------------------------ */
    /*  11. _fetchConfigFallback  (L9068-9094)                            */
    /* ------------------------------------------------------------------ */

    /**
     * @param {(owner?: LmConfigLoadOwner) => void} callback runs once window.GameConfiguration is set
     * @param {LmConfigLoadOwner} [owner]
     */
    function _fetchConfigFallback(callback, owner) {
        var targetUrl = (owner && owner.url) || window.MiniclipConfigDestination || (typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '');
        var isCurrent = function() {
            return !owner || !LM.shop || typeof LM.shop._lmIsConfigLoadOwner !== 'function' || LM.shop._lmIsConfigLoadOwner(owner);
        };
        $.ajax({
            url: targetUrl,
            type: 'GET',
            timeout: 8000,
            success: /** @param {any} info the reply (server JSON or text, checked below) */ function(info) {
                if (!isCurrent()) return;
                if (typeof info === 'string') {
                    try { info = JSON.parse(info); } catch(e) { info = null; }
                }
                /* Accept only a real GameConfiguration: anything else (an HTML page, another
                 * JSON shape) used to be stored and re-requested in an endless loop. */
                if (!info || typeof info !== 'object' || !info.gameConfig) {
                    if (LM.shop && typeof LM.shop._lmFailConfigLoad === 'function' && owner) {
                        LM.shop._lmFailConfigLoad(owner);
                    } else {
                        window._isLoadingGameConfig = false;
                        if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') LM.shop._lmSetConfigLoadState('failed', targetUrl);
                    }
                    console.warn('[Shop] Config URL did not return a GameConfiguration:', targetUrl);
                    if (typeof toastr !== 'undefined') toastr.error(lmShopMsg('shop', 'lmx.sd.badConfigUrl'));
                    return;
                }
                if (LM.shop && typeof LM.shop._lmTagConfigProvenance === 'function') {
                    LM.shop._lmTagConfigProvenance(info, targetUrl, true);
                }
                window.GameConfiguration = info;
                callback(owner);
            },
            error: /** @param {unknown} err */ function(err) {
                if (!isCurrent()) return;
                if (LM.shop && typeof LM.shop._lmFailConfigLoad === 'function' && owner) {
                    LM.shop._lmFailConfigLoad(owner);
                } else {
                    window._isLoadingGameConfig = false;
                    if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') LM.shop._lmSetConfigLoadState('failed', targetUrl);
                }
                console.warn('[Shop] Config fetch failed:', err);
            }
        });
    }

    /* ------------------------------------------------------------------ */
    /*  12. populateLibConfig  (L9096-9111)                               */
    /* ------------------------------------------------------------------ */

    function populateLibConfig() {
        var x = /** @type {HTMLSelectElement | null} */ (document.getElementById("ss-select-agarVersionDestinations"));
        if (!window.agarversionDestinations || !x) return;
        /* Rebuild (this runs again when the server history arrives). Newest first. */
        x.innerHTML = '';
        var keys = Object.keys(window.agarversionDestinations);
        for (var i = keys.length - 1; i >= 0; i--) {
            var value = window.agarversionDestinations[keys[i]];
            if (!value) continue;
            var opt = document.createElement("option");
            opt.text = value;
            opt.value = value;
            if (value === window.agarversion) opt.selected = true;
            x.add(opt);
        }
    }

    /* ================================================================== */
    /*  Register on LM.shop namespace                                     */
    /* ================================================================== */

    LM.shop.loadSkinShopImage      = loadSkinShopImage;
    LM.shop.observeSkinShopImages  = observeSkinShopImages;
    LM.shop.updatePaginationUI     = updatePaginationUI;
    LM.shop._showSkinPacksModal    = _showSkinPacksModal;
    LM.shop.setNewSkinPackButton   = setNewSkinPackButton;
    LM.shop.populateSDlines        = populateSDlines;
    LM.shop.populateSD             = populateSD;
    LM.shop.findSDescription       = findSDescription;
    LM.shop.getSkinPurchaseId      = getSkinPurchaseId;
    LM.shop._lmsdLangChanged       = _lmsdLangChanged;
    LM.shop._fetchConfigFallback   = _fetchConfigFallback;
    LM.shop.populateLibConfig      = populateLibConfig;

    /* ================================================================== */
    /*  Backward-compatible window globals                                */
    /* ================================================================== */

    if (typeof window.loadSkinShopImage      === 'undefined') window.loadSkinShopImage      = loadSkinShopImage;
    if (typeof window.observeSkinShopImages  === 'undefined') window.observeSkinShopImages  = observeSkinShopImages;
    if (typeof window.updatePaginationUI     === 'undefined') window.updatePaginationUI     = updatePaginationUI;
    if (typeof window._showSkinPacksModal    === 'undefined') window._showSkinPacksModal    = _showSkinPacksModal;
    if (typeof window.setNewSkinPackButton   === 'undefined') window.setNewSkinPackButton   = setNewSkinPackButton;
    if (typeof window.populateSDlines        === 'undefined') window.populateSDlines        = populateSDlines;
    if (typeof window.populateSD             === 'undefined') window.populateSD             = populateSD;
    if (typeof window.findSDescription       === 'undefined') window.findSDescription       = findSDescription;
    if (typeof window.getSkinPurchaseId      === 'undefined') window.getSkinPurchaseId      = getSkinPurchaseId;
    if (typeof window._lmsdLangChanged       === 'undefined') window._lmsdLangChanged       = _lmsdLangChanged;
    if (typeof window._fetchConfigFallback   === 'undefined') window._fetchConfigFallback   = _fetchConfigFallback;
    if (typeof window.populateLibConfig      === 'undefined') window.populateLibConfig      = populateLibConfig;

})();
