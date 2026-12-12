// @ts-check
/* deal-utils.js — Deal/bundle helper functions for the shop.
 *
 * Extracts: _sdEscHtml, _sdDealPriceLabel, _getMaxGameplayId,
 * markSkinsAsSeen, getNewestSkins, getSkinDealPacks, getDealSkinEntries,
 * getDealSkinImages, renderDealSkinMiniIcons, getDealSkinImage,
 * populateLibConfig, letterCount, _showDealBuyConfirmationModal.
 *
 * These are all standalone functions used by the shop UI for deal
 * card rendering, skin discovery, and configuration helpers.
 */
(function () {
    'use strict';
    if (window._lmDealUtilsLoaded) return;
    window._lmDealUtilsLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme: () => Partial<LmShopTheme> = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */

    /* ---- _sdEscHtml: the one HTML escaper (utils/html-escape.js loads before this file in every list
     * that has it, developers/tests/helperowners.js); LM.shop.escHtml is that same function ---- */
    if (!LM.utils || !LM.utils.escapeHtml) throw new Error('deal-utils.js: utils/html-escape.js loads first');
    var _sdEscHtml = LM.utils.escapeHtml;

    /* ---- letterCount ---- */
    /** @param {string} string @param {string} letter @param {boolean} [caseSensitive] @returns {number} */
    function letterCount(string: string, letter: string, caseSensitive?: boolean): number {
        if (!string || !letter) return 0;
        var s = caseSensitive ? string : String(string).toLowerCase();
        var l = caseSensitive ? letter : String(letter).toLowerCase();
        var count = 0;
        var pos = s.indexOf(l);
        while (pos !== -1) { count++; pos = s.indexOf(l, pos + l.length); }
        return count;
    }

    /* ---- populateLibConfig ---- */
    function populateLibConfig() {
        /* the library version <select> of the shop's settings */
        var x = /** @type {HTMLSelectElement | null} */ ((document.getElementById("ss-select-agarVersionDestinations")) as HTMLSelectElement | null);
        if (!window.agarversionDestinations || !x) return;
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

    /* ---- _showDealBuyConfirmationModal ---- */
    /* The confirmation before a soft deal buy (DNA / coins), an offerable bundle, a boost activation
     * and a paid custom skin delete (shop-payment.js, skin-shop-core.js). onConfirm runs only after
     * Confirm; Cancel or a click on the overlay closes it without running it. The modal is
     * LM.shop.confirmModal (shop-modal-factory.js, loaded before this file in every loader list): the
     * title and the header are escaped here, the price inside lmx.sd.priceIs by _lmsdE. Without the
     * factory nothing runs, so a purchase never goes out unconfirmed. */
    /**
     * @param {string} title  plain text, the deal / product name (may come from the server config)
     * @param {string | null} priceLabel  plain text (e.g. "1,000 DNA"); null: no price line
     * @param {() => void} onConfirm  runs after Confirm
     * @param {string} [headerText]  plain text header instead of the purchase confirmation one
     */
    function _showDealBuyConfirmationModal(title: string, priceLabel: string | null, onConfirm: () => void, headerText?: string) {
        if (typeof LM.shop.confirmModal !== 'function') {
            console.warn('[SHOP] confirmation modal unavailable (shop-modal-factory.js), action not run');
            return;
        }
        LM.shop.confirmModal('deal-buy-confirm-modal', {
            theme: getShopTheme(),
            title: title,
            priceLabel: priceLabel || undefined,
            subtitle: _lmsdE('lmx.sd.sureProceed'),
            headerHtml: headerText ? _sdEscHtml(headerText) : ('🛒 ' + _lmsdE('lmx.sd.purchaseConfirm')),
            onConfirm: onConfirm,
            escapeHtml: _sdEscHtml,
            i18n: _lmsdE
        });
    }

    /* ---- Cross-library dynamic search across agarversionDestinations ---- */
    /* Dynamically fetches & indexes GameConfiguration.json for each auto-updated
     * library version on demand, caching only compact per-version summaries in
     * IndexedDB + memory so searches never rely on a hardcoded static JSON. */
    var _LIB_DB_NAME = 'lm_shop_lib_idx_v1';
    var _LIB_STORE = 'versions';
    var _libMemCache: Record<string, LmLibVersionSummary> = Object.create(null);
    var _libDbPromise: Promise<IDBDatabase | null> | null = null;
    var _libSearchSeq = 0;
    var _libAbortCtrl: AbortController | null = null;

    function _foldLibStr(s: string | null | undefined): string {
        if (LM.shop && typeof LM.shop.foldSkinName === 'function') return LM.shop.foldSkinName(s);
        var txt = String(s || '');
        try { txt = txt.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { }
        return txt.toLowerCase();
    }

    function _verSortNum(v: unknown): number {
        var m = /^v(\d+)\/(\d+)\/$/.exec(String(v || ''));
        return m ? Number(m[1]) * 1e7 + Number(m[2]) : -1;
    }

    function _listLibraryVersionsDesc(): string[] {
        var dests = window.agarversionDestinations;
        if (!dests) return [];
        var seen: Record<string, boolean> = Object.create(null);
        var out: string[] = [];
        var keys = Object.keys(dests);
        for (var i = 0; i < keys.length; i++) {
            var v = dests[keys[i]];
            if (typeof v === 'string' && _verSortNum(v) >= 0 && !seen[v]) {
                seen[v] = true;
                out.push(v);
            }
        }
        out.sort(function (a, b) { return _verSortNum(b) - _verSortNum(a); });
        return out;
    }

    /* the cache is optional: an open that is blocked (another tab's upgrade) or takes over 5 s settles
     * as no cache, so the search goes on to the network; a late success is closed, and the next search
     * after 30 s tries again; a connection closed later (versionchange) is dropped (#146 LM-PERSIST-03) */
    var _libDbFailedAt = 0;
    function _openLibDb(): Promise<IDBDatabase | null> {
        if (_libDbPromise && !(_libDbFailedAt && Date.now() - _libDbFailedAt > 30000)) return _libDbPromise;
        _libDbFailedAt = 0;
        var mine: Promise<IDBDatabase | null> = _libDbPromise = new Promise<IDBDatabase | null>(function (resolve) {
            var settled = false, timer = 0;
            var fail = function () {
                if (settled) return;
                settled = true;
                if (timer) clearTimeout(timer);
                _libDbFailedAt = Date.now();
                resolve(null);
            };
            try {
                if (typeof indexedDB === 'undefined' || !indexedDB.open) { fail(); return; }
                var req = indexedDB.open(_LIB_DB_NAME, 1);
                timer = window.setTimeout(fail, 5000);
                req.onupgradeneeded = function () {
                    try {
                        var db = req.result;
                        if (!db.objectStoreNames.contains(_LIB_STORE)) {
                            db.createObjectStore(_LIB_STORE, { keyPath: 'ver' });
                        }
                    } catch (e) { }
                };
                req.onsuccess = function () {
                    var db = req.result;
                    if (settled) { try { db.close(); } catch (e) { } return; }
                    settled = true;
                    if (timer) clearTimeout(timer);
                    db.onversionchange = function () {
                        try { db.close(); } catch (e) { }
                        if (_libDbPromise === mine) _libDbPromise = null;
                    };
                    db.onclose = function () { if (_libDbPromise === mine) _libDbPromise = null; };
                    resolve(db);
                };
                req.onblocked = fail;
                req.onerror = fail;
            } catch (e) { fail(); }
        });
        return mine;
    }

    function _readLibIdb(ver: string): Promise<LmLibVersionSummary | null> {
        if (_libMemCache[ver]) return Promise.resolve(_libMemCache[ver]);
        return _openLibDb().then(function (db) {
            if (!db) return null;
            return new Promise<LmLibVersionSummary | null>(function (resolve) {
                var settled = false, timer = 0;
                var finish = function (res: LmLibVersionSummary | null) {
                    if (settled) return;
                    settled = true;
                    if (timer) clearTimeout(timer);
                    /* A concurrent network result may have populated the cache while IDB waited. */
                    var current = _libMemCache[ver];
                    if (current) { resolve(current); return; }
                    if (res) _libMemCache[ver] = res;
                    resolve(res);
                };
                var miss = function () { finish(null); };
                try {
                    var tx = db.transaction(_LIB_STORE, 'readonly');
                    timer = window.setTimeout(function () {
                        miss();
                        try { tx.abort(); } catch (eAbort) { }
                    }, 5000);
                    tx.onabort = miss;
                    tx.onerror = miss;
                    var req = tx.objectStore(_LIB_STORE).get(ver);
                    req.onsuccess = function () {
                        if (settled) return;
                        var res = req.result as LmLibVersionSummary | undefined;
                        finish(res && res.ver === ver && Array.isArray(res.deals) && Array.isArray(res.skins) ? res : null);
                    };
                    req.onerror = miss;
                } catch (e) { miss(); }
            });
        });
    }

    function _writeLibIdb(summary: LmLibVersionSummary): void {
        _libMemCache[summary.ver] = summary;
        _openLibDb().then(function (db) {
            if (!db) return;
            try {
                var tx = db.transaction(_LIB_STORE, 'readwrite');
                tx.objectStore(_LIB_STORE).put(summary);
            } catch (e) { }
        });
    }

    function _extractLibVersionSummary(ver: string, rawConfig: LmGameConfiguration | null | undefined): LmLibVersionSummary | null {
        if (!rawConfig || !rawConfig.gameConfig) return null;
        var gc: LmGcSections = Object(rawConfig.gameConfig);
        var skinsRaw = gc['Gameplay - Equippable Skins'] || [];
        var bundlesRaw = gc['Visual - Bundles'] || [];
        var bundleProductsRaw = gc['Wallet - Product Bundles'] || gc['Wallet - Bundle Products'] || [];
        var iapsRaw = gc['Wallet - In-App Purchases'] || [];
        var softRaw = gc['Wallet - Soft Purchases'] || [];

        var skinList: LmLibSkinRecord[] = [];
        var skinMeta: Record<string, { productId: string; name: string; image: string }> = Object.create(null);
        for (var si = 0; si < skinsRaw.length; si++) {
            var sk = skinsRaw[si];
            if (!sk || !sk['productId'] || sk['productId'] === 'skin_empty') continue;
            var cleanPid = String(sk['productId']).replace(/^(shop_skin_|skin_)/, '');
            var rawImg = typeof sk['image'] === 'string' && sk['image'] !== 'uses_spine' ? sk['image'] : '';
            var dName = (sk['name'] && sk['name'] !== 'na' ? String(sk['name']) : cleanPid)
                .replace(/_/g, ' ')
                .replace(/\b\w/g, function (c) { return c.toUpperCase(); });
            var meta = { productId: String(sk['productId']), name: dName, image: rawImg };
            skinMeta[meta.productId] = meta;
            skinMeta[cleanPid] = meta;
            skinList.push({
                productId: meta.productId,
                name: dName,
                image: rawImg,
                hay: _foldLibStr(dName + ' ' + meta.productId)
            });
        }

        var bundleLookup: Record<string, LmGcVisualBundleRow> = Object.create(null);
        for (var bi = 0; bi < bundlesRaw.length; bi++) {
            if (bundlesRaw[bi] && bundlesRaw[bi]['bundleId']) bundleLookup[bundlesRaw[bi]['bundleId']] = bundlesRaw[bi];
        }
        var productLookup: Record<string, LmGcBundleProductRow[]> = Object.create(null);
        for (var bp = 0; bp < bundleProductsRaw.length; bp++) {
            var row = bundleProductsRaw[bp];
            if (!row) continue;
            var bpId = row['id'] || row['bundleId'];
            if (!bpId) continue;
            if (!productLookup[bpId]) productLookup[bpId] = [];
            productLookup[bpId].push(row);
        }

        var dealsOut: LmLibDealRecord[] = [];
        for (var ii = 0; ii < iapsRaw.length; ii++) {
            var deal = iapsRaw[ii];
            if (!deal || !deal['id']) continue;
            var bInfo: LmGcVisualBundleRow = (deal['bundleId'] && bundleLookup[deal['bundleId']]) || {};
            var desc = (bInfo.description && bInfo.description !== 'na')
                ? String(bInfo.description).replace(/_/g, ' ').replace(' name', '')
                : String(deal['bundleId'] || deal['id'] || '').replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' ');
            var contents: LmGcBundleProductRow[] = (deal['bundleId'] && productLookup[deal['bundleId']]) || [];
            var dealSkins: { name: string; image: string }[] = [];
            var seenSkinPid: Record<string, boolean> = Object.create(null);
            var sumParts: string[] = [];
            var skinNamesAll: string[] = [];
            for (var ci = 0; ci < contents.length; ci++) {
                var c = contents[ci];
                if (!c || !c.productId) continue;
                var pid = String(c.productId);
                var cClean = pid.replace(/^(shop_skin_|skin_)/, '');
                var sMeta = skinMeta[pid] || skinMeta[cClean];
                if (sMeta) {
                    if (!seenSkinPid[sMeta.productId]) {
                        seenSkinPid[sMeta.productId] = true;
                        skinNamesAll.push(sMeta.name);
                        if (dealSkins.length < 6) dealSkins.push({ name: sMeta.name, image: sMeta.image });
                    }
                    continue;
                }
                var qty = Number(c.quantity) || 1;
                if (pid.indexOf('coins') !== -1) sumParts.push(qty.toLocaleString() + ' coins');
                else if (pid.indexOf('dna') !== -1) sumParts.push(qty.toLocaleString() + ' dna');
                else if (pid.indexOf('skin') !== -1) sumParts.push(cClean.replace(/_/g, ' '));
                else sumParts.push(qty + 'x ' + pid.replace(/_/g, ' '));
            }
            var summary = sumParts.join(' · ');
            var hay = _foldLibStr(desc + ' ' + deal['id'] + ' ' + (deal['bundleId'] || '') + ' ' + skinNamesAll.join(' ') + ' ' + summary);
            dealsOut.push({
                kind: 'iap',
                id: String(deal['id']),
                bundleId: deal['bundleId'] ? String(deal['bundleId']) : '',
                priceTier: deal['priceTier'],
                desc: desc,
                summary: summary,
                skins: dealSkins,
                hay: hay
            });
        }

        for (var sj = 0; sj < softRaw.length; sj++) {
            var sp = softRaw[sj];
            if (!sp) continue;
            var spId: string = sp['purchaseId'] || sp['id']; /* a config id: text (the test below keeps word characters only) */
            if (!spId || !/^[\w.+\-]+$/.test(spId)) continue;
            if (spId.indexOf('skin_') !== -1 || spId.indexOf('potion') !== -1) continue;
            var spDesc = spId.replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' ');
            var cRaw = String(sp['currencyType'] || sp['currencyProductId'] || '').toLowerCase().replace(/[^\w ]/g, '');
            var amt = Number(sp['currencyAmount']);
            if (!isFinite(amt) || amt < 0) amt = 0;
            dealsOut.push({
                kind: 'soft',
                id: String(spId),
                cost: amt,
                curKind: cRaw,
                desc: spDesc,
                summary: amt.toLocaleString() + ' ' + cRaw,
                skins: [],
                hay: _foldLibStr(spDesc + ' ' + spId + ' ' + amt + ' ' + cRaw)
            });
        }

        return { ver: ver, deals: dealsOut, skins: skinList };
    }

    function stopLibrarySearch(): void {
        _libSearchSeq++;
        if (_libAbortCtrl) {
            try { _libAbortCtrl.abort(); } catch (e) { }
            _libAbortCtrl = null;
        }
    }

    function switchLibraryVersion(ver: string): void {
        if (!ver || _verSortNum(ver) < 0) return;
        var sel = /** @type {HTMLSelectElement | null} */ ((document.getElementById('ss-select-agarVersionDestinations')) as HTMLSelectElement | null);
        if (sel) {
            var foundOpt = false;
            for (var i = 0; i < sel.options.length; i++) {
                if (sel.options[i].value === ver) { foundOpt = true; break; }
            }
            if (!foundOpt) {
                var opt = document.createElement('option');
                opt.text = ver;
                opt.value = ver;
                sel.add(opt);
            }
            if (typeof window.$ === 'function') {
                $('#ss-select-agarVersionDestinations').val(ver).trigger('change');
                return;
            }
            sel.value = ver;
        }
        var cdnBase = window.LM_CONFIG_CDN || 'https://configs-web.agario.miniclippt.com/live';
        var newUrl = cdnBase + '/' + ver + 'GameConfiguration.json';
        window.MiniclipConfigDestination = newUrl;
        window._lmShopConfigUrlChosen = !(typeof window.LM_CONFIG_URL === 'function' && newUrl === window.LM_CONFIG_URL());
        var urlInput = /** @type {HTMLInputElement | null} */ ((document.getElementById('GameConfigurationUrl')) as HTMLInputElement | null);
        if (urlInput) urlInput.value = newUrl;
        window.GameConfiguration = null;
        if (LM.shop && typeof LM.shop._lmInvalidateConfigLoads === 'function') {
            LM.shop._lmInvalidateConfigLoads(newUrl);
        } else {
            window._isLoadingGameConfig = false;
        }
        window._dealsShopBuilt = false;
        window._skinShopBuilt = false;
        if (typeof window.LoadGameConfiguration === 'function') window.LoadGameConfiguration();
    }

    function searchLibraryVersions(query: string, opts: LmLibSearchOpts): () => void {
        stopLibrarySearch();
        var mySeq = _libSearchSeq;
        var q = _foldLibStr(String(query || '').trim());
        var allVers = _listLibraryVersionsDesc().filter(function (v) { return v !== opts.skipVer; });
        var total = allVers.length;
        if (!q || !total) {
            opts.onUpdate({ done: 0, total: 0, finished: true, deals: [], skins: [] });
            return function () { };
        }

        var abortCtrl = typeof AbortController === 'function' ? new AbortController() : null;
        _libAbortCtrl = abortCtrl;
        var cdnBase = window.LM_CONFIG_CDN || 'https://configs-web.agario.miniclippt.com/live';
        var done = 0;
        var dealHits: (LmLibDealRecord & { ver: string })[] = [];
        var skinHits: (LmLibSkinRecord & { ver: string })[] = [];
        var seenDeals: Record<string, boolean> = Object.create(null);
        var seenSkins: Record<string, boolean> = Object.create(null);
        var lastEmitAt = 0;
        var emitTimer: ReturnType<typeof setTimeout> | 0 = 0;

        function emit(force?: boolean) {
            if (mySeq !== _libSearchSeq) return;
            var finished = done >= total;
            var now = Date.now();
            if (!force && !finished && now - lastEmitAt < 140) {
                if (!emitTimer) {
                    emitTimer = setTimeout(function () {
                        emitTimer = 0;
                        emit(true);
                    }, 150);
                }
                return;
            }
            if (emitTimer) { clearTimeout(emitTimer); emitTimer = 0; }
            lastEmitAt = now;
            opts.onUpdate({
                done: done,
                total: total,
                finished: finished,
                deals: dealHits.slice(),
                skins: skinHits.slice()
            });
        }

        function collectSummary(summary: LmLibVersionSummary | null) {
            if (!summary) return;
            if (opts.needDeals) {
                for (var di = 0; di < summary.deals.length; di++) {
                    var d = summary.deals[di];
                    if (d.hay.indexOf(q) === -1) continue;
                    var dk = d.kind + '|' + d.id + '|' + (d.bundleId || '');
                    if (seenDeals[dk]) continue;
                    seenDeals[dk] = true;
                    dealHits.push(Object.assign({}, d, { ver: summary.ver }));
                }
            }
            if (opts.needSkins) {
                for (var si = 0; si < summary.skins.length; si++) {
                    var sk = summary.skins[si];
                    if (sk.hay.indexOf(q) === -1) continue;
                    if (seenSkins[sk.productId]) continue;
                    seenSkins[sk.productId] = true;
                    skinHits.push(Object.assign({}, sk, { ver: summary.ver }));
                }
            }
        }

        function fetchVersion(ver: string): Promise<LmLibVersionSummary | null> {
            /* The initial cache drain already missed this version. Do not incur another IDB
             * timeout before the network fallback; reuse a concurrent memory hit if present. */
            return Promise.resolve(_libMemCache[ver] || null).then(function (cached) {
                if (cached || mySeq !== _libSearchSeq) return cached;
                if (typeof fetch !== 'function') return null;
                /* each version's download (its body too) ends after 20 s, as the configuration's own load:
                 * one that stalled held one of the 4 search workers for good and the search never finished */
                var ctl = typeof AbortController === 'function' ? new AbortController() : null;
                var stop = function () { if (ctl) ctl.abort(); };
                var tm = ctl ? setTimeout(stop, 20000) : 0;
                if (ctl && abortCtrl) abortCtrl.signal.addEventListener('abort', stop);
                var end = function <T>(v: T): T {
                    if (tm) clearTimeout(tm);
                    if (ctl && abortCtrl) abortCtrl.signal.removeEventListener('abort', stop);
                    return v;
                };
                var fetchOpts: RequestInit = ctl ? { signal: ctl.signal } : {};
                return fetch(cdnBase + '/' + ver + 'GameConfiguration.json', fetchOpts)
                    .then(function (res) { return res && res.ok ? res.json() : null; })
                    .then(function (json) {
                        var sum = _extractLibVersionSummary(ver, json as LmGameConfiguration);
                        if (sum) _writeLibIdb(sum);
                        return sum;
                    })
                    .catch(function () { return null; })
                    .then(end);
            });
        }

        /* First drain cached entries synchronously/from IDB, then fetch uncached ones in a small worker pool */
        var missingVers: string[] = [];
        Promise.all(allVers.map(function (ver) {
            return _readLibIdb(ver).then(function (cached) {
                if (mySeq !== _libSearchSeq) return;
                if (cached) {
                    collectSummary(cached);
                    done++;
                } else {
                    missingVers.push(ver);
                }
            });
        })).then(function () {
            if (mySeq !== _libSearchSeq) return;
            missingVers.sort(function (a, b) { return _verSortNum(b) - _verSortNum(a); });
            emit(true);
            if (!missingVers.length) return;
            var cursor = 0;
            var concurrency = Math.min(4, missingVers.length);
            function next(): Promise<void> {
                if (mySeq !== _libSearchSeq || cursor >= missingVers.length) return Promise.resolve();
                var ver = missingVers[cursor++];
                return fetchVersion(ver).then(function (sum) {
                    if (mySeq !== _libSearchSeq) return;
                    collectSummary(sum);
                    done++;
                    emit(false);
                    return next();
                });
            }
            for (var w = 0; w < concurrency; w++) next();
        });

        return function () {
            if (mySeq === _libSearchSeq) stopLibrarySearch();
        };
    }

    /* ---- Register on namespace ---- */
    LM.shop.escHtml           = _sdEscHtml;
    LM.shop.letterCount       = letterCount;
    LM.shop.populateLibConfig = populateLibConfig;
    LM.shop._showDealBuyConfirmationModal = _showDealBuyConfirmationModal;
    LM.shop.searchLibraryVersions = searchLibraryVersions;
    LM.shop.stopLibrarySearch     = stopLibrarySearch;
    LM.shop.switchLibraryVersion  = switchLibraryVersion;

    /* Backward-compat window globals (the pre-split function was a page global) */
    if (typeof window._sdEscHtml === 'undefined') window._sdEscHtml = _sdEscHtml;
    if (typeof window._showDealBuyConfirmationModal === 'undefined') window._showDealBuyConfirmationModal = _showDealBuyConfirmationModal;
    if (typeof window.letterCount === 'undefined') window.letterCount = letterCount;
    if (typeof window.populateLibConfig === 'undefined') window.populateLibConfig = populateLibConfig;
})();
