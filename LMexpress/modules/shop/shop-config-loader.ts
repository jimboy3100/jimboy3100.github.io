// @ts-check
/**
 * shop-config-loader.js
 * Extracted from skinsAndDeals.js — LoadGameConfiguration orchestrator.
 */
(function () {
    'use strict';
    if (window._lmShopConfigLoaderLoaded) return;
    window._lmShopConfigLoaderLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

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

    /** @param {string} [_nextUrl] */
    function _lmInvalidateConfigLoads(_nextUrl?: string) {
        _activeSeq++;
        _inFlightOwner = null;
        window._isLoadingGameConfig = false;
    }

    /* #266 FX-SHOP-11: the Shop's config source changes here only (the version list and the URL field of
     * shop-modal.js, a library version of deal-utils.js; each copied this reset list): the chosen URL, whether
     * it is a chosen version (not the live LM_CONFIG_URL, which follows agar.io's later versions), the shown
     * catalog and loads in flight dropped, both grids built again, then the load. */
    /** @param {string} url */
    function setConfigSource(url: string): void {
        window.MiniclipConfigDestination = url;
        window._lmShopConfigUrlChosen = !(typeof window.LM_CONFIG_URL === 'function' && url === window.LM_CONFIG_URL());
        window.GameConfiguration = null;
        _lmInvalidateConfigLoads(url);
        window._dealsShopBuilt = false;
        window._skinShopBuilt = false;
        if (typeof window.LoadGameConfiguration === 'function') window.LoadGameConfiguration();
    }

    /** @param {unknown} cfg @param {string} targetUrl @returns {boolean} */
    function _canReuseConfig(cfg: unknown, targetUrl: string): boolean {
        const gc: LmGameConfiguration | null = cfg && typeof cfg === 'object' ? Object(cfg) : null;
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

    /* Direct configuration fetch, used when the shared configuration is unavailable. */
    var lmShopMsg = (LM.shop && LM.shop.lmShopMsg) || function (_c, k) { return k; }; /* owner: shop-i18n.js */

    /**
     * @param {(owner?: LmConfigLoadOwner) => void} callback runs once window.GameConfiguration is set
     * @param {LmConfigLoadOwner} [owner]
     */
    function _fetchConfigFallback(callback: (owner?: LmConfigLoadOwner) => void, owner?: LmConfigLoadOwner) {
        var targetUrl = (owner && owner.url) || window.MiniclipConfigDestination || (typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '');
        var isCurrent = function() {
            return !owner || !LM.shop || typeof LM.shop._lmIsConfigLoadOwner !== 'function' || LM.shop._lmIsConfigLoadOwner(owner);
        };
        /* Invalid responses and transport failures retire the same request. */
        function settleFailure(): void {
            if (LM.shop && typeof LM.shop._lmFailConfigLoad === 'function' && owner) {
                LM.shop._lmFailConfigLoad(owner);
            } else {
                window._isLoadingGameConfig = false;
                if (LM.shop && typeof LM.shop._lmSetConfigLoadState === 'function') LM.shop._lmSetConfigLoadState('failed', targetUrl);
            }
        }
        $.ajax({
            url: targetUrl,
            type: 'GET',
            timeout: 8000,
            success: function(info: unknown) {
                if (!isCurrent()) return;
                if (typeof info === 'string') {
                    try { info = JSON.parse(info); } catch(e) { info = null; }
                }
                /* Accept only a real GameConfiguration: anything else (an HTML page, another
                 * JSON shape) used to be stored and re-requested in an endless loop. */
                const envelope: LmGameConfiguration | null = info && typeof info === 'object' ? Object(info) : null;
                if (!envelope || !envelope.gameConfig) {
                    settleFailure();
                    console.warn('[Shop] Config URL did not return a GameConfiguration:', targetUrl);
                    if (typeof toastr !== 'undefined') toastr.error(lmShopMsg('shop', 'lmx.sd.badConfigUrl'));
                    return;
                }
                if (LM.shop && typeof LM.shop._lmTagConfigProvenance === 'function') {
                    LM.shop._lmTagConfigProvenance(envelope, targetUrl, true);
                }
                window.GameConfiguration = envelope;
                callback(owner);
            },
            error: /** @param {unknown} err */ function(err: unknown) {
                if (!isCurrent()) return;
                settleFailure();
                console.warn('[Shop] Config fetch failed:', err);
            }
        });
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

        /* Every fallback path settles its request, even if the optional script failed to load. */
        function startFallback(owner: LmConfigLoadOwner): void {
            if (!_lmIsConfigLoadOwner(owner)) return;
            if (LM.shop && typeof LM.shop._fetchConfigFallback === 'function') {
                LM.shop._fetchConfigFallback(_onConfigReady, owner);
            } else {
                _lmFailConfigLoad(owner);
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
            var promiseMeta = sharedReady as Promise<unknown> & { _lmRequestedUrl?: string; _lmResolvedUrl?: string };
            var boundUrl = String(promiseMeta._lmResolvedUrl || promiseMeta._lmRequestedUrl || (_sharedPromiseUrls && _sharedPromiseUrls.get(sharedReady)) || '');
            if (!boundUrl || boundUrl === targetUrl) {
                if (!boundUrl && _sharedPromiseUrls && targetUrl) {
                    _sharedPromiseUrls.set(sharedReady, targetUrl);
                }
                sharedReady
                    .then(function(config: unknown) {
                        if (!_lmIsConfigLoadOwner(reqOwner)) return;
                        const envelope: LmGameConfiguration | null = config && typeof config === 'object' ? Object(config) : null;
                        var cfgProv = (LM.shop && typeof LM.shop._lmGetConfigProvenance === 'function'
                            ? LM.shop._lmGetConfigProvenance(config)
                            : (config ? /** @type {{ _lmConfigMeta?: { url?: unknown, verified?: unknown } }} */ ((config) as { _lmConfigMeta?: { url?: unknown, verified?: unknown } })._lmConfigMeta : null)) || null;
                        if (
                            envelope &&
                            envelope.gameConfig &&
                            (!cfgProv || (cfgProv.verified !== false && cfgProv.url === reqOwner.url))
                        ) {
                            _tagConfig(envelope, reqOwner.url);
                            window.GameConfiguration = envelope;
                            _onConfigReady(reqOwner);
                        } else {
                            if (_rejectedPromises) _rejectedPromises.add(promiseMeta);
                            startFallback(reqOwner);
                        }
                    })
                    .catch(/** @param {unknown} error */ function(error: unknown) {
                        if (!_lmIsConfigLoadOwner(reqOwner)) return;
                        // The catalogue is already published; a later UI failure is not an acquisition failure.
                        if (_inFlightOwner !== reqOwner) {
                            console.warn('[Shop] Config ready callback failed:', error);
                            return;
                        }
                        if (_rejectedPromises) _rejectedPromises.add(promiseMeta);
                        console.warn(
                            '[Shop] Shared config promise failed:',
                            error
                        );

                        startFallback(reqOwner);
                    });

                return;
            }
        }

        startFallback(reqOwner);
    }

    /* ── registration ── */

    LM.shop._fetchConfigFallback     = _fetchConfigFallback;
    LM.shop.LoadGameConfiguration    = LoadGameConfiguration;
    LM.shop._lmIsConfigLoadOwner     = _lmIsConfigLoadOwner;
    LM.shop._lmFailConfigLoad        = _lmFailConfigLoad;
    LM.shop._lmInvalidateConfigLoads = _lmInvalidateConfigLoads;
    LM.shop.setConfigSource          = setConfigSource;

    if (typeof window._fetchConfigFallback === 'undefined') window._fetchConfigFallback = _fetchConfigFallback;

    if (typeof window.LoadGameConfiguration === 'undefined') {
        window.LoadGameConfiguration = LoadGameConfiguration;
    }

})();
