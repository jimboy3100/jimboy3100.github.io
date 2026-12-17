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
    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });
    // ── Module-scoped shared state ──────────────────────────────────────
    var skinShopPage = 0;
    var skinShopPerPage = 60;
    /* skins the grid shows (filtered, sorted) */
    var skinShopFiltered: LmShopSkinEntry[] = [];
    var skinShopLoadedPages = 1;
    var _populateSkinsRetries = 0;
    // ── Compatibility accessors for the paging state ────────────────────
    Object.defineProperty(LM.shop, '_skinShopFiltered', {
        get: function () { return skinShopFiltered; },
        set:  function (v: LmShopSkinEntry[]) { skinShopFiltered = v; },
        configurable: true
    });
    Object.defineProperty(LM.shop, '_skinShopLoadedPages', {
        get: function () { return skinShopLoadedPages; },
        set:  function (v: number) { skinShopLoadedPages = v; },
        configurable: true
    });
    Object.defineProperty(LM.shop, '_skinShopPerPage', {
        get: function () { return skinShopPerPage; },
        set:  function (v: number) { skinShopPerPage = v; },
        configurable: true
    });
    Object.defineProperty(LM.shop, '_skinShopPage', {
        get: function () { return skinShopPage; },
        set:  function (v: number) { skinShopPage = v; },
        configurable: true
    });
    // ── Canonical owner bridges (all owners load earlier in skinsAndDeals.js) ──
    function ownedLookupFor(map?: LmOwnedSkinsMap | null): (s: LmShopSkinEntry | null | undefined) => boolean {
        if (typeof LM.shop.createOwnedSkinLookup === 'function') return LM.shop.createOwnedSkinLookup(map);
        return function (s) { return typeof LM.shop.isSkinOwned === 'function' ? LM.shop.isSkinOwned(s, map) : false; };
    }
    function _skinInfo(id: unknown, skin: LmShopSkinEntry | null | undefined): LmSkinPurchaseInfo {
        return typeof LM.shop.getSkinPurchaseInfo === 'function'
            ? LM.shop.getSkinPurchaseInfo(id, skin)
            : { productId: String(id || ''), purchasable: false, purchaseId: null, amount: null, currency: 'unknown', type: 'UNAVAILABLE', reason: '', shopEntry: null, purchaseEntry: null };
    }
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    var getShopTheme: () => Partial<LmShopTheme> = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */
    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */
    /* Render paging controls from this owner's current state and actual grid. */
    function updatePaginationUI() {
        var grid = document.getElementById('skinGrid');
        var total = Array.isArray(skinShopFiltered) ? skinShopFiltered.length : 0;
        var renderedCount = grid
            ? grid.querySelectorAll('.skin-card').length
            : Math.min((typeof skinShopLoadedPages === 'number' ? skinShopLoadedPages : 1) *
                (typeof skinShopPerPage === 'number' ? skinShopPerPage : 60), total);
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

    function cancelSkinSearch() {
        if (window._skinSearchTimer != null) {
            clearTimeout(window._skinSearchTimer);
            window._skinSearchTimer = null;
        }
    }
    /* search ignores accents and case: "pokemon" finds "Pokémon". The skins search and the deals
     * search (shop-deals-grid.js, as LM.shop.foldSkinName) fold with it. The settings search folds the
     * same way (app-menu.js norm): a copy on purpose, as the standalone shop page loads no engine
     * (#80 F4.3) */
    function _lmSkinFold(s: string | null | undefined): string {
        s = String(s || '');
        try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { }
        return s.toLowerCase();
    }
    LM.shop.foldSkinName = _lmSkinFold;
    // ── populateSkins ───────────────────────────────────────────────────
    function populateSkins() {
        var shopGc: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
        if (!window.GameConfiguration || !window.GameConfiguration.gameConfig || !shopGc["Gameplay - Equippable Skins"]) {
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
            shopGc[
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
                    function (skin: LmShopSkinEntry) {
                        if (!skin || !skin.productId || skin.productId === unequippedTag || skin.productId === 'skin_empty') return false;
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
        function _removeSkinLibBox() {
            var stale = document.getElementById('lmSkinLibBox');
            if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
        }

        function _renderSkinLibBox(gridEl: HTMLElement, state: LmLibSearchState) {
            var localPids: Record<string, boolean> = Object.create(null);
            for (var li = 0; li < skins.length; li++) {
                if (skins[li] && skins[li]['productId']) localPids[skins[li]['productId']] = true;
            }
            var extraSkins = state.skins.filter(function (sk) { return !localPids[sk.productId]; });
            if (state.finished && extraSkins.length === 0) {
                _removeSkinLibBox();
                return;
            }
            var parent = gridEl.parentNode;
            if (!parent) return;
            var box = document.getElementById('lmSkinLibBox');
            if (!box) {
                box = document.createElement('div');
                box.id = 'lmSkinLibBox';
                parent.insertBefore(box, gridEl.nextSibling);
                box.addEventListener('click', function (ev) {
                    var tgt = ev.target && /** @type {Element} */ ((ev.target) as Element);
                    var el = tgt && tgt.closest ? tgt.closest('[data-lib-ver]') : null;
                    if (!el || !box || !box.contains(el)) return;
                    ev.preventDefault();
                    if (LM.shop && typeof LM.shop.switchLibraryVersion === 'function') {
                        LM.shop.switchLibraryVersion(el.getAttribute('data-lib-ver') || '');
                    }
                });
            }
            var t = getShopTheme();
            var esc = (LM.shop && LM.shop.escHtml) || function (s: unknown) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };
            var cdnBase = typeof window.LM_CDN_BASE === 'function' ? window.LM_CDN_BASE() : '';
            var status = !state.finished
                ? _lmsdT('lmx.sd.libSearching', [state.done, state.total])
                : _lmsdT('lmx.sd.libSearchedN', [state.total]);
            var cards = '';
            var cap = Math.min(extraSkins.length, 24);
            for (var k = 0; k < cap; k++) {
                var sk = extraSkins[k];
                var imgUrl = sk.image ? (sk.image.indexOf('http://') === 0 || sk.image.indexOf('https://') === 0 ? sk.image : (cdnBase + sk.image)) : '';
                cards += '<div data-lib-ver="' + esc(sk.ver) + '" title="' + esc(sk.name + ' (' + sk.ver + ')') + '" style="cursor:pointer;background:rgba(0,0,0,0.3);border:1px solid ' + (t.pc2 || '#333') + ';border-radius:var(--lm-radius,6px);padding:6px;text-align:center;">' +
                    (imgUrl ? '<img loading="lazy" decoding="async" src="' + esc(imgUrl) + '" style="width:48px;height:48px;border-radius:50%;object-fit:cover;display:block;margin:0 auto 4px;" onerror="this.style.display=\'none\'">' : '') +
                    '<div style="font-size:10px;color:' + (t.tc || '#e0e0e0') + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(sk.name) + '</div>' +
                    '<div style="font-size:9px;color:' + (t.mc || '#fff') + ';font-weight:700;margin-top:2px;">' + _lmsdE('lmx.sd.libLoadVer', [sk.ver]) + '</div>' +
                    '</div>';
            }
            box.style.marginTop = '8px';
            box.style.paddingTop = '8px';
            box.style.borderTop = '1px solid ' + (t.pc2 || '#333');
            box.innerHTML =
                '<div style="font-size:11px;font-weight:700;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;color:' + (t.mc || '#fff') + ';">' +
                '<span>📚 ' + _lmsdE('lmx.sd.libResults', [extraSkins.length]) + '</span>' +
                '<span style="font-weight:400;color:' + (t.tc2 || '#888') + ';">' + esc(status) + '</span>' +
                '</div>' +
                (cards ? '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(95px,1fr));gap:6px;max-height:190px;overflow-y:auto;">' + cards + '</div>' : '');
        }

        /* false: keep the loaded pages */
        function applySkinFilters(resetPagination?: boolean, alreadyRebuilt?: boolean) {
            cancelSkinSearch();
            if (resetPagination !== false) {
                skinShopLoadedPages = 1;
            }
            if (!alreadyRebuilt) rebuildSkinShopFiltered();
            var grid = document.getElementById('skinGrid');
            if (!grid) return;
            grid.innerHTML = '';

            var rawQ = String($('#skinSearchBar').val() || '').trim();
            var runLibSkinSearch = !!(rawQ && currentFilter === 'all' && LM.shop && typeof LM.shop.searchLibraryVersions === 'function' &&
                window.agarversionDestinations && Object.keys(window.agarversionDestinations).length > 1);
            if (!runLibSkinSearch) {
                _removeSkinLibBox();
                if (LM.shop && typeof LM.shop.stopLibrarySearch === 'function') LM.shop.stopLibrarySearch();
            } else if (LM.shop && typeof LM.shop.searchLibraryVersions === 'function') {
                var mCur = /\/(v\d+\/\d+\/)GameConfiguration\.json/i.exec(String(window.MiniclipConfigDestination || (typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '') || ''));
                LM.shop.searchLibraryVersions(rawQ, {
                    skipVer: mCur ? mCur[1] : '',
                    needSkins: true,
                    onUpdate: function (state) {
                        var activeGrid = document.getElementById('skinGrid');
                        if (!activeGrid || String($('#skinSearchBar').val() || '').trim() !== rawQ || currentFilter !== 'all') return;
                        _renderSkinLibBox(activeGrid, state);
                    }
                });
            }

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
        $('.skin-filter-btn').off('click').on('click',  function(this: HTMLElement) {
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
            /* #264 LoAF (ebd8980825ed): coalesce #skinGrid scroll checks onto one animation frame and skip jQuery :visible when hidden */
            var moreRaf = 0;
            var checkMore = function () {
                moreRaf = 0;
                var b = ((document.getElementById('skinLoadMore')) as HTMLButtonElement | null);
                if (!b || b.disabled || b.style.display === 'none' || !$(b).is(':visible')) return;
                /* g: tested above, a var the listener does not see narrowed */
                var el = g as HTMLElement;
                if (el.scrollTop + el.clientHeight >= el.scrollHeight - 150) $(b).trigger('click');
            };
            g.addEventListener('scroll', function () {
                if (typeof requestAnimationFrame !== 'function') { checkMore(); return; }
                if (moreRaf) return;
                moreRaf = requestAnimationFrame(checkMore);
            }, { passive: true });
        })();
        // Load more handler
        $('#skinLoadMore')
            .off('click.skinShop')
            .on('click.skinShop',  function(this: HTMLButtonElement, event: Event) {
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
            skins.concat(typeof LM.shop.getOwnedCustomSkinEntries === 'function' ? LM.shop.getOwnedCustomSkinEntries(ownedSkinsObj) : []).forEach( function(s: LmShopSkinEntry) {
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
    /* true: add the next page, else rebuild the grid */
    function renderSkinPage(
        appendNextPage?: boolean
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
        /* #146 RA-17-05-R1: read canonical runtime equipment state (unknown vs explicit none vs equipped)
         * and canonical ownership map before building grid cards and action closures. */
        var _getEquipState = function (): { status: 'unknown' | 'none' | 'equipped'; id: string } {
            var fn = (LM.shop as typeof LM.shop & { _getEquippedSkinState?: () => { status: 'unknown' | 'none' | 'equipped'; id: string } })._getEquippedSkinState;
            if (typeof fn === 'function') return fn();
            var tag = typeof window.getAgarUserSetting === 'function'
                ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty') : 'skin_empty';
            if (window.application && window.application.user) {
                var srv = window.serverEquippedSkinId;
                if (typeof srv === 'string') {
                    return (srv === '' || srv === 'skin_empty' || srv === tag)
                        ? { status: 'none', id: '' }
                        : { status: 'equipped', id: srv };
                }
                return { status: 'unknown', id: '' };
            }
            var sid = window.lmUtil.lsGet('equippedSkinId');
            if (!sid || sid === 'skin_empty' || sid === tag) return { status: 'none', id: '' };
            return { status: 'equipped', id: sid };
        };
        var _liveOwnedFn = function (): (s: LmShopSkinEntry | null | undefined) => boolean {
            var map = typeof LM.shop.getOwnedSkinsMap === 'function'
                ? LM.shop.getOwnedSkinsMap()
                : ((window.application && window.application.user && window.application.user.skins) || {});
            return ownedLookupFor(map);
        };
        var _accountStillValid = function (): boolean {
            if (window.application && window.application.user) {
                if (typeof window.checkUserLoggedIn === 'function') return !!window.checkUserLoggedIn();
                if (typeof window.loggedIn === 'boolean') return window.loggedIn;
            }
            return true;
        };
        var _requestGridRefresh = function () {
            if (typeof window._skinShopRefresh === 'function') window._skinShopRefresh();
            else if (typeof LM.shop.refreshSkinGrid === 'function') LM.shop.refreshSkinGrid();
        };
        var _curEquipState = _getEquipState();
        var currentEquippedId = _curEquipState.status === 'equipped' ? _curEquipState.id : '';
        var checkOwned = _liveOwnedFn();
        function createElement<K extends keyof HTMLElementTagNameMap>(
            tagName: K,
            className?: string,
            text?: unknown
        ): HTMLElementTagNameMap[K] {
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
        function getDisplayName(
            productId: unknown
        ): string {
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
        /* a config cellColor (0xRRGGBB) */
        function getCellCssColor(
            cellColor: unknown
        ): string {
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
                    function (this: HTMLImageElement) {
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
                    'click', (
                        function (
                            selectedProductId,
                            selectedImage,
                            selectedSkin
                        ) {
                            return  function (
                                event: Event
                            ) {
                                event
                                    .preventDefault();
                                event
                                    .stopPropagation();
                                var eqNow = _getEquipState();
                                var nowOwned = (eqNow.status === 'equipped' && eqNow.id === selectedProductId) || _liveOwnedFn()(selectedSkin);
                                if (!_accountStillValid() || !nowOwned) {
                                    _requestGridRefresh();
                                    return;
                                }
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
                        imageFile,
                        skin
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
                    deleteButton.style.background =  ((
                        getShopTheme().b4) as string);
                    deleteButton.style.fontSize =
                        '9px';
                    deleteButton.addEventListener(
                        'click', (
                            function (
                                selectedProductId,
                                selectedSkin
                            ) {
                                return  function (
                                    event: Event
                                ) {
                                    event
                                        .preventDefault();
                                    event
                                        .stopPropagation();
                                    var clickEpoch = (window.legendmod && window.legendmod._lmAccountResponseEpoch) || 0;
                                    if (!_accountStillValid() || !_liveOwnedFn()(selectedSkin)) {
                                        _requestGridRefresh();
                                        return;
                                    }
                                    /* Deleting a paid custom skin cannot be undone: confirm first. */
                                    var confirmFn = (typeof LM.shop._showDealBuyConfirmationModal === 'function')
                                        ? LM.shop._showDealBuyConfirmationModal
                                        : window._showDealBuyConfirmationModal;
                                    if (typeof confirmFn === 'function') {
                                        confirmFn(
                                            _lmsdT('lmx.sd.deleteConfirm'),
                                            null,
                                            function () {
                                                var curEpoch = (window.legendmod && window.legendmod._lmAccountResponseEpoch) || 0;
                                                if (curEpoch !== clickEpoch || !_accountStillValid() || !_liveOwnedFn()(selectedSkin)) {
                                                    _requestGridRefresh();
                                                    return;
                                                }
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
                        )(productId, skin)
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
                        buyButton.addEventListener('click', (function (selectedProductId, selectedSkin) {
                            return  function (event: Event) {
                                event.preventDefault();
                                event.stopPropagation();
                                var eqNow = _getEquipState();
                                var nowOwned = (eqNow.status === 'equipped' && eqNow.id === selectedProductId) || _liveOwnedFn()(selectedSkin);
                                if (nowOwned || !_skinInfo(selectedProductId, selectedSkin).purchasable) {
                                    _requestGridRefresh();
                                    return;
                                }
                                if (typeof LM.shop.buySkin === 'function') LM.shop.buySkin(selectedProductId);
                            };
                        })(productId, skin));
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
                            'click', (
                                function (
                                    selectedProductId,
                                    selectedSkin
                                ) {
                                    return  function (
                                        event: Event
                                    ) {
                                        event
                                            .preventDefault();
                                        event
                                            .stopPropagation();
                                        var eqNow = _getEquipState();
                                        var nowOwned = (eqNow.status === 'equipped' && eqNow.id === selectedProductId) || _liveOwnedFn()(selectedSkin);
                                        if (nowOwned || !_skinInfo(selectedProductId, selectedSkin).purchasable) {
                                            _requestGridRefresh();
                                            return;
                                        }
                                        if (typeof LM.shop.buySkin === 'function') {
                                            LM.shop.buySkin(
                                                selectedProductId
                                            );
                                        }
                                    };
                                }
                            )(productId, skin)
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
                        if (_promoHasSkin && _promo && _promo.callback) { /* implied: _lmPromoHasSkin checks both */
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
                                return  function (evt: Event) {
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
                'click', (
                    function (
                        selectedProductId,
                        selectedImage,
                        selectedSkin,
                        owned,
                        canPurchase
                    ) {
                        return  function (
                            event: Event
                        ) {
                            /* a click lands on an element (closest is tested) */
                            if (
                                event.target &&
                                typeof  ((event.target) as Element)
                                    .closest ===
                                    'function' &&
                                 ((event.target) as Element)
                                    .closest(
                                        'button'
                                    )
                            ) {
                                return;
                            }
                            var eqNow = _getEquipState();
                            var nowOwned = (eqNow.status === 'equipped' && eqNow.id === selectedProductId) || _liveOwnedFn()(selectedSkin);
                            if (owned) {
                                if (!_accountStillValid() || !nowOwned) {
                                    _requestGridRefresh();
                                    return;
                                }
                                if (typeof LM.shop.equipSkin === 'function') {
                                    LM.shop.equipSkin(
                                        selectedProductId,
                                        selectedImage
                                    );
                                }
                                return;
                            }
                            if (canPurchase) {
                                if (nowOwned || !_skinInfo(selectedProductId, selectedSkin).purchasable) {
                                    _requestGridRefresh();
                                    return;
                                }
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
                    skin,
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
    LM.shop.updatePaginationUI = updatePaginationUI;
    if (typeof window.updatePaginationUI === 'undefined') window.updatePaginationUI = updatePaginationUI;
    LM.shop.populateSkins = populateSkins;
    LM.shop.renderSkinPage = renderSkinPage;
    window.populateSkins = populateSkins;
    window.renderSkinPage = renderSkinPage;
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('accountDomainRuntimeReset', function () {
            if (document.getElementById('skinGrid') && typeof window._skinShopRefresh === 'function') {
                try { window._skinShopRefresh(); } catch (e) { }
            }
        });
    }
})();
