// @ts-check
/**
 * shop-deals-grid.js — Extracted from skinsAndDeals.js
 * Populates the deals grid with IAP, soft-purchase, boost and offer-bundle cards.
 */
(function () {
    'use strict';
    if (window._lmShopDealsGridLoaded) return;
    window._lmShopDealsGridLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    // ── Helper bridges ──────────────────────────────────────────────────

    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */


    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme: () => Partial<LmShopTheme> = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */
    var _sdEscHtml = (LM.shop && LM.shop.escHtml) || function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }; /* owner: deal-utils.js */


    // ── Main function ───────────────────────────────────────────────────

    /**
     * Populate the deals grid with cards from GameConfiguration
     */
    function populateDealsGrid() {
        var grid = document.getElementById('dealsGrid');
        if (!grid) return;

        /* Deal ids and descriptions come from the config: read them from data
         * attributes instead of building an inline JS string. */
        if (!grid._lmDealBuyBound) {
            grid._lmDealBuyBound = true;
            grid.addEventListener('click', function (ev) {
                /* a click lands on an element (closest is tested); grid: tested above, a var the listener does not see narrowed */
                var tgt = ev.target && /** @type {Element} */ ((ev.target) as Element);
                var btn = tgt && tgt.closest ? tgt.closest('.deal-buy-btn[data-deal-id]') : null;
                if (btn && /** @type {HTMLElement} */ ((grid) as HTMLElement).contains(btn)) {
                    ev.preventDefault();
                    if (LM.shop && typeof LM.shop.buyDealIAP === 'function') LM.shop.buyDealIAP(btn.getAttribute('data-deal-id') || '', btn.getAttribute('data-deal-desc') || '');
                    return;
                }
                var loadBtn = tgt && tgt.closest ? tgt.closest('.deal-lib-load-btn[data-lib-ver]') : null;
                if (loadBtn && /** @type {HTMLElement} */ ((grid) as HTMLElement).contains(loadBtn)) {
                    ev.preventDefault();
                    if (LM.shop && typeof LM.shop.switchLibraryVersion === 'function') {
                        LM.shop.switchLibraryVersion(loadBtn.getAttribute('data-lib-ver') || '');
                    }
                }
            });
        }

        /* the deals search (#dealsSearchBar, shop-modal.js): typing filters the cards shown, no rebuild */
        var dealsSearch = document.getElementById('dealsSearchBar');
        if (dealsSearch && !dealsSearch._lmDealSearchBound) {
            dealsSearch._lmDealSearchBound = true;
            dealsSearch.addEventListener('input', function () {
                if (dealsSearchTimer) clearTimeout(dealsSearchTimer);
                dealsSearchTimer = setTimeout(function () { dealsSearchTimer = 0; filterDealsGrid(); }, 140);
            });
        }

        if (!window.GameConfiguration || !window.GameConfiguration.gameConfig) {
            var destUrl = String(window.MiniclipConfigDestination || (typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '') || '');
            if (window.master && window.master.GameConfiguration && window.master.GameConfiguration.gameConfig &&
                LM.shop && typeof LM.shop._lmIsConfigVerifiedForUrl === 'function' &&
                LM.shop._lmIsConfigVerifiedForUrl(window.master.GameConfiguration, destUrl)) {
                window.GameConfiguration = window.master.GameConfiguration;
            } else {
                grid.innerHTML = '<div style="text-align: center; color: ' + getShopTheme().tc2 + '; padding: 20px;"><i class="fa fa-spinner fa-spin fa-2x"></i><br><br>' + _lmsdE('lmx.sd.loadingDeals') + '</div>';
                /* LoadGameConfiguration() manages _isLoadingGameConfig itself; setting the
                 * flag here made it return immediately, so the deals never loaded. */
                LoadGameConfiguration();
                return;
            }
        }

        /* a custom config URL or an older library version may hold a section that is not a list, a null
         * row or a number where a text is expected: such a row is skipped or read as text, as the library
         * search does (deal-utils.js _extractLibVersionSummary). A throw here left the deals tab empty and
         * stopped _onConfigReady (shop-config-loader.js) before the skins tab was built. */
        var dealsGc: LmGcSections = Object(window.GameConfiguration.gameConfig);
        var _rows = function (v: LmAgarConfigRows | undefined): LmAgarConfigRows { return Array.isArray(v) ? v : []; };
        var iaps = _rows(dealsGc['Wallet - In-App Purchases']);
        var bundles = _rows(dealsGc['Visual - Bundles']);
        var softPurchases = _rows(dealsGc['Wallet - Soft Purchases']);
        var offerableBundles = _rows(dealsGc['Wallet - Offerable Bundles']);
        var bundleProducts = _rows(dealsGc['Wallet - Product Bundles'] || dealsGc['Wallet - Bundle Products']);
        /** @param {LmGcVisualBundleRow} info @param {string} fallback @returns {string} the bundle's title text */
        var _bundleDesc = function (info: LmGcVisualBundleRow, fallback: string): string {
            var d = info.description == null ? '' : String(info.description);
            return d && d !== 'na' ? d.replace(/_/g, ' ').replace(' name', '') : fallback;
        };

        if (iaps.length === 0 && softPurchases.length === 0 && offerableBundles.length === 0) {
            grid.innerHTML = '<div style="text-align: center; color: ' + getShopTheme().tc2 + '; padding: 20px;">' + _lmsdE('lmx.sd.noDeals') + '</div>';
            return;
        }

        var html = '';
        var t = getShopTheme(); // theme-aware colors
        /* shop-deal-card.js loads before this file (skinsAndDeals.js list), so these are set */
        var _dc = /** @type {NonNullable<LmShop['dealCard']>} */ ((LM.shop.dealCard) as NonNullable<LmShop['dealCard']>), _dic = /** @type {NonNullable<LmShop['dealIconCircle']>} */ ((LM.shop.dealIconCircle) as NonNullable<LmShop['dealIconCircle']>), _dbb = /** @type {NonNullable<LmShop['dealBuyButton']>} */ ((LM.shop.dealBuyButton) as NonNullable<LmShop['dealBuyButton']>);

        // Build bundle lookup
        /** @type {Record<string, LmGcVisualBundleRow>} */
        var bundleLookup: Record<string, LmGcVisualBundleRow> = {};
        for (var b = 0; b < bundles.length; b++) {
            if (bundles[b] && bundles[b]['bundleId']) bundleLookup[bundles[b]['bundleId']] = bundles[b];
        }

        // Build product lookup for bundle contents
        /** @type {Record<string, LmGcBundleProductRow[]>} */
        var productLookup: Record<string, LmGcBundleProductRow[]> = {};
        for (var bp = 0; bp < bundleProducts.length; bp++) {
            var bundleProduct = bundleProducts[bp];
            if (!bundleProduct) continue;
            var bpId = bundleProduct['id'] || bundleProduct['bundleId'];
            if (!bpId) continue;
            if (!productLookup[bpId]) productLookup[bpId] = [];
            productLookup[bpId].push(bundleProduct);
        }

        // --- IAP Deals (real money) ---
        var dealCurrency = String($('#BuyDealCurrency').val() || 'USD').trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(dealCurrency)) dealCurrency = 'USD';
        var currencySelect = document.getElementById('BuyDealCurrency');
        if (currencySelect && !currencySelect._lmDealPriceBound) {
            currencySelect._lmDealPriceBound = true;
            currencySelect.addEventListener('change', function () { populateDealsGrid(); });
        }
        for (var i = 0; i < iaps.length; i++) {
            var deal = iaps[i];
            if (!deal) continue;
            var bundleInfo = bundleLookup[deal['bundleId']] || {};
            var price = (LM.shop && typeof LM.shop._sdDealPriceLabel === 'function') ? LM.shop._sdDealPriceLabel(deal['priceTier']) : '';
            var desc = _bundleDesc(bundleInfo,
                String(deal['bundleId'] || deal['id'] || '').replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' '));

            // Resolve skins via Gameplay - Equippable Skins for proper names
            var resolvedSkins = (LM.shop && typeof LM.shop.getDealSkinEntries === 'function') ? LM.shop.getDealSkinEntries(deal['bundleId']) : [];
            /** @type {Record<string, boolean>} */
            var resolvedSkinPids: Record<string, boolean> = {};
            for (var rs = 0; rs < resolvedSkins.length; rs++) {
                if (resolvedSkins[rs].productId) resolvedSkinPids[resolvedSkins[rs].productId] = true;
                if (resolvedSkins[rs].cleanProductId) resolvedSkinPids[resolvedSkins[rs].cleanProductId] = true;
            }

            // Figure out what's in the bundle
            var contents = productLookup[deal['bundleId']] || [];
            var contentText = '';

            // Show resolved skin names first (proper titles from config)
            for (var rs2 = 0; rs2 < resolvedSkins.length; rs2++) {
                contentText += '<span style="font-size: 10px; display: inline-block; background: rgba(255,255,255,0.08); padding: 1px 6px; border-radius:var(--lm-radius-s,4px); margin: 1px;">🎨 ' + _sdEscHtml(resolvedSkins[rs2].name) + '</span> ';
            }

            // Show non-skin products (coins, DNA, boosts, etc.)
            for (var c = 0; c < contents.length; c++) {
                /** @type {string} */
                var pid: string = String(contents[c].productId || '');
                var qty: number | string = contents[c].quantity || 1; /* a config number (or its text) */
                // Skip skin products already shown with resolved names above
                var cleanPid = pid.replace(/^(shop_skin_|skin_)/, '');
                if (resolvedSkinPids[pid] || resolvedSkinPids[cleanPid]) continue;
                var label = pid.replace(/_/g, ' ');
                if (pid.indexOf('coins') !== -1) label = '💰 ' + _lmsdT('lmx.sd.coinsN', [qty.toLocaleString()]);
                else if (pid.indexOf('dna') !== -1) label = '🧬 ' + _lmsdT('lmx.sd.dnaN', [qty.toLocaleString()]);
                else if (pid.indexOf('skin') !== -1) label = '🎨 ' + cleanPid.replace(/_/g, ' ');
                else if (pid.indexOf('boost') !== -1) label = '🚀 ' + pid.replace(/_/g, ' ');
                else label = qty + 'x ' + label;
                contentText += '<span style="font-size: 10px; display: inline-block; background: rgba(255,255,255,0.08); padding: 1px 6px; border-radius:var(--lm-radius-s,4px); margin: 1px;">' + _sdEscHtml(label) + '</span> ';
            }
            if (!contentText) contentText = '<span style="font-size: 10px; color: ' + t.tc2 + ';">' + _lmsdE('lmx.sd.bundle') + '</span>';

            // Resolve all deal skin entries and render small skin icons
            var skinImgs = (LM.shop && typeof LM.shop.getDealSkinImages === 'function' ? LM.shop.getDealSkinImages(deal['bundleId']) : []).map(_sdEscHtml);
            var skinMiniIconsHtml = (LM.shop && typeof LM.shop.renderDealSkinMiniIcons === 'function') ? LM.shop.renderDealSkinMiniIcons(deal['bundleId'], 6) : '';

            // Build the icon area — 0, 1, 2, or 3 skin previews
            var iconHtml = '';
            if (skinImgs.length >= 3) {
                // Three skins — triangle arrangement: two on top, one centered below
                iconHtml += '<div style="position: relative; min-width: 60px; width: 60px; height: 56px;">';
                iconHtml += '<img loading="lazy" decoding="async" src="' + skinImgs[0] + '" style="position: absolute; top: 0; left: 0; width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid ' + t.mc + '; z-index: 3;" onerror="this.style.display=\'none\'">';
                iconHtml += '<img loading="lazy" decoding="async" src="' + skinImgs[1] + '" style="position: absolute; top: 0; right: 0; width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid ' + t.b3 + '; z-index: 2;" onerror="this.style.display=\'none\'">';
                iconHtml += '<img loading="lazy" decoding="async" src="' + skinImgs[2] + '" style="position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid ' + t.b1 + '; z-index: 1;" onerror="this.style.display=\'none\'">';
                iconHtml += '</div>';
            } else if (skinImgs.length === 2) {
                // Two skins stacked/overlapping
                iconHtml += '<div style="position: relative; min-width: 56px; width: 56px; height: 56px;">';
                iconHtml += '<img loading="lazy" decoding="async" src="' + skinImgs[0] + '" style="position: absolute; top: 0; left: 0; width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid ' + t.mc + '; z-index: 2;" onerror="this.style.display=\'none\'">';
                iconHtml += '<img loading="lazy" decoding="async" src="' + skinImgs[1] + '" style="position: absolute; bottom: 0; right: 0; width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid ' + t.b3 + '; z-index: 1;" onerror="this.style.display=\'none\'">';
                iconHtml += '</div>';
            } else if (skinImgs.length === 1) {
                // One skin centered
                iconHtml += '<div style="min-width: 50px; width: 50px; height: 50px; border-radius: 50%; overflow: hidden; border: 2px solid ' + t.mc + ';">';
                iconHtml += '<img loading="lazy" decoding="async" src="' + skinImgs[0] + '" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.parentElement.innerHTML=\'💎\'">';
                iconHtml += '</div>';
            } else {
                // No skin — show default gem icon
                iconHtml += /** @type {NonNullable<LmShop['dealIconCircle']>} */ ((LM.shop.dealIconCircle) as NonNullable<LmShop['dealIconCircle']>)('💎', t); /* loads first, as _dic */
            }

            html += /** @type {NonNullable<LmShop['dealCard']>} */ ((LM.shop.dealCard) as NonNullable<LmShop['dealCard']>)({ /* loads first, as _dc */
                theme: t, borderColor: t.pc2,
                iconHtml: iconHtml,
                titleHtml: _sdEscHtml(desc),
                subtitleHtml: '<div style="line-height:1.4;margin-top:2px;">' + contentText + skinMiniIconsHtml + '</div>',
                priceHtml: '<div style="font-size:14px;font-weight:700;color:' + t.mc + ';">' + price + '</div>',
                buttonHtml: /** @type {NonNullable<LmShop['dealBuyButton']>} */ ((LM.shop.dealBuyButton) as NonNullable<LmShop['dealBuyButton']>)({ label: _lmsdE('lmx.sd.buy'), bg: t.b1, color: t.btc, classes: 'deal-buy-btn', attrs: 'data-deal-id="' + _sdEscHtml(deal['id']) + '" data-deal-desc="' + _sdEscHtml(desc) + '"' })
            });
        }

        // --- Soft Purchases (DNA/Coins) ---
        for (var s = 0; s < softPurchases.length; s++) {
            var sp = softPurchases[s];
            if (!sp) continue;
            /* Live config rows use id / currencyProductId (older ones purchaseId / currencyType). */
            var spId = String(sp['purchaseId'] || sp['id'] || '');
            if (!spId || !/^[\w.+\-]+$/.test(spId)) continue;
            sp = { purchaseId: spId, currencyType: sp['currencyType'] || sp['currencyProductId'], currencyAmount: sp['currencyAmount'] };
            var spDesc = spId.replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' ');
            var currType = String(sp['currencyType'] || '').toLowerCase().replace(/[^\w ]/g, '');
            var currIcon = currType.indexOf('dna') !== -1 ? '🧬' : '💰';
            /* a number only: it goes into the HTML and the inline onclick (a custom config URL can set it) */
            var currAmount = Number(sp['currencyAmount']);
            if (!isFinite(currAmount) || currAmount < 0) currAmount = 0;

            // Skip skin and potion purchases (shown in skins tab)
            if (spId.indexOf('skin_') !== -1 || spId.indexOf('potion') !== -1) continue;

            // Boost soft purchases get a special icon and label
            var isBoostPurchase = spId.indexOf('boost') !== -1;
            var dealIcon = isBoostPurchase ? '🚀' : '🛒';
            var dealBorder = isBoostPurchase ? t.mc : t.b3;

            html += _dc({
                theme: t, borderColor: t.pc2,
                iconHtml: _dic(dealIcon, t, dealBorder),
                titleHtml: spDesc, titleColor: dealBorder,
                subtitleHtml: '<div style="font-size:11px;color:' + t.tc2 + ';">' + currIcon + ' ' + currAmount.toLocaleString() + ' ' + currType + '</div>',
                buttonHtml: _dbb({ label: _lmsdE('lmx.sd.buy'), bg: dealBorder, color: t.btc, padding: '4px 14px', attrs: 'onclick="buyDealSoft(\'' + sp['purchaseId'] + '\', ' + currAmount + ', \'' + currType + '\')"' })
            });
        }

        // --- Owned Boosts (Activate) ---
        var boostSrc = (window.application && window.application.user && window.application.user.boosts) || {};
        var boostHtml = '';
        for (var pid in boostSrc) {
            if (pid.indexOf('boost') !== -1 && boostSrc[pid] > 0 && /^[\w.+\-]+$/.test(pid)) {
                var bQty = Number(boostSrc[pid]) || 0;
                var bName = pid.replace(/_/g, ' ').replace(/\b\w/g, /** @param {string} c */ function(c: string) { return c.toUpperCase(); });
                boostHtml += _dc({
                    theme: t, borderColor: t.mc + '44',
                    iconHtml: _dic('🚀', t, t.mc, t.mc + '22'),
                    titleHtml: _sdEscHtml(bName), titleColor: t.mc,
                    subtitleHtml: '<div style="font-size:11px;color:' + t.tc2 + ';">' + _lmsdE('lmx.sd.ownedQty', [bQty]) + '</div>',
                    buttonHtml: _dbb({ label: _lmsdE('lmx.sd.activate'), bg: t.mc, color: '#000', padding: '4px 14px', attrs: 'onclick="activateBoost(\'' + pid + '\')"' })
                });
            }
        }
        if (boostHtml) {
            html += '<div style="font-weight: 700; font-size: 12px; color: ' + t.mc + '; margin: 12px 0 6px; padding-top: 8px; border-top: 1px solid ' + t.pc2 + ';">🚀 ' + _lmsdE('lmx.sd.yourBoosts') + '</div>';
            html += boostHtml;
        }

        // --- Offer Bundles (date-filtered from Wallet - Offerable Bundles) ---
        // Show only bundles where availableFrom ≤ now ≤ availableTo.
        // The server may still reject with opcode 78 result 2 for session-specific
        // reasons, so each card carries a warning and uses "Try Purchase".
        var nowMs = Date.now();
        var activeOfferBundles = offerableBundles.filter(/** @param {LmGcOfferableBundleRow} ob */ function (ob: LmGcOfferableBundleRow) {
            if (!ob || !ob.availableFrom || !ob.availableTo) return false;
            var from = new Date(ob.availableFrom).getTime();
            var to   = new Date(ob.availableTo).getTime();
            return !isNaN(from) && !isNaN(to) && from <= nowMs && nowMs <= to;
        });

        /* Cross-reference with _lmOfficialPromotion to mark confirmed active ones */
        var promoActive = window._lmOfficialPromotion;
        for (var obi = 0; obi < activeOfferBundles.length; obi++) {
            var ob = activeOfferBundles[obi];
            var obBundle = bundleLookup[ob['bundleId']] || {};
            var obDesc = _bundleDesc(obBundle, String(ob['bundleId'] || '').replace(/_/g, ' '));

            /* Check if this exact bundle is confirmed via live promo */
            var isConfirmed = promoActive && promoActive.config &&
                !!(LM.shop && typeof LM.shop._promoConfigHasSkin === 'function' && LM.shop._promoConfigHasSkin(promoActive.config, ob['bundleId']));

            var obBorder = isConfirmed ? '#ff9800' : t.b3;
            var obIcon = isConfirmed ? '🎁' : '🎲';
            var obLabel = isConfirmed ? _lmsdE('lmx.sd.activeOfferShort') : _lmsdE('lmx.sd.tryPurchase');
            var obWarning = isConfirmed
                ? ''
                : '<div style="font-size:9px;color:#ff9800;margin-top:2px;">⚠ ' + _lmsdE('lmx.sd.mayReject') + '</div>';

            var obFromDate = new Date(ob['availableFrom']).toLocaleDateString();
            var obToDate = new Date(ob['availableTo']).toLocaleDateString();

            html += _dc({
                theme: t, borderColor: obBorder + '44',
                iconHtml: _dic(obIcon, t, obBorder),
                titleHtml: _sdEscHtml(obDesc), titleColor: obBorder,
                subtitleHtml: '<div style="font-size:10px;color:' + t.tc2 + ';">' + obFromDate + ' — ' + obToDate + '</div>',
                extraHtml: obWarning,
                buttonHtml: _dbb({ label: obLabel, bg: obBorder, color: t.btc, padding: '4px 14px', classes: 'deal-offer-btn', attrs: 'data-offer-bundle-id="' + _sdEscHtml(ob['bundleId']) + '" data-offer-desc="' + _sdEscHtml(obDesc) + '"' })
            });
        }

        if (activeOfferBundles.length > 0) {
            /* Bind the offer bundle buy buttons (delegated) */
            if (!grid._lmOfferBundleBound) {
                grid._lmOfferBundleBound = true;
                grid.addEventListener('click', function (ev) {
                    /* as the deal buy listener above */
                    var btn = ev.target && /** @type {Element} */ ((ev.target) as Element).closest ? /** @type {Element} */ ((ev.target) as Element).closest('.deal-offer-btn[data-offer-bundle-id]') : null;
                    if (!btn || !/** @type {HTMLElement} */ ((grid) as HTMLElement).contains(btn)) return;
                    ev.preventDefault();
                    if (LM.shop && typeof LM.shop.buyDealBundle === 'function') LM.shop.buyDealBundle(btn.getAttribute('data-offer-bundle-id') || '', btn.getAttribute('data-offer-desc') || '');
                });
            }
        }

        if (!html) {
            html = '<div style="text-align: center; color: ' + t.tc2 + '; padding: 20px;">' + _lmsdE('lmx.sd.noDealsConfig') + '</div>';
        }

        /* loading="lazy" is in the markup itself, so hidden-tab images are not fetched
         * on insert (setting it after innerHTML was too late). */
        grid.innerHTML = html;

        var dealImages =
            grid.querySelectorAll('img');

        for (
            var dealImageIndex = 0;
            dealImageIndex <
                dealImages.length;
            dealImageIndex++
        ) {
            dealImages[
                dealImageIndex
            ].loading = 'lazy';

            dealImages[
                dealImageIndex
            ].decoding = 'async';
        }

        window._dealsShopBuilt = true;
        /* a rebuild (currency, wallet or config change) keeps the search typed */
        filterDealsGrid();
    }

    // ── filterDealsGrid: the deals search ───────────────────────────────

    /* the input's debounce, as the skins search's (140 ms) */
    var dealsSearchTimer: ReturnType<typeof setTimeout> | 0 = 0;

    /* a card stays when its text (bundle title, skin names, contents) or a skin icon's name (title)
     * holds the query, folded as the skins search (LM.shop.foldSkinName, skin-shop-core.js: accents
     * and case ignored); the section headings show only without a query, and a query no card holds
     * says so. A grid with no card (loading, no deals) is left as it is. */
    function _libDealImageUrl(img: string): string {
        if (!img) return '';
        if (img.indexOf('http://') === 0 || img.indexOf('https://') === 0) return img;
        var base = typeof window.LM_CDN_BASE === 'function' ? window.LM_CDN_BASE() : '';
        return base ? base + img : '';
    }

    function _currentLibVerFromDest(): string {
        var dest = String(window.MiniclipConfigDestination || (typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '') || '');
        var m = /\/(v\d+\/\d+\/)GameConfiguration\.json/i.exec(dest);
        return m ? m[1] : '';
    }

    function _renderLibDealsBox(grid: HTMLElement, raw: string, state: LmLibSearchState, localShown: number) {
        var t = getShopTheme();
        var curGc: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
        var activeKeys: Record<string, boolean> = Object.create(null);
        var curIaps = curGc['Wallet - In-App Purchases'] || [];
        for (var i = 0; i < curIaps.length; i++) {
            var ci = curIaps[i];
            if (ci && ci['id']) activeKeys['iap|' + ci['id'] + '|' + (ci['bundleId'] || '')] = true;
        }
        var curSoft = curGc['Wallet - Soft Purchases'] || [];
        for (var j = 0; j < curSoft.length; j++) {
            var cs = curSoft[j];
            var csId = cs && (cs['purchaseId'] || cs['id']);
            if (csId) activeKeys['soft|' + csId + '|'] = true;
        }

        var extraDeals = state.deals.filter(function (d) {
            return !activeKeys[d.kind + '|' + d.id + '|' + (d.bundleId || '')];
        });

        var box = document.getElementById('lmDealsLibBox');
        if (!box) {
            box = document.createElement('div');
            box.id = 'lmDealsLibBox';
            grid.appendChild(box);
        }

        var note = grid.querySelector('.lm-deals-nomatch');
        if (!localShown && extraDeals.length > 0 && note && note.parentNode) {
            note.parentNode.removeChild(note);
        } else if (!localShown && extraDeals.length === 0 && state.finished && !note) {
            var noEl = document.createElement('div');
            noEl.className = 'lm-deals-nomatch';
            noEl.style.cssText = 'text-align:center;padding:20px;font-size:13px;color:' + (t.tc2 || '#888') + ';';
            noEl.textContent = _lmsdT('lmx.sd.nomatch', [raw]);
            grid.appendChild(noEl);
        }

        var statusText = !state.finished
            ? _lmsdT('lmx.sd.libSearching', [state.done, state.total])
            : _lmsdT('lmx.sd.libSearchedN', [state.total]);

        var _dc = LM.shop.dealCard;
        var _dic = LM.shop.dealIconCircle;
        var _dbb = LM.shop.dealBuyButton;
        if (!_dc || !_dic || !_dbb) return;

        var cardsHtml = '';
        var cap = Math.min(extraDeals.length, 40);
        for (var k = 0; k < cap; k++) {
            var item = extraDeals[k];
            var iconHtml = '';
            if (item.skins && item.skins.length > 0) {
                var img0 = _libDealImageUrl(item.skins[0].image);
                if (img0) {
                    iconHtml = '<div style="min-width:50px;width:50px;height:50px;border-radius:50%;overflow:hidden;border:2px solid ' + t.mc + ';"><img loading="lazy" decoding="async" src="' + _sdEscHtml(img0) + '" style="width:100%;height:100%;object-fit:cover;" onerror="this.parentElement.innerHTML=\'💎\'"></div>';
                }
            }
            if (!iconHtml) iconHtml = _dic(item.kind === 'soft' ? '🛒' : '💎', t);

            var subParts = '';
            for (var si = 0; si < (item.skins || []).length; si++) {
                subParts += '<span style="font-size:10px;display:inline-block;background:rgba(255,255,255,0.08);padding:1px 6px;border-radius:var(--lm-radius-s,4px);margin:1px;" title="' + _sdEscHtml(item.skins[si].name) + '">🎨 ' + _sdEscHtml(item.skins[si].name) + '</span> ';
            }
            if (item.summary) {
                subParts += '<span style="font-size:10px;color:' + (t.tc2 || '#aaa') + ';">' + _sdEscHtml(item.summary) + '</span>';
            }

            var priceLabel = '';
            if (item.kind === 'iap' && typeof LM.shop._sdDealPriceLabel === 'function') {
                priceLabel = LM.shop._sdDealPriceLabel(item.priceTier);
            } else if (item.kind === 'soft') {
                priceLabel = _sdEscHtml(String(item.summary || ''));
            }

            var btnsHtml = _dbb({
                label: _lmsdE('lmx.sd.libLoadVer', [item.ver]),
                bg: t.b2 || t.b1,
                color: t.btc,
                classes: 'deal-lib-load-btn',
                padding: '4px 14px',
                attrs: 'data-lib-ver="' + _sdEscHtml(item.ver) + '"'
            });
            if (item.kind === 'iap' && window._lmLiveIAPMap && Object.prototype.hasOwnProperty.call(window._lmLiveIAPMap, item.id)) {
                btnsHtml = '<div style="display:flex;flex-direction:column;gap:4px;">' +
                    _dbb({ label: _lmsdE('lmx.sd.buy'), bg: t.b1, color: t.btc, classes: 'deal-buy-btn', padding: '4px 14px', attrs: 'data-deal-id="' + _sdEscHtml(item.id) + '" data-deal-desc="' + _sdEscHtml(item.desc) + '"' }) +
                    btnsHtml + '</div>';
            }

            cardsHtml += _dc({
                theme: t,
                borderColor: t.pc2,
                iconHtml: iconHtml,
                titleHtml: _sdEscHtml(item.desc) + ' <span style="font-size:10px;font-weight:700;padding:1px 6px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.12);color:' + (t.mc || '#fff') + ';margin-left:4px;">' + _sdEscHtml(item.ver) + '</span>',
                subtitleHtml: subParts ? '<div style="line-height:1.4;margin-top:2px;">' + subParts + '</div>' : '',
                priceHtml: priceLabel ? '<div style="font-size:13px;font-weight:700;color:' + t.mc + ';">' + priceLabel + '</div>' : '',
                buttonHtml: btnsHtml
            });
        }

        box.style.marginTop = '10px';
        box.style.paddingTop = '8px';
        box.style.borderTop = '1px solid ' + (t.pc2 || '#333');
        box.innerHTML =
            '<div style="font-size:11px;font-weight:700;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;color:' + (t.mc || '#fff') + ';">' +
            '<span>📚 ' + _lmsdE('lmx.sd.libResults', [extraDeals.length]) + '</span>' +
            '<span style="font-weight:400;color:' + (t.tc2 || '#888') + ';">' + _sdEscHtml(statusText) + '</span>' +
            '</div>' + cardsHtml;
    }

    function filterDealsGrid() {
        var grid = document.getElementById('dealsGrid');
        if (!grid) return;
        var input = /** @type {HTMLInputElement | null} */ ((document.getElementById('dealsSearchBar')) as HTMLInputElement | null);
        var fold = LM.shop && LM.shop.foldSkinName;
        var raw = input ? String(input.value || '').trim() : '';
        var kids = grid.children, note: HTMLElement | null = null, cards = 0, shown = 0, k: number;
        for (k = 0; k < kids.length; k++) if (kids[k].classList.contains('deal-card')) cards++;
        var q = raw && fold && cards ? fold(raw) : '';
        for (k = 0; k < kids.length; k++) {
            var el = /** @type {HTMLElement} */ ((kids[k]) as HTMLElement);
            if (el.id === 'lmDealsLibBox') continue;
            if (el.classList.contains('lm-deals-nomatch')) { note = el; continue; }
            if (!el.classList.contains('deal-card')) { el.style.display = q ? 'none' : ''; continue; }
            var hay = el.textContent || '';
            var named = el.querySelectorAll('[title]');
            for (var j = 0; j < named.length; j++) hay += ' ' + (named[j].getAttribute('title') || '');
            var hit = !q || !fold || fold(hay).indexOf(q) !== -1;
            el.style.display = hit ? '' : 'none';
            if (hit) shown++;
        }

        var canLibSearch = !!(q && cards && LM.shop && typeof LM.shop.searchLibraryVersions === 'function' &&
            window.agarversionDestinations && Object.keys(window.agarversionDestinations).length > 1);
        if (!canLibSearch) {
            if (LM.shop && typeof LM.shop.stopLibrarySearch === 'function') LM.shop.stopLibrarySearch();
            var staleLib = document.getElementById('lmDealsLibBox');
            if (staleLib && staleLib.parentNode) staleLib.parentNode.removeChild(staleLib);
        }

        if (q && !shown && !canLibSearch) {
            if (!note) {
                note = document.createElement('div');
                note.className = 'lm-deals-nomatch';
                note.style.cssText = 'text-align:center;padding:20px;font-size:13px;color:' + (getShopTheme().tc2 || '#888') + ';';
                grid.appendChild(note);
            }
            note.textContent = _lmsdT('lmx.sd.nomatch', [raw]);
        } else if (note && (shown || !q)) {
            grid.removeChild(note);
        }

        if (canLibSearch && LM.shop && typeof LM.shop.searchLibraryVersions === 'function') {
            LM.shop.searchLibraryVersions(raw, {
                skipVer: _currentLibVerFromDest(),
                needDeals: true,
                onUpdate: function (state) {
                    var activeGrid = document.getElementById('dealsGrid');
                    var activeInput = /** @type {HTMLInputElement | null} */ ((document.getElementById('dealsSearchBar')) as HTMLInputElement | null);
                    if (!activeGrid || !activeInput || String(activeInput.value || '').trim() !== raw) return;
                    _renderLibDealsBox(activeGrid, raw, state, shown);
                }
            });
        }
    }

    // ── refreshDealsTab (companion function in same scope) ──────────────

    function refreshDealsTab() {
        populateDealsGrid();
        if (LM.shop && typeof LM.shop.updateDealsBalance === 'function') LM.shop.updateDealsBalance();
        // Clear safety timeouts if server responded before they fired
        if (window._dealSoftTimeout) {
            clearTimeout(window._dealSoftTimeout);
            window._dealSoftTimeout = null;
        }
        if (window._dealBundleTimeout) {
            clearTimeout(window._dealBundleTimeout);
            window._dealBundleTimeout = null;
        }
        if (window._boostTimeout) {
            clearTimeout(window._boostTimeout);
            window._boostTimeout = null;
        }
        /* a skin delete's recovery timer is not the deals tab's: only its own response clears it
         * (proto-skins.js, #146 LM-SHOP-OP-02) */
        if (window._rewardLinkTimeout) {
            clearTimeout(window._rewardLinkTimeout);
            window._rewardLinkTimeout = null;
        }
        if (window._adRewardTimeout) {
            clearTimeout(window._adRewardTimeout);
            window._adRewardTimeout = null;
        }
        if (window._freeCoinsTimeout) {
            clearTimeout(window._freeCoinsTimeout);
            window._freeCoinsTimeout = null;
        }
        // Reset ad reward button
        var arBtn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('adRewardBtn')) as HTMLButtonElement | null);
        if (arBtn) { arBtn.disabled = false; arBtn.innerHTML = '📺 ' + _lmsdE('lmx.sd.adReward'); arBtn.style.opacity = '1'; arBtn.style.pointerEvents = 'auto'; }
        // Reset free coins button
        var fcBtn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('claimFreeCoinsBtn')) as HTMLButtonElement | null);
        if (fcBtn) { fcBtn.disabled = false; fcBtn.textContent = _lmsdT('lmx.sd.claim'); fcBtn.style.opacity = '1'; }
    }

    // ── Register on LM.shop ─────────────────────────────────────────────

    LM.shop.populateDealsGrid = populateDealsGrid;
    LM.shop.refreshDealsTab = refreshDealsTab;
    LM.shop.filterDealsGrid = filterDealsGrid;

    // ── Backward-compat globals ─────────────────────────────────────────

    if (typeof window.populateDealsGrid === 'undefined') window.populateDealsGrid = populateDealsGrid;
    if (typeof window.refreshDealsTab === 'undefined') window.refreshDealsTab = refreshDealsTab;

    /* The engine announces changed offers or balance (world/proto-economy.js and proto-skins.js:
     * purchase, wallet update, soft purchase 71) and the deals tab refreshes (DEP-D3b);
     * window.refreshDealsTab stays for the public API. _lmHooks: engine/core/boot/lib-guard.js,
     * loaded before every module */
    if (window._lmHooks) window._lmHooks.on('shopDealsChanged', function () { refreshDealsTab(); });

})();
