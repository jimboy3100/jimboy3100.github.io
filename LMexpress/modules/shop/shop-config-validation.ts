// @ts-check
/* shop-config-validation.js — Live config & IAP purchase validation.
 *
 * Extracts: _lmShopShowsLiveConfig, _lmIAPBundleMap,
 *           _lmRememberLiveIAPs, _lmPurchaseAllowedForShownConfig.
 *
 * Config validation helpers that ensure purchases only go through
 * when the shop is showing the live GameConfiguration, or when
 * the IAP ID+bundle matches the live catalogue.
 */
(function () {
    'use strict';
    if (window._lmShopConfigValidationLoaded) return;
    window._lmShopConfigValidationLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /** @type {WeakMap<object, LmConfigProvenance> | null} */
    var _configProv: WeakMap<object, LmConfigProvenance> | null = typeof WeakMap === 'function' ? new WeakMap() : null;
    /** @type {'idle' | 'loading' | 'loaded' | 'failed'} */
    var _loadStatus: 'idle' | 'loading' | 'loaded' | 'failed' = 'idle';

    /** @param {unknown} config @param {string} url @param {boolean} [verified] */
    function _lmTagConfigProvenance(config: unknown, url: string, verified?: boolean) {
        if (!config || typeof config !== 'object') return;
        var entry = { url: String(url || ''), verified: verified !== false };
        if (_configProv) _configProv.set(config, entry);
        try {
            Object.defineProperty(config, '_lmConfigMeta', {
                value: entry,
                configurable: true,
                enumerable: false,
                writable: true
            });
        } catch (e) { }
    }

    /** @param {unknown} config @returns {LmConfigProvenance | null} */
    function _lmGetConfigProvenance(config: unknown): LmConfigProvenance | null {
        if (!config || typeof config !== 'object') return null;
        if (_configProv) {
            var stored = _configProv.get(config);
            if (stored) return stored;
        }
        var meta = /** @type {{ _lmConfigMeta?: { url?: unknown, verified?: unknown } }} */ ((config) as { _lmConfigMeta?: { url?: unknown, verified?: unknown } })._lmConfigMeta;
        if (meta && typeof meta.url === 'string') {
            return { url: meta.url, verified: meta.verified !== false };
        }
        return null;
    }

    /** @param {unknown} config @param {string} targetUrl @returns {boolean} */
    function _lmIsConfigVerifiedForUrl(config: unknown, targetUrl: string): boolean {
        const gc: LmGameConfiguration | null = config && typeof config === 'object' ? Object(config) : null;
        if (!gc || !gc.gameConfig || !targetUrl) return false;
        var prov = _lmGetConfigProvenance(gc);
        return !!(prov && prov.verified && prov.url === String(targetUrl));
    }

    /** @param {'idle' | 'loading' | 'loaded' | 'failed'} status @param {string} [_url] */
    function _lmSetConfigLoadState(status: 'idle' | 'loading' | 'loaded' | 'failed', _url?: string) {
        _loadStatus = status;
    }

    /** @returns {boolean} */
    function _lmIsConfigLoadPendingOrFailed(): boolean {
        return !!(window._isLoadingGameConfig ||
            _loadStatus === 'loading' ||
            _loadStatus === 'failed' ||
            (_loadStatus === 'loaded' && window.GameConfiguration === null));
    }

    /* ---- _lmShopShowsLiveConfig ---- */
    function _lmShopShowsLiveConfig() {
        if (_lmIsConfigLoadPendingOrFailed()) return false;
        var liveUrl = typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '';
        var dest = window.MiniclipConfigDestination;
        if (dest && (!liveUrl || dest !== liveUrl)) return false;
        var shown = window.GameConfiguration;
        if (shown) {
            var prov = _lmGetConfigProvenance(shown);
            if (prov) {
                if (!prov.verified || !liveUrl || prov.url !== liveUrl) return false;
                if (dest && prov.url !== dest) return false;
            } else if (_loadStatus === 'loaded') {
                return false;
            }
        }
        return !dest || (!!liveUrl && dest === liveUrl);
    }

    /** The guarded call the skin and deal purchase paths share: true only when the validator exists and says so. @returns {boolean} */
    function _lmShopLiveConfigOk(): boolean {
        var fn = (LM.shop && typeof LM.shop._lmShopShowsLiveConfig === 'function' && LM.shop._lmShopShowsLiveConfig) ||
            (typeof window._lmShopShowsLiveConfig === 'function' && window._lmShopShowsLiveConfig);
        return typeof fn === 'function' && !!fn();
    }

    /* ---- _lmIAPBundleMap ---- */
    /** @param {LmGameConfiguration | null | undefined} config @returns {Record<string, string> | null} id -> bundle id */
    function _lmIAPBundleMap(config: LmGameConfiguration | null | undefined): Record<string, string> | null {
        /** @type {Record<string, string>} */
        var map: Record<string, string> = {};
        if (!config || !config.gameConfig) return null;
        const sections: Record<string, unknown> = Object(config.gameConfig);
        const rows = sections['Wallet - In-App Purchases'];
        if (!rows) return null;
        const rowList: Record<string, unknown> = Object(rows);
        if (!rowList['length']) return null;
        for (var i = 0; i < Number(rowList['length']); i++) {
            const rawRow = rowList[i];
            if (!rawRow) continue;
            const row: Record<string, unknown> = Object(rawRow);
            const idView: Record<string, unknown> = Object(row['id']);
            const bundleView: Record<string, unknown> = Object(row['bundleId']);
            const id = (row['id'] && idView['_value']) || row['id'];
            const bundle = (row['bundleId'] && bundleView['_value']) || row['bundleId'];
            if (id) map[String(id)] = String(bundle || '');
        }
        return map;
    }

    /* ---- _lmRememberLiveIAPs ---- */
    /** @param {LmGameConfiguration | null | undefined} config */
    function _lmRememberLiveIAPs(config: LmGameConfiguration | null | undefined) {
        if (!config || !_lmShopShowsLiveConfig()) return;
        var liveUrl = typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '';
        var prov = _lmGetConfigProvenance(config);
        if (prov && (!prov.verified || !liveUrl || prov.url !== liveUrl)) return;
        var map = _lmIAPBundleMap(config);
        if (map) window._lmLiveIAPMap = map;
    }

    /* ---- _lmPurchaseAllowedForShownConfig ---- */
    /** @param {string} purchaseId @returns {boolean} */
    function _lmPurchaseAllowedForShownConfig(purchaseId: string): boolean {
        if (_lmIsConfigLoadPendingOrFailed()) return false;
        var dest = window.MiniclipConfigDestination || (typeof window.LM_CONFIG_URL === 'function' ? window.LM_CONFIG_URL() : '');
        var shown = window.GameConfiguration;
        if (shown) {
            var prov = _lmGetConfigProvenance(shown);
            if (prov && (!prov.verified || (dest && prov.url !== dest))) return false;
            if (!prov && _loadStatus === 'loaded') return false;
        }
        if (_lmShopShowsLiveConfig()) return true;
        var live = window._lmLiveIAPMap;
        if (!live || !Object.prototype.hasOwnProperty.call(live, purchaseId)) return false;
        var shownMap = _lmIAPBundleMap(shown);
        if (shownMap && Object.prototype.hasOwnProperty.call(shownMap, purchaseId) &&
            shownMap[purchaseId] !== live[purchaseId]) return false;
        return true;
    }

    /**
     * External bootstrap / evaluator guard: prevents late master bootstrap or
     * getAgarConfigIndex() fallback from overwriting shop-displayed window.GameConfiguration
     * while the shop is loading, failed, showing another catalogue, or choosing a different URL.
     * Gameplay sections still initialize LMAgarGameConfiguration cleanly.
     * @param {unknown} gc
     * @returns {boolean}
     */
    function _lmCanAdoptExternalGameConfig(gc: unknown): boolean {
        if (!gc || typeof gc !== 'object') return false;
        if (window.GameConfiguration === gc) return true;
        if (_lmIsConfigLoadPendingOrFailed()) return false;
        if (_loadStatus === 'loaded' && window.GameConfiguration && window.GameConfiguration !== gc) return false;
        if (window._lmShopConfigUrlChosen) {
            var chosenUrl = window.MiniclipConfigDestination || '';
            if (!chosenUrl || !_lmIsConfigVerifiedForUrl(gc, chosenUrl)) return false;
        }
        return true;
    }

    /* the account/connection/config state a purchase confirmation was opened under; the confirm click compares a fresh one,
     * so a login, reconnect or config change in between cancels it (shop-buy-skin.js, shop-payment.js) */
    function _lmShopConfirmSnap(): LmShopConfirmSnap {
        return {
            uid: typeof window.agarioUID === 'string' ? window.agarioUID.trim() : '',
            encodedUid: String(window.agarioEncodedUID || ''),
            authGen: window.master && typeof window.master.authGeneration === 'number' ? window.master.authGeneration : 0,
            connSeq: window.legendmod && typeof window.legendmod._connectSeq === 'number' ? window.legendmod._connectSeq : 0,
            cfg: window.GameConfiguration,
            dest: String(window.MiniclipConfigDestination || ''),
            ver: String(window.agarversion || '')
        };
    }

    /* ---- Register on namespace ---- */
    LM.shop._lmTagConfigProvenance         = _lmTagConfigProvenance;
    LM.shop._lmGetConfigProvenance         = _lmGetConfigProvenance;
    LM.shop._lmIsConfigVerifiedForUrl      = _lmIsConfigVerifiedForUrl;
    LM.shop._lmSetConfigLoadState          = _lmSetConfigLoadState;
    LM.shop._lmIsConfigLoadPendingOrFailed = _lmIsConfigLoadPendingOrFailed;
    LM.shop._lmCanAdoptExternalGameConfig  = _lmCanAdoptExternalGameConfig;
    LM.shop._lmShopShowsLiveConfig         = _lmShopShowsLiveConfig;
    LM.shop._lmShopLiveConfigOk            = _lmShopLiveConfigOk;
    LM.shop._lmShopConfirmSnap             = _lmShopConfirmSnap;
    LM.shop._lmIAPBundleMap                = _lmIAPBundleMap;
    LM.shop._lmRememberLiveIAPs            = _lmRememberLiveIAPs;
    LM.shop._lmPurchaseAllowedForShownConfig = _lmPurchaseAllowedForShownConfig;

    /* Backward-compat window globals */
    if (typeof window._lmShopShowsLiveConfig === 'undefined') window._lmShopShowsLiveConfig = _lmShopShowsLiveConfig;
    if (typeof window._lmIAPBundleMap === 'undefined') window._lmIAPBundleMap = _lmIAPBundleMap;
    if (typeof window._lmRememberLiveIAPs === 'undefined') window._lmRememberLiveIAPs = _lmRememberLiveIAPs;
    if (typeof window._lmPurchaseAllowedForShownConfig === 'undefined') window._lmPurchaseAllowedForShownConfig = _lmPurchaseAllowedForShownConfig;
})();
