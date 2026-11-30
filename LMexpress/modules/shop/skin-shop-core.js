// @ts-check
/*  skin-shop-core.js — populateSkins + renderSkinPage
 *  Extracted from skinsAndDeals.js
 *  Module-scoped shared state: skinShopFiltered, skinShopLoadedPages,
 *  skinShopPerPage, skinShopPage, _populateSkinsRetries
 */
(function () {
    'use strict';
    if (window._lmSkinShopCoreLoaded) return;
    window._lmSkinShopCoreLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    // ── Module-scoped shared state ──────────────────────────────────────
    var skinShopPage = 0;
    var skinShopPerPage = 60;
    /** @type {LmShopSkinEntry[]} the skins the grid shows (filtered, sorted) */
    var skinShopFiltered = [];
    var skinShopLoadedPages = 1;
    var _populateSkinsRetries = 0;

    // ── Expose state for other modules (e.g. updatePaginationUI) ────────
    Object.defineProperty(LM.shop, '_skinShopFiltered', {
        get: function () { return skinShopFiltered; },
        set: /** @param {LmShopSkinEntry[]} v */ function (v) { skinShopFiltered = v; },
        configurable: true
    });
    Object.defineProperty(LM.shop, '_skinShopLoadedPages', {
        get: function () { return skinShopLoadedPages; },
        set: /** @param {number} v */ function (v) { skinShopLoadedPages = v; },
        configurable: true
    });
    Object.defineProperty(LM.shop, '_skinShopPerPage', {
        get: function () { return skinShopPerPage; },
        set: /** @param {number} v */ function (v) { skinShopPerPage = v; },
        configurable: true
    });
    Object.defineProperty(LM.shop, '_skinShopPage', {
        get: function () { return skinShopPage; },
        set: /** @param {number} v */ function (v) { skinShopPage = v; },
        configurable: true
    });

    // ── Helper bridges (LM.shop → window → fallback) ───────────────────
    /** @param {string} name a member of LM.shop / window @param {Function} [fallback] @returns {Function} */
    function _resolve(name, fallback) {
        return (LM.shop && typeof LM.shop[name] === 'function')
            ? LM.shop[name]
            : (typeof window[name] === 'function')
                ? window[name]
                : fallback || function () {};
    }

    function getOwnedSkinsMap()           { return _resolve('getOwnedSkinsMap')(); }
    /** @param {LmShopSkinEntry | null | undefined} skin @param {LmOwnedSkinsMap | null} [map] @returns {boolean} */
    function isSkinOwned(skin, map)        { return _resolve('isSkinOwned')(skin, map); }
    /** @param {unknown} id @returns {LmShopSkinEntry | null} */
    function findSkinInConfig(id)          { return _resolve('findSkinInConfig')(id); }
    /** @param {unknown} id @param {unknown} img @returns {string} */
    function resolveSkinAssetUrl(id, img)  { return _resolve('resolveSkinAssetUrl')(id, img); }
    /** @param {unknown} id @param {LmShopSkinEntry | null | undefined} skin @returns {LmSkinPurchaseInfo} */
    function getSkinPurchaseInfo(id, skin) { return _resolve('getSkinPurchaseInfo')(id, skin); }
    /** @param {unknown} id @returns {LmSkinPrice | null} */
    function getSkinPrice(id)              { return _resolve('getSkinPrice')(id); }
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */
    /** @param {HTMLButtonElement} btn @param {string} id @param {string} name @param {LmSkinPurchaseInfo} info */
    function setNewSkinPackButton(btn, id, name, info) { return _resolve('setNewSkinPackButton')(btn, id, name, info); }
    /** @param {string} id */
    function buySkin(id)                   { return _resolve('buySkin')(id); }
    /** @param {string} id @param {string} [img] */
    function equipSkin(id, img)            { return _resolve('equipSkin')(id, img); }
    /** @param {string} id */
    function deleteCustomSkin(id)          { return _resolve('deleteCustomSkin')(id); }
    /** @param {HTMLElement | null} grid */
    function observeSkinShopImages(grid)   { return _resolve('observeSkinShopImages')(grid); }
    function updatePaginationUI()          { return _resolve('updatePaginationUI')(); }
    function updateEquippedSkinUI()        { return _resolve('updateEquippedSkinUI')(); }
    /** @param {LmShopSkinEntry[]} skins @param {number} [cap] @returns {LmShopSkinEntry[]} */
    function getNewestSkins(skins, cap)    { return _resolve('getNewestSkins')(skins, cap); }
    /** @param {LmOwnedSkinsMap | null | undefined} m @returns {LmShopSkinEntry[]} */
    function getOwnedCustomSkinEntries(m)  { return _resolve('getOwnedCustomSkinEntries')(m); }
    /** @param {LmShopSkinEntry[] | null | undefined} skins */
    function markSkinsAsSeen(skins)        { return _resolve('markSkinsAsSeen')(skins); }

    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */
    var _sdEscHtml = (LM.shop && LM.shop.escHtml) || function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }; /* owner: deal-utils.js */
    /** @param {LmOfficialPromotion | null | undefined} promo @param {string} productId @returns {boolean} */
    function _lmPromoHasSkin(promo, productId) {
        var fn = (typeof window._lmPromoHasSkin === 'function') ? window._lmPromoHasSkin
               : (LM.shop && typeof LM.shop._lmPromoHasSkin === 'function') ? LM.shop._lmPromoHasSkin
               : function () { return false; };
        return fn(promo, productId);
    }
    /* owner: deal-utils.js (loaded before this file); the empty fallback only if it did not load */
    /** @param {string} msg @param {string | null} amt @param {() => void} cb @param {string} [title] */
    function _showDealBuyConfirmationModal(msg, amt, cb, title) {
        var fn = (typeof window._showDealBuyConfirmationModal === 'function') ? window._showDealBuyConfirmationModal
               : (LM.shop && typeof LM.shop._showDealBuyConfirmationModal === 'function') ? LM.shop._showDealBuyConfirmationModal
               : function () {};
        return fn(msg, amt, cb, title);
    }

    var NEW_SKINS_CAP = (typeof window.NEW_SKINS_CAP !== 'undefined') ? window.NEW_SKINS_CAP : 50;

    // ── populateSkins ───────────────────────────────────────────────────
    function populateSkins() {
        if (!window.GameConfiguration || !window.GameConfiguration.gameConfig || !window.GameConfiguration.gameConfig["Gameplay - Equippable Skins"]) {
            if (_populateSkinsRetries++ < 6) {
                setTimeout(populateSkins, 500);
            } else {
                console.warn('[Shop] populateSkins gave up after 6 retries — config never arrived');
            }
            return;
        }
        _populateSkinsRetries = 0; // reset for next open
        window._skinPriceCache = null; // force price cache rebuild from fresh config

        var skins =
            window.GameConfiguration.gameConfig[
                "Gameplay - Equippable Skins"
            ];

        var currentFilter = 'all';

        /* the New Skins list of this build, taken before the All view marks the skins as seen (the
         * default All render did that first, so New always said up to date) */
        var newestSkins = getNewestSkins(skins, NEW_SKINS_CAP);

        /*
         * Rebuild the real filtered skin array independently from rendering.
         * Load More calls this too, so it cannot operate on an empty/stale
         * global skinShopFiltered cache.
         */
        /* search ignores accents and case: "pokemon" finds "Pokémon" */
        /** @param {string | null | undefined} s @returns {string} */
        function _lmSkinFold(s) {
            s = String(s || '');
            try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { }
            return s.toLowerCase();
        }
        function rebuildSkinShopFiltered() {
            var activeFilter =
                $('.skin-filter-btn.active')
                    .attr('data-filter');

            if (
                activeFilter === 'all' ||
                activeFilter === 'owned' ||
                activeFilter === 'new'
            ) {
                currentFilter = activeFilter;
            }

            var searchEl = $('#skinSearchBar');
            var query =
                searchEl.length && searchEl.val()
                    ? _lmSkinFold(String(searchEl.val()).trim())
                    : '';

            var ownedSkinsObj = getOwnedSkinsMap();

            /*
             * Uploaded custom skins are not in "Gameplay - Equippable Skins". The
             * official client adds an owned skin_custom_* wallet item to the skin
             * list (addCustomSkin), so it can be equipped and deleted here too.
             */
            var newMode = currentFilter === 'new';
            window._skinShopNewMode = newMode;
            var sourceSkins = newMode
                ? newestSkins
                : skins.concat(getOwnedCustomSkinEntries(ownedSkinsObj));

            skinShopFiltered =
                sourceSkins.filter(
                    /** @param {LmShopSkinEntry} skin */
                    function (
                        skin
                    ) {
                        var unequippedTag =
                            typeof window
                                .getAgarUserSetting ===
                                'function'
                                    ? String(
                                        window
                                            .getAgarUserSetting(
                                                'skinUnequippedTag',
                                                'skin_empty'
                                            ) ||
                                        'skin_empty'
                                    )
                                    : 'skin_empty';


                        if (
                            !skin ||
                            !skin.productId ||
                            skin.productId ===
                                unequippedTag
                        ) {
                            return false;
                        }
                if (currentFilter === 'owned' && !isSkinOwned(skin, ownedSkinsObj)) return false;
                if (query !== '') {
                    var name = _lmSkinFold(skin.displayName || skin.productId.replace('skin_', '').replace(/_/g, ' '));
                    var productId = _lmSkinFold(skin.productId);
                    if (name.indexOf(query) === -1 && productId.indexOf(query) === -1) return false;
                }
                return true;
            });

            /* New Skins keeps the newest-first order. */
            if (newMode) return skinShopFiltered;

            /*
             * Compute the sort keys once per skin. The comparator used to call
             * skins.indexOf, getSkinPurchaseInfo and isSkinOwned (a scan of the
             * owned map) on every comparison, freezing the UI on each rebuild.
             */
            var configIndex = new Map();
            for (var ci = 0; ci < sourceSkins.length; ci++) configIndex.set(sourceSkins[ci], ci);
            var keyedSkins = skinShopFiltered.map(function (skin) {
                var owned = isSkinOwned(skin, ownedSkinsObj);
                var info = getSkinPurchaseInfo(skin.productId, skin);
                return {
                    skin: skin,
                    unavail: (!info.purchasable && !owned) ? 1 : 0,
                    owned: owned ? 1 : 0,
                    idx: configIndex.get(skin)
                };
            });
            keyedSkins.sort(function(a, b) {
                /* Unavailable skins go to the very end */
                if (a.unavail !== b.unavail) return a.unavail - b.unavail;
                /* Owned skins after unowned */
                if (a.owned !== b.owned) return a.owned - b.owned;
                /* Newest skins first: higher original index = added later to the config */
                return b.idx - a.idx;
            });
            skinShopFiltered = keyedSkins.map(function (k) { return k.skin; });

            return skinShopFiltered;
        }

        /** @param {boolean} [resetPagination] false: keep the loaded pages */
        function applySkinFilters(resetPagination) {
            if (resetPagination !== false) {
                skinShopLoadedPages = 1;
            }

            rebuildSkinShopFiltered();

            var grid = document.getElementById('skinGrid');
            if (!grid) return;

            grid.innerHTML = '';

            if (currentFilter === 'owned' && skinShopFiltered.length === 0) {
                grid.innerHTML =
                    '<div style="grid-column:1/-1;text-align:center;padding:30px;color:' +
                    getShopTheme().tc2 + ';font-size:13px;">' +
                    _lmsdE('lmx.sd.noOwned') + '<br>' +
                    '<span style="font-size:11px;color:' + getShopTheme().tc2 +
                    ';">' + _lmsdT('lmx.sd.noOwnedHint') + '</span></div>';
                $('#skinCount').text(0);
                $('#skinTotal').text(0);
                $('#skinLoadMore').hide();
                return;
            }

            if (currentFilter === 'new' && skinShopFiltered.length === 0) {
                grid.innerHTML =
                    '<div style="grid-column:1/-1;text-align:center;padding:30px;color:' +
                    getShopTheme().tc2 + ';font-size:13px;">' +
                    '&#x2705; ' + _lmsdE('lmx.sd.upToDate') + '<br>' +
                    '<span style="font-size:11px;color:' + getShopTheme().tc2 +
                    ';">' + _lmsdE('lmx.sd.noNewSkins') + '</span></div>';
                $('#skinCount').text(0);
                $('#skinTotal').text(0);
                $('#skinLoadMore').hide();
                return;
            }

            /* When viewing All Skins, record the current max gameplayId so the
             * next config update's skins correctly appear as "new" (this build keeps newestSkins). */
            if (currentFilter === 'all') {
                markSkinsAsSeen(skins);
            }

            /* a search with no result showed an empty grid */
            if (!skinShopFiltered || skinShopFiltered.length === 0) {
                var _lmQ = String($('#skinSearchBar').val() || '').trim();
                grid.innerHTML =
                    '<div style="grid-column:1/-1;text-align:center;padding:30px;color:' +
                    getShopTheme().tc2 + ';font-size:13px;">' +
                    (_lmQ ? _lmsdE('lmx.sd.nomatch', [_lmQ]) : _lmsdE('lmx.sd.none')) +
                    '</div>';
                $('#skinCount').text(0);
                $('#skinTotal').text(0);
                $('#skinLoadMore').hide();
                return;
            }

            renderSkinPage(false);
        }

        // Filter button handler
        $('.skin-filter-btn').off('click').on('click', /** @this {HTMLElement} */ function() {
            var _ds = window.defaultSettings || {};
            $('.skin-filter-btn').removeClass('active').css({ background: 'rgba(255,255,255,0.1)', color: _ds.menuTextColor2 || '#8096a7', border: '1px solid ' + (_ds.menuPanelColor2 || '#002f52') });
            $(this).addClass('active').css({ background: _ds.btn1Color || '#018cf6', color: _ds.menuBtnTextColor || '#ffffff', border: 'none' });
            currentFilter = $(this).data('filter');
            applySkinFilters(true);
        });

        // Search handler — debounce filtering, sorting and DOM rebuilding
        $('#skinSearchBar')
            .off('input.skinShop')
            .on(
                'input.skinShop',
                function() {
                    if (window._skinSearchTimer) {
                        clearTimeout(
                            window._skinSearchTimer
                        );
                    }

                    window._skinSearchTimer =
                        setTimeout(function() {
                            window._skinSearchTimer =
                                null;

                            applySkinFilters(true);
                        }, 140);
                }
            );

        /* Load the next page by itself near the bottom of the grid. #skinGrid is what scrolls and
         * Load More sits below it, always visible: an observer on the button loaded one extra page
         * on open and never on scrolling. */
        (function () {
            if (window._lmSkinMoreObs) { window._lmSkinMoreObs.disconnect(); window._lmSkinMoreObs = null; window._lmSkinMoreObsEl = null; }
            var g = document.getElementById('skinGrid');
            if (!g || g._lmMore) return;
            g._lmMore = true;
            g.addEventListener('scroll', function () {
                var b = /** @type {HTMLButtonElement | null} */ (document.getElementById('skinLoadMore'));
                /* g: tested above, a var the listener does not see narrowed */
                if (b && !b.disabled && $(b).is(':visible') && /** @type {HTMLElement} */ (g).scrollTop + /** @type {HTMLElement} */ (g).clientHeight >= /** @type {HTMLElement} */ (g).scrollHeight - 150) $(b).trigger('click');
            }, { passive: true });
        })();

        // Load more handler
        $('#skinLoadMore')
            .off('click.skinShop')
            .on('click.skinShop', /** @this {HTMLButtonElement} @param {Event} event */ function(event) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();

                var button = this;
                button.disabled = false;
                button.removeAttribute('disabled');
                button.setAttribute('aria-disabled', 'false');

                /*
                 * Critical: reconstruct the filtered list from GameConfiguration
                 * before pagination. Without this, the stale/empty cache causes
                 * updatePaginationUI to hide the button.
                 */
                rebuildSkinShopFiltered();

                var grid = document.getElementById('skinGrid');
                if (!grid) return false;

                var renderedCount = grid.querySelectorAll('.skin-card').length;

                if (skinShopFiltered.length === 0) {
                    updatePaginationUI();
                    return false;
                }

                if (renderedCount === 0) {
                    skinShopLoadedPages = 1;
                    renderSkinPage(false);
                } else {
                    renderSkinPage(true);
                }

                updatePaginationUI();

                return false;
            });

        applySkinFilters(true);
        updateEquippedSkinUI();

        /* Filter buttons with the skin counts; again after a language change (_lmsdLangChanged) */
        window._lmsdFilterLabels = function () {
            $('.skin-filter-btn[data-filter="all"]').text(_lmsdT('lmx.sd.allSkinsN', [skins.length]));
            var newCount = newestSkins.length;
            $('.skin-filter-btn[data-filter="new"]').html('&#x1F195; ' + (newCount > 0 ? _lmsdE('lmx.sd.newSkinsN', [newCount]) : _lmsdE('lmx.sd.newSkins')));
            var ownedSkinsObj = getOwnedSkinsMap();
            var ownedCount = 0;
            skins.concat(getOwnedCustomSkinEntries(ownedSkinsObj)).forEach(/** @param {LmShopSkinEntry} s */ function(s) {
                if (s.productId !== 'skin_empty' && isSkinOwned(s, ownedSkinsObj)) ownedCount++;
            });
            $('.skin-filter-btn[data-filter="owned"]').html('&#x2B50; ' + (ownedCount > 0 ? _lmsdE('lmx.sd.ownedSkinsN', [ownedCount]) : _lmsdE('lmx.sd.ownedSkins')));
        };
        window._lmsdFilterLabels();

        /* Pack prices in the New Skins view follow the deal currency. */
        $('#BuyDealCurrency').off('change.newSkins').on('change.newSkins', function () {
            if (window._skinShopNewMode) applySkinFilters(false);
        });


        // Expose for external refresh (server wallet updates, purchases, etc.)
        window._skinShopRefresh =
            function() {
                applySkinFilters(false);
                /* the Owned (N) count follows a purchase or a wallet update */
                window._lmsdFilterLabels();
            };

        window._skinShopBuilt = true;
    }

    // ── renderSkinPage ──────────────────────────────────────────────────
    /** @param {boolean} [appendNextPage] true: add the next page, else rebuild the grid */
    function renderSkinPage(
        appendNextPage
    ) {
        var grid =
            document.getElementById(
                'skinGrid'
            );

        if (!grid) {
            return;
        }

        if (
            !Array.isArray(
                skinShopFiltered
            )
        ) {
            skinShopFiltered = [];
        }

        if (
            !skinShopLoadedPages ||
            skinShopLoadedPages < 1
        ) {
            skinShopLoadedPages = 1;
        }

        var start = 0;
        var end = 0;

        if (
            appendNextPage === true
        ) {
            start =
                grid.querySelectorAll(
                    '.skin-card'
                ).length;

            if (
                start >=
                skinShopFiltered.length
            ) {
                updatePaginationUI();

                return;
            }

            end =
                Math.min(
                    start +
                    skinShopPerPage,
                    skinShopFiltered
                        .length
                );

            skinShopLoadedPages =
                Math.ceil(
                    end /
                    skinShopPerPage
                );
        } else {
            while (
                grid.firstChild
            ) {
                grid.removeChild(
                    grid.firstChild
                );
            }

            start = 0;

            end =
                Math.min(
                    skinShopLoadedPages *
                    skinShopPerPage,
                    skinShopFiltered
                        .length
                );
        }

        var currentEquippedId =
            localStorage.getItem(
                'equippedSkinId'
            );

        var ownedSkinsObj =
            (
                window.application &&
                window.application.user &&
                window.application.user
                    .skins
            ) || {};

        /** @template {keyof HTMLElementTagNameMap} K
         *  @param {K} tagName @param {string} [className] @param {unknown} [text] @returns {HTMLElementTagNameMap[K]} */
        function createElement(
            tagName,
            className,
            text
        ) {
            var element =
                document.createElement(
                    tagName
                );

            if (className) {
                element.className =
                    className;
            }

            if (
                text !== undefined &&
                text !== null
            ) {
                element.textContent =
                    String(text);
            }

            return element;
        }

        /** @param {unknown} productId @returns {string} */
        function getDisplayName(
            productId
        ) {
            if (
                String(productId)
                    .indexOf(
                        'skin_custom_'
                    ) === 0
            ) {
                return _lmsdT('lmx.sd.customSkin');
            }

            return String(
                productId || ''
            )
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
        }

        /** @param {unknown} cellColor a config cellColor (0xRRGGBB) @returns {string} */
        function getCellCssColor(
            cellColor
        ) {
            var hex =
                String(
                    cellColor ||
                    '0x88888800'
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
                hex.length < 6
            ) {
                hex =
                    '0' + hex;
            }

            var red =
                parseInt(
                    hex.substring(
                        0,
                        2
                    ),
                    16
                );

            var green =
                parseInt(
                    hex.substring(
                        2,
                        4
                    ),
                    16
                );

            var blue =
                parseInt(
                    hex.substring(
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

            return (
                'rgb(' +
                red +
                ',' +
                green +
                ',' +
                blue +
                ')'
            );
        }

        for (
            var skinIndex = start;
            skinIndex < end;
            skinIndex++
        ) {
            var skin =
                skinShopFiltered[
                    skinIndex
                ];

            if (
                !skin ||
                !skin.productId
            ) {
                continue;
            }

            var productId =
                String(
                    skin.productId
                );

            var displayName =
                getDisplayName(
                    productId
                );

            var cssColor =
                getCellCssColor(
                    skin.cellColor
                );

            var imageFile =
                skin.image;

            if (
                skin.image ===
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

            var imageUrl =
                resolveSkinAssetUrl(
                    productId,
                    imageFile
                );

            var isEquipped =
                currentEquippedId ===
                productId;

            var isOwned =
                isEquipped ||
                isSkinOwned(
                    skin,
                    ownedSkinsObj
                );

            var purchaseInfo =
                getSkinPurchaseInfo(
                    productId,
                    skin
                );

            var isPurchasePending =
                !!(
                    purchaseInfo
                        .purchaseId &&
                    typeof window
                        ._lmHasPendingSoftPurchase ===
                        'function' &&
                    window
                        ._lmHasPendingSoftPurchase(
                            purchaseInfo
                                .purchaseId
                        )
                );

            var card =
                createElement(
                    'div',
                    'skin-card'
                );

            if (isEquipped) {
                card.classList.add(
                    'equipped'
                );
            } else if (isOwned) {
                card.classList.add(
                    'owned-card'
                );
            }

            card.setAttribute(
                'data-product-id',
                productId
            );

            card.setAttribute(
                'data-gameplay-id',
                String(
                    skin.gameplayId ||
                    ''
                )
            );

            card.setAttribute(
                'data-image',
                String(
                    imageFile || ''
                )
            );

            /*
             * Top badge
             */
            var badge = null;

            if (isEquipped) {
                badge =
                    createElement(
                        'div',
                        'equipped-badge',
                        '✓ Equipped'
                    );
            } else if (isOwned) {
                badge =
                    createElement(
                        'div',
                        'owned-badge',
                        '★ Owned'
                    );
            } else if (
                purchaseInfo
                    .purchasable &&
                purchaseInfo.amount !==
                    null
            ) {
                var priceLabel = '';

                if (
                    purchaseInfo.amount ===
                    0
                ) {
                    priceLabel =
                        _lmsdT('lmx.sd.available');
                } else if (
                    purchaseInfo.currency ===
                    'dna'
                ) {
                    priceLabel =
                        '🧬 ' +
                        purchaseInfo
                            .amount
                            .toLocaleString();
                } else if (
                    purchaseInfo.currency ===
                    'coin'
                ) {
                    priceLabel =
                        '🪙 ' +
                        purchaseInfo
                            .amount
                            .toLocaleString();
                } else {
                    priceLabel =
                        purchaseInfo
                            .amount
                            .toLocaleString();
                }

                badge =
                    createElement(
                        'div',
                        'owned-badge',
                        priceLabel
                    );

                badge.style.color =
                    '#ffffff';

                badge.style.background =
                    purchaseInfo.currency ===
                    'dna'
                        ? 'rgba(150,0,220,0.9)'
                        : 'rgba(210,140,0,0.9)';
            } else if (
                purchaseInfo.type ===
                'REWARD'
            ) {
                badge =
                    createElement(
                        'div',
                        'owned-badge',
                        _lmsdT('lmx.sd.reward')
                    );

                badge.style.color =
                    '#ffffff';

                badge.style.background =
                    'rgba(46,125,50,0.9)';
            } else if (
                purchaseInfo.type ===
                'INAPP'
            ) {
                badge =
                    createElement(
                        'div',
                        'owned-badge',
                        _lmsdT('lmx.sd.offer')
                    );
            }

            if (badge) {
                card.appendChild(
                    badge
                );
            }

            /*
             * Skin image and cell-color background
             */
            var cellWrap =
                createElement(
                    'div',
                    'skin-cell-wrap'
                );

            var colorCircle =
                createElement(
                    'div',
                    'skin-color'
                );

            colorCircle.style.background =
                cssColor;

            cellWrap.appendChild(
                colorCircle
            );

            if (imageUrl) {
                var image =
                    createElement(
                        'img'
                    );

                image.setAttribute(
                    'data-src',
                    imageUrl
                );

                image.alt =
                    displayName;

                image.loading =
                    'lazy';

                image.decoding =
                    'async';

                image.setAttribute(
                    'fetchpriority',
                    'low'
                );

                image.addEventListener(
                    'error',
                    /** @this {HTMLImageElement} */
                    function () {
                        /* one retry with a cache-buster (a CDN hiccup hid the image for good);
                         * the skin name stays visible under the picture either way */
                        var src = this.getAttribute('src') || '';
                        if (!this._lmRetried && src && src.indexOf('data:') !== 0) {
                            this._lmRetried = true;
                            this.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'r=1';
                            return;
                        }

                        this.removeAttribute(
                            'data-src'
                        );

                        this.style.opacity =
                            '0';
                    }
                );

                cellWrap.appendChild(
                    image
                );
            }

            card.appendChild(
                cellWrap
            );

            var nameElement =
                createElement(
                    'div',
                    'skin-name',
                    displayName
                );

            nameElement.title =
                displayName;

            card.appendChild(
                nameElement
            );

            /*
             * Action buttons
             */
            var actions =
                createElement(
                    'div',
                    'skin-card-actions'
                );

            if (isOwned) {
                var equipButton =
                    createElement(
                        'button',
                        'skin-btn-equip',
                        isEquipped
                            ? _lmsdT('lmx.sd.equippedShort')
                            : _lmsdT('lmx.sd.equip')
                    );

                equipButton.type =
                    'button';

                equipButton.setAttribute(
                    'data-skin-action',
                    'equip'
                );

                equipButton.addEventListener(
                    'click',
                    (
                        function (
                            selectedProductId,
                            selectedImage
                        ) {
                            return /** @param {Event} event */ function (
                                event
                            ) {
                                event
                                    .preventDefault();

                                event
                                    .stopPropagation();

                                equipSkin(
                                    selectedProductId,
                                    selectedImage
                                );
                            };
                        }
                    )(
                        productId,
                        imageFile
                    )
                );

                actions.appendChild(
                    equipButton
                );

                if (
                    productId.indexOf(
                        'skin_custom_'
                    ) === 0
                ) {
                    var deleteButton =
                        createElement(
                            'button',
                            'skin-btn-buy skin-btn-delete',
                            _lmsdT('lmx.sd.delete')
                        );

                    deleteButton.type =
                        'button';

                    deleteButton.setAttribute(
                        'data-skin-action',
                        'delete'
                    );

                    deleteButton.style.flex =
                        '0.6';

                    /* shop-theme.js loads before this file: the slot is set */
                    deleteButton.style.background = /** @type {string} */ (
                        getShopTheme().b4);

                    deleteButton.style.fontSize =
                        '9px';

                    deleteButton.addEventListener(
                        'click',
                        (
                            function (
                                selectedProductId
                            ) {
                                return /** @param {Event} event */ function (
                                    event
                                ) {
                                    event
                                        .preventDefault();

                                    event
                                        .stopPropagation();

                                    /* Deleting a paid custom skin cannot be undone: confirm first. */
                                    _showDealBuyConfirmationModal(
                                        _lmsdT('lmx.sd.deleteConfirm'),
                                        null,
                                        function () {
                                            deleteCustomSkin(
                                                selectedProductId
                                            );
                                        },
                                        '🗑 ' + _lmsdT('lmx.sd.deleteCustomTitle')
                                    );
                                };
                            }
                        )(productId)
                    );

                    actions.appendChild(
                        deleteButton
                    );
                }
            } else {
                var buyButton =
                    createElement(
                        'button',
                        'skin-btn-buy'
                    );

                buyButton.type =
                    'button';

                buyButton.setAttribute(
                    'data-skin-action',
                    'buy'
                );

                if (
                    purchaseInfo
                        .purchasable
                ) {
                    buyButton.setAttribute(
                        'data-purchase-state',
                        isPurchasePending
                            ? 'pending'
                            : 'available'
                    );

                    if (
                        isPurchasePending
                    ) {
                        buyButton.textContent =
                            _lmsdT('lmx.sd.buying');

                        buyButton.disabled =
                            true;

                        buyButton.style.opacity =
                            '0.5';

                        buyButton.style.cursor =
                            'not-allowed';

                        buyButton.style.pointerEvents =
                            'none';
                        /* Attach the handler now: the grid may be rebuilt while the purchase
                         * is pending, and setSkinBuyButtonPending(false) only re-enables it. */
                        buyButton.addEventListener('click', (function (selectedProductId) {
                            return /** @param {Event} event */ function (event) {
                                event.preventDefault();
                                event.stopPropagation();
                                buySkin(selectedProductId);
                            };
                        })(productId));
                    } else {
                        if (
                            purchaseInfo
                                .amount === 0
                        ) {
                            buyButton.textContent =
                                _lmsdT('lmx.sd.get');
                        } else if (
                            purchaseInfo
                                .amount !== null
                        ) {
                            buyButton.textContent =
                                purchaseInfo
                                    .amount
                                    .toLocaleString() +
                                (
                                    purchaseInfo
                                        .currency ===
                                    'dna'
                                        ? ' 🧬'
                                        : purchaseInfo
                                            .currency ===
                                            'coin'
                                            ? ' 🪙'
                                            : ''
                                );
                        } else {
                            buyButton.textContent =
                                _lmsdT('lmx.sd.buy');
                        }

                        buyButton.addEventListener(
                            'click',
                            (
                                function (
                                    selectedProductId
                                ) {
                                    return /** @param {Event} event */ function (
                                        event
                                    ) {
                                        event
                                            .preventDefault();

                                        event
                                            .stopPropagation();

                                        buySkin(
                                            selectedProductId
                                        );
                                    };
                                }
                            )(productId)
                        );
                    }
                } else {
                    buyButton.setAttribute(
                        'data-purchase-state',
                        'unavailable'
                    );

                    buyButton.disabled =
                        true;

                    buyButton.title =
                        purchaseInfo.reason;

                    buyButton.style.opacity =
                        '0.55';

                    buyButton.style.cursor =
                        'not-allowed';

                    buyButton.style.pointerEvents =
                        'none';

                    if (
                        purchaseInfo.type ===
                        'REWARD'
                    ) {
                        buyButton.textContent =
                            _lmsdT('lmx.sd.reward');
                    } else if (
                        purchaseInfo.type ===
                        'INAPP'
                    ) {
                        /* Check if this skin is in an active live promotion. */
                        var _promo = window._lmOfficialPromotion;
                        var _promoHasSkin = _lmPromoHasSkin(_promo, productId);
                        buyButton.setAttribute('data-product-id', productId);
                        if (_promoHasSkin) {
                            buyButton.setAttribute('data-purchase-state', 'promo-active');
                            buyButton.textContent =
                                '\uD83C\uDF81 ' + _lmsdT('lmx.sd.activeOffer');
                            buyButton.disabled = false;
                            buyButton.style.opacity = '1';
                            buyButton.style.cursor = 'pointer';
                            buyButton.style.pointerEvents = 'auto';
                            buyButton.style.background = '#ff9800';
                            buyButton.title = _lmsdT('lmx.sd.activeOfferTip');
                            buyButton.addEventListener('click', (function (cb) {
                                return /** @param {Event} evt */ function (evt) {
                                    evt.preventDefault();
                                    evt.stopPropagation();
                                    try { cb(); } catch (e) { console.warn('[SHOP] Promo callback error:', e); }
                                };
                            })(_promo.callback));
                        } else {
                            buyButton.textContent = _lmsdT('lmx.sd.promoOnly');
                            buyButton.setAttribute('data-promo-only', '1');
                            buyButton.title = _lmsdT('lmx.sd.promoOnlyTip');
                        }
                    } else {
                        buyButton.textContent =
                            _lmsdT('lmx.sd.unavailable');
                    }
                    if (window._skinShopNewMode) {
                        setNewSkinPackButton(
                            buyButton,
                            productId,
                            displayName,
                            purchaseInfo
                        );
                    }
                }

                actions.appendChild(
                    buyButton
                );
            }

            card.appendChild(
                actions
            );

            /*
             * The card body may equip or buy.
             * Clicking any button is handled only by that button.
             */
            card.addEventListener(
                'click',
                (
                    function (
                        selectedProductId,
                        selectedImage,
                        owned,
                        canPurchase
                    ) {
                        return /** @param {Event} event */ function (
                            event
                        ) {
                            /* a click lands on an element (closest is tested) */
                            if (
                                event.target &&
                                typeof /** @type {Element} */ (event.target)
                                    .closest ===
                                    'function' &&
                                /** @type {Element} */ (event.target)
                                    .closest(
                                        'button'
                                    )
                            ) {
                                return;
                            }

                            if (owned) {
                                equipSkin(
                                    selectedProductId,
                                    selectedImage
                                );

                                return;
                            }

                            if (canPurchase) {
                                buySkin(
                                    selectedProductId
                                );
                            }
                        };
                    }
                )(
                    productId,
                    imageFile,
                    isOwned,
                    purchaseInfo
                        .purchasable
                )
            );

            grid.appendChild(
                card
            );
        }

        observeSkinShopImages(
            grid
        );

        updatePaginationUI();
        updateEquippedSkinUI();

        if (
            typeof window
                .updateShopLoginState ===
                'function'
        ) {
            window
                .updateShopLoginState();
        }
    }

    // ── Register on LM.shop + backward-compat window globals ────────────
    LM.shop.populateSkins = populateSkins;
    LM.shop.renderSkinPage = renderSkinPage;

    window.populateSkins = populateSkins;
    window.renderSkinPage = renderSkinPage;
})();
