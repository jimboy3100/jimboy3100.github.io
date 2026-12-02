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
    var LM = /** @type {LmShopModules} */ ((window.LM || (window.LM = {})) as LmShopModules);
    LM.shop = LM.shop || {};

    /* ── LoadGameConfiguration ── */

    var _activeSeq = 0;
    /** @type {LmConfigLoadOwner | null} */
    var _inFlightOwner: LmConfigLoadOwner | null = null;
    var _sharedPromiseUrls = typeof WeakMap === 'function' ? new WeakMap() : null;
    var _rejectedPromises = typeof WeakSet === 'function' ? new WeakSet() : null;

    /** @param {LmConfigLoadOwner | null | undefined} owner @returns {boolean} */
    function _lmIsConfigLoadOwner(owner: LmConfigLoadOwner | null | undefined): boolean {
        return !!(owner && owner.seq === _activeSeq);
    }

    /** @param {LmConfigLoadOwner | null | undefined} owner @returns {boolean} */
    function _lmFailConfigLoad(owner: LmConfigLoadOwner | null | undefined): boolean {
        if (!_lmIsConfigLoadOwner(owner)) return false;
        _inFlightOwner = null;
        window._isLoadingGameConfig = false;
        if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') {
            LM.shop._lmSetConfigLoadState('failed', owner ? owner.url : '');
        }
        return true;
    }

    /** @param {string} [nextUrl] */
    function _lmInvalidateConfigLoads(nextUrl?: string) {
        _activeSeq++;
        _inFlightOwner = null;
        window._isLoadingGameConfig = false;
    }

    /** @param {unknown} cfg @param {string} targetUrl @returns {boolean} */
    function _canReuseConfig(cfg: unknown, targetUrl: string): boolean {
        var gc = /** @type {LmGameConfiguration | null | undefined} */ ((cfg) as LmGameConfiguration | null | undefined);
        if (!gc || !gc.gameConfig || !targetUrl) return false;
        if (LM.shop && typeof LM.shop._lmIsConfigVerifiedForUrl === 'function') {
            return LM.shop._lmIsConfigVerifiedForUrl(gc, targetUrl);
        }
        var meta = /** @type {{ _lmConfigMeta?: { url?: unknown, verified?: unknown } }} */ ((gc) as { _lmConfigMeta?: { url?: unknown, verified?: unknown } })._lmConfigMeta;
        return !!(meta && meta.verified !== false && meta.url === targetUrl);
    }

    /** @param {unknown} cfg @param {string} targetUrl */
    function _tagConfig(cfg: unknown, targetUrl: string) {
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
        function _onConfigReady(owner?: LmConfigLoadOwner) {
            if (owner && !_lmIsConfigLoadOwner(owner)) return;
            _inFlightOwner = null;
            window._isLoadingGameConfig = false;
            if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') {
                LM.shop._lmSetConfigLoadState('loaded', owner ? owner.url : '');
            }

            /* Remember agar.io's live catalogue (purchase ID -> bundle) so purchases made
             * while an older library version is shown can be checked against it. */
            if (LM.shop && typeof LM.shop._lmShopShowsLiveConfig === 'function' && LM.shop._lmShopShowsLiveConfig()) {
                if (typeof LM.shop._lmRememberLiveIAPs === 'function') {
                    LM.shop._lmRememberLiveIAPs(window.GameConfiguration);
                }
            }

            /*
             * Legacy select/config metadata remains available.
             */
            if (LM.shop && typeof LM.shop.populateSD === 'function') LM.shop.populateSD();

            /* Always clear and re-populate dealsGrid and skinsGrid when new config is loaded */
            var dealsGrid = document.getElementById('dealsGrid');
            if (dealsGrid) {
                dealsGrid.innerHTML = '';
            }
            window._dealsShopBuilt = false;
            if (LM.shop && typeof LM.shop.populateDealsGrid === 'function') LM.shop.populateDealsGrid();

            var activeTab =
                $('#specialShopModal .shop-tab.active')
                    .attr('data-tab') ||
                'skins';

            if (activeTab === 'deals') {
                if (LM.shop && typeof LM.shop.updateDealsBalance === 'function') LM.shop.updateDealsBalance();
            } else if (
                activeTab === 'skins'
            ) {
                window._skinShopBuilt = false;
                if (LM.shop && typeof LM.shop.populateSkins === 'function') LM.shop.populateSkins();
            } else if (
                activeTab === 'upload'
            ) {
                if (LM.shop && typeof LM.shop.updateUploadBalance === 'function') LM.shop.updateUploadBalance();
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
        var reqOwner: LmConfigLoadOwner = { seq: ++_activeSeq, url: targetUrl };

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

        var selectEl = /** @type {HTMLSelectElement | null} */ ((
            document.getElementById(
                "ss-select-purchases"
            )) as HTMLSelectElement | null);

        if (selectEl) {
            for (
                var selectIndex =
                    selectEl.options.length;
                selectIndex-- > 0;
            ) {
                (selectEl.options as unknown as Record<number, HTMLOptionElement | null>)[
                    selectIndex
                ] = /** @type {null} */ ((null) as null); /* null removes the option: the DOM setter takes it, lib.dom types it without null (any: that boundary) */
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
            var promiseMeta = /** @type {Promise<LmGameConfiguration | null> & { _lmRequestedUrl?: string, _lmResolvedUrl?: string }} */ ((sharedReady) as Promise<LmGameConfiguration | null> & { _lmRequestedUrl?: string, _lmResolvedUrl?: string });
            var boundUrl = String(promiseMeta._lmResolvedUrl || promiseMeta._lmRequestedUrl || (_sharedPromiseUrls && _sharedPromiseUrls.get(sharedReady)) || '');
            if (!boundUrl || boundUrl === targetUrl) {
                if (!boundUrl && _sharedPromiseUrls && targetUrl) {
                    _sharedPromiseUrls.set(sharedReady, targetUrl);
                }
                sharedReady
                    .then(/** @param {LmGameConfiguration | null | undefined} config */ function(config: LmGameConfiguration | null | undefined) {
                        if (!_lmIsConfigLoadOwner(reqOwner)) return;
                        var cfgProv = (LM.shop && typeof LM.shop._lmGetConfigProvenance === 'function'
                            ? LM.shop._lmGetConfigProvenance(config)
                            : (config && /** @type {{ _lmConfigMeta?: { url?: unknown, verified?: unknown } }} */ ((config) as { _lmConfigMeta?: { url?: unknown, verified?: unknown } })._lmConfigMeta)) || null;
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
                            if (LM.shop && typeof LM.shop._fetchConfigFallback === 'function') {
                                LM.shop._fetchConfigFallback(_onConfigReady, reqOwner);
                            }
                        }
                    })
                    .catch(/** @param {unknown} error */ function(error: unknown) {
                        if (!_lmIsConfigLoadOwner(reqOwner)) return;
                        if (_rejectedPromises) _rejectedPromises.add(promiseMeta);
                        console.warn(
                            '[Shop] Shared config promise failed:',
                            error
                        );

                        if (LM.shop && typeof LM.shop._fetchConfigFallback === 'function') {
                            LM.shop._fetchConfigFallback(_onConfigReady, reqOwner);
                        }
                    });

                return;
            }
        }

        if (LM.shop && typeof LM.shop._fetchConfigFallback === 'function') {
            LM.shop._fetchConfigFallback(_onConfigReady, reqOwner);
        }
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
