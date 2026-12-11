/* Native owner of the public Skin Rotator's page controller.
 * Validates catalogue entries, normalizes all records before pagination (including index 0),
 * persists stable skin IDs + version safely, and constructs DOM & exported code without
 * raw HTML string concatenation or unescaped string interpolation. */
(function () {
    type WindowWithRuntime = Window & Record<string, unknown> & {
        LM?: {
            server?: {
                verId?: unknown;
                mergeVersions?: unknown;
                requestVersionLists?: unknown;
            };
        };
        agarversionDestinations?: Record<string | number, string>;
        urlVersion?: string;
        started?: boolean;
        populated?: boolean;
        test?: string;
        srListeners?: boolean;
        srLifecycle?: boolean;
    };
    type SkinEntry = {
        index: number;
        id: string;
        productId: string;
        image: string;
        displayName: string;
    };
    type PersistedSelection = {
        id: string;
        productId: string;
    };
    type PersistedStateV2 = {
        v: 2;
        version: string;
        speed: number;
        selections: PersistedSelection[];
    };

    var PAGE_SIZE = 100;
    var CONFIG_TIMEOUT_MS = 10000;
    var MIN_SPEED_MS = 10;
    var MAX_SPEED_MS = 1000;
    var DEFAULT_SPEED_MS = 500;
    var FALLBACK_ICON_URL = 'https://www.legendmod.ml/LMexpress/skins/vanilla/iconImageNotFound.png';
    var AGAR_LIVE_BASE = 'https://configs-web.agario.miniclippt.com/live/';

    function safeRotatorText(key: string, fallback: string, vars?: unknown): string {
        var fullKey = 'site.skinrotator.' + key;
        var w = typeof window !== 'undefined' ? (window as Window & { lmT?: (k: string, v?: unknown) => string }) : null;
        if (w && typeof w.lmT === 'function') return w.lmT(fullKey, vars) || fallback; /* i18n-ok: local keys defined in site-skinrotator.json */
        return fallback;
    }
    var runtime = window as unknown as WindowWithRuntime;

    function element<T extends Element>(id: string | number, ctor: { new(): T; prototype: T }): T {
        var node = document.getElementById(String(id));
        if (!(node instanceof ctor)) {
            throw Error('Skin Rotator: invalid element ' + id);
        }
        return node;
    }
    function optionalElement<T extends Element>(id: string | number, ctor: { new(): T; prototype: T }): T | null {
        var node = document.getElementById(String(id));
        return node instanceof ctor ? node : null;
    }
    function html(id: string | number): HTMLElement { return element(id, HTMLElement); }
    function image(id: string | number): HTMLImageElement { return element(id, HTMLImageElement); }
    function input(id: string | number): HTMLInputElement { return element(id, HTMLInputElement); }
    function area(id: string | number): HTMLTextAreaElement { return element(id, HTMLTextAreaElement); }
    function select(id: string | number): HTMLSelectElement { return element(id, HTMLSelectElement); }
    function classElement(name: string, index: number): HTMLElement {
        var node = document.getElementsByClassName(name)[index];
        if (!(node instanceof HTMLElement)) {
            throw Error('Skin Rotator: missing ' + name + '[' + index + ']');
        }
        return node;
    }
    function record(value: unknown): Record<string, unknown> | null {
        return typeof value === 'object' && value !== null && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : null;
    }
    function parseJson(text: string): unknown { return JSON.parse(text); }
    function isVerId(f: unknown): f is (v: string) => string { return typeof f === 'function'; }
    function isMergeVersions(f: unknown): f is (lists: unknown[]) => string[] { return typeof f === 'function'; }
    function isVersionLists(
        f: unknown
    ): f is (
        repoPath: string,
        onServer: (stored: Record<string, string> | null, status: number) => void,
        onRepo: (list: string[] | null) => void
    ) => void { return typeof f === 'function'; }

    function agarVersions() {
        var server = runtime.LM && runtime.LM.server;
        var verId = server && server.verId;
        var merge = server && server.mergeVersions;
        var lists = server && server.requestVersionLists;
        if (!isVerId(verId) || !isMergeVersions(merge) || !isVersionLists(lists)) {
            throw Error('Skin Rotator: LMexpress/modules/server/agar-versions.js is not loaded');
        }
        return { verId: verId, mergeVersions: merge, requestVersionLists: lists };
    }
    var shared = agarVersions();

    /* Memory-backed safe storage wrappers (WEB-009): tolerate disabled/throwing localStorage. */
    var memoryStorage = new Map<string, string>();
    function safeGetItem(key: string): string | null {
        try {
            if (typeof window.localStorage !== 'undefined' && window.localStorage) {
                var val = window.localStorage.getItem(key);
                if (val !== null) memoryStorage.set(key, val);
                return val;
            }
        } catch (_e) { /* use memory fallback */ }
        return memoryStorage.has(key) ? (memoryStorage.get(key) as string) : null;
    }
    function safeSetItem(key: string, value: string): void {
        memoryStorage.set(key, value);
        try {
            if (typeof window.localStorage !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(key, value);
            }
        } catch (_e) { /* keep memory fallback only */ }
    }

    var loading = image('preview').src;
    try {
        var cookies = document.cookie ? document.cookie.split(';') : [];
        for (var ci = 0; ci < cookies.length; ci++) {
            var cookie = cookies[ci];
            var eqPos = cookie.indexOf('=');
            var cname = eqPos > -1 ? cookie.substr(0, eqPos) : cookie;
            document.cookie = cname + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT';
        }
    } catch (_cookieErr) { }

    /* Legacy-compatible exported working state plus canonical normalized catalog */
    var sid: Record<number | string, string> = {};
    var simg: Record<number | string, string> = {};
    var catalog: SkinEntry[] = [];
    var entryById = new Map<string, SkinEntry>();
    var entryByProductId = new Map<string, SkinEntry>();

    function lmSkinName(v: unknown): string {
        return String(v == null ? '' : v).replace(/[^A-Za-z0-9_.\/-]/g, '');
    }

    function normalizeSafeRelativeImage(raw: string): string {
        var clean = raw.replace(/\"/g, '').replace(/^image:\s*/i, '').trim();
        clean = lmSkinName(clean).replace(/^\/+/, '');
        if (!clean || clean.indexOf('..') !== -1 || clean.indexOf('//') !== -1 || clean.indexOf(':') !== -1) {
            return '';
        }
        return /^[A-Za-z0-9_.\/-]+\.(?:png|jpg|jpeg|webp|gif)$/i.test(clean) ? clean : '';
    }

    function normalizeSafeSkinId(rawPid: string): { id: string; productId: string } {
        var strippedProd = lmSkinName(rawPid.replace(/\"/g, '').replace(/productId:/gi, '').replace(/id:/gi, '').trim());
        var strippedId = lmSkinName(strippedProd.replace(/^skin_/, ''));
        if (!strippedId || !/^[A-Za-z0-9._-]+$/.test(strippedId)) {
            return { id: '', productId: '' };
        }
        return { id: strippedId, productId: strippedProd || ('skin_' + strippedId) };
    }

    function isSafeVersionPath(ver: string): boolean {
        return Boolean(ver) && /^[A-Za-z0-9._\/-]+$/.test(ver) && ver.indexOf('..') === -1 && ver.indexOf('//') === -1;
    }

    function buildConfigUrl(ver: string): string {
        if (!isSafeVersionPath(ver)) return '';
        return AGAR_LIVE_BASE + ver + '/GameConfiguration.json';
    }

    function buildSkinImageUrl(ver: string, relImage: string): string {
        if (!isSafeVersionPath(ver) || !relImage) return FALLBACK_ICON_URL;
        var cleanRel = relImage.replace(/^\/+/, '');
        if (!cleanRel || cleanRel.indexOf('..') !== -1 || cleanRel.indexOf(':') !== -1) {
            return FALLBACK_ICON_URL;
        }
        return AGAR_LIVE_BASE + ver + '/' + cleanRel;
    }

    function clampSpeed(raw: unknown): number {
        var num = typeof raw === 'number' ? raw : parseInt(String(raw), 10);
        if (!isFinite(num)) return DEFAULT_SPEED_MS;
        if (num < MIN_SPEED_MS) return MIN_SPEED_MS;
        if (num > MAX_SPEED_MS) return MAX_SPEED_MS;
        return Math.round(num);
    }

    var selectedIds: string[] = [];
    var sanim: ReturnType<typeof setInterval> | undefined;
    var s = 0;
    var sa = '', si = '', ss = '';
    var version = '';
    var pendingVersion = '';
    var pendingUrl = '';
    var outputMode: 'wc' | 'tm' = 'wc';
    var sc = '', ec = '';
    var xmlhttp: XMLHttpRequest | null = null;
    var cfgRequestGen = 0;
    var renderGen = 0;
    var copyFeedbackGen = 0;
    var currentPage = 0;
    var nbPage = 0;
    var nc = 6;
    var unresolvedNoticeCount = 0;

    var _verServer: Record<string, string> | null = null;
    var _verRepo: string[] = [];
    var _verPending = 2, _verMerged = false;

    function syncSkinArrExport(): void {
        runtime.skin_arr = selectedIds.slice();
    }

    function nodeIsConnected(node: Node & { isConnected?: boolean }): boolean {
        return typeof node.isConnected === 'boolean' ? node.isConnected : Boolean(getParentNode(node));
    }

    function getParentNode(node: Node): Node | null {
        var anyNode = node as unknown as { parentNode?: Node | null; parent?: Node | null };
        return anyNode.parentNode || anyNode.parent || null;
    }

    function ensureStatusBanner(): HTMLElement | null {
        var existing = document.getElementById('lm-rotator-status');
        if (existing) return existing;
        var res = optionalElement('result', HTMLElement);
        var resParent = res ? getParentNode(res) : null;
        if (!res || !resParent) return null;
        var banner = document.createElement('div');
        banner.id = 'lm-rotator-status';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        banner.hidden = true;
        banner.style.textAlign = 'center';
        banner.style.margin = '8px auto';
        banner.style.padding = '6px 10px';
        if (typeof resParent.insertBefore === 'function') {
            resParent.insertBefore(banner, res);
        } else {
            resParent.appendChild(banner);
        }
        return banner;
    }

    function setBanner(kind: 'idle' | 'busy' | 'warn' | 'error' | 'ok', text: string, withRetry: boolean): void {
        var banner = ensureStatusBanner();
        if (!banner) return;
        banner.textContent = '';
        banner.setAttribute('data-state', kind);
        if (!text) {
            banner.hidden = true;
            return;
        }
        banner.hidden = false;
        var span = document.createElement('span');
        span.textContent = text;
        banner.appendChild(span);
        if (withRetry) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'lm-rotator-retry';
            btn.style.marginLeft = '10px';
            btn.textContent = safeRotatorText('retry', 'Retry'); // i18n-ok: English fallback when language bundle not loaded
            btn.addEventListener('click', function () {
                if (pendingUrl) {
                    runtime.urlVersion = pendingUrl;
                }
                startProject();
            });
            banner.appendChild(btn);
        }
    }

    function updateDestinationLink(url: string): void {
        var host = optionalElement('knownIssues2', HTMLElement);
        if (!host) return;
        host.textContent = '';
        var lead = document.createElement('span');
        lead.textContent = ' - ';
        host.appendChild(lead);
        if (url && /^https:\/\/configs-web\.agario\.miniclippt\.com\//.test(url)) {
            var a = document.createElement('a');
            a.setAttribute('href', url);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener');
            a.setAttribute('data-i18n', 'site.skinrotator.destination');
            a.textContent = safeRotatorText('destination', 'Destination'); // i18n-ok: English fallback when language bundle not loaded
            host.appendChild(a);
        } else {
            var fallbackSpan = document.createElement('span');
            fallbackSpan.setAttribute('data-i18n', 'site.skinrotator.destination');
            fallbackSpan.textContent = safeRotatorText('destination', 'Destination'); // i18n-ok: English fallback when language bundle not loaded
            host.appendChild(fallbackSpan);
        }
        var trail = document.createElement('span');
        trail.textContent = ' -';
        host.appendChild(trail);
        host.appendChild(document.createElement('br'));
    }

    /* Version list = shared LMConfigVersion record on api.legendmod.ml
     * + agario/live/versions.json in this repo, sorted, newest last (agar-versions.js). */
    function _verMerge(force?: boolean): void {
        if (!force && --_verPending > 0) return;
        if (_verMerged) return;
        _verMerged = true;
        var srv = _verServer;
        var serverList: string[] = [];
        if (srv) {
            var srvKeys = Object.keys(srv);
            for (var ki = 0; ki < srvKeys.length; ki++) serverList.push(srv[srvKeys[ki]]);
        }
        var dests: Record<number, string> = {};
        shared.mergeVersions([serverList, _verRepo]).forEach(function (v: string, i: number) { dests[i] = v; });
        runtime.agarversionDestinations = dests;
        AgarVersionDestinations2();
    }

    function AgarVersionDestinations(): void {
        runtime.agarversionDestinations = {};
        shared.requestVersionLists('agario/live/versions.json', function (stored, status) {
            if (stored) _verServer = stored;
            _verMerge();
            if (status === 0) console.log('** An error occurred during the transaction');
        }, function (list) {
            if (list) _verRepo = list;
            _verMerge();
        });
    }

    function AgarVersionDestinations2(custom?: number): void {
        var dests = runtime.agarversionDestinations;
        if (!dests || Object.keys(dests).length === 0) return;
        try {
            if (!runtime.populated) {
                populateLibConfig();
                runtime.populated = true;
            }
            var chosenRaw: string | undefined;
            if (custom != null) {
                chosenRaw = dests[custom];
            } else {
                var keys = Object.keys(dests);
                select('ss-select-agarVersionDestinations').selectedIndex = keys.length - 1;
                chosenRaw = dests[keys.length - 1];
            }
            if (typeof chosenRaw !== 'string' || !chosenRaw) return;
            var candidateVersion = chosenRaw.slice(0, -1);
            var candidateUrl = buildConfigUrl(candidateVersion);
            if (!candidateUrl) return;
            pendingVersion = candidateVersion;
            pendingUrl = candidateUrl;
            runtime.urlVersion = candidateUrl;
            runtime.started = true;
            updateDestinationLink(candidateUrl);
            /* Defer clearing stored selection & stopping active preview until replacement config commits (WEB-009). */
            startProject(custom != null);
        } catch (_e) { }
    }

    function isObject(val: unknown): boolean {
        if (val === null) return false;
        return typeof val === 'function' || typeof val === 'object';
    }

    setTimeout(function () {
        if (!runtime.started) _verMerge(true);
        if (!runtime.started) {
            pendingVersion = 'v15/3032';
            pendingUrl = buildConfigUrl(pendingVersion);
            runtime.urlVersion = pendingUrl;
            runtime.started = true;
            updateDestinationLink(pendingUrl);
            startProject(false);
        }
    }, 5000);

    function parseCatalog(responseText: string): SkinEntry[] | null {
        var parsedRoot: Record<string, unknown> | null = null;
        try {
            parsedRoot = record(parseJson(responseText));
        } catch (_err) {
            parsedRoot = null;
        }
        var entries: SkinEntry[] = [];
        var seenIds = new Set<string>();
        var lmCfg = parsedRoot ? record(parsedRoot.gameConfig) : null;
        var lmEquip = lmCfg && lmCfg['Gameplay - Equippable Skins'];

        if (Array.isArray(lmEquip)) {
            for (var i = 0; i < lmEquip.length; i++) {
                var row = record(lmEquip[i]);
                if (!row) continue;
                var rawPid = typeof row.productId === 'string' ? row.productId : (typeof row.id === 'string' ? row.id : '');
                var rawImg = typeof row.image === 'string' ? row.image : '';
                if (!rawPid || !rawImg || /uses_spine/i.test(rawImg)) continue;
                var norm = normalizeSafeSkinId(rawPid);
                var safeImg = normalizeSafeRelativeImage(rawImg);
                if (!norm.id || !safeImg || seenIds.has(norm.id)) continue;
                seenIds.add(norm.id);
                entries.push({
                    index: entries.length,
                    id: norm.id,
                    productId: norm.productId,
                    image: safeImg,
                    displayName: norm.id.replace(/_/g, ' ')
                });
            }
            return entries;
        }

        /* Legacy malformed-JSON text fallback (matches original bracket section cleanly, including index 0). */
        var brackets = responseText.match(/\[(.*?)\]/gi);
        var section = brackets && brackets[25] ? brackets[25] : '';
        if (!section) return null;
        var ids = section.match(/productId\":\s?\"([^\"]*)\"/g);
        var images = section.match(/image\":\s?\"([^\"]*)\"/g);
        if (!ids || !images || ids.length !== images.length) return null;
        for (var j = 0; j < ids.length; j++) {
            var rPid = ids[j];
            var rImg = images[j];
            if (/uses_spine/i.test(rImg)) continue;
            var n = normalizeSafeSkinId(rPid);
            var sImg = normalizeSafeRelativeImage(rImg);
            if (!n.id || !sImg || seenIds.has(n.id)) continue;
            seenIds.add(n.id);
            entries.push({
                index: entries.length,
                id: n.id,
                productId: n.productId,
                image: sImg,
                displayName: n.id.replace(/_/g, ' ')
            });
        }
        return entries;
    }

    function restoreSavedSelections(targetVer: string, entries: SkinEntry[]): {
        ids: string[];
        speed: number;
        unresolved: number;
    } {
        var unresolved = 0;
        var restoredIds: string[] = [];
        var seen = new Set<string>();
        var restoredSpeed = clampSpeed(safeGetItem('speed'));

        var rawV2 = safeGetItem('lm_skinrotator_v2');
        if (rawV2) {
            try {
                var parsedV2 = JSON.parse(rawV2) as Partial<PersistedStateV2>;
                if (parsedV2 && typeof parsedV2.speed !== 'undefined') {
                    restoredSpeed = clampSpeed(parsedV2.speed);
                }
                if (parsedV2 && Array.isArray(parsedV2.selections)) {
                    for (var k = 0; k < parsedV2.selections.length; k++) {
                        var item = parsedV2.selections[k];
                        if (!item || typeof item.id !== 'string') continue;
                        var match =
                            (typeof item.productId === 'string' && entryByProductId.get(item.productId)) ||
                            entryById.get(item.id) ||
                            null;
                        if (match) {
                            if (!seen.has(match.id)) {
                                seen.add(match.id);
                                restoredIds.push(match.id);
                            }
                        } else {
                            unresolved++;
                        }
                    }
                    return { ids: restoredIds, speed: restoredSpeed, unresolved: unresolved };
                }
            } catch (_e) { /* fall through to legacy key check */ }
        }

        var rawLegacySs = safeGetItem('ss');
        var legacyVer = safeGetItem('ss_ver') || '';
        if (rawLegacySs && rawLegacySs !== 'null') {
            var tokens = rawLegacySs.split(',');
            for (var m = 0; m < tokens.length; m++) {
                var tok = tokens[m].trim();
                if (!tok || tok === 'null') continue;
                if (/^\d+$/.test(tok)) {
                    /* Numeric index from legacy persistence: resolve ONLY if stored catalogue version matches (WEB-012). */
                    var numIdx = parseInt(tok, 10);
                    if (legacyVer && legacyVer === targetVer && numIdx >= 0 && numIdx < entries.length) {
                        var indexed = entries[numIdx];
                        if (!seen.has(indexed.id)) {
                            seen.add(indexed.id);
                            restoredIds.push(indexed.id);
                        }
                    } else {
                        unresolved++;
                    }
                } else {
                    var byKey = entryByProductId.get(tok) || entryById.get(lmSkinName(tok.replace(/^skin_/, '')));
                    if (byKey) {
                        if (!seen.has(byKey.id)) {
                            seen.add(byKey.id);
                            restoredIds.push(byKey.id);
                        }
                    } else {
                        unresolved++;
                    }
                }
            }
        }
        return { ids: restoredIds, speed: restoredSpeed, unresolved: unresolved };
    }

    function persistState(targetVer: string, ids: string[], speedMs: number): void {
        var sels: PersistedSelection[] = [];
        var idList: string[] = [];
        var saTokens: string[] = [];
        var siTokens: string[] = [];
        for (var i = 0; i < ids.length; i++) {
            var e = entryById.get(ids[i]);
            if (!e) continue;
            sels.push({ id: e.id, productId: e.productId });
            idList.push(e.id);
            saTokens.push(JSON.stringify(e.id));
            siTokens.push(JSON.stringify(e.image));
        }
        var payloadV2: PersistedStateV2 = {
            v: 2,
            version: targetVer,
            speed: speedMs,
            selections: sels
        };
        safeSetItem('lm_skinrotator_v2', JSON.stringify(payloadV2));
        safeSetItem('si', siTokens.join(','));
        safeSetItem('sa', saTokens.join(','));
        safeSetItem('ss', idList.join(','));
        safeSetItem('ss_ver', targetVer);
        safeSetItem('speed', String(speedMs));
    }

    function stopPreviewAnimation(): void {
        if (typeof sanim !== 'undefined') {
            clearInterval(sanim);
            sanim = undefined;
        }
    }

    function stepPreviewImage(indexInSel: number): void {
        if (!version || selectedIds.length === 0) return;
        var idx = indexInSel % selectedIds.length;
        var entry = entryById.get(selectedIds[idx]);
        if (!entry) return;
        image('preview').src = buildSkinImageUrl(version, entry.image);
    }

    function startPreviewAnimation(): void {
        stopPreviewAnimation();
        if (selectedIds.length <= 1) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        var delay = clampSpeed(input('speed').value);
        input('speed').value = String(delay);
        sanim = setInterval(function () {
            if (selectedIds.length === 0) {
                stopPreviewAnimation();
                return;
            }
            if (s >= selectedIds.length) s = 0;
            stepPreviewImage(s);
            s++;
        }, delay);
    }

    function bindStaticListenersOnce(): void {
        if (!runtime.srListeners) {
            runtime.srListeners = true;
            function hasCssClass(el: Element, cls: string): boolean {
                var raw = el.getAttribute ? (el.getAttribute('class') || '') : (el.className || '');
                return (' ' + raw + ' ').indexOf(' ' + cls + ' ') !== -1;
            }
            input('speed').addEventListener('input', function () {
                var speedMs = clampSpeed(input('speed').value);
                input('speed').value = String(speedMs);
                s = 0;
                startPreviewAnimation();
                showCode();
            });
            html('copy').addEventListener('click', function () {
                c('textarea');
            });
            html('clear').addEventListener('click', function () {
                stopPreviewAnimation();
                selectedIds = [];
                unresolvedNoticeCount = 0;
                syncSkinArrExport();
                input('speed').style.display = 'none';
                image('preview').src = loading;
                var cards = html('result').querySelectorAll('.div');
                for (var k = 0; k < cards.length; k++) {
                    var card = cards[k];
                    if (card instanceof HTMLElement) {
                        card.style.background = '#000000';
                        card.setAttribute('aria-pressed', 'false');
                        var im = card.querySelector('img');
                        if (im) im.setAttribute('style', '-webkit-filter:grayscale(0%);filter:grayscale(0%)');
                    }
                }
                setBanner('idle', '', false);
                showCode();
                if (nbPage > 0) {
                    loadPage(catalog.length, 0);
                }
            });
            html('wc').addEventListener('click', function () {
                if (hasCssClass(this, 'tab') || outputMode !== 'wc') {
                    outputMode = 'wc';
                    sc = '';
                    ec = '';
                    this.className = 'tabActive';
                    this.setAttribute('aria-pressed', 'true');
                    html('tm').className = 'tab';
                    html('tm').setAttribute('aria-pressed', 'false');
                    showCode();
                }
            });
            html('tm').addEventListener('click', function () {
                if (hasCssClass(this, 'tab') || outputMode !== 'tm') {
                    outputMode = 'tm';
                    this.className = 'tabActive';
                    this.setAttribute('aria-pressed', 'true');
                    html('wc').className = 'tab';
                    html('wc').setAttribute('aria-pressed', 'false');
                    showCode();
                }
            });
            select('ss-select-agarVersionDestinations').addEventListener('change', function () {
                changeFunction();
            });
            var ta = area('textarea');
            if (!ta.hasAttribute('onclick')) {
                ta.addEventListener('click', function () {
                    sA('textarea');
                });
            }
        }
        if (!runtime.srLifecycle) {
            runtime.srLifecycle = true;
            if (typeof document.addEventListener === 'function') {
                document.addEventListener('visibilitychange', function () {
                    if (document.hidden) {
                        stopPreviewAnimation();
                    } else if (selectedIds.length > 1) {
                        startPreviewAnimation();
                    }
                });
            }
            if (typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', function () {
                    stopPreviewAnimation();
                    if (xmlhttp) {
                        try { if (typeof xmlhttp.abort === 'function') xmlhttp.abort(); } catch (_e) { }
                        xmlhttp = null;
                    }
                });
            }
        }
    }

    function startProject(clearSelectionOnCommit?: boolean): void {
        bindStaticListenersOnce();
        var requestUrl = pendingUrl || runtime.urlVersion || '';
        var targetVersion = pendingVersion || version;
        if (!requestUrl || !isSafeVersionPath(targetVersion)) {
            setBanner('error', safeRotatorText('loadError', 'Could not load catalogue'), false); // i18n-ok: English fallback when language bundle not loaded
            return;
        }
        pendingVersion = targetVersion;
        pendingUrl = requestUrl;

        var myGen = ++cfgRequestGen;
        if (xmlhttp) {
            try { if (typeof xmlhttp.abort === 'function') xmlhttp.abort(); } catch (_abortErr) { }
        }
        var req = new XMLHttpRequest();
        xmlhttp = req;
        req.timeout = CONFIG_TIMEOUT_MS;
        setBanner('busy', safeRotatorText('loadingCatalogue', 'Loading catalogue...'), false); // i18n-ok: English fallback when language bundle not loaded

        function handleFailure(): void {
            if (myGen !== cfgRequestGen) return;
            /* Retain last valid catalogue (WEB-008); offer Retry without wiping saved state. */
            setBanner('error', safeRotatorText('loadError', 'Could not load catalogue'), true); // i18n-ok: English fallback when language bundle not loaded
        }

        req.onreadystatechange = function () {
            if (myGen !== cfgRequestGen || this.readyState !== 4) return;
            if (this.status !== 200) {
                handleFailure();
                return;
            }
            var parsed = parseCatalog(this.responseText || '');
            if (!parsed) {
                handleFailure();
                return;
            }
            runtime.test = this.responseText;

            /* Commit new normalized catalogue cleanly */
            version = targetVersion;
            catalog = parsed;
            entryById.clear();
            entryByProductId.clear();
            sid = {};
            simg = {};
            for (var idx = 0; idx < catalog.length; idx++) {
                var e = catalog[idx];
                sid[idx] = e.id;
                simg[idx] = e.image;
                entryById.set(e.id, e);
                entryByProductId.set(e.productId, e);
            }

            if (clearSelectionOnCommit) {
                selectedIds = [];
                unresolvedNoticeCount = 0;
                input('speed').value = String(DEFAULT_SPEED_MS);
                persistState(version, selectedIds, DEFAULT_SPEED_MS);
            } else {
                var restored = restoreSavedSelections(version, catalog);
                selectedIds = restored.ids;
                unresolvedNoticeCount = restored.unresolved;
                input('speed').value = String(restored.speed);
            }
            syncSkinArrExport();

            if (catalog.length === 0) {
                setBanner('warn', safeRotatorText('emptyCatalogue', 'No skins found in catalogue'), false); // i18n-ok: English fallback when language bundle not loaded
            } else if (unresolvedNoticeCount > 0) {
                setBanner('warn', safeRotatorText('unresolvedSelections', 'Some selected skins could not be resolved', [unresolvedNoticeCount]), false); // i18n-ok: English fallback when language bundle not loaded
            } else {
                setBanner('idle', '', false);
            }

            loadPage(catalog.length, 0);
        };
        req.onerror = handleFailure;
        req.ontimeout = handleFailure;

        req.open('GET', requestUrl, true);
        req.send();
    }

    function sA(id: string): void {
        var el = area(id);
        el.focus();
        el.select();
    }

    function applyCopyFeedback(targetId: string, copied: boolean): void {
        var gen = ++copyFeedbackGen;
        var copyBtn = html('copy');
        var ta = area(targetId);
        if (!copied) {
            copyBtn.style.background = '#FF5555';
            setBanner('warn', safeRotatorText('copyFailed', 'Copy failed'), false); // i18n-ok: English fallback when language bundle not loaded
            setTimeout(function () {
                if (gen !== copyFeedbackGen) return;
                copyBtn.style.background = '#CACACA';
            }, 900);
            return;
        }
        copyBtn.style.background = '#00FF00';
        ta.style.color = '#000000';
        ta.style.background = '#CACACA';
        if (unresolvedNoticeCount === 0) {
            setBanner('ok', safeRotatorText('copied', 'Copied'), false); // i18n-ok: English fallback when language bundle not loaded
        }
        setTimeout(function () {
            if (gen !== copyFeedbackGen) return;
            ta.style.color = '#000000';
            copyBtn.style.background = '#CACACA';
            ta.style.background = '#ffffff';
            sA(targetId);
        }, 500);
    }

    function legacyCopyFallback(text: string): boolean {
        var copyElement = document.createElement('textarea');
        copyElement.value = text;
        copyElement.setAttribute('readonly', '');
        copyElement.style.position = 'fixed';
        copyElement.style.top = '-9999px';
        copyElement.style.opacity = '0';
        document.body.appendChild(copyElement);
        try {
            copyElement.select();
            return typeof document.execCommand === 'function' && Boolean(document.execCommand('copy'));
        } catch (_err) {
            return false;
        } finally {
            var copyParent = getParentNode(copyElement);
            if (copyParent && typeof copyParent.removeChild === 'function') copyParent.removeChild(copyElement);
        }
    }

    function c(id: string): void {
        var value = area(id).value;
        if (!value) {
            applyCopyFeedback(id, false);
            return;
        }
        var clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
        if (clip && typeof clip.writeText === 'function') {
            var callGen = copyFeedbackGen;
            clip.writeText(value).then(
                function () {
                    if (copyFeedbackGen === callGen) applyCopyFeedback(id, true);
                },
                function () {
                    if (copyFeedbackGen === callGen) applyCopyFeedback(id, legacyCopyFallback(value));
                }
            );
            return;
        }
        applyCopyFeedback(id, legacyCopyFallback(value));
    }

    function buildExportScript(entries: SkinEntry[], speedMs: number, em: string, t: number): string {
        if (entries.length > 1) {
            var imgs = entries.map(function (e) { return e.image; });
            var skins = entries.map(function (e) { return e.id; });
            return (
                'var version=' + JSON.stringify(version) +
                ';var speed=' + speedMs +
                ';var images=' + JSON.stringify(imgs) +
                ';var skins=' + JSON.stringify(skins) +
                ';var t=' + JSON.stringify(String(t)) +
                ';var errorMsg=' + JSON.stringify(em) + ';' +
                '\nvar exp = 0;\n' +
                'var d = (new Date).getTime();\n' +
                'if (typeof al == "undefined" && parseInt(t, 10) + 43200000 < d) {\n' +
                '  var al = document.createElement("font");\n' +
                '  al.textContent = errorMsg;\n' +
                '  al.color = "#FF0000";\n' +
                '  exp = 1;\n' +
                '}\n\n' +
                'var init = setInterval(function() {\n' +
                '  if (typeof window.core !== "undefined" && exp == 0) {\n' +
                '    clearInterval(init);\n' +
                '    if (typeof interval !== "undefined") {\n' +
                '      clearInterval(interval);\n' +
                '    }\n' +
                '    var i = 0;\n' +
                '    var interval = setInterval(function() {\n' +
                '      if (i >= skins.length) { i = 0; }\n' +
                '      window.core.loadSkin("%" + skins[i]);\n' +
                '      var wrapper = document.getElementsByClassName("circle bordered skinWrapper")[0];\n' +
                '      if (wrapper) {\n' +
                '        wrapper.textContent = "";\n' +
                '        var im = document.createElement("img");\n' +
                '        im.src = "https://configs-web.agario.miniclippt.com/live/" + version + "/" + images[i].replace(/\\.png/gi, "_low.png");\n' +
                '        im.crossOrigin = "anonymous";\n' +
                '        im.style.width = "46px";\n' +
                '        im.style.height = "46px";\n' +
                '        wrapper.appendChild(im);\n' +
                '      }\n' +
                '      i++;\n' +
                '    }, speed);\n' +
                '  }\n' +
                '}, 100);'
            );
        }
        var single = entries[0];
        return (
            'var version=' + JSON.stringify(version) +
            ';var skin=' + JSON.stringify(single.id) +
            ';var image=' + JSON.stringify(single.image) +
            ';var t=' + JSON.stringify(String(t)) +
            ';var errorMsg=' + JSON.stringify(em) + ';' +
            '\nvar exp = 0;\n' +
            'var d = (new Date).getTime();\n' +
            'if (typeof al == "undefined" && parseInt(t, 10) + 43200000 < d) {\n' +
            '  var al = document.createElement("font");\n' +
            '  al.textContent = errorMsg;\n' +
            '  al.color = "#FF0000";\n' +
            '  exp = 1;\n' +
            '}\n\n' +
            'var init = setInterval(function() {\n' +
            '  if (typeof window.core !== "undefined" && exp == 0) {\n' +
            '    clearInterval(init);\n' +
            '    if (typeof sint !== "undefined") {\n' +
            '      clearInterval(sint);\n' +
            '    }\n' +
            '    addEventListener("click", function() {\n' +
            '      clearInterval(chat_retry);\n' +
            '      window.core.loadSkin("%" + skin);\n' +
            '    });\n' +
            '    var chat_retry = setInterval(function() {\n' +
            '      var wrapper = document.getElementsByClassName("circle bordered skinWrapper")[0];\n' +
            '      if (wrapper) {\n' +
            '        wrapper.textContent = "";\n' +
            '        var im = document.createElement("img");\n' +
            '        im.src = "https://configs-web.agario.miniclippt.com/live/" + version + "/" + image.replace(/\\.png/gi, "_low.png");\n' +
            '        im.crossOrigin = "anonymous";\n' +
            '        im.style.width = "46px";\n' +
            '        im.style.height = "46px";\n' +
            '        wrapper.appendChild(im);\n' +
            '      }\n' +
            '    }, 100);\n' +
            '  }\n' +
            '}, 100);'
        );
    }

    function showCode(): void {
        var t = new Date().getTime();
        var em = safeRotatorText('codeOutdated', 'Code outdated'); // i18n-ok: English fallback when language bundle not loaded
        var speedMs = clampSpeed(input('speed').value);
        input('speed').value = String(speedMs);

        var chosenEntries: SkinEntry[] = [];
        sa = '';
        si = '';
        ss = '';
        for (var i = 0; i < selectedIds.length; i++) {
            var e = entryById.get(selectedIds[i]);
            if (!e) continue;
            chosenEntries.push(e);
            sa += JSON.stringify(e.id) + ',';
            si += JSON.stringify(e.image) + ',';
            ss += e.id + ',';
        }
        sa = sa.length ? sa.slice(0, -1) : '';
        si = si.length ? si.slice(0, -1) : '';
        ss = ss.length ? ss.slice(0, -1) : '';

        var ta = area('textarea');
        if (chosenEntries.length === 0) {
            ta.value = '';
        } else {
            var coreCode = buildExportScript(chosenEntries, speedMs, em, t);
            if (outputMode === 'tm') {
                var tmHeader =
                    '// ==UserScript==\n' +
                    '// @name AgarSkin\n' +
                    '// @namespace https://jimboy3100.github.io\n' +
                    '// @version 0.1\n' +
                    '// @description Get all skins for free!\n' +
                    '// @author Jimboy3100\n' +
                    '// @match https://agar.io/*\n' +
                    '// @run-at document-end\n' +
                    '// @grant none\n' +
                    '// ==/UserScript==\n' +
                    'var tamp = setInterval(function() {\n' +
                    '  if (document.getElementsByClassName("circle bordered skinWrapper").length > 0) {\n' +
                    '    clearInterval(tamp);\n' +
                    '    var elem = document.body;\n' +
                    '    var script = document.createElement("script");\n' +
                    '    script.textContent = ' + JSON.stringify(coreCode) + ';\n' +
                    '    elem.appendChild(script);\n' +
                    '  }\n' +
                    '}, 100);\n';
                ta.value = tmHeader;
            } else {
                ta.value = sc + coreCode + ec;
            }
        }
        persistState(version, selectedIds, speedMs);
    }

    function appendPagerLinks(target: HTMLElement, activePage: number, totalPages: number): void {
        var homeLeft = document.createElement('a');
        homeLeft.setAttribute('href', '');
        var imgLeft = document.createElement('img');
        imgLeft.setAttribute('height', '45');
        imgLeft.setAttribute('src', '');
        homeLeft.appendChild(imgLeft);
        target.appendChild(homeLeft);

        for (var i = 0; i < totalPages; i++) {
            var a = document.createElement('a');
            a.className = i === activePage ? 'pagenumActive' : 'pagenum';
            a.setAttribute('href', '#page-' + String(i + 1));
            a.setAttribute('data-page', String(i));
            if (i === activePage) a.setAttribute('aria-current', 'page');
            a.textContent = String(i + 1);
            (function (targetPage: number, linkEl: HTMLAnchorElement) {
                linkEl.addEventListener('click', function (ev) {
                    if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
                    loadPage(catalog.length, targetPage);
                });
            })(i, a);
            target.appendChild(a);
        }

        var homeRight = document.createElement('a');
        homeRight.setAttribute('href', 'https://jimboy3100.github.io');
        var imgRight = document.createElement('img');
        imgRight.setAttribute('height', '45');
        imgRight.setAttribute('src', '');
        homeRight.appendChild(imgRight);
        target.appendChild(homeRight);
    }

    function loadPage(_count?: number, p?: number): void {
        renderGen++;
        var pageRenderGen = renderGen;
        var res = html('result');
        res.textContent = '';

        var pagerTop = classElement('page', 0);
        var pagerBottom = classElement('page', 1);
        pagerTop.textContent = '';
        pagerBottom.textContent = '';

        if (catalog.length === 0) {
            nbPage = 0;
            currentPage = 0;
            refreshSelection();
            return;
        }

        nbPage = Math.ceil(catalog.length / PAGE_SIZE);
        var reqPage = typeof p === 'number' && isFinite(p) ? Math.floor(p) : 0;
        currentPage = Math.max(0, Math.min(nbPage - 1, reqPage));

        appendPagerLinks(pagerTop, currentPage, nbPage);
        appendPagerLinks(pagerBottom, currentPage, nbPage);

        var startTop = catalog.length - 1 - currentPage * PAGE_SIZE;
        var endBottom = Math.max(0, catalog.length - (currentPage + 1) * PAGE_SIZE);
        var useFrag = typeof document.createDocumentFragment === 'function';
        var frag = useFrag ? document.createDocumentFragment() : null;
        var tileByIdx = new Map<number, HTMLElement>();

        for (var i = startTop; i >= endBottom; i--) {
            var entry = catalog[i];
            var selected = selectedIds.indexOf(entry.id) !== -1;

            var tile = document.createElement('div');
            tile.className = 'div';
            tile.id = 'div' + String(i);
            tile.setAttribute('data-skin-id', entry.id);
            tile.setAttribute('role', 'button');
            tile.setAttribute('tabindex', '0');
            tile.setAttribute('aria-pressed', selected ? 'true' : 'false');
            if (selected) tile.style.background = 'rgb(0, 255, 0)';
            (function (skinId: string, tileEl: HTMLElement) {
                tileEl.addEventListener('click', function () {
                    toggleSelection(skinId);
                });
                tileEl.addEventListener('keydown', function (ev) {
                    if (ev.key !== 'Enter' && ev.key !== ' ') return;
                    if (typeof ev.preventDefault === 'function') ev.preventDefault();
                    toggleSelection(skinId);
                });
            })(entry.id, tile);

            var imgEl = document.createElement('img');
            imgEl.className = 'img';
            imgEl.id = String(i);
            imgEl.setAttribute('width', '100');
            imgEl.alt = entry.displayName;
            imgEl.title = entry.displayName;
            imgEl.src = buildSkinImageUrl(version, entry.image);
            if (selected) imgEl.setAttribute('style', '-webkit-filter:grayscale(100%);filter:grayscale(100%)');

            /* Bound once-only fallback handler guarding generation + connectivity (WEB-014) */
            (function (boundImg: HTMLImageElement) {
                boundImg.addEventListener('error', function () {
                    if (pageRenderGen !== renderGen || !nodeIsConnected(boundImg) || boundImg.dataset.fallbackApplied === '1') {
                        return;
                    }
                    boundImg.dataset.fallbackApplied = '1';
                    boundImg.src = FALLBACK_ICON_URL;
                }, { once: true });
            })(imgEl);

            var labelSpan = document.createElement('span');
            labelSpan.style.marginTop = '20px';
            labelSpan.style.display = 'inline-block';
            labelSpan.textContent = entry.displayName;

            tile.appendChild(imgEl);
            tile.appendChild(labelSpan);
            tileByIdx.set(i, tile);
            if (frag) frag.appendChild(tile);
            else res.appendChild(tile);
        }

        if (currentPage === 0) {
            var badgeLimit = Math.min(nc, catalog.length);
            for (var m = catalog.length - 1; m >= catalog.length - badgeLimit; m--) {
                var targetTile = tileByIdx.get(m);
                if (targetTile) {
                    var badge = document.createElement('div');
                    badge.className = 'nl';
                    targetTile.appendChild(badge);
                }
            }
        }

        if (frag) res.appendChild(frag);
        refreshSelection();
    }

    /* Separate preview/export refresh from toggling so index 0 is never a sentinel (WEB-005). */
    function refreshSelection(): void {
        stopPreviewAnimation();
        syncSkinArrExport();
        if (selectedIds.length > 1) {
            input('speed').style.display = 'block';
            s = 0;
            stepPreviewImage(0);
            startPreviewAnimation();
        } else {
            input('speed').style.display = 'none';
            if (selectedIds.length === 1) {
                stepPreviewImage(0);
            } else {
                image('preview').src = loading;
            }
        }
        showCode();
    }

    function applyCardVisualState(entry: SkinEntry, isSelected: boolean): void {
        var tile = optionalElement('div' + String(entry.index), HTMLElement);
        if (tile) {
            tile.style.background = isSelected ? 'rgb(0, 255, 0)' : '#000000';
            tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        }
        var im = optionalElement(String(entry.index), HTMLImageElement);
        if (im) {
            im.setAttribute('style', isSelected ? '-webkit-filter:grayscale(100%);filter:grayscale(100%)' : '-webkit-filter:grayscale(0%);filter:grayscale(0%)');
        }
    }

    function toggleSelection(idOrIndex: string | number): void {
        var entry: SkinEntry | undefined;
        if (typeof idOrIndex === 'number') {
            if (isFinite(idOrIndex) && idOrIndex >= 0 && idOrIndex < catalog.length) {
                entry = catalog[Math.floor(idOrIndex)];
            }
        } else {
            var key = String(idOrIndex);
            entry = entryById.get(key) || entryByProductId.get(key);
            if (!entry && /^\d+$/.test(key)) {
                var num = parseInt(key, 10);
                if (num >= 0 && num < catalog.length) entry = catalog[num];
            }
        }
        if (!entry) return;
        var pos = selectedIds.indexOf(entry.id);
        if (pos === -1) {
            selectedIds.push(entry.id);
            applyCardVisualState(entry, true);
        } else {
            selectedIds.splice(pos, 1);
            applyCardVisualState(entry, false);
        }
        refreshSelection();
    }

    function getCode(a?: string | number | null): void {
        if (a === undefined || a === null || a === '') {
            refreshSelection();
            return;
        }
        toggleSelection(a);
    }

    function imgLoaded(imgElement: HTMLImageElement): boolean {
        return imgElement.complete && imgElement.naturalHeight !== 0;
    }

    function imgLoadedEvent(i: string | number): void {
        var el = optionalElement(String(i), HTMLImageElement);
        if (!el || !nodeIsConnected(el) || el.dataset.fallbackApplied === '1') return;
        el.dataset.fallbackApplied = '1';
        el.src = FALLBACK_ICON_URL;
    }

    function populateLibConfig(): void {
        var versionsSelect = select('ss-select-agarVersionDestinations');
        var dests = runtime.agarversionDestinations || {};
        versionsSelect.options.length = 0;
        var keys = Object.keys(dests);
        for (var i = 0; i < keys.length; i++) {
            versionsSelect.options[versionsSelect.options.length] = new Option(dests[keys[i]]);
        }
    }

    function changeFunction(): void {
        AgarVersionDestinations2(select('ss-select-agarVersionDestinations').selectedIndex);
    }

    runtime.AgarVersionDestinations = AgarVersionDestinations;
    runtime.AgarVersionDestinations2 = AgarVersionDestinations2;
    runtime.startProject = startProject;
    runtime.changeFunction = changeFunction;
    runtime.populateLibConfig = populateLibConfig;
    runtime.sA = sA;
    runtime.c = c;
    runtime.showCode = showCode;
    runtime.refreshSelection = refreshSelection;
    runtime.toggleSelection = toggleSelection;
    runtime.loadPage = loadPage;
    runtime.getCode = getCode;
    runtime.imgLoaded = imgLoaded;
    runtime.imgLoadedEvent = imgLoadedEvent;
    runtime.lmSkinName = lmSkinName;
    runtime.isObject = isObject;
    runtime._verId = shared.verId;
    runtime._verMerge = _verMerge;
    runtime.catalog = function () { return catalog.slice(); };

    AgarVersionDestinations();
})();
