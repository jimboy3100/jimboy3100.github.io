// @ts-check
/**
 * shop-config-loader.js
 * Extracted from skinsAndDeals.js — LoadGameConfiguration orchestrator.
 */
(function () {
    'use strict';
    if (window._lmShopConfigLoaderLoaded) return;
    window._lmShopConfigLoaderLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /* ── helper bridges ── */
    /* Each bridge passes its own arguments on to the owner as they came (any: a forwarding
     * boundary, the owner's JSDoc types them). */

    function _lmShopShowsLiveConfig() {
        if (LM.shop && typeof LM.shop._lmShopShowsLiveConfig === 'function') return LM.shop._lmShopShowsLiveConfig.apply(null, /** @type {any} */ (arguments));
        if (typeof window._lmShopShowsLiveConfig === 'function') return window._lmShopShowsLiveConfig.apply(null, arguments);
    }

    function _lmRememberLiveIAPs() {
        if (LM.shop && typeof LM.shop._lmRememberLiveIAPs === 'function') return LM.shop._lmRememberLiveIAPs.apply(null, /** @type {any} */ (arguments));
        if (typeof window._lmRememberLiveIAPs === 'function') return window._lmRememberLiveIAPs.apply(null, arguments);
    }

    function populateSD() {
        if (LM.shop && typeof LM.shop.populateSD === 'function') return LM.shop.populateSD.apply(null, /** @type {any} */ (arguments));
        if (typeof window.populateSD === 'function') return window.populateSD.apply(null, arguments);
    }

    function populateDealsGrid() {
        if (LM.shop && typeof LM.shop.populateDealsGrid === 'function') return LM.shop.populateDealsGrid.apply(null, /** @type {any} */ (arguments));
        if (typeof window.populateDealsGrid === 'function') return window.populateDealsGrid.apply(null, arguments);
    }

    function updateDealsBalance() {
        if (LM.shop && typeof LM.shop.updateDealsBalance === 'function') return LM.shop.updateDealsBalance.apply(null, /** @type {any} */ (arguments));
        if (typeof window.updateDealsBalance === 'function') return window.updateDealsBalance.apply(null, arguments);
    }

    function updateUploadBalance() {
        if (LM.shop && typeof LM.shop.updateUploadBalance === 'function') return LM.shop.updateUploadBalance.apply(null, /** @type {any} */ (arguments));
        if (typeof window.updateUploadBalance === 'function') return window.updateUploadBalance.apply(null, arguments);
    }

    function populateSkins() {
        if (LM.shop && typeof LM.shop.populateSkins === 'function') return LM.shop.populateSkins.apply(null, /** @type {any} */ (arguments));
        if (typeof window.populateSkins === 'function') return window.populateSkins.apply(null, arguments);
    }

    function _fetchConfigFallback() {
        if (LM.shop && typeof LM.shop._fetchConfigFallback === 'function') return LM.shop._fetchConfigFallback.apply(null, /** @type {any} */ (arguments));
        if (typeof window._fetchConfigFallback === 'function') return window._fetchConfigFallback.apply(null, arguments);
    }

    /* ── LoadGameConfiguration ── */

    var _activeSeq = 0;
    /** @type {LmConfigLoadOwner | null} */
    var _inFlightOwner = null;
    var _sharedPromiseUrls = typeof WeakMap === 'function' ? new WeakMap() : null;
    var _rejectedPromises = typeof WeakSet === 'function' ? new WeakSet() : null;

    /** @param {LmConfigLoadOwner | null | undefined} owner @returns {boolean} */
    function _lmIsConfigLoadOwner(owner) {
        return !!(owner && owner.seq === _activeSeq);
    }

    /** @param {LmConfigLoadOwner | null | undefined} owner @returns {boolean} */
    function _lmFailConfigLoad(owner) {
        if (!_lmIsConfigLoadOwner(owner)) return false;
        _inFlightOwner = null;
        window._isLoadingGameConfig = false;
        if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') {
            LM.shop._lmSetConfigLoadState('failed', owner ? owner.url : '');
        }
        return true;
    }

    /** @param {string} [nextUrl] */
    function _lmInvalidateConfigLoads(nextUrl) {
        _activeSeq++;
        _inFlightOwner = null;
        window._isLoadingGameConfig = false;
    }

    /** @param {unknown} cfg @param {string} targetUrl @returns {boolean} */
    function _canReuseConfig(cfg, targetUrl) {
        var gc = /** @type {LmGameConfiguration | null | undefined} */ (cfg);
        if (!gc || !gc.gameConfig || !targetUrl) return false;
        if (LM.shop && typeof LM.shop._lmIsConfigVerifiedForUrl === 'function') {
            return LM.shop._lmIsConfigVerifiedForUrl(gc, targetUrl);
        }
        var meta = /** @type {{ _lmConfigMeta?: { url?: unknown, verified?: unknown } }} */ (gc)._lmConfigMeta;
        return !!(meta && meta.verified !== false && meta.url === targetUrl);
    }

    /** @param {unknown} cfg @param {string} targetUrl */
    function _tagConfig(cfg, targetUrl) {
        if (LM.shop && typeof LM.shop._lmTagConfigProvenance === 'function') {
            LM.shop._lmTagConfigProvenance(cfg, targetUrl, true);
        } else if (cfg && typeof cfg === 'object') {
            try {
                Object.defineProperty(cfg, '_lmConfigMeta', {
                    value: { url: String(targetUrl), verified: true },
                    configurable: true,
                    enumerable: false,
                    writable: true
                });
            } catch (e) { }
        }
    }

    function LoadGameConfiguration() {
        /** @param {LmConfigLoadOwner} [owner] */
        function _onConfigReady(owner) {
            if (owner && !_lmIsConfigLoadOwner(owner)) return;
            _inFlightOwner = null;
            window._isLoadingGameConfig = false;
            if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') {
                LM.shop._lmSetConfigLoadState('loaded', owner ? owner.url : '');
            }

            /* Remember agar.io's live catalogue (purchase ID -> bundle) so purchases made
             * while an older library version is shown can be checked against it. */
            if (_lmShopShowsLiveConfig()) {
                _lmRememberLiveIAPs(window.GameConfiguration);
            }

            /*
             * Legacy select/config metadata remains available.
             */
            populateSD();

            /* Always clear and re-populate dealsGrid and skinsGrid when new config is loaded */
            var dealsGrid = document.getElementById('dealsGrid');
            if (dealsGrid) {
                dealsGrid.innerHTML = '';
            }
            window._dealsShopBuilt = false;
            populateDealsGrid();

            var activeTab =
                $('#specialShopModal .shop-tab.active')
                    .attr('data-tab') ||
                'skins';

            if (activeTab === 'deals') {
                updateDealsBalance();
            } else if (
                activeTab === 'skins'
            ) {
                window._skinShopBuilt = false;
                populateSkins();
            } else if (
                activeTab === 'upload'
            ) {
                updateUploadBalance();
            }
        }

        /*
         * Follow agar.io's latest live version unless the user picked a library
         * version or URL; update destination even if an older fetch is in flight.
         */
        var liveUrl = typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '';
        var _lmFollowLatestConfig = false;
        if (
            !window._lmShopConfigUrlChosen &&
            liveUrl &&
            window.MiniclipConfigDestination &&
            window.MiniclipConfigDestination !== liveUrl
        ) {
            window.MiniclipConfigDestination = liveUrl;
            $('#GameConfigurationUrl').val(window.MiniclipConfigDestination);
            _lmFollowLatestConfig = true;
        }

        var targetUrl = String(window.MiniclipConfigDestination || liveUrl || '');
        var _lmConfigIsDefault =
            !_lmFollowLatestConfig && (
            !window.MiniclipConfigDestination ||
            (!!liveUrl && window.MiniclipConfigDestination === liveUrl));

        /*
         * Coalesce only when the in-flight request already targets the same effective URL.
         */
        if (
            window._isLoadingGameConfig &&
            _inFlightOwner &&
            _inFlightOwner.seq === _activeSeq &&
            _inFlightOwner.url === targetUrl
        ) {
            return;
        }

        /** @type {LmConfigLoadOwner} */
        var reqOwner = { seq: ++_activeSeq, url: targetUrl };

        if (_canReuseConfig(window.GameConfiguration, targetUrl)) {
            _onConfigReady(reqOwner);
            return;
        }

        if (
            window.master &&
            _canReuseConfig(window.master.GameConfiguration, targetUrl)
        ) {
            window.GameConfiguration =
                window.master
                    .GameConfiguration;

            _onConfigReady(reqOwner);
            return;
        }

        if (_canReuseConfig(window.LMGameConfiguration, targetUrl)) {
            window.GameConfiguration =
                window.LMGameConfiguration;

            _onConfigReady(reqOwner);
            return;
        }

        _inFlightOwner = reqOwner;
        window._isLoadingGameConfig = true;
        if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') {
            LM.shop._lmSetConfigLoadState('loading', targetUrl);
        }

        var selectEl = /** @type {HTMLSelectElement | null} */ (
            document.getElementById(
                "ss-select-purchases"
            ));

        if (selectEl) {
            for (
                var selectIndex =
                    selectEl.options.length;
                selectIndex-- > 0;
            ) {
                selectEl.options[
                    selectIndex
                ] = /** @type {any} */ (null); /* null removes the option: the DOM setter takes it, lib.dom types it without null (any: that boundary) */
            }
        }

        $(".xpmt-skins2").css(
            'background-image',
            ''
        );

        $(".xpmt-skins").css(
            'background-image',
            ''
        );

        var sharedReady = window.LMGameConfigurationReady;
        if (
            _lmConfigIsDefault &&
            sharedReady &&
            typeof sharedReady.then === 'function' &&
            !(_rejectedPromises && _rejectedPromises.has(sharedReady))
        ) {
            var promiseMeta = /** @type {Promise<LmGameConfiguration | null> & { _lmRequestedUrl?: string, _lmResolvedUrl?: string }} */ (sharedReady);
            var boundUrl = String(promiseMeta._lmResolvedUrl || promiseMeta._lmRequestedUrl || (_sharedPromiseUrls && _sharedPromiseUrls.get(sharedReady)) || '');
            if (!boundUrl || boundUrl === targetUrl) {
                if (!boundUrl && _sharedPromiseUrls && targetUrl) {
                    _sharedPromiseUrls.set(sharedReady, targetUrl);
                }
                sharedReady
                    .then(/** @param {LmGameConfiguration | null | undefined} config */ function(config) {
                        if (!_lmIsConfigLoadOwner(reqOwner)) return;
                        var cfgProv = (LM.shop && typeof LM.shop._lmGetConfigProvenance === 'function'
                            ? LM.shop._lmGetConfigProvenance(config)
                            : (config && /** @type {{ _lmConfigMeta?: { url?: unknown, verified?: unknown } }} */ (config)._lmConfigMeta)) || null;
                        if (
                            config &&
                            config.gameConfig &&
                            (!cfgProv || (cfgProv.verified !== false && cfgProv.url === reqOwner.url))
                        ) {
                            _tagConfig(config, reqOwner.url);
                            window.GameConfiguration = config;
                            _onConfigReady(reqOwner);
                        } else {
                            if (_rejectedPromises) _rejectedPromises.add(promiseMeta);
                            _fetchConfigFallback(
                                _onConfigReady,
                                reqOwner
                            );
                        }
                    })
                    .catch(/** @param {unknown} error */ function(error) {
                        if (!_lmIsConfigLoadOwner(reqOwner)) return;
                        if (_rejectedPromises) _rejectedPromises.add(promiseMeta);
                        console.warn(
                            '[Shop] Shared config promise failed:',
                            error
                        );

                        _fetchConfigFallback(
                            _onConfigReady,
                            reqOwner
                        );
                    });

                return;
            }
        }

        _fetchConfigFallback(
            _onConfigReady,
            reqOwner
        );
    }

    /* ── registration ── */

    LM.shop.LoadGameConfiguration    = LoadGameConfiguration;
    LM.shop._lmIsConfigLoadOwner     = _lmIsConfigLoadOwner;
    LM.shop._lmFailConfigLoad        = _lmFailConfigLoad;
    LM.shop._lmInvalidateConfigLoads = _lmInvalidateConfigLoads;

    if (typeof window.LoadGameConfiguration === 'undefined') {
        window.LoadGameConfiguration = LoadGameConfiguration;
    }

})();
