/* Native live Monitor controller. Same existing authorized API and page scope.
 * Login and formatting: lib/lm-monitor-common.ts (LMMonitorCommon); no new data or network endpoints.
 * Do not change server authorization or enable access to hidden data. */
(function (): void {
    'use strict';
    type JsonRecord = Record<string, unknown>;
    type Numeric = number | string;
    type SortColumn = 'nickname'|'skin'|'tag'|'name'|'aid'|'server_id'|
        'region'|'mode'|'agario_level'|'country'|'build'|'updated';
    // Describe only the fields consumed by the pinned page. This is a
    // presentation boundary, not a new server DTO or data collection contract.
    interface LiveRow {
        nickname: string;
        skin: string;
        skinURL: string;
        tag: string;
        tagPlain: string;
        name: string;
        aid: string;
        agario_uid: string;
        game_build: string;
        loader_version: string;
        server: string;
        agario_level: Numeric;
        country: string;
        updated: number;
        isPlaying: boolean;
        hidecountry: boolean;
        extra?: {ip_info?: {country: string}};
        ip: string;
        playerId: string;
        features: number;
    }
    interface PopupContext {
        ip: string; pid: string; sid: string; cc: string; hidden: boolean;
        uid: string; aid: string; build: string; loader: string;
    }
    interface PopupAnchor {left: number; top: number; bottom: number;}
    // Existing server-authorized popup response only. No added fields,
    // identifiers, requests, persistence or inference.
    interface PopupInfo {
        ip?: string;
        geo?: {country?: string;city?: string;region?: string;timezone?: string};
        ip_summary?: {sessions?: Numeric;players?: Numeric;first_seen?: number;last_seen?: number};
        player?: {player_id?: string;agario_uid?: string;aid?: string;first_seen?: number;last_seen?: number;total_sessions?: Numeric;total_play_secs?: number};
        /* Array, not ReadonlyArray: Array.isArray narrows a ReadonlyArray to any[] */
        player_ips?: Array<{ip: string;country?: string;sessions?: Numeric;last_seen?: number}>;
        ip_players?: Array<{player_id: string;nickname?: string;sessions?: Numeric}>;
    }
    function record(value: unknown): JsonRecord | null {
        return value !== null && typeof value === 'object' && !Array.isArray(value)
            ? value as JsonRecord : null;
    }
    function stringValue(value: unknown): string {
        return typeof value === 'string' ? value : '';
    }
    function numeric(value: unknown): Numeric {
        return typeof value === 'number' || typeof value === 'string' ? value : '';
    }
    function timestamp(value: unknown): number {
        if (typeof value !== 'number' && typeof value !== 'string') return 0;
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    }
    function featureMask(value: unknown): number {
        if (typeof value !== 'number' && typeof value !== 'string') return 0;
        const n = Number(value);
        return Number.isSafeInteger(n) && n >= 0 ? (n & 63) : 0;
    }
    function renderFeatureBadges(mask: number): string {
        const m = mask & 63;
        if (!m) return '';
        const out: string[] = [];
        if (m & 1) {
            const label = _lmMonT('site.monitor.fullMap', 'Full Map');
            out.push('<span class="lm-mon-feat lm-mon-feat-fm" title="' + esc(label) + '" aria-label="' + esc(label) + '">FM</span>'); // i18n-ok: compact technical abbreviation on monitor badge
        }
        if (m & 2) {
            const label = _lmMonT('site.monitor.bots', 'Bots');
            out.push('<span class="lm-mon-feat lm-mon-feat-bot" title="' + esc(label) + '" aria-label="' + esc(label) + '">BOT</span>'); // i18n-ok: compact technical abbreviation on monitor badge
        }
        if (m & 4) {
            const label = _lmMonT('site.monitor.multibox', 'Multibox');
            out.push('<span class="lm-mon-feat lm-mon-feat-mb" title="' + esc(label) + '" aria-label="' + esc(label) + '">MB</span>'); // i18n-ok: compact technical abbreviation on monitor badge
        }
        if (m & 8) {
            const label = _lmMonT('site.monitor.autoplay', 'Autoplay');
            out.push('<span class="lm-mon-feat lm-mon-feat-ap" title="' + esc(label) + '" aria-label="' + esc(label) + '">AP</span>'); // i18n-ok: compact technical abbreviation on monitor badge
        }
        if (m & 16) {
            const label = _lmMonT('site.monitor.app', 'Legend Mod app');
            out.push('<span class="lm-mon-feat lm-mon-feat-app" title="' + esc(label) + '" aria-label="' + esc(label) + '">APP</span>'); // i18n-ok: compact technical abbreviation on monitor badge
        }
        if (m & 32) {
            const label = _lmMonT('site.monitor.delta', 'Legend Mod for Delta');
            out.push('<span class="lm-mon-feat lm-mon-feat-delta" title="' + esc(label) + '" aria-label="' + esc(label) + '">DELTA</span>'); // i18n-ok: compact technical abbreviation on monitor badge
        }
        return '<span class="lm-mon-feats">' + out.join('') + '</span>';
    }
    function decodeLiveRows(value: unknown): LiveRow[] {
        const data = record(value);
        if (!data || !Array.isArray(data['players']))
            throw Error('Invalid stats response');
        return data['players'].map((raw: unknown): LiveRow => {
            const p = record(raw);
            if (!p) throw Error('Invalid stats row');
            const extra = record(p['extra']);
            const ipInfo = extra && record(extra['ip_info']);
            // Reject non-string server addresses rather than passing them to
            // URL parsing. Existing valid fields and truthiness are preserved.
            return {
                nickname:stringValue(p['nickname']), skin:stringValue(p['skin']),
                skinURL:stringValue(p['skinURL']), tag:stringValue(p['tag']),
                tagPlain:stringValue(p['tagPlain']), name:stringValue(p['name']),
                aid:stringValue(p['aid']), agario_uid:stringValue(p['agario_uid']),
                game_build:stringValue(p['game_build']), loader_version:stringValue(p['loader_version']),
                server:stringValue(p['server']),
                agario_level:numeric(p['agario_level']), country:stringValue(p['country']),
                updated:timestamp(p['updated']), isPlaying:!!p['isPlaying'],
                hidecountry:!!p['hidecountry'], ip:stringValue(p['ip']),
                playerId:stringValue(p['playerId']),
                features:featureMask(p['features']),
                ...(ipInfo ? {extra:{ip_info:{country:stringValue(ipInfo['country'])}}} : {})
            };
        });
    }
    function required(id: string): HTMLElement {
        const node = document.getElementById(id);
        if (!node) throw Error('Live Monitor: missing #' + id);
        return node;
    }
    const API_URL = 'https://api.legendmod.ml/stats';
    const WS_URL = 'wss://api.legendmod.ml/lm-ws';
    let players: LiveRow[] = [];
    let sortCol: SortColumn = 'nickname';
    // The one sort direction: lib/lm-public-monitor.ts reads window.sortAsc for aria-sort.
    const sortState = window;
    sortState.sortAsc = true;
    const SORT_COLUMNS: ReadonlySet<string> = new Set([
        'nickname','skin','tag','name','aid','server_id','region','mode',
        'agario_level','country','build','updated'
    ]);
    function isSortColumn(value: unknown): value is SortColumn {
        return typeof value === 'string' && SORT_COLUMNS.has(value);
    }
    let ws: WebSocket | null = null;
    const PAGE_SIZE = 50;
    let skinThumbObserver: IntersectionObserver | null = null;
    let currentPage = 0;
    let lastPlayerRowsMarkup: string | null = null;
    const monitorGate = LMMonitorCommon.createGate({
        kind:'live', validationUrl:API_URL, expectedUsername:'Jan',
        onAuthorized:startApp,
        onUnauthorized: () => {
            stopLiveSession(true);
        }
    });
    const monitorKey = monitorGate.monitorKey;
    const apiFetch = monitorGate.apiFetch;
    const checkAuth = monitorGate.checkAuth;
    monitorGate.bind();
    function _lmMonT(k: string,en: string): string {return LMMonitorCommon.translate(k,en);}
    function fmtMon(tpl: string, vars: Record<string, string | number>): string {
        let out = tpl;
        for (const k of Object.keys(vars))
            out = out.split('{' + k + '}').join(String(vars[k]));
        return out;
    }
    function esc(s: unknown): string {return LMMonitorCommon.escape(s);}
    function ccOf(v: unknown): string {return LMMonitorCommon.countryCode(v);}
    function parseServer(raw: string): LmMonitorServerParts {return LMMonitorCommon.parseServer(raw);}
    function timeAgo(unix: number): string {return LMMonitorCommon.timeAgo(unix,'live');}
    function renderPagination(containerId: string,totalItems: number,current: number,
        onPageClick: (page:number)=>void): void {
        LMMonitorCommon.renderPagination(containerId,totalItems,current,onPageClick,'live');
    }

    // Single geographic projection and viewport; city data remains aggregate-only.
    interface GeoIpCity {
        country: string; city: string; region: string;
        latitude: number; longitude: number; count: number; reference?: boolean;
    }
    interface WorldMapDrag { id: number; x: number; y: number; left: number; top: number; }
    interface WorldMapCluster { x: number; y: number; rows: GeoIpCity[]; }
    let worldMapCities: GeoIpCity[] | null = null;
    let worldMapOpen = false;
    let worldMapReady = false;
    let worldMapStale = false;
    let worldMapCityKey = '';
    let worldMapCountryKey = '';
    let worldMapZoom = 1;
    let worldMapSession = 0;
    let worldMapRequest = 0;
    let worldMapApplied = 0;
    let worldMapDrag: WorldMapDrag | null = null;
    // The existing authorized flag endpoint returns city names, not coordinates.
    // Resolve only public city reference points; never send IPs to a geocoder.
    interface WorldMapGeoName { country: string; city: string; region: string; }
    interface WorldMapPlace { country: string; name: string; region: string; latitude: number; longitude: number; }
    interface WorldMapNameCacheEntry { geo: WorldMapGeoName | null; expires: number; }
    type WorldMapPlaceIndex = Map<string, WorldMapPlace[]>;
    let worldMapPlaces: WorldMapPlaceIndex | null = null;
    interface WorldMapPlacesLoadJob {
        promise: Promise<WorldMapPlaceIndex>;
        controller: AbortController | null;
        timer: ReturnType<typeof setTimeout> | null;
    }
    let worldMapPlacesJob: WorldMapPlacesLoadJob | null = null;
    const worldMapNameCache = new Map<string, WorldMapNameCacheEntry>();
    let worldMapNameEpoch = 0;
    let worldMapNameJobEpoch = 0;
    let worldMapNameBusy = false;
    let worldMapNameNext = 0;
    let worldMapNameIssue = '';
    const GEO_CITIES_TIMEOUT_MS = 10000;
    function clearWorldMapPlacesJob(): void {
        const job = worldMapPlacesJob;
        if (!job) return;
        worldMapPlacesJob = null;
        if (job.timer !== null) try { clearTimeout(job.timer); } catch (_) {}
        if (job.controller) try { job.controller.abort(); } catch (_) {}
    }
    function worldMapNormalizeName(value: string): string {
        return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    }
    function worldMapPlaceIndex(value: unknown): WorldMapPlaceIndex {
        const payload = record(value);
        if (!payload || !Array.isArray(payload['rows']))
            throw Error('Invalid public city reference data');
        const index: WorldMapPlaceIndex = new Map();
        for (const raw of payload['rows']) {
            if (!Array.isArray(raw) || raw.length !== 6)
                continue;
            const [country, name, region, latitude, longitude, aliases] = raw;
            if (typeof country !== 'string' || !/^[a-z]{2}$/.test(country) || typeof name !== 'string' || !name ||
                typeof region !== 'string' || typeof latitude !== 'number' || typeof longitude !== 'number' ||
                !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -60 || latitude > 85 ||
                longitude < -180 || longitude > 180 || !Array.isArray(aliases))
                continue;
            const place = { country, name, region, latitude, longitude };
            for (const alias of new Set([name, ...aliases.filter((a: unknown): a is string => typeof a === 'string')])) {
                const key = country + ':' + worldMapNormalizeName(alias);
                const list = index.get(key);
                if (list)
                    list.push(place);
                else
                    index.set(key, [place]);
            }
        }
        if (!index.size)
            throw Error('Empty public city reference data');
        return index;
    }
    async function worldMapLoadPlaces(): Promise<WorldMapPlaceIndex> {
        if (worldMapPlaces)
            return worldMapPlaces;
        if (!worldMapPlacesJob) {
            const controller = typeof AbortController === 'function' ? new AbortController() : null;
            let timer: ReturnType<typeof setTimeout> | null = null;
            const job: WorldMapPlacesLoadJob = {
                promise: null as unknown as Promise<WorldMapPlaceIndex>,
                controller,
                timer: null
            };
            const deadline = new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => {
                    if (controller) try { controller.abort(); } catch (_) {}
                    reject(Error('City reference request timed out'));
                }, GEO_CITIES_TIMEOUT_MS);
            });
            job.timer = timer;
            const work = (async () => {
                const init: RequestInit = { credentials: 'same-origin', cache: 'force-cache' };
                if (controller) init.signal = controller.signal;
                const response = await fetch('/monitor/geo-cities.json?v=1', init);
                if (!response.ok)
                    throw Error('Public city reference data unavailable');
                const value: unknown = await response.json();
                const index = worldMapPlaceIndex(value);
                if (worldMapPlacesJob === job)
                    worldMapPlaces = index;
                return index;
            })();
            job.promise = Promise.race([work, deadline]).finally(() => {
                if (job.timer !== null) try { clearTimeout(job.timer); } catch (_) {}
                if (worldMapPlacesJob === job)
                    worldMapPlacesJob = null;
            });
            worldMapPlacesJob = job;
        }
        return worldMapPlacesJob.promise;
    }
    function worldMapFindPlace(geo: WorldMapGeoName, index: WorldMapPlaceIndex): WorldMapPlace | null {
        const matches = index.get(geo.country + ':' + worldMapNormalizeName(geo.city)) || [];
        if (!matches.length)
            return null;
        const region = worldMapNormalizeName(geo.region);
        const inRegion = region ? matches.filter(p => worldMapNormalizeName(p.region) === region) : [];
        const candidates = inRegion.length ? inRegion : matches;
        const first = candidates[0];
        // Do not guess which of two identically named cities is intended.
        return candidates.every(p => Math.abs(p.latitude - first.latitude) < 0.08 &&
            Math.abs(p.longitude - first.longitude) < 0.08) ? first : null;
    }
    function worldMapVisibleRows(): LiveRow[] {
        return worldMapReady ? players.filter(row => !row.hidecountry &&
            ccOf(row.country || row.extra?.ip_info?.country) !== 'un') : [];
    }
    function worldMapNameKey(row: LiveRow): string {
        return row.ip && row.ip.length <= 64 ? ccOf(row.country || row.extra?.ip_info?.country) + '|' + row.ip : '';
    }
    function worldMapDecodeName(value: unknown, expectedCountry: string): WorldMapGeoName | null {
        const geo = record(record(value)?.['geo']);
        if (!geo)
            return null;
        const country = ccOf(geo['country']);
        const city = stringValue(geo['city']).trim().slice(0, 100);
        const region = stringValue(geo['region']).trim().slice(0, 40);
        return country !== 'un' && country === expectedCountry && city ? { country, city, region } : null;
    }
    function worldMapResetNames(): void {
        ++worldMapNameEpoch;
        worldMapNameJobEpoch = worldMapNameEpoch;
        worldMapNameBusy = false;
        worldMapNameNext = 0;
        worldMapNameIssue = '';
        worldMapNameCache.clear();
        clearWorldMapPlacesJob();
    }
    async function worldMapRefreshNames(): Promise<void> {
        if (!worldMapOpen || !worldMapReady || !monitorKey() || worldMapNameBusy || Date.now() < worldMapNameNext)
            return;
        const rows = worldMapVisibleRows();
        const active = new Map<string, LiveRow>();
        for (const row of rows) {
            const key = worldMapNameKey(row);
            if (key && !active.has(key))
                active.set(key, row);
        }
        for (const key of worldMapNameCache.keys()) {
            if (!active.has(key))
                worldMapNameCache.delete(key);
        }
        const now = Date.now();
        const pending = [...active].filter(([key]) => (worldMapNameCache.get(key)?.expires || 0) <= now).slice(0, 3);
        if (!pending.length && worldMapPlaces)
            return;
        const epoch = worldMapNameEpoch, session = worldMapSession;
        worldMapNameJobEpoch = epoch;
        worldMapNameBusy = true;
        worldMapNameNext = now + 2500;
        const valid = (): boolean => worldMapOpen && epoch === worldMapNameEpoch && session === worldMapSession && !!monitorKey();
        try {
            await worldMapLoadPlaces();
            if (!valid())
                return;
            worldMapNameIssue = '';
            await Promise.all(pending.map(async ([key, row]) => {
                if (!valid() || !worldMapVisibleRows().some(current => worldMapNameKey(current) === key))
                    return;
                let geo: WorldMapGeoName | null = null;
                let ttl = 600000;
                try {
                    const q = new URLSearchParams({ ip: row.ip });
                    const response = await apiFetch(IP_INFO_URL + '?' + q.toString());
                    if (response.status === 429) {
                        if (valid()) {
                            worldMapNameNext = Math.max(worldMapNameNext, Date.now() + 60000);
                            worldMapNameIssue = _lmMonT('site.monitor.worldMap.geoRateLimited', 'GeoIP lookup temporarily rate-limited');
                        }
                        ttl = 60000;
                    }
                    else if (!response.ok) {
                        if (valid())
                            worldMapNameIssue = _lmMonT('site.monitor.worldMap.geoFailed', 'Some GeoIP lookups failed');
                        ttl = 60000;
                    }
                    else {
                        geo = worldMapDecodeName(await monitorGate.readJson(response), ccOf(row.country || row.extra?.ip_info?.country));
                    }
                }
                catch (_) {
                    if (valid())
                        worldMapNameIssue = _lmMonT('site.monitor.worldMap.geoFailed', 'Some GeoIP lookups failed');
                    ttl = 60000;
                }
                if (valid() && worldMapVisibleRows().some(current => worldMapNameKey(current) === key))
                    worldMapNameCache.set(key, { geo, expires: Date.now() + ttl });
            }));
        }
        catch (_) {
            if (valid()) {
                worldMapNameNext = Date.now() + 60000;
                worldMapNameIssue = _lmMonT('site.monitor.worldMap.refUnavailable', 'City reference data unavailable; retrying');
            }
        }
        finally {
            // Always release busy flag for the owning job even if map closed or session changed mid-flight.
            if (worldMapNameJobEpoch === epoch)
                worldMapNameBusy = false;
            if (valid())
                renderWorldMap();
        }
    }
    function worldMapCityView(): { cities: GeoIpCity[]; unmatched: Array<WorldMapGeoName & { count: number }>; pending: number; known: number } {
        const rows = worldMapVisibleRows();
        const countries = new Set(rows.map(row => ccOf(row.country || row.extra?.ip_info?.country)));
        const named = new Map<string, { geo: WorldMapGeoName; place: WorldMapPlace; ids: Set<string> }>();
        const assigned = new Set();
        const unmatched = new Map<string, { geo: WorldMapGeoName; ids: Set<string> }>();
        let pending = 0;
        let known = 0;
        for (const [rowIndex, row] of rows.entries()) {
            const key = worldMapNameKey(row);
            const cached = key ? worldMapNameCache.get(key) : undefined;
            if (!cached) {
                if (key)
                    ++pending;
                continue;
            }
            const geo = cached.geo;
            if (!geo)
                continue;
            ++known;
            const place = worldMapPlaces ? worldMapFindPlace(geo, worldMapPlaces) : null;
            const cityGroup = geo.country + ':' + worldMapNormalizeName(geo.city) + ':' +
                (place ? place.latitude + ':' + place.longitude : worldMapNormalizeName(geo.region));
            const identity = worldMapIdentity(row, rowIndex);
            if (!place) {
                const old = unmatched.get(cityGroup);
                if (old)
                    old.ids.add(identity);
                else
                    unmatched.set(cityGroup, { geo, ids: new Set([identity]) });
                continue;
            }
            const assignment = geo.country + '|' + identity;
            if (assigned.has(assignment))
                continue;
            assigned.add(assignment);
            const old = named.get(cityGroup);
            if (old)
                old.ids.add(identity);
            else
                named.set(cityGroup, { geo, place, ids: new Set([identity]) });
        }
        const cities: GeoIpCity[] = [...named.values()].map(({ geo, place, ids }) => ({
            country: geo.country, city: geo.city, region: geo.region || place.region,
            latitude: place.latitude, longitude: place.longitude, count: ids.size, reference: true
        }));
        const localCountries = new Set(cities.map(row => row.country));
        const totals = new Map<string, Set<string>>();
        for (const [index, row] of rows.entries()) {
            const code = ccOf(row.country || row.extra?.ip_info?.country);
            const ids = totals.get(code) || new Set<string>();
            ids.add(worldMapIdentity(row, index));
            totals.set(code, ids);
        }
        const used = new Map<string, number>();
        for (const city of worldMapCities || []) {
            // Aggregate records have no identity membership. Do not mix them with
            // locally resolved city groups within the same country.
            if (!countries.has(city.country) || localCountries.has(city.country))
                continue;
            const remaining = (totals.get(city.country)?.size || 0) - (used.get(city.country) || 0);
            if (city.count <= remaining) {
                cities.push(city);
                used.set(city.country, (used.get(city.country) || 0) + city.count);
            }
        }
        cities.sort((a, b) => b.count - a.count || cityKey(a).localeCompare(cityKey(b)));
        return { cities, unmatched: [...unmatched.values()].map(({ geo, ids }) => ({ ...geo, count: ids.size })), pending, known };
    }
    function decodeGeoIpCities(value: unknown): GeoIpCity[] | null {
        if (!Array.isArray(value))
            return null;
        const result: GeoIpCity[] = [];
        const seen = new Set<string>();
        for (const raw of value) {
            const row = record(raw);
            if (!row)
                continue;
            const country = stringValue(row['country']).toLowerCase();
            const city = stringValue(row['city']).trim().slice(0, 100);
            const region = stringValue(row['region']).trim().slice(0, 40);
            const latitude = row['latitude'], longitude = row['longitude'], count = row['count'];
            if (!/^[a-z]{2}$/.test(country) || country === 'un' || !city ||
                typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -60 || latitude > 85 ||
                typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
                typeof count !== 'number' || !Number.isSafeInteger(count) || count < 5)
                continue;
            const item = { country, city, region, latitude: Math.round(latitude * 2) / 2,
                longitude: Math.round(longitude * 2) / 2, count };
            const key = cityKey(item);
            if (seen.has(key))
                continue;
            seen.add(key);
            result.push(item);
        }
        return result.sort((a, b) => b.count - a.count || cityKey(a).localeCompare(cityKey(b)));
    }
    function cityKey(row: GeoIpCity): string {
        return JSON.stringify([row.country, row.region, row.city, row.latitude, row.longitude]);
    }
    function cityName(row: GeoIpCity): string {
        return [row.city, row.region, ipPopCountry(row.country)].filter(Boolean).join(', ');
    }
    function worldMapMarkup(node: HTMLElement, html: string): void {
        if (node.innerHTML !== html)
            node.innerHTML = html;
    }
    function worldMapCityClusters(rows: GeoIpCity[], width: number, height: number): WorldMapCluster[] {
        const bins = new Map<string, WorldMapCluster>();
        for (const row of rows) {
            const x = (row.longitude + 180) / 360;
            const y = (85 - row.latitude) / 145;
            const key = Math.floor(x * width / 36) + ':' + Math.floor(y * height / 36);
            const bin = bins.get(key);
            if (bin) {
                bin.x += x;
                bin.y += y;
                bin.rows.push(row);
            }
            else {
                bins.set(key, { x, y, rows: [row] });
            }
        }
        return [...bins.values()].map(bin => ({ x: bin.x / bin.rows.length,
            y: bin.y / bin.rows.length, rows: bin.rows }));
    }
    function worldMapMarker(x: number, y: number, label: string, content: string, attr: string, selected: boolean, city: boolean): string {
        return '<button type="button" class="lm-world-marker' + (city ? ' lm-world-city-marker' : ' lm-world-country-marker') +
            '" ' + attr + ' aria-pressed="' + selected + '" aria-label="' + esc(label) + '" title="' + esc(label) +
            '" style="left:' + (x * 100).toFixed(3) + '%;top:' + (y * 100).toFixed(3) + '%">' + esc(content) + '</button>';
    }
    function worldMapCountryFallbacks(countries: Array<{ code: string; count: number; name: string }>, cities: GeoIpCity[]): Array<{ code: string; count: number; name: string }> {
        const mapped = new Map<string, number>();
        for (const city of cities)
            mapped.set(city.country, (mapped.get(city.country) || 0) + city.count);
        return countries.map(row => ({ ...row, count: Math.max(0, row.count - (mapped.get(row.code) || 0)) }))
            .filter(row => row.count > 0);
    }
    function worldMapCountryCenters(markers: HTMLElement): Map<string, [number, number]> {
        const result = new Map<string, [number, number]>();
        for (const entry of (markers.dataset['centers'] || '').split(' ')) {
            const [code, rawX, rawY] = entry.split(/[:,]/);
            const x = Number(rawX), y = Number(rawY);
            if (/^[a-z]{2}$/.test(code) && Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 720 && y >= 0 && y <= 290)
                result.set(code, [x, y]);
        }
        return result;
    }
    function worldMapIdentity(row: LiveRow, index: number): string {
        return row.playerId ? 'player:' + row.playerId : row.ip ? 'ip:' + row.ip : 'row:' + index;
    }
    function renderWorldMap(): void {
        if (!worldMapOpen || !monitorKey())
            return;
        const markers = required('lm-world-map-markers');
        const groups = new Map<string, LiveRow[]>();
        const snapshot = worldMapReady ? players : [];
        for (const row of snapshot) {
            if (row.hidecountry)
                continue;
            const code = ccOf(row.country || row.extra?.ip_info?.country);
            if (code === 'un')
                continue;
            const group = groups.get(code);
            if (group)
                group.push(row);
            else
                groups.set(code, [row]);
        }
        const countries = [...groups].map(([code, rows]) => ({
            code, count: new Set(rows.map(worldMapIdentity)).size, name: ipPopCountry(code)
        })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.code.localeCompare(b.code));
        const cityView = worldMapCityView();
        const cities = cityView.cities;
        const fallbacks = worldMapCountryFallbacks(countries, cities);
        const selectedCountry = fallbacks.find(row => row.code === worldMapCountryKey);
        if (!selectedCountry)
            worldMapCountryKey = '';
        const selectedCity = cities.find(row => cityKey(row) === worldMapCityKey);
        if (!selectedCity)
            worldMapCityKey = '';
        const visible = [...groups.values()].reduce((sum, rows) => sum + rows.length, 0);
        const status = required('lm-world-map-status');
        const statusText = !worldMapReady ? (worldMapStale ? _lmMonT('site.monitor.worldMap.refreshFailed', 'Refresh failed') : _lmMonT('site.monitor.worldMap.waitingForLive', 'Waiting for live data'))
            : (worldMapStale ? _lmMonT('site.monitor.worldMap.refreshFailed', 'Refresh failed') + ' · ' : '') +
                fmtMon(_lmMonT('site.monitor.worldMap.statusCounts', '{visible}/{total} online · {countries} countries · {cities} mapped city areas · {countryOnly} country-only'), {
                    visible, total: snapshot.length, countries: countries.length, cities: cities.length,
                    countryOnly: fallbacks.reduce((sum, row) => sum + row.count, 0)
                }) +
                (cityView.pending ? ' · ' + fmtMon(_lmMonT('site.monitor.worldMap.resolvingLocations', 'Resolving {count} locations'), { count: cityView.pending }) : '') +
                (cityView.unmatched.length ? ' · ' + fmtMon(_lmMonT('site.monitor.worldMap.citiesWithoutRef', '{count} cities without map reference'), { count: cityView.unmatched.length }) : '') +
                (worldMapNameIssue ? ' · ' + worldMapNameIssue : '');
        if (status.textContent !== statusText)
            status.textContent = statusText;
        const canvas = required('lm-world-map-canvas');
        for (const path of canvas.querySelectorAll('[data-map-country]')) {
            const code = path.getAttribute('data-map-country') || '';
            path.classList.toggle('lm-world-country-active', groups.has(code));
        }
        const clusters = worldMapCityClusters(cities, Math.max(canvas.clientWidth, 1), Math.max(canvas.clientHeight, 1));
        const cityMarkers = clusters.map(cluster => {
            const first = cluster.rows[0];
            const index = cities.indexOf(first);
            const label = cluster.rows.length === 1
                ? fmtMon(_lmMonT('site.monitor.worldMap.cityMarker', '{city}: {count} online ({kind})'), {
                    city: cityName(first), count: first.count,
                    kind: first.reference ? _lmMonT('site.monitor.worldMap.cityRefPoint', 'city reference point') : _lmMonT('site.monitor.worldMap.approxGeoArea', 'approximate GeoIP area')
                })
                : fmtMon(_lmMonT('site.monitor.worldMap.nearbyCitiesZoom', '{count} nearby city areas; zoom in to separate'), { count: cluster.rows.length });
            return worldMapMarker(cluster.x, cluster.y, label,
                cluster.rows.length > 1 ? fmtMon(_lmMonT('site.monitor.worldMap.clusterCities', '{count} cities'), { count: cluster.rows.length }) : String(first.count),
                'data-world-city="' + index + '" data-world-cluster="' + cluster.rows.length + '"',
                cluster.rows.some(row => cityKey(row) === worldMapCityKey), true);
        }).join('');
        const centers = worldMapCountryCenters(markers);
        const fallbackMarkers = fallbacks.map(row => {
            const center = centers.get(row.code);
            if (!center)
                return '';
            const [x, y] = center;
            return worldMapMarker(x / 720, y / 290, fmtMon(_lmMonT('site.monitor.worldMap.countryMarker', '{country}: {count} online (country only; generic reference point)'), { country: row.name, count: row.count }),
                String(row.count), 'data-world-country="' + row.code + '"', row.code === worldMapCountryKey, false);
        }).join('');
        worldMapMarkup(markers, fallbackMarkers + cityMarkers);
        required('lm-world-map-detail').textContent = selectedCity
            ? fmtMon(_lmMonT('site.monitor.worldMap.selectedCityDetail', '{city} · {count} online · {kind}'), {
                city: cityName(selectedCity), count: selectedCity.count,
                kind: selectedCity.reference ? _lmMonT('site.monitor.worldMap.publicCityRef', 'Public city reference point') : _lmMonT('site.monitor.worldMap.approxGeoAreaTitle', 'Approximate GeoIP area')
            })
            : selectedCountry ? fmtMon(_lmMonT('site.monitor.worldMap.selectedCountryDetail', '{country} · {count} online · Country only (generic reference point)'), { country: selectedCountry.name, count: selectedCountry.count })
                : !worldMapReady ? _lmMonT('site.monitor.worldMap.waitingForLive', 'Waiting for live data')
                : cities.length || fallbacks.length ? _lmMonT('site.monitor.worldMap.selectMarker', 'Select a city or country-only marker.')
                    : cityView.pending ? _lmMonT('site.monitor.worldMap.resolvingService', 'Resolving city names from the existing authenticated GeoIP service.')
                        : _lmMonT('site.monitor.worldMap.noMatchingCityRefs', 'No matching city references available; shading indicates country presence.');
        const cityList = cities.map((row, i) => '<li><button type="button" class="lm-world-location-row" data-world-city="' + i +
            '" aria-pressed="' + (cityKey(row) === worldMapCityKey) + '"><span>' + esc(cityName(row)) +
            '</span><strong>' + row.count + '</strong></button></li>').join('');
        const unmatchedList = cityView.unmatched.map(row => '<li class="lm-world-location-row"><span>' +
            esc([row.city, row.region, ipPopCountry(row.country)].filter(Boolean).join(', ')) +
            ' ' + esc(_lmMonT('site.monitor.worldMap.noMapRefParen', '(no map reference)')) + '</span><strong>' + row.count + '</strong></li>').join('');
        const countryList = fallbacks.map(row => '<li><button type="button" class="lm-world-location-row" data-world-country="' +
            row.code + '" aria-pressed="' + (row.code === worldMapCountryKey) + '"><span>' + esc(row.name) +
            ' ' + esc(_lmMonT('site.monitor.worldMap.countryOnlyParen', '(country only)')) + '</span><strong>' + row.count + '</strong></button></li>').join('');
        worldMapMarkup(required('lm-world-map-players'),
            (cityList ? '<li class="lm-world-list-heading">' + esc(_lmMonT('site.monitor.worldMap.approxCityAreas', 'Approximate city areas')) + '</li>' + cityList : '') +
            unmatchedList + (countryList ? '<li class="lm-world-list-heading">' + esc(_lmMonT('site.monitor.worldMap.countryOnlyLocations', 'Country-only locations')) + '</li>' + countryList : ''));
    }
    function selectWorldMapLocation(value: string): void {
        if (value.startsWith('country:')) {
            const code = value.slice(8);
            if (!/^[a-z]{2}$/.test(code))
                return;
            worldMapCountryKey = code;
            worldMapCityKey = '';
            renderWorldMap();
            return;
        }
        if (!value.startsWith('city:'))
            return;
        const index = Number(value.slice(5));
        const cities = worldMapCityView().cities;
        const row = Number.isInteger(index) && index >= 0 ? cities[index] : null;
        if (row) {
            worldMapCityKey = cityKey(row);
            worldMapCountryKey = '';
        }
        renderWorldMap();
    }
    function setWorldMapZoom(next: number, anchorX?: number, anchorY?: number): void {
        const zoom = Math.max(1, Math.min(8, next));
        if (!Number.isFinite(zoom) || zoom === worldMapZoom) {
            return;
        }
        const viewport = required('lm-world-map-scroll');
        const canvas = required('lm-world-map-canvas');
        const width = canvas.clientWidth || 1, height = canvas.clientHeight || 1;
        const x = anchorX ?? viewport.clientWidth / 2, y = anchorY ?? viewport.clientHeight / 2;
        const u = (viewport.scrollLeft + x) / width, v = (viewport.scrollTop + y) / height;
        worldMapZoom = zoom;
        canvas.style.width = worldMapZoom * 100 + '%';
        canvas.style.minWidth = Math.round(520 * worldMapZoom) + 'px';
        viewport.scrollLeft = u * canvas.clientWidth - x;
        viewport.scrollTop = v * canvas.clientHeight - y;
        required('lm-world-map-zoom-level').textContent = Math.round(worldMapZoom * 100) + '%';
        renderWorldMap();
    }
    function closeWorldMap(restoreFocus = true): void {
        if (!worldMapOpen)
            return;
        worldMapOpen = false;
        worldMapResetNames();
        worldMapDrag = null;
        required('lm-world-map-scroll').classList.remove('is-dragging');
        required('lm-world-map').hidden = true;
        const toggle = required('lm-world-map-toggle');
        toggle.setAttribute('aria-expanded', 'false');
        for (const id of ['lm-world-map-markers', 'lm-world-map-players', 'lm-world-map-detail', 'lm-world-map-status'])
            required(id).textContent = '';
        if (restoreFocus)
            toggle.focus();
    }
    function bindWorldMap(): void {
        const toggle = required('lm-world-map-toggle');
        const viewport = required('lm-world-map-scroll');
        toggle.addEventListener('click', () => {
            if (worldMapOpen) {
                closeWorldMap();
                return;
            }
            if (!monitorKey())
                return;
            worldMapOpen = true;
            required('lm-world-map').hidden = false;
            toggle.setAttribute('aria-expanded', 'true');
            renderWorldMap();
            void worldMapRefreshNames();
        });
        required('lm-world-map-close').addEventListener('click', () => closeWorldMap());
        required('lm-world-map-zoom-in').addEventListener('click', () => setWorldMapZoom(worldMapZoom * 1.5));
        required('lm-world-map-zoom-out').addEventListener('click', () => setWorldMapZoom(worldMapZoom / 1.5));
        required('lm-world-map-reset').addEventListener('click', () => {
            setWorldMapZoom(1);
            viewport.scrollLeft = 0;
            viewport.scrollTop = 0;
        });
        viewport.addEventListener('wheel', event => {
            if (!event.ctrlKey && !event.metaKey)
                return;
            event.preventDefault();
            const rect = viewport.getBoundingClientRect();
            setWorldMapZoom(worldMapZoom * Math.exp(-event.deltaY * 0.002), event.clientX - rect.left, event.clientY - rect.top);
        }, { passive: false });
        viewport.addEventListener('pointerdown', event => {
            if (event.pointerType === 'touch' || event.button !== 0 ||
                (event.target instanceof Element && event.target.closest('button')))
                return;
            worldMapDrag = { id: event.pointerId, x: event.clientX, y: event.clientY,
                left: viewport.scrollLeft, top: viewport.scrollTop };
            viewport.setPointerCapture(event.pointerId);
            viewport.classList.add('is-dragging');
            event.preventDefault();
        });
        viewport.addEventListener('pointermove', event => {
            const drag = worldMapDrag;
            if (!drag || drag.id !== event.pointerId)
                return;
            viewport.scrollLeft = drag.left + drag.x - event.clientX;
            viewport.scrollTop = drag.top + drag.y - event.clientY;
        });
        const endDrag = (event: PointerEvent): void => {
            if (worldMapDrag?.id === event.pointerId) {
                worldMapDrag = null;
                viewport.classList.remove('is-dragging');
            }
        };
        viewport.addEventListener('pointerup', endDrag);
        viewport.addEventListener('pointercancel', endDrag);
        viewport.addEventListener('lostpointercapture', endDrag);
        required('lm-world-map-players').addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-world-city],[data-world-country]') : null;
            if (target?.dataset['worldCountry'])
                selectWorldMapLocation('country:' + target.dataset['worldCountry']);
            else if (target?.dataset['worldCity'] !== undefined)
                selectWorldMapLocation('city:' + target.dataset['worldCity']);
        });
        required('lm-world-map-markers').addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-world-city],[data-world-country]') : null;
            if (target?.dataset['worldCountry']) {
                selectWorldMapLocation('country:' + target.dataset['worldCountry']);
                return;
            }
            if (target?.dataset['worldCity'] === undefined)
                return;
            const rect = viewport.getBoundingClientRect();
            const at = target.getBoundingClientRect();
            const zoomCluster = Number(target.dataset['worldCluster']) > 1 && worldMapZoom < 8;
            selectWorldMapLocation('city:' + target.dataset['worldCity']);
            if (zoomCluster)
                setWorldMapZoom(worldMapZoom * 1.8, at.left + at.width / 2 - rect.left, at.top + at.height / 2 - rect.top);
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && worldMapOpen && !document.querySelector('.skin-lightbox') && !document.querySelector('.ip-pop'))
                closeWorldMap();
        }, true);
    }

// --- Auto-refresh via HTTP (single-flight + coalesced pending trigger) ---
interface StatsRefreshJob {
    session: number;
    liveEpoch: number;
    controller: AbortController | null;
}
let pollTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let liveSessionEpoch = 0;
let statsJob: StatsRefreshJob | null = null;
let statsPending = false;
let pageSuspended = false;

function isLiveEligible(): boolean {
    if (!monitorGate.isAuthorized() || pageSuspended) return false;
    return !(typeof document === 'object' && document && (document as { hidden?: boolean }).hidden);
}

function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
        try { clearTimeout(reconnectTimer); } catch (_) {}
        reconnectTimer = null;
    }
}

function clearPollTimer(): void {
    if (pollTimer !== null) {
        if (typeof clearInterval === 'function') try { clearInterval(pollTimer); } catch (_) {}
        pollTimer = null;
    }
}

function detachAndCloseSocket(): void {
    const old = ws;
    ws = null;
    if (!old) return;
    old.onopen = null;
    old.onmessage = null;
    old.onclose = null;
    old.onerror = null;
    try { old.close(); } catch (_) {}
}

function stopLiveSession(resetView: boolean): void {
    ++liveSessionEpoch;
    clearPollTimer();
    clearReconnectTimer();
    if (statsJob) {
        if (statsJob.controller) try { statsJob.controller.abort(); } catch (_) {}
        statsJob = null;
    }
    statsPending = false;
    detachAndCloseSocket();
    pauseSkinVideos(document);
    skinThumbObserver?.disconnect();
    skinThumbObserver = null;
    const dot = document.getElementById('ws-dot');
    const status = document.getElementById('ws-status');
    if (dot) dot.className = 'live-dot off';
    if (status) status.textContent = _lmMonT('site.monitor.offline', 'Offline');
    if (resetView) {
        closeSkinLightbox();
        closeIpPop();
        players = [];
        cachedLiveSnapshot = null;
        lastPlayerRowsMarkup = null;
        worldMapStale = false;
        const activity = document.getElementById('lm-monitor-activity');
        if (activity) {
            activity.hidden = true;
        }
        const refreshWarning = document.getElementById('lm-refresh-error');
        if (refreshWarning) {
            refreshWarning.hidden = true;
        }
        for (const id of ['pagination', 'last-update', 'lm-live-feat-totals']) {
            required(id).textContent = '';
        }
        for (const id of ['online-count', 'server-count', 'country-count']) {
            required(id).textContent = '—';
        }
        const tbody = document.getElementById('players-body');
        if (tbody) {
            releaseSkinVideos(tbody);
            tbody.replaceChildren();
        }
        ++worldMapSession;
        worldMapReady = false;
        worldMapCities = null;
        worldMapResetNames();
        worldMapCityKey = '';
        worldMapCountryKey = '';
        closeWorldMap(false);
        resetLiveDashboard();
    }
}

function requestStatsRefresh(): void {
    if (!isLiveEligible()) return;
    if (statsJob) {
        statsPending = true;
        return;
    }
    void fetchStats();
}

async function fetchStats() {
    if (!isLiveEligible()) return;
    if (statsJob) {
        statsPending = true;
        return;
    }
    const key = monitorKey();
    if (!key) return;
    const session = worldMapSession, liveEpoch = liveSessionEpoch, request = ++worldMapRequest;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const job: StatsRefreshJob = { session, liveEpoch, controller };
    statsJob = job;
    try {
        const data: unknown = await monitorGate.apiJson(API_URL, controller ? { signal: controller.signal } : undefined);
        if (statsJob !== job || session !== worldMapSession || liveEpoch !== liveSessionEpoch || key !== monitorKey() || request < worldMapApplied) return;
        const nextPlayers = decodeLiveRows(data);
        worldMapApplied = request;
        players = nextPlayers;
        worldMapCities = decodeGeoIpCities(record(data)?.['geoipCities']);
        lmMonLearnTags(players);
        updateUI();
        required('last-update').textContent = new Date().toLocaleTimeString();
        LMMonitorView.activity(players.length, players.filter(p => !!p.isPlaying).length);
        LMMonitorView.refreshError(false);
        worldMapReady = true;
        worldMapStale = false;
        renderWorldMap();
        void worldMapRefreshNames();
    } catch (e) {
        if (statsJob !== job || session !== worldMapSession || liveEpoch !== liveSessionEpoch || key !== monitorKey() || request < worldMapApplied) return;
        worldMapApplied = request;
        LMMonitorView.refreshError(true);
        console.error('Stats fetch failed:', e);
        worldMapStale = true;
        renderWorldMap();
    } finally {
        if (statsJob === job) {
            statsJob = null;
            const more = statsPending;
            statsPending = false;
            if (more && liveEpoch === liveSessionEpoch && isLiveEligible()) {
                requestStatsRefresh();
            }
        }
    }
}

// --- WebSocket live connection ---
function scheduleReconnect(epoch: number): void {
    if (epoch !== liveSessionEpoch || !isLiveEligible() || reconnectTimer !== null) return;
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (epoch !== liveSessionEpoch || !isLiveEligible() || ws) return;
        connectWS();
    }, 5000);
}

function connectWS() {
    if (!isLiveEligible() || ws) return;
    clearReconnectTimer();
    const epoch = liveSessionEpoch;
    const dot = required('ws-dot');
    const status = required('ws-status');

    try { ws = new WebSocket(WS_URL); } catch (e) {
        ws = null;
        dot.className = 'live-dot off';
        status.textContent = _lmMonT('site.monitor.error', 'Error');
        scheduleReconnect(epoch);
        return;
    }

    const socket = ws;
    socket.onopen = function() {
        if (ws !== socket || epoch !== liveSessionEpoch) return;
        dot.className = 'live-dot on';
        status.textContent = _lmMonT('site.monitor.live', 'Live');
        socket.send(JSON.stringify({ type: 'search', data: '' }));
    };

    socket.onmessage = function(evt: MessageEvent) {
        if (ws !== socket || epoch !== liveSessionEpoch) return;
        try {
            const msg = record(JSON.parse(String(evt.data)) as unknown);
            if (!msg) return;
            if (msg['type'] === 'players_list') {
                requestStatsRefresh();
            } else if (msg['type'] === 'ping') {
                socket.send(JSON.stringify({ type: 'pong' }));
                socket.send(JSON.stringify({ type: 'search', data: '' }));
            }
        } catch (e) {}
    };

    socket.onclose = function() {
        if (ws !== socket) return;
        ws = null;
        dot.className = 'live-dot off';
        if (epoch !== liveSessionEpoch || !isLiveEligible()) {
            status.textContent = _lmMonT('site.monitor.offline', 'Offline');
            return;
        }
        status.textContent = _lmMonT('site.monitor.reconnecting', 'Reconnecting...');
        scheduleReconnect(epoch);
    };

    socket.onerror = function() {
        if (ws !== socket || epoch !== liveSessionEpoch) return;
        dot.className = 'live-dot off';
        status.textContent = _lmMonT('site.monitor.error', 'Error');
    };
}

// --- Sort ---
document.querySelectorAll<HTMLElement>('th[data-col]').forEach(th => {
    th.addEventListener('click', function() {
        const col = this.dataset['col'];
        if (!isSortColumn(col)) return;
        if (sortCol === col) sortState.sortAsc = !sortState.sortAsc;
        else { sortCol = col; sortState.sortAsc = true; }

        document.querySelectorAll('th[data-col]').forEach(h => {
            h.classList.remove('sorted');
            h.textContent = (h.textContent || '').replace(/ [▲▼]$/, '');
        });
        this.classList.add('sorted');
        this.textContent = (this.textContent || '') + (sortState.sortAsc ? ' ▼' : ' ▲');
        updateUI();
    });
});

    // All analytics are derived from the existing authorized snapshot.
    type LiveEnrichedRow = LiveRow & { server_id: string; region: string; mode: string; build: string; _srv: LmMonitorServerParts };
    interface LiveFilters { search: string; region: string; mode: string; country: string; activity: string; server: string; }
    interface LiveModeGroup { mode: string; online: number; playing: number; }
    interface LiveServerGroup extends LiveModeGroup { key: string; id: string; region: string; }
    interface LiveAnalytics { assigned: number; servers: LiveServerGroup[]; modes: LiveModeGroup[]; regions: string[]; countries: string[]; featureCounts: number[]; }
    const liveFilters: LiveFilters = { search: '', region: '', mode: '', country: '', activity: '', server: '' };
    let liveServerOpen = false;
    let cachedLiveSnapshot: { source: LiveRow[]; enriched: LiveEnrichedRow[]; analytics: LiveAnalytics } | null = null;
    function liveCountry(row: LiveRow): string {
        return row.hidecountry ? 'un' : ccOf(row.country || row.extra?.ip_info?.country);
    }
    function liveHasServer(row: LiveRow): boolean {
        return row.server.length > 5;
    }
    function liveMode(row: LiveEnrichedRow): string {
        return liveHasServer(row) ? row.mode || 'unknown' : '';
    }
    function liveRegion(row: LiveEnrichedRow): string {
        return liveHasServer(row) ? row.region || 'Unknown' : '';
    }
    function liveSearchText(row: LiveEnrichedRow, countryNames: Map<string, string>): string {
        const cc = liveCountry(row);
        if (cc !== 'un' && !countryNames.has(cc)) {
            countryNames.set(cc, ipPopCountry(cc));
        }
        return [row.nickname, row.agario_uid, row.aid, row.game_build, row.loader_version, row.server_id, liveRegion(row), liveMode(row), cc !== 'un' ? cc : '',
            countryNames.get(cc) || ''].join(' ').toLowerCase();
    }
    function filterLiveRows(rows: LiveEnrichedRow[], filter: LiveFilters): LiveEnrichedRow[] {
        const terms = filter.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const countryNames = new Map<string, string>();
        return rows.filter(row => {
            if (filter.region && liveRegion(row) !== filter.region)
                return false;
            if (filter.mode && liveMode(row) !== filter.mode)
                return false;
            if (filter.country && liveCountry(row) !== filter.country)
                return false;
            if (filter.activity === 'playing' && !row.isPlaying)
                return false;
            if (filter.activity === 'idle' && row.isPlaying)
                return false;
            if (filter.activity === 'fullmap' && !(row.features & 1))
                return false;
            if (filter.activity === 'bots' && !(row.features & 2))
                return false;
            if (filter.activity === 'multibox' && !(row.features & 4))
                return false;
            if (filter.activity === 'autoplay' && !(row.features & 8))
                return false;
            if (filter.activity === 'app' && !(row.features & 16))
                return false;
            if (filter.activity === 'delta' && !(row.features & 32))
                return false;
            if (filter.server && row.server !== filter.server)
                return false;
            if (!terms.length) {
                return true;
            }
            const searchText = liveSearchText(row, countryNames);
            return terms.every(term => searchText.includes(term));
        });
    }
    function buildLiveAnalytics(rows: LiveEnrichedRow[]): LiveAnalytics {
        const servers = new Map<string, LiveServerGroup>(), modes = new Map<string, LiveModeGroup>(), regions = new Set<string>(), countries = new Set<string>();
        let assigned = 0;
        const featureCounts = [0, 0, 0, 0, 0, 0];
        for (const row of rows) {
            for (let bit = 0; bit < featureCounts.length; bit++) {
                if (row.features & (1 << bit)) {
                    featureCounts[bit]++;
                }
            }
            const cc = liveCountry(row);
            if (cc !== 'un')
                countries.add(cc);
            if (!liveHasServer(row))
                continue;
            ++assigned;
            const mode = liveMode(row), region = liveRegion(row);
            regions.add(region);
            let server = servers.get(row.server);
            if (!server) {
                server = { key: row.server, id: row.server_id, region, mode, online: 0, playing: 0 };
                servers.set(row.server, server);
            }
            let group = modes.get(mode);
            if (!group) {
                group = { mode, online: 0, playing: 0 };
                modes.set(mode, group);
            }
            ++server.online;
            ++group.online;
            if (row.isPlaying) {
                ++server.playing;
                ++group.playing;
            }
        }
        return { assigned, servers: [...servers.values()].sort((a, b) => b.online - a.online || a.key.localeCompare(b.key)),
            modes: [...modes.values()].sort((a, b) => b.online - a.online || a.mode.localeCompare(b.mode)),
            regions: [...regions].sort(), countries: [...countries].sort(), featureCounts };
    }
    // The authorized player array is replaced, never mutated, on each accepted stats response.
    function getLiveSnapshot() {
        if (cachedLiveSnapshot?.source === players) {
            return cachedLiveSnapshot;
        }
        const servers = new Map<string, LmMonitorServerParts>();
        const enriched = players.map(p => {
            let srv = servers.get(p.server);
            if (!srv) {
                srv = parseServer(p.server);
                servers.set(p.server, srv);
            }
            const build = [p.game_build, p.loader_version].filter(Boolean).join(' / ');
            return { ...p, server_id: srv.id, region: srv.region, mode: srv.mode, build, _srv: srv };
        });
        cachedLiveSnapshot = { source: players, enriched, analytics: buildLiveAnalytics(enriched) };
        return cachedLiveSnapshot;
    }
    function sortLiveRows(rows: LiveEnrichedRow[], column: SortColumn, ascending: boolean): LiveEnrichedRow[] {
        const numeric = column === 'agario_level' || column === 'updated';
        const keyed = rows.map(row => {
            const value = (column === 'skin' ? row.skinURL || row.skin : row[column] || '').toString().toLowerCase();
            return { row, value: numeric ? parseInt(value) || 0 : value };
        });
        keyed.sort((a, b) => {
            const comparison = a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
            return ascending ? comparison : -comparison;
        });
        return keyed.map(item => item.row);
    }
    function liveModeLabel(mode: string): string {
        const labels: Record<string, string> = { ffa: 'FFA', experimental: 'Experimental', teams: 'Teams', party: 'Party', battleroyale: 'Battle Royale', unknown: _lmMonT('site.monitor.unknownMode', 'Unknown mode') };
        return Object.prototype.hasOwnProperty.call(labels, mode) ? labels[mode] : mode;
    }
    function liveFilterControl(id: string): HTMLInputElement | HTMLSelectElement {
        return required(id) as HTMLInputElement | HTMLSelectElement;
    }
    function liveSelectOptions(id: string, values: string[], active: string, all: string, label: (value: string) => string): void {
        const control = liveFilterControl(id);
        const options = active && !values.includes(active) ? [...values, active] : values;
        const html = '<option value="">' + esc(all) + '</option>' + options.map(value =>
            '<option value="' + esc(value) + '">' + esc(label(value)) + '</option>').join('');
        worldMapMarkup(control, html);
        control.value = active;
    }
    function renderLiveDashboard(rows: LiveEnrichedRow[], filteredCount: number, analytics: LiveAnalytics): void {
        liveSelectOptions('lm-live-region', analytics.regions, liveFilters.region, _lmMonT('site.monitor.allRegions', 'All regions'), v => v);
        liveSelectOptions('lm-live-mode', analytics.modes.map(row => row.mode), liveFilters.mode, _lmMonT('site.monitor.allModes', 'All modes'), liveModeLabel);
        liveSelectOptions('lm-live-country', analytics.countries, liveFilters.country, _lmMonT('site.monitor.allCountries', 'All countries'), ipPopCountry);
        const [fmCount, botCount, mbCount, apCount, appCount, deltaCount] = analytics.featureCounts;
        const fmLabel = _lmMonT('site.monitor.fullMap', 'Full Map');
        const botLabel = _lmMonT('site.monitor.bots', 'Bots');
        const mbLabel = _lmMonT('site.monitor.multibox', 'Multibox');
        const apLabel = _lmMonT('site.monitor.autoplay', 'Autoplay');
        const appLabel = _lmMonT('site.monitor.appShort', 'App');
        const deltaLabel = _lmMonT('site.monitor.deltaShort', 'Delta');
        const actEl = document.getElementById('lm-live-activity');
        if (actEl instanceof HTMLSelectElement && actEl.options) {
            const counts: Record<string, string> = {
                fullmap: fmLabel + ' (' + fmCount + ')',
                bots: botLabel + ' (' + botCount + ')',
                multibox: mbLabel + ' (' + mbCount + ')',
                autoplay: apLabel + ' (' + apCount + ')',
                app: appLabel + ' (' + appCount + ')',
                delta: deltaLabel + ' (' + deltaCount + ')'
            };
            for (let i = 0; i < actEl.options.length; i++) {
                const opt = actEl.options[i];
                if (opt && Object.prototype.hasOwnProperty.call(counts, opt.value) && opt.textContent !== counts[opt.value]) opt.textContent = counts[opt.value];
            }
        }
        const featTotalsEl = document.getElementById('lm-live-feat-totals');
        if (featTotalsEl) {
            worldMapMarkup(featTotalsEl,
                '<span><span class="lm-mon-feat lm-mon-feat-fm" aria-hidden="true">FM</span> ' + esc(fmLabel) + ': <strong>' + fmCount + '</strong></span>' +
                '<span><span class="lm-mon-feat lm-mon-feat-bot" aria-hidden="true">BOT</span> ' + esc(botLabel) + ': <strong>' + botCount + '</strong></span>' +
                '<span><span class="lm-mon-feat lm-mon-feat-mb" aria-hidden="true">MB</span> ' + esc(mbLabel) + ': <strong>' + mbCount + '</strong></span>' +
                '<span><span class="lm-mon-feat lm-mon-feat-ap" aria-hidden="true">AP</span> ' + esc(apLabel) + ': <strong>' + apCount + '</strong></span>' +
                '<span><span class="lm-mon-feat lm-mon-feat-app" aria-hidden="true">APP</span> ' + esc(appLabel) + ': <strong>' + appCount + '</strong></span>' +
                '<span><span class="lm-mon-feat lm-mon-feat-delta" aria-hidden="true">DELTA</span> ' + esc(deltaLabel) + ': <strong>' + deltaCount + '</strong></span>');
        }
        required('lm-live-results').textContent = fmtMon(_lmMonT('site.monitor.resultsCount', '{filtered} / {total} online'), { filtered: filteredCount, total: rows.length });
        const serverLabel = liveFilters.server ? parseServer(liveFilters.server).id || liveFilters.server : '';
        required('lm-live-server-filter').textContent = serverLabel ? fmtMon(_lmMonT('site.monitor.serverFilter', 'Server filter: {server}'), { server: serverLabel }) : '';
        const modeMarkup = analytics.modes.map(row => {
            const percent = analytics.assigned ? Math.round(row.online * 100 / analytics.assigned) : 0;
            return '<button type="button" class="lm-live-mode-row" data-live-mode="' + esc(row.mode) +
                '" aria-pressed="' + (liveFilters.mode === row.mode) + '"><span>' + esc(liveModeLabel(row.mode)) +
                '</span><span class="lm-live-meter" aria-hidden="true"><i style="width:' + percent + '%"></i></span><strong>' +
                row.online + ' · ' + percent + '%</strong></button>';
        }).join('');
        worldMapMarkup(required('lm-live-mode-list'), modeMarkup || '<p class="lm-live-empty">' + esc(_lmMonT('site.monitor.noActiveServerModes', 'No active server modes.')) + '</p>');
        required('lm-live-mode-summary').textContent = fmtMon(_lmMonT('site.monitor.onlineWithServer', '{count} online with a server'), { count: analytics.assigned });
        if (!liveServerOpen)
            return;
        required('lm-live-server-summary').textContent = fmtMon(_lmMonT('site.monitor.activeServersSummary', '{servers} active servers · {online} online'), { servers: analytics.servers.length, online: analytics.assigned });
        const serverMarkup = analytics.servers.map(row => {
            const percent = Math.round(row.playing * 100 / row.online);
            return '<button type="button" class="lm-live-server-row" data-live-server="' + esc(row.key) +
                '" aria-pressed="' + (liveFilters.server === row.key) + '"><span class="lm-live-server-label"><strong>' +
                esc(row.id || _lmMonT('site.monitor.unknownServer', 'Unknown server')) + '</strong><small>' + esc(row.region) + ' · ' + esc(liveModeLabel(row.mode)) +
                '</small></span><span class="lm-live-server-count"><strong>' + row.online + '</strong><small>' +
                esc(fmtMon(_lmMonT('site.monitor.serverPlayingIdle', '{playing} playing · {idle} idle'), { playing: row.playing, idle: row.online - row.playing })) + '</small><span class="lm-live-meter" aria-hidden="true"><i style="width:' +
                percent + '%"></i></span></span></button>';
        }).join('');
        worldMapMarkup(required('lm-live-server-list'), serverMarkup || '<p class="lm-live-empty">' + esc(_lmMonT('site.monitor.noActiveServers', 'No active servers.')) + '</p>');
    }
    function clearLiveFilters(): void {
        Object.assign(liveFilters, { search: '', region: '', mode: '', country: '', activity: '', server: '' });
        for (const id of ['lm-live-search', 'lm-live-region', 'lm-live-mode', 'lm-live-country', 'lm-live-activity'])
            liveFilterControl(id).value = '';
        currentPage = 0;
    }
    function closeLiveServers(restoreFocus = true): void {
        liveServerOpen = false;
        required('lm-live-servers').hidden = true;
        required('lm-live-servers-toggle').setAttribute('aria-expanded', 'false');
        required('lm-live-server-list').textContent = '';
        required('lm-live-server-summary').textContent = '';
        if (restoreFocus)
            required('lm-live-servers-toggle').focus();
    }
    function resetLiveDashboard(): void {
        clearLiveFilters();
        closeLiveServers(false);
        for (const id of ['lm-live-mode-list', 'lm-live-mode-summary', 'lm-live-results', 'lm-live-server-filter'])
            required(id).textContent = '';
        for (const id of ['lm-live-region', 'lm-live-mode', 'lm-live-country'])
            liveFilterControl(id).innerHTML = '<option value="">' + esc(_lmMonT('site.monitor.all', 'All')) + '</option>';
    }
    function bindLiveDashboard(): void {
        const search = liveFilterControl('lm-live-search');
        search.addEventListener('input', () => {
            if (!monitorKey())
                return;
            liveFilters.search = search.value;
            currentPage = 0;
            updateUI();
        });
        for (const [id, key] of [['lm-live-region', 'region'], ['lm-live-mode', 'mode'], ['lm-live-country', 'country'], ['lm-live-activity', 'activity']] as const) {
            const control = liveFilterControl(id);
            control.addEventListener('change', () => {
                if (!monitorKey())
                    return;
                liveFilters[key] = control.value;
                currentPage = 0;
                updateUI();
            });
        }
        required('lm-live-reset').addEventListener('click', () => {
            if (!monitorKey())
                return;
            clearLiveFilters();
            updateUI();
        });
        required('lm-live-servers-toggle').addEventListener('click', () => {
            if (!monitorKey())
                return;
            if (liveServerOpen) {
                closeLiveServers();
                return;
            }
            liveServerOpen = true;
            required('lm-live-servers').hidden = false;
            required('lm-live-servers-toggle').setAttribute('aria-expanded', 'true');
            updateUI();
        });
        required('lm-live-servers-close').addEventListener('click', () => closeLiveServers());
        required('lm-live-server-list').addEventListener('click', event => {
            const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-live-server]') : null;
            const server = button?.dataset['liveServer'];
            if (!monitorKey() || !server || !players.some(row => row.server === server))
                return;
            liveFilters.server = liveFilters.server === server ? '' : server;
            currentPage = 0;
            updateUI();
        });
        required('lm-live-mode-list').addEventListener('click', event => {
            const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-live-mode]') : null;
            const mode = button?.dataset['liveMode'];
            if (!monitorKey() || !mode)
                return;
            liveFilters.mode = liveFilters.mode === mode ? '' : mode;
            currentPage = 0;
            updateUI();
        });
    }

    // Match the game skin resolver and retain playing media across stats refreshes.
    function isVideoSkin(url: string): boolean {
        return /\.(mp4|webm|ogv)(?:[?#]|$)/i.test(url);
    }
    function renderSkinThumb(url: string, nick: string): string {
        if (!url) {
            return '<span class="skin-none">—</span>';
        }
        const attrs = ' data-skin-url="' + esc(url) + '" data-skin-nick="' + esc(nick) + '"';
        if (isVideoSkin(url)) {
            return '<video class="skin-thumb" muted loop playsinline preload="none"' + attrs + '></video>';
        }
        return '<img class="skin-thumb" src="' + esc(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.removeAttribute(\'src\');this.classList.add(\'skin-failed\')"' + attrs + '>';
    }
    function playSkinVideo(video: HTMLVideoElement): void {
        if (!video.isConnected || !isLiveEligible() || video.error || !video.paused) {
            return;
        }
        const url = video.dataset['skinUrl'];
        if (!url) {
            return;
        }
        video.muted = true;
        if (!video.getAttribute('src')) {
            if (video.classList.contains('skin-thumb')) {
                video.onerror = () => { video.classList.add('skin-failed'); };
            }
            video.src = url;
        }
        void video.play().catch(() => {});
    }
    function watchSkinVideos(root: ParentNode): void {
        for (const video of Array.from(root.querySelectorAll<HTMLVideoElement>('video.skin-thumb'))) {
            if (typeof IntersectionObserver === 'undefined') {
                playSkinVideo(video);
                continue;
            }
            if (!skinThumbObserver) {
                skinThumbObserver = new IntersectionObserver((entries, observer) => {
                    if (observer !== skinThumbObserver || !isLiveEligible()) {
                        return;
                    }
                    for (const entry of entries) {
                        if (entry.target instanceof HTMLVideoElement && entry.target.isConnected) {
                            if (entry.isIntersecting) {
                                playSkinVideo(entry.target);
                            }
                            else {
                                entry.target.pause();
                            }
                        }
                    }
                });
            }
            skinThumbObserver.observe(video);
        }
    }
    function pauseSkinVideos(root: ParentNode): void {
        for (const video of Array.from(root.querySelectorAll<HTMLVideoElement>('video.skin-thumb, video.skin-preview'))) {
            video.pause();
        }
    }
    function releaseSkinVideos(root: ParentNode): void {
        for (const video of Array.from(root.querySelectorAll<HTMLVideoElement>('video.skin-thumb, video.skin-preview'))) {
            skinThumbObserver?.unobserve(video);
            video.onerror = null;
            video.pause();
            video.removeAttribute('src');
            video.load();
        }
    }
    // Parse in an inert template, retaining unchanged image and video elements.
    function syncPlayerRows(tbody: HTMLElement, html: string): void {
        if (lastPlayerRowsMarkup === html) {
            return;
        }
        // A failed reconciliation must not leave the previous markup marked as current.
        lastPlayerRowsMarkup = null;
        const template = document.createElement('template');
        template.innerHTML = '<table><tbody>' + html + '</tbody></table>';
        // Legacy DOM implementations may not expose template contents.
        if (!template.content) {
            releaseSkinVideos(tbody);
            tbody.innerHTML = html;
            watchSkinVideos(tbody);
            lastPlayerRowsMarkup = html;
            return;
        }
        const nextBody = template.content.querySelector('tbody');
        if (!nextBody) {
            return;
        }
        const nextRows = Array.from(nextBody.children);
        for (let index = 0; index < nextRows.length; index++) {
            const nextRow = nextRows[index];
            const currentRow = tbody.children.item(index);
            if (!currentRow) {
                tbody.appendChild(nextRow);
                watchSkinVideos(nextRow);
                continue;
            }
            if (currentRow.children.length !== nextRow.children.length) {
                releaseSkinVideos(currentRow);
                currentRow.replaceWith(nextRow);
                watchSkinVideos(nextRow);
                continue;
            }
            const nextCells = Array.from(nextRow.children);
            for (let col = 0; col < nextCells.length; col++) {
                const currentCell = currentRow.children[col];
                const nextCell = nextCells[col];
                const oldMedia = currentCell.querySelector<HTMLElement>('img.skin-thumb, video.skin-thumb');
                const newMedia = nextCell.querySelector<HTMLElement>('img.skin-thumb, video.skin-thumb');
                if (oldMedia && newMedia && oldMedia.tagName === newMedia.tagName && oldMedia.dataset['skinUrl'] === newMedia.dataset['skinUrl']) {
                    oldMedia.dataset['skinNick'] = newMedia.dataset['skinNick'] || '';
                    continue;
                }
                if (currentCell.outerHTML !== nextCell.outerHTML) {
                    releaseSkinVideos(currentCell);
                    currentCell.replaceWith(nextCell);
                    watchSkinVideos(nextCell);
                }
            }
        }
        while (tbody.children.length > nextRows.length) {
            const last = tbody.lastElementChild;
            if (!last) {
                break;
            }
            releaseSkinVideos(last);
            last.remove();
        }
        lastPlayerRowsMarkup = html;
    }

// --- Render ---
function updateUI() {
    const { enriched, analytics } = getLiveSnapshot();
    const sorted = sortLiveRows(filterLiveRows(enriched, liveFilters), sortCol, sortState.sortAsc === true);

    const tbody = required('players-body');
    if (sorted.length === 0) {
        lastPlayerRowsMarkup = null;
        const emptyMarkup = '<tr><td colspan="13" class="no-players">' +
                esc(enriched.length ? _lmMonT('site.monitor.noMatchingPlayers', 'No players match the current filters.') : _lmMonT('site.monitor.noPlayersOnline', 'No players online')) + '</td></tr>';
        if (tbody.innerHTML !== emptyMarkup) {
            releaseSkinVideos(tbody);
            tbody.innerHTML = emptyMarkup;
        }
        renderPagination('pagination', 0, 0, () => {});
    } else {
        const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
        if (currentPage >= totalPages) currentPage = totalPages - 1;
        const start = currentPage * PAGE_SIZE;
        const pageItems = sorted.slice(start, start + PAGE_SIZE);

        syncPlayerRows(tbody, pageItems.map((p, idx) => {
            const globalIdx = start + idx + 1;
            const isPlaying = !!p.isPlaying;
            const hasServer = p.server && p.server.length > 5;

            const cc = ccOf(p.country || p.extra?.ip_info?.country);

            const srv = p._srv;
            const level = parseInt(String(p.agario_level)) || 0;
            const name = p.name || '';
            const uid = p.aid || '';
            const ago = p.updated ? timeAgo(p.updated) : '';
            const flagSpan = cc !== 'un'
                ? `<span class="flag-icon flag-icon-${cc}"></span>`
                : '🌐';

            const skinURL = p.skinURL || p.skin || '';
            const histHref = p.playerId ? 'history.html?player=' + encodeURIComponent(p.playerId) : '';
            const histTitle = _lmMonT('site.monitor.viewHistory', 'View player history');
            const nickHtml = `<span class="nick ${isPlaying ? 'playing' : 'idle'}">${esc(p.nickname || '—')}</span>`;
            const nickCell = histHref ? `<a class="lm-player-link" href="${esc(histHref)}" title="${esc(histTitle)}">${nickHtml}</a>` : nickHtml;
            const uidSpan = uid ? `<span style="font-size:11px; font-family:monospace; color:#636e72; max-width:120px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:inline-block; vertical-align:middle;" title="${esc(uid)}">${esc(uid)}</span>` : '';
            const uidCell = uidSpan && histHref ? `<a class="lm-player-link" href="${esc(histHref)}" title="${esc(uid + ' — ' + histTitle)}">${uidSpan}</a>` : uidSpan;
            const buildText = [p.game_build, p.loader_version].filter(Boolean).join(' / ');
            const buildTitle = [p.game_build ? 'Game ' + p.game_build : '', p.loader_version ? 'Loader ' + p.loader_version : ''].filter(Boolean).join(' · ');

            const modeColors: Record<string,string> = { ffa: '#00b894', 'teams': '#0984e3', 'experimental': '#6c5ce7', 'party': '#e17055', 'battleroyale': '#d63031' };
            const modeColor = Object.prototype.hasOwnProperty.call(modeColors, srv.mode) ? modeColors[srv.mode] : '#636e72';

            return `<tr>
                <td style="color:#b2bec3;font-size:11px">${globalIdx}</td>
                <td><span class="status-dot ${isPlaying ? 'playing' : 'idle'}"></span>${nickCell}${renderFeatureBadges(p.features)}</td>
                <td>${renderSkinThumb(skinURL, p.nickname || '')}</td>
                <td>${lmMonTagCell(p)}</td>
                <td class="name-text">${esc(name)}</td>
                <td>${uidCell}</td>
                <td>${hasServer ? '<a href="https://agar.io/?sip=' + encodeURI(p.server) + '" target="_blank" style="font-size:11px; color:#0984e3; background:#f0f4ff; padding:2px 6px; border-radius:3px; text-decoration:none; font-family:monospace;" title="Click to join server" rel="noopener">' + esc(srv.id) + '</a>' : '<span style="color:#dfe6e9">—</span>'}</td>
                <td class="server-text">${hasServer ? esc(srv.region) : ''}</td>
                <td>${hasServer ? '<span style="display:inline-block; background:' + modeColor + '15; color:' + modeColor + '; font-weight:600; padding:2px 8px; border-radius:4px; font-size:11px;">' + esc(srv.mode.toUpperCase()) + '</span>' : ''}</td>
                <td>${level > 0 ? '<span class="level-badge">⭐ ' + level + '</span>' : ''}</td>
                <td><button type="button" class="country-cell flag-btn" data-ip="${esc(p.ip || '')}" data-pid="${esc(p.playerId || '')}" data-uid="${esc(p.agario_uid || '')}" data-aid="${esc(p.aid || '')}" data-build="${esc(p.game_build || '')}" data-loader="${esc(p.loader_version || '')}" data-cc="${cc}" data-hidden="${p.hidecountry ? '1' : ''}" title="${esc(_lmMonT('site.monitor.ipPop.show', 'Show IP and connection details'))}">${flagSpan} <span class="country-code">${cc !== 'un' ? cc : ''}</span></button></td>
                <td>${buildText ? '<span class="lm-mon-build" title="' + esc(buildTitle) + '">' + esc(buildText) + '</span>' : '<span style="color:#dfe6e9">—</span>'}</td>
                <td class="time-ago">${ago}</td>
            </tr>`;
        }).join(''));

        renderPagination('pagination', sorted.length, currentPage, page => {
            currentPage = page;
            updateUI();
        });
    }

    required('online-count').textContent = String(enriched.length);
    required('server-count').textContent = String(analytics.servers.length);
    required('country-count').textContent = String(analytics.countries.length);
    renderLiveDashboard(enriched, sorted.length, analytics);
}

/* The clan tag column. Current clients send the tag itself (tagPlain) and its hash (tag:
 * "h:" + FNV-1a 32); a client without the plain tag (an older Legend Mod / Legend Express
 * build still in a browser cache) sends only the hash. Players with the same clan tag have
 * the same hash, so the plain tag is learned from every row that sent both and kept in this
 * browser (lmMonTagHashes) for later visits; a hash nobody sent with its tag stays shown as
 * the hash, marked. */
const LM_MON_TAG_KEY = 'lmMonTagHashes';
let _lmMonTags: Record<string,string> = (function () {
    const result: Record<string,string> = Object.create(null);
    try {
        const parsed = record(JSON.parse(localStorage.getItem(LM_MON_TAG_KEY)||'{}') as unknown);
        if (parsed) for (const [key,value] of Object.entries(parsed)) {
            if (/^h:[0-9a-f]{8}$/.test(key) && typeof value === 'string') result[key]=value;
        }
    } catch (_) {}
    return result;
})();
function lmMonLearnTags(rows: readonly LiveRow[]): void {
    let changed = false;
    (rows || []).forEach(function (p) {
        if (p && p.tagPlain && /^h:[0-9a-f]{8}$/.test(p.tag || '') && _lmMonTags[p.tag] !== p.tagPlain) { _lmMonTags[p.tag] = p.tagPlain; changed = true; }
    });
    if (changed) { try { localStorage.setItem(LM_MON_TAG_KEY, JSON.stringify(_lmMonTags)); } catch (e) { } }
}
function lmMonTagCell(p: LiveRow): string {
    const learned = !p.tagPlain && p.tag && Object.prototype.hasOwnProperty.call(_lmMonTags, p.tag) ? _lmMonTags[p.tag] : '';
    const text = p.tagPlain || learned || p.tag || '';
    if (!text) return '';
    const title = p.tagPlain ? '' : learned ? ' title="This player\'s Legend Mod version sends only the hashed tag; the tag is known from another player with the same tag"' : ' title="Hashed tag: this player\'s Legend Mod version sends no plain tag, and no other player with this tag has been seen"';
    return '<span class="tag-badge"' + title + '>' + esc(text) + '</span>';
}
/* country code goes into a class name and the page: only two letters */


// --- Flag popover: the player's IP and connection facts (monitor key only) ---
const IP_INFO_URL = API_URL.replace(/\/stats$/, '') + '/history/ip-info';
let ipPop: HTMLDivElement | null = null;
let ipPopKey = '', ipPopToken = 0;
let ipPopController: AbortController | null = null;
function ipPopTime(ts?: number): string { return ts ? new Date(ts * 1000).toLocaleString() : '—'; }
function ipPopDur(secs?: number): string { secs = secs || 0; const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60); return h > 0 ? h + 'h ' + m + 'm' : m + 'm'; }
function ipPopCountry(cc: string): string {
    if (cc === 'un') return _lmMonT('site.monitor.ipPop.unknownCountry', 'Unknown country');
    try { return new Intl.DisplayNames([document.documentElement.lang || 'en', 'en'], { type: 'region' }).of(cc.toUpperCase()) || cc.toUpperCase(); }
    catch (e) { return cc.toUpperCase(); }
}
function ipPopRow(k: string, v: string): string { return '<div class="ip-pop-row"><span class="k">' + esc(k) + '</span><span class="v">' + v + '</span></div>'; }
function ipPopFlag(cc: string): string { return cc !== 'un' ? '<span class="flag-icon flag-icon-' + cc + '"></span>' : '🌐'; }
/* d: what the row knows; info: the /history/ip-info answer (null while loading or on an older server) */
function renderIpPop(d: PopupContext, info: PopupInfo | null, state: 'loading'|'done'): string {
    const geo = info && info.geo;
    const cc = ccOf(geo && geo.country ? geo.country : d.cc);
    const ip = (info && info.ip) || d.ip;
    const na = '<span class="na">' + esc(_lmMonT('site.monitor.ipPop.notAvailable', 'not available')) + '</span>';
    let h = '<div class="ip-pop-head">' + ipPopFlag(cc) + ' <strong>' + esc(ipPopCountry(cc)) + '</strong>'
        + (cc !== 'un' ? ' <span class="country-code">' + cc + '</span>' : '')
        + '<button type="button" class="ip-pop-x" aria-label="' + esc(_lmMonT('site.monitor.ipPop.close', 'Close')) + '">×</button></div>';
    h += ipPopRow(_lmMonT('site.monitor.ipPop.ip', 'IP'), ip ? '<span class="mono">' + esc(ip) + '</span>' : na);
    if (d.hidden) h += '<div class="ip-pop-note">' + esc(_lmMonT('site.monitor.ipPop.hidden', 'Country hidden from other players (player setting)')) + '</div>';
    if (geo) {
        const loc = [geo.city, geo.region].filter(Boolean).join(', ');
        if (loc) h += ipPopRow(_lmMonT('site.monitor.ipPop.location', 'Location'), esc(loc));
        if (geo.timezone) h += ipPopRow(_lmMonT('site.monitor.ipPop.timezone', 'Time zone'), esc(geo.timezone));
    }
    const s = info && info.ip_summary;
    if (s && s.sessions) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.ipPop.thisIp', 'This IP')) + '</div>';
        h += ipPopRow(_lmMonT('site.monitor.ipPop.sessions', 'Sessions'), esc(s.sessions));
        h += ipPopRow(_lmMonT('site.monitor.ipPop.players', 'Players'), esc(s.players));
        h += ipPopRow(_lmMonT('site.monitor.ipPop.firstSeen', 'First seen'), esc(ipPopTime(s.first_seen)));
        h += ipPopRow(_lmMonT('site.monitor.ipPop.lastSeen', 'Last seen'), esc(ipPopTime(s.last_seen)));
    }
    const p = info && info.player;
    const pidVal = (p && p.player_id) || d.pid;
    const uidVal = (p && p.agario_uid) || d.uid;
    const aidVal = (p && p.aid) || d.aid;
    const buildVal = [d.build, d.loader].filter(Boolean).join(' / ');
    if (p || pidVal || uidVal || aidVal || buildVal) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.ipPop.thisPlayer', 'This player')) + '</div>';
        if (pidVal) h += ipPopRow(_lmMonT('site.monitor.ipPop.playerId', 'Player ID'), '<span class="mono">' + esc(pidVal) + '</span>');
        if (aidVal) h += ipPopRow(_lmMonT('site.monitor.ipPop.realmId', 'Agar ID'), '<span class="mono">' + esc(aidVal) + '</span>');
        if (uidVal && uidVal !== aidVal) h += ipPopRow(_lmMonT('site.monitor.ipPop.agarUid', 'UID'), '<span class="mono">' + esc(uidVal) + '</span>');
        if (buildVal) h += ipPopRow(_lmMonT('site.monitor.ipPop.build', 'Build'), '<span class="mono">' + esc(buildVal) + '</span>');
        if (p) {
            h += ipPopRow(_lmMonT('site.monitor.ipPop.firstSeen', 'First seen'), esc(ipPopTime(p.first_seen)));
            h += ipPopRow(_lmMonT('site.monitor.ipPop.lastSeen', 'Last seen'), esc(ipPopTime(p.last_seen)));
            h += ipPopRow(_lmMonT('site.monitor.ipPop.sessions', 'Sessions'), esc(p.total_sessions || 0));
            h += ipPopRow(_lmMonT('site.monitor.ipPop.playTime', 'Play time'), esc(ipPopDur(p.total_play_secs)));
        }
        if (pidVal) h += '<a class="ip-pop-link" href="history.html?player=' + encodeURIComponent(pidVal) + '">' + esc(_lmMonT('site.monitor.viewHistory', 'View player history')) + ' →</a>';
    }
    const otherIps = Array.isArray(info?.player_ips) ? info.player_ips.filter(r => r && typeof r.ip === 'string' && r.ip !== ip) : [];
    if (otherIps.length) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.ipPop.otherIps', 'Other IPs of this player')) + '</div><ul class="ip-pop-list">'
            + otherIps.map(r => '<li><span>' + ipPopFlag(ccOf(r.country)) + ' <span class="mono">' + esc(r.ip) + '</span></span><span>' + esc(r.sessions) + ' × · ' + esc(ipPopTime(r.last_seen)) + '</span></li>').join('') + '</ul>';
    }
    const others = Array.isArray(info?.ip_players) ? info.ip_players.filter(r => r && typeof r.player_id === 'string' && r.player_id !== d.pid) : [];
    if (others.length) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.ipPop.otherPlayers', 'Other players on this IP')) + '</div><ul class="ip-pop-list">'
            + others.map(r => '<li><span>' + esc(r.nickname || r.player_id) + '</span><span>' + esc(r.sessions) + ' ×</span></li>').join('') + '</ul>';
    }
    if (state === 'loading') h += '<div class="ip-pop-foot">' + esc(_lmMonT('site.monitor.ipPop.loading', 'Loading...')) + '</div>';
    else if (!info) h += '<div class="ip-pop-foot">' + esc(_lmMonT('site.monitor.ipPop.noDetails', 'No more details from the server.')) + '</div>';
    else if (geo) h += '<div class="ip-pop-foot">' + esc(_lmMonT('site.monitor.ipPop.geoNote', 'Location from the server\'s own GeoIP data, approximate.')) + '</div>';
    return h;
}
function placeIpPop(a: PopupAnchor): void {
    if (!ipPop) return;
    const w = ipPop.offsetWidth, ht = ipPop.offsetHeight, vw = document.documentElement.clientWidth;
    const left = Math.max(window.scrollX + 8, Math.min(a.left, window.scrollX + vw - w - 8));
    const below = a.bottom + 6, above = a.top - ht - 6;
    ipPop.style.left = left + 'px';
    const top = below + ht <= window.scrollY + window.innerHeight - 8 ? below : above;
    ipPop.style.top = Math.max(window.scrollY + 8, Math.min(top, window.scrollY + window.innerHeight - ht - 8)) + 'px';
}
function closeIpPop() {
    ++ipPopToken;
    ipPopController?.abort();
    ipPopController = null;
    if (ipPop) {
        ipPop.remove();
        ipPop = null;
    }
    ipPopKey = '';
}
function openIpPop(btn: HTMLElement): void {
    const d: PopupContext = {
        ip: btn.dataset['ip'] || '', pid: btn.dataset['pid'] || '', sid: btn.dataset['sid'] || '', cc: ccOf(btn.dataset['cc']), hidden: btn.dataset['hidden'] === '1',
        uid: btn.dataset['uid'] || '', aid: btn.dataset['aid'] || '', build: btn.dataset['build'] || '', loader: btn.dataset['loader'] || ''
    };
    const key = [d.ip, d.pid, d.sid, d.cc, d.uid, d.aid].join('|');
    if (ipPop && ipPopKey === key) { closeIpPop(); return; }
    closeIpPop();
    const r = btn.getBoundingClientRect();
    const anchor = { left: r.left + window.scrollX, top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
    ipPop = document.createElement('div');
    ipPop.className = 'ip-pop';
    ipPop.setAttribute('role', 'dialog');
    document.body.appendChild(ipPop);
    ipPopKey = key;
    const token = ++ipPopToken;
    const show = (info: PopupInfo | null, state: 'loading'|'done'): void => { if (token !== ipPopToken || !ipPop) return; ipPop.innerHTML = renderIpPop(d, info, state); placeIpPop(anchor); };
    if (!d.ip && !d.pid && !d.sid) { show(null, 'done'); return; }
    show(null, 'loading');
    const q = new URLSearchParams();
    if (d.ip) q.set('ip', d.ip);
    if (d.pid) q.set('player', d.pid);
    if (d.sid) q.set('session', d.sid);
    /* an older server answers this path with its endpoint list: then only the row's data is shown */
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    ipPopController = controller;
    const options = controller ? { signal: controller.signal } : undefined;
    apiFetch(IP_INFO_URL + '?' + q, options).then(res => res.ok ? monitorGate.readJson(res, options) : null)
        .then((j: unknown) => {
            // Preserve the existing authorized endpoint response contract.
            // This narrow assertion is NOT a complete server schema validation.
            const data = record(j);
            show(data && 'geo' in data ? data as PopupInfo : null, 'done');
        })
        .catch(() => show(null, 'done')).finally(() => {
        if (ipPopController === controller) {
            ipPopController = null;
        }
    });
}
// --- Skin lightbox: click a skin thumbnail to enlarge ---
    function openSkinLightbox(img: HTMLElement): void {
        const url = img.dataset['skinUrl'];
        if (!url) {
            return;
        }
        closeSkinLightbox();
        const overlay = document.createElement('div');
        overlay.className = 'skin-lightbox';
        overlay.setAttribute('role', 'dialog');
        const media = isVideoSkin(url) ? document.createElement('video') : document.createElement('img');
        const description = img.dataset['skinNick'] || _lmMonT('site.monitor.skin', 'Skin');
        media.onerror = () => {
            if (overlay.isConnected) {
                closeSkinLightbox();
            }
        };
        if (typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement) {
            media.className = 'skin-preview';
            media.dataset['skinUrl'] = url;
            media.muted = true;
            media.loop = true;
            media.playsInline = true;
            media.preload = 'metadata';
            media.setAttribute('aria-label', description);
        }
        else if (media instanceof HTMLImageElement) {
            media.alt = description;
            media.referrerPolicy = 'no-referrer';
            media.src = url;
        }
        overlay.appendChild(media);
        const nick = img.dataset['skinNick'];
        if (nick) {
            const label = document.createElement('div');
            label.className = 'skin-lb-nick';
            label.textContent = nick;
            overlay.appendChild(label);
        }
        const closeBtn = document.createElement('button');
        closeBtn.className = 'skin-lb-close';
        closeBtn.type = 'button';
        closeBtn.innerHTML = '×';
        closeBtn.setAttribute('aria-label', _lmMonT('site.close', 'Close'));
        overlay.appendChild(closeBtn);
        document.body.appendChild(overlay);
        closeBtn.focus();
        if (typeof HTMLVideoElement !== 'undefined' && media instanceof HTMLVideoElement) {
            playSkinVideo(media);
        }
        overlay.addEventListener('click', function (ev) {
            if (ev.target === overlay || ev.target === media || ev.target === closeBtn || (ev.target instanceof Node && closeBtn.contains(ev.target))) {
                closeSkinLightbox();
            }
        });
    }
    function closeSkinLightbox() {
        const lb = document.querySelector('.skin-lightbox');
        if (lb) {
            releaseSkinVideos(lb);
            lb.remove();
        }
    }

document.addEventListener('click', function (e) {
    const target = e.target instanceof Element ? e.target : null;
    const skinImg = target?.closest<HTMLElement>('.skin-thumb');
    if (skinImg) { e.preventDefault(); e.stopPropagation(); openSkinLightbox(skinImg); return; }
    const btn = target?.closest<HTMLElement>('.flag-btn');
    if (btn) { e.preventDefault(); e.stopPropagation(); openIpPop(btn); return; }
    if (ipPop && (!target || !ipPop.contains(target) || target.closest('.ip-pop-x'))) closeIpPop();
}, true);
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeSkinLightbox(); closeIpPop(); } });

// --- Init & Lifecycle ---
let lifecycleBound = false;
function bindLiveLifecycle(): void {
    if (lifecycleBound) return;
    lifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
        if (!isLiveEligible()) {
            stopLiveSession(false);
        } else {
            startApp();
        }
    });
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('pagehide', () => {
            pageSuspended = true;
            stopLiveSession(false);
        });
        window.addEventListener('pageshow', () => {
            pageSuspended = false;
            if (monitorGate.isAuthorized()) startApp();
        });
    }
}

function startApp() {
    bindLiveLifecycle();
    if (!isLiveEligible() || pollTimer !== null) return;
    watchSkinVideos(document);
    const preview = document.querySelector<HTMLVideoElement>('video.skin-preview');
    if (preview) {
        playSkinVideo(preview);
    }
    requestStatsRefresh();
    connectWS();
    if (pollTimer === null) {
        pollTimer = setInterval(requestStatsRefresh, 5000);
    }
}

bindWorldMap();
bindLiveDashboard();
if (checkAuth()) startApp();
})();
