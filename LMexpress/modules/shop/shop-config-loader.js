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

    function LoadGameConfiguration() {
        function _onConfigReady() {
            window._isLoadingGameConfig = false;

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
         * MiniclipConfigDestination is set at load, so it is never empty. The
         * already-loaded config is valid while it still points at the default
         * URL (URL/version changes clear these caches before calling here).
         */
        /*
         * The login response can move window.agarversion to a newer config after
         * this file (and master's config fetch) used the stored one. Unless the
         * user picked a library version or URL, follow agar.io's current config
         * and fetch it once: the cached config is the older version, and the
         * stale load-time URL used to be refetched instead.
         */
        var _lmFollowLatestConfig = false;
        if (
            !window._lmShopConfigUrlChosen &&
            !window._isLoadingGameConfig &&
            typeof window.LM_CONFIG_URL === 'function' &&
            window.MiniclipConfigDestination &&
            window.MiniclipConfigDestination !== window.LM_CONFIG_URL()
        ) {
            window.MiniclipConfigDestination = window.LM_CONFIG_URL();
            $('#GameConfigurationUrl').val(window.MiniclipConfigDestination);
            _lmFollowLatestConfig = true;
        }

        var _lmConfigIsDefault =
            !_lmFollowLatestConfig && (
            !window.MiniclipConfigDestination ||
            (typeof window.LM_CONFIG_URL === 'function' &&
                window.MiniclipConfigDestination === window.LM_CONFIG_URL()));

        if (
            _lmConfigIsDefault &&
            window.GameConfiguration &&
            window.GameConfiguration.gameConfig
        ) {
            _onConfigReady();
            return;
        }

        if (
            _lmConfigIsDefault &&
            window.master &&
            window.master.GameConfiguration &&
            window.master.GameConfiguration
                .gameConfig
        ) {
            window.GameConfiguration =
                window.master
                    .GameConfiguration;

            _onConfigReady();
            return;
        }

        if (
            _lmConfigIsDefault &&
            window.LMGameConfiguration &&
            window.LMGameConfiguration
                .gameConfig
        ) {
            window.GameConfiguration =
                window.LMGameConfiguration;

            _onConfigReady();
            return;
        }

        /*
         * Multiple callers may request configuration while the modal initializes.
         * Maintain one in-flight Promise or fallback request.
         */
        if (window._isLoadingGameConfig) {
            return;
        }

        window._isLoadingGameConfig = true;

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

        if (
            _lmConfigIsDefault &&
            window.LMGameConfigurationReady &&
            typeof window
                .LMGameConfigurationReady
                .then === 'function'
        ) {
            window.LMGameConfigurationReady
                .then(/** @param {LmGameConfiguration | null | undefined} config */ function(config) {
                    if (
                        config &&
                        config.gameConfig
                    ) {
                        window.GameConfiguration =
                            config;

                        _onConfigReady();
                    } else {
                        _fetchConfigFallback(
                            _onConfigReady
                        );
                    }
                })
                .catch(/** @param {unknown} error */ function(error) {
                    console.warn(
                        '[Shop] Shared config promise failed:',
                        error
                    );

                    _fetchConfigFallback(
                        _onConfigReady
                    );
                });

            return;
        }

        _fetchConfigFallback(
            _onConfigReady
        );
    }

    /* ── registration ── */

    LM.shop.LoadGameConfiguration = LoadGameConfiguration;

    if (typeof window.LoadGameConfiguration === 'undefined') {
        window.LoadGameConfiguration = LoadGameConfiguration;
    }

})();
