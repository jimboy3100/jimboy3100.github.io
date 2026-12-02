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

    // ── Canonical owner bridges (all owners load earlier in skinsAndDeals.js / LMexpress.html) ──
    /** @param {LmOwnedSkinsMap | null} [map] @returns {(s: LmShopSkinEntry | null | undefined) => boolean} */
    function ownedLookupFor(map) {
        if (typeof LM.shop.createOwnedSkinLookup === 'function') return LM.shop.createOwnedSkinLookup(map);
        return function (s) { return typeof LM.shop.isSkinOwned === 'function' ? LM.shop.isSkinOwned(s, map) : false; };
    }
    /** @param {unknown} id @param {LmShopSkinEntry | null | undefined} skin @returns {LmSkinPurchaseInfo} */
    function _skinInfo(id, skin) {
        return typeof LM.shop.getSkinPurchaseInfo === 'function'
            ? LM.shop.getSkinPurchaseInfo(id, skin)
            : { productId: String(id || ''), purchasable: false, purchaseId: null, amount: null, currency: 'unknown', type: 'UNAVAILABLE', reason: '', shopEntry: null, purchaseEntry: null };
    }
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */

    function cancelSkinSearch() {
        if (window._skinSearchTimer != null) {
            clearTimeout(window._skinSearchTimer);
            window._skinSearchTimer = null;
        }
    }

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
        cancelSkinSearch();
        _populateSkinsRetries = 0; // reset for next open
        window._skinPriceCache = null; // force price cache rebuild from fresh config

        var skins =
            window.GameConfiguration.gameConfig[
                "Gameplay - Equippable Skins"
            ];

        var currentFilter = 'all';

        /* the New Skins list of this build, taken before the All view marks the skins as seen (the
         * default All render did that first, so New always said up to date) */
        /* the cap is skin-discovery.js's (300), the one owner of the New list */
        var newestSkins = typeof LM.shop.getNewestSkins === 'function' ? LM.shop.getNewestSkins(skins) : [];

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
            var searchValue = searchEl.length ? searchEl.val() : '';
            var query = searchValue
                ? _lmSkinFold(String(searchValue).trim())
                : '';

            var ownedSkinsObj = typeof LM.shop.getOwnedSkinsMap === 'function' ? LM.shop.getOwnedSkinsMap() : {};
            var checkOwned = ownedLookupFor(ownedSkinsObj);

            /*
             * Uploaded custom skins are not in "Gameplay - Equippable Skins". The
             * official client adds an owned skin_custom_* wallet item to the skin
             * list (addCustomSkin), so it can be equipped and deleted here too.
             */
            var newMode = currentFilter === 'new';
            window._skinShopNewMode = newMode;
            var sourceSkins = newMode
                ? newestSkins
                : skins.concat(typeof LM.shop.getOwnedCustomSkinEntries === 'function' ? LM.shop.getOwnedCustomSkinEntries(ownedSkinsObj) : []);

            var unequippedTag =
                typeof window.getAgarUserSetting === 'function'
                    ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty')
                    : 'skin_empty';

            skinShopFiltered =
                sourceSkins.filter(
                    /** @param {LmShopSkinEntry} skin */
                    function (skin) {
                        if (!skin || !skin.productId || skin.productId === unequippedTag) return false;
                        if (currentFilter === 'owned' && !checkOwned(skin)) return false;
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
                var owned = currentFilter === 'owned' || checkOwned(skin);
                var info = _skinInfo(skin.productId, skin);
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

        /** @param {boolean} [resetPagination] false: keep the loaded pages @param {boolean} [alreadyRebuilt] */
        function applySkinFilters(resetPagination, alreadyRebuilt) {
            cancelSkinSearch();
            if (resetPagination !== false) {
                skinShopLoadedPages = 1;
            }

            if (!alreadyRebuilt) rebuildSkinShopFiltered();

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
                if (typeof LM.shop.markSkinsAsSeen === 'function') LM.shop.markSkinsAsSeen(skins);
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
                    cancelSkinSearch();

                    var timer =
                        setTimeout(function() {
                            if (window._skinSearchTimer !== timer) return;
                            window._skinSearchTimer =
                                null;

                            applySkinFilters(true);
                        }, 140);

                    window._skinSearchTimer = timer;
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

                var grid = document.getElementById('skinGrid');
                if (!grid) return false;

                if (window._skinSearchTimer != null) {
                    applySkinFilters(true);
                    return false;
                }

                var renderedCount = grid.querySelectorAll('.skin-card').length;
                var previous = skinShopFiltered;

                /*
                 * Reconstruct the filtered list from GameConfiguration before
                 * pagination; if the rendered prefix changed underneath us,
                 * rebuild cleanly at the expanded page count so no card duplicates.
                 */
                rebuildSkinShopFiltered();

                if (skinShopFiltered.length === 0) {
                    if (typeof LM.shop.updatePaginationUI === 'function') LM.shop.updatePaginationUI();
                    return false;
                }

                var samePrefix = renderedCount <= previous.length && renderedCount <= skinShopFiltered.length;
                if (samePrefix) {
                    for (var pi = 0; pi < renderedCount; pi++) {
                        if (previous[pi] !== skinShopFiltered[pi]) { samePrefix = false; break; }
                    }
                }

                if (renderedCount === 0) {
                    skinShopLoadedPages = 1;
                    renderSkinPage(false);
                } else if (!samePrefix) {
                    var wanted = Math.min(skinShopFiltered.length, renderedCount + skinShopPerPage);
                    skinShopLoadedPages = Math.max(1, Math.ceil(wanted / skinShopPerPage));
                    applySkinFilters(false, true);
                    return false;
                } else {
                    renderSkinPage(true);
                }

                if (typeof LM.shop.updatePaginationUI === 'function') LM.shop.updatePaginationUI();

                return false;
            });

        applySkinFilters(true);
        if (typeof LM.shop.updateEquippedSkinUI === 'function') LM.shop.updateEquippedSkinUI();

        /* Filter buttons with the skin counts; again after a language change (_lmsdLangChanged) */
        window._lmsdFilterLabels = function () {
            $('.skin-filter-btn[data-filter="all"]').text(_lmsdT('lmx.sd.allSkinsN', [skins.length]));
            var newCount = newestSkins.length;
            $('.skin-filter-btn[data-filter="new"]').html('&#x1F195; ' + (newCount > 0 ? _lmsdE('lmx.sd.newSkinsN', [newCount]) : _lmsdE('lmx.sd.newSkins')));
            var ownedSkinsObj = typeof LM.shop.getOwnedSkinsMap === 'function' ? LM.shop.getOwnedSkinsMap() : {};
            var checkOwned = ownedLookupFor(ownedSkinsObj);
            var ownedCount = 0;
            skins.concat(typeof LM.shop.getOwnedCustomSkinEntries === 'function' ? LM.shop.getOwnedCustomSkinEntries(ownedSkinsObj) : []).forEach(/** @param {LmShopSkinEntry} s */ function(s) {
                if (s.productId !== 'skin_empty' && checkOwned(s)) ownedCount++;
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
                if (typeof LM.shop.updatePaginationUI === 'function') LM.shop.updatePaginationUI();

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
        var checkOwned = ownedLookupFor(ownedSkinsObj);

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
                typeof LM.shop.resolveSkinAssetUrl === 'function'
                    ? LM.shop.resolveSkinAssetUrl(
                        productId,
                        imageFile
                    )
                    : '';

            var isEquipped =
                currentEquippedId ===
                productId;

            var isOwned =
                isEquipped ||
                checkOwned(skin);

            var purchaseInfo =
                _skinInfo(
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

                                if (typeof LM.shop.equipSkin === 'function') {
                                    LM.shop.equipSkin(
                                        selectedProductId,
                                        selectedImage
                                    );
                                }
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
                                    var confirmFn = (typeof LM.shop._showDealBuyConfirmationModal === 'function')
                                        ? LM.shop._showDealBuyConfirmationModal
                                        : window._showDealBuyConfirmationModal;
                                    if (typeof confirmFn === 'function') {
                                        confirmFn(
                                            _lmsdT('lmx.sd.deleteConfirm'),
                                            null,
                                            function () {
                                                if (typeof LM.shop.deleteCustomSkin === 'function') {
                                                    LM.shop.deleteCustomSkin(
                                                        selectedProductId
                                                    );
                                                }
                                            },
                                            '🗑 ' + _lmsdT('lmx.sd.deleteCustomTitle')
                                        );
                                    }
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
                                if (typeof LM.shop.buySkin === 'function') LM.shop.buySkin(selectedProductId);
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

                                        if (typeof LM.shop.buySkin === 'function') {
                                            LM.shop.buySkin(
                                                selectedProductId
                                            );
                                        }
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
                        var _promoHasFn = typeof LM.shop._lmPromoHasSkin === 'function'
                            ? LM.shop._lmPromoHasSkin
                            : (typeof window._lmPromoHasSkin === 'function' ? window._lmPromoHasSkin : null);
                        var _promoHasSkin = _promoHasFn ? _promoHasFn(_promo, productId) : false;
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
                    if (window._skinShopNewMode && typeof LM.shop.setNewSkinPackButton === 'function') {
                        LM.shop.setNewSkinPackButton(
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
                                if (typeof LM.shop.equipSkin === 'function') {
                                    LM.shop.equipSkin(
                                        selectedProductId,
                                        selectedImage
                                    );
                                }

                                return;
                            }

                            if (canPurchase) {
                                if (typeof LM.shop.buySkin === 'function') {
                                    LM.shop.buySkin(
                                        selectedProductId
                                    );
                                }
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

        if (typeof LM.shop.observeSkinShopImages === 'function') {
            LM.shop.observeSkinShopImages(
                grid
            );
        }

        if (typeof LM.shop.updatePaginationUI === 'function') LM.shop.updatePaginationUI();
        if (typeof LM.shop.updateEquippedSkinUI === 'function') LM.shop.updateEquippedSkinUI();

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
