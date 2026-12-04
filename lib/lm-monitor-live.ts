/* Native live Monitor controller. Same existing authorized API and page scope.
 * Login and formatting: lib/lm-monitor-common.ts (LMMonitorCommon); no new data or network endpoints.
 * Do not change server authorization or enable access to hidden data. */
(function (): void {
    'use strict';
    type JsonRecord = Record<string, unknown>;
    type Numeric = number | string;
    type SortColumn = 'nickname'|'skin'|'tag'|'name'|'aid'|'server_id'|
        'region'|'mode'|'agario_level'|'country'|'updated';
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
        server: string;
        agario_level: Numeric;
        country: string;
        updated: number;
        isPlaying: boolean;
        hidecountry: boolean;
        extra?: {ip_info?: {country: string}};
        ip: string;
        playerId: string;
    }
    interface PopupContext {
        ip: string; pid: string; sid: string; cc: string; hidden: boolean;
    }
    interface PopupAnchor {left: number; top: number; bottom: number;}
    // Existing server-authorized popup response only. No added fields,
    // identifiers, requests, persistence or inference.
    interface PopupInfo {
        ip?: string;
        geo?: {country?: string;city?: string;region?: string;timezone?: string};
        ip_summary?: {sessions?: Numeric;players?: Numeric;first_seen?: number;last_seen?: number};
        player?: {first_seen?: number;last_seen?: number;total_sessions?: Numeric;total_play_secs?: number};
        player_ips?: ReadonlyArray<{ip: string;country?: string;sessions?: Numeric;last_seen?: number}>;
        ip_players?: ReadonlyArray<{player_id: string;nickname?: string;sessions?: Numeric}>;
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
    function decodeLiveRows(value: unknown): LiveRow[] {
        const data = record(value);
        if (!data || !Array.isArray(data.players))
            throw Error('Invalid stats response');
        return data.players.map((raw: unknown): LiveRow => {
            const p = record(raw);
            if (!p) throw Error('Invalid stats row');
            const extra = record(p.extra);
            const ipInfo = extra && record(extra.ip_info);
            // Reject non-string server addresses rather than passing them to
            // URL parsing. Existing valid fields and truthiness are preserved.
            return {
                nickname:stringValue(p.nickname), skin:stringValue(p.skin),
                skinURL:stringValue(p.skinURL), tag:stringValue(p.tag),
                tagPlain:stringValue(p.tagPlain), name:stringValue(p.name),
                aid:stringValue(p.aid), server:stringValue(p.server),
                agario_level:numeric(p.agario_level), country:stringValue(p.country),
                updated:timestamp(p.updated), isPlaying:!!p.isPlaying,
                hidecountry:!!p.hidecountry, ip:stringValue(p.ip),
                playerId:stringValue(p.playerId),
                ...(ipInfo ? {extra:{ip_info:{country:stringValue(ipInfo.country)}}} : {})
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
        'agario_level','country','updated'
    ]);
    function isSortColumn(value: unknown): value is SortColumn {
        return typeof value === 'string' && SORT_COLUMNS.has(value);
    }
    let ws: WebSocket | null = null;
    const PAGE_SIZE = 50;
    let currentPage = 0;
    const monitorGate = LMMonitorCommon.createGate({
        kind:'live', validationUrl:API_URL, expectedUsername:'Jan',
        onAuthorized:startApp,
        onUnauthorized: () => {
            ++worldMapSession;
            worldMapReady = false;
            worldMapCities = null;
            worldMapResetNames();
            worldMapCityKey = '';
            worldMapCountryKey = '';
            closeWorldMap(false);
            resetLiveDashboard();
        }
    });
    const monitorKey = monitorGate.monitorKey;
    const apiFetch = monitorGate.apiFetch;
    const checkAuth = monitorGate.checkAuth;
    monitorGate.bind();
    function _lmMonT(k: string,en: string): string {return LMMonitorCommon.translate(k,en);}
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
    let worldMapPlacesLoading: Promise<WorldMapPlaceIndex> | null = null;
    const worldMapNameCache = new Map<string, WorldMapNameCacheEntry>();
    let worldMapNameEpoch = 0;
    let worldMapNameBusy = false;
    let worldMapNameNext = 0;
    let worldMapNameIssue = '';
    function worldMapNormalizeName(value: string): string {
        return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    }
    function worldMapPlaceIndex(value: unknown): WorldMapPlaceIndex {
        const payload = record(value);
        if (!payload || !Array.isArray(payload.rows))
            throw Error('Invalid public city reference data');
        const index: WorldMapPlaceIndex = new Map();
        for (const raw of payload.rows) {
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
        if (!worldMapPlacesLoading) {
            worldMapPlacesLoading = fetch('/monitor/geo-cities.json?v=1', { credentials: 'same-origin', cache: 'force-cache' })
                .then(response => {
                    if (!response.ok)
                        throw Error('Public city reference data unavailable');
                    return response.json();
                })
                .then((value: unknown) => {
                    worldMapPlaces = worldMapPlaceIndex(value);
                    return worldMapPlaces;
                })
                .finally(() => { worldMapPlacesLoading = null; });
        }
        return worldMapPlacesLoading;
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
        const geo = record(record(value)?.geo);
        if (!geo)
            return null;
        const country = ccOf(geo.country);
        const city = stringValue(geo.city).trim().slice(0, 100);
        const region = stringValue(geo.region).trim().slice(0, 40);
        return country !== 'un' && country === expectedCountry && city ? { country, city, region } : null;
    }
    function worldMapResetNames(): void {
        ++worldMapNameEpoch;
        worldMapNameBusy = false;
        worldMapNameNext = 0;
        worldMapNameIssue = '';
        worldMapNameCache.clear();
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
                            worldMapNameIssue = 'GeoIP lookup temporarily rate-limited';
                        }
                        ttl = 60000;
                    }
                    else if (!response.ok) {
                        if (valid())
                            worldMapNameIssue = 'Some GeoIP lookups failed';
                        ttl = 60000;
                    }
                    else {
                        geo = worldMapDecodeName(await response.json(), ccOf(row.country || row.extra?.ip_info?.country));
                    }
                }
                catch (_) {
                    if (valid())
                        worldMapNameIssue = 'Some GeoIP lookups failed';
                    ttl = 60000;
                }
                if (valid() && worldMapVisibleRows().some(current => worldMapNameKey(current) === key))
                    worldMapNameCache.set(key, { geo, expires: Date.now() + ttl });
            }));
        }
        catch (_) {
            if (valid()) {
                worldMapNameNext = Date.now() + 60000;
                worldMapNameIssue = 'City reference data unavailable; retrying';
            }
        }
        finally {
            if (valid()) {
                worldMapNameBusy = false;
                renderWorldMap();
            }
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
            const country = stringValue(row.country).toLowerCase();
            const city = stringValue(row.city).trim().slice(0, 100);
            const region = stringValue(row.region).trim().slice(0, 40);
            const latitude = row.latitude, longitude = row.longitude, count = row.count;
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
        for (const entry of (markers.dataset.centers || '').split(' ')) {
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
        const statusText = !worldMapReady ? (worldMapStale ? 'Refresh failed' : 'Waiting for live data')
            : (worldMapStale ? 'Refresh failed · ' : '') + visible + '/' + snapshot.length + ' online · ' +
                countries.length + ' countries · ' + cities.length + ' mapped city areas · ' + fallbacks.reduce((sum, row) => sum + row.count, 0) + ' country-only' +
                (cityView.pending ? ' · Resolving ' + cityView.pending + ' locations' : '') +
                (cityView.unmatched.length ? ' · ' + cityView.unmatched.length + ' cities without map reference' : '') +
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
            const label = cluster.rows.length === 1 ? cityName(first) + ': ' + first.count + ' online (' + (first.reference ? 'city reference point' : 'approximate GeoIP area') + ')'
                : cluster.rows.length + ' nearby city areas; zoom in to separate';
            return worldMapMarker(cluster.x, cluster.y, label,
                String(cluster.rows.length === 1 ? first.count : cluster.rows.length) + (cluster.rows.length > 1 ? ' cities' : ''),
                'data-world-city="' + index + '" data-world-cluster="' + cluster.rows.length + '"',
                cluster.rows.some(row => cityKey(row) === worldMapCityKey), true);
        }).join('');
        const centers = worldMapCountryCenters(markers);
        const fallbackMarkers = fallbacks.map(row => {
            const center = centers.get(row.code);
            if (!center)
                return '';
            const [x, y] = center;
            return worldMapMarker(x / 720, y / 290, row.name + ': ' + row.count + ' online (country only; generic reference point)',
                String(row.count), 'data-world-country="' + row.code + '"', row.code === worldMapCountryKey, false);
        }).join('');
        worldMapMarkup(markers, fallbackMarkers + cityMarkers);
        required('lm-world-map-detail').textContent = selectedCity
            ? cityName(selectedCity) + ' · ' + selectedCity.count + ' online · ' + (selectedCity.reference ? 'Public city reference point' : 'Approximate GeoIP area')
            : selectedCountry ? selectedCountry.name + ' · ' + selectedCountry.count + ' online · Country only (generic reference point)'
                : !worldMapReady ? 'Waiting for live data'
                : cities.length || fallbacks.length ? 'Select a city or country-only marker.'
                    : cityView.pending ? 'Resolving city names from the existing authenticated GeoIP service.'
                        : 'No matching city references available; shading indicates country presence.';
        const cityList = cities.map((row, i) => '<li><button type="button" class="lm-world-location-row" data-world-city="' + i +
            '" aria-pressed="' + (cityKey(row) === worldMapCityKey) + '"><span>' + esc(cityName(row)) +
            '</span><strong>' + row.count + '</strong></button></li>').join('');
        const unmatchedList = cityView.unmatched.map(row => '<li class="lm-world-location-row"><span>' +
            esc([row.city, row.region, ipPopCountry(row.country)].filter(Boolean).join(', ')) +
            ' (no map reference)</span><strong>' + row.count + '</strong></li>').join('');
        const countryList = fallbacks.map(row => '<li><button type="button" class="lm-world-location-row" data-world-country="' +
            row.code + '" aria-pressed="' + (row.code === worldMapCountryKey) + '"><span>' + esc(row.name) +
            ' (country only)</span><strong>' + row.count + '</strong></button></li>').join('');
        worldMapMarkup(required('lm-world-map-players'),
            (cityList ? '<li class="lm-world-list-heading">Approximate city areas</li>' + cityList : '') +
            unmatchedList + (countryList ? '<li class="lm-world-list-heading">Country-only locations</li>' + countryList : ''));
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
        const viewport = required('lm-world-map-scroll');
        const canvas = required('lm-world-map-canvas');
        const width = canvas.clientWidth || 1, height = canvas.clientHeight || 1;
        const x = anchorX ?? viewport.clientWidth / 2, y = anchorY ?? viewport.clientHeight / 2;
        const u = (viewport.scrollLeft + x) / width, v = (viewport.scrollTop + y) / height;
        worldMapZoom = Math.max(1, Math.min(8, next));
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
            if (target?.dataset.worldCountry)
                selectWorldMapLocation('country:' + target.dataset.worldCountry);
            else if (target?.dataset.worldCity !== undefined)
                selectWorldMapLocation('city:' + target.dataset.worldCity);
        });
        required('lm-world-map-markers').addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-world-city],[data-world-country]') : null;
            if (target?.dataset.worldCountry) {
                selectWorldMapLocation('country:' + target.dataset.worldCountry);
                return;
            }
            if (target?.dataset.worldCity === undefined)
                return;
            const rect = viewport.getBoundingClientRect();
            const at = target.getBoundingClientRect();
            const zoomCluster = Number(target.dataset.worldCluster) > 1 && worldMapZoom < 8;
            selectWorldMapLocation('city:' + target.dataset.worldCity);
            if (zoomCluster)
                setWorldMapZoom(worldMapZoom * 1.8, at.left + at.width / 2 - rect.left, at.top + at.height / 2 - rect.top);
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && worldMapOpen && !document.querySelector('.skin-lightbox') && !document.querySelector('.ip-pop'))
                closeWorldMap();
        }, true);
    }

// --- Auto-refresh via HTTP ---
    interface HealthPressure {budgetRejected:number;globalSearchRejected:number;queueRejected:number;sendErrors:number;socketErrors:number;capacity:number|null;}
    interface HealthStorage {sampledAt:number;databaseBytes:number|null;}
    interface LiveHealth {uptime:number;statsOk:number;statsFailed:number;sockets:number;accepted:number;closed:number;capacityRejected:number;heartbeatTimeouts:number;dbWriteErrors:number;heartbeatAge:number|null;processingMs:number;pressure:HealthPressure|null;storage:HealthStorage|null;}
    let liveHealth: LiveHealth | null = null;
    let healthLastSuccess: number | null = null;
    let healthLatency: number | null = null;
    let healthFailures = 0;
    let healthSuccesses = 0;
    let healthConsecutive = 0;
    let healthSocketState = 'Disconnected / unknown';
    let healthPending = 0;
    let healthFirstAttempt: number | null = null;
    const healthSamples: number[] = [];
    function decodeHealthPressure(value: unknown): HealthPressure | null {
        const r = record(value);
        if (!r)
            return null;
        const whole = (v: unknown): number | null => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
        const budgetRejected = whole(r.budgetRejected), globalSearchRejected = whole(r.globalSearchRejected), queueRejected = whole(r.queueRejected),
            sendErrors = whole(r.sendErrors), socketErrors = whole(r.socketErrors), capacity = whole(r.capacity);
        if (budgetRejected === null || globalSearchRejected === null || queueRejected === null || sendErrors === null || socketErrors === null ||
            (r.capacity !== null && (capacity === null || capacity === 0)))
            return null;
        return {budgetRejected,globalSearchRejected,queueRejected,sendErrors,socketErrors,capacity};
    }
    function decodeHealthStorage(value: unknown): HealthStorage | null {
        const r = record(value);
        if (!r || typeof r.sampledAt !== 'number' || !Number.isSafeInteger(r.sampledAt) || r.sampledAt < 0 ||
            (r.databaseBytes !== null && (typeof r.databaseBytes !== 'number' || !Number.isSafeInteger(r.databaseBytes) || r.databaseBytes < 0)))
            return null;
        return {sampledAt:r.sampledAt,databaseBytes:r.databaseBytes};
    }
    function healthLatencySummary(values: number[]) {
        if (!values.length)
            return null;
        const sorted = [...values].sort((a,b)=>a-b);
        return {median:sorted[Math.ceil(sorted.length*0.5)-1],p95:sorted[Math.ceil(sorted.length*0.95)-1]};
    }
    function healthSample(latency: number): void {
        healthSamples.push(latency);
        if (healthSamples.length > 60)
            healthSamples.shift();
    }
    function decodeHealth(value: unknown): LiveHealth | null {
        const r = record(value);
        if (!r || r.schema !== 1 || r.databaseRead !== 'ok')
            return null;
        const whole = (v: unknown): number | null => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
        const uptime = whole(r.uptime), statsOk = whole(r.statsOk), statsFailed = whole(r.statsFailed), sockets = whole(r.sockets),
            accepted = whole(r.accepted), closed = whole(r.closed), capacityRejected = whole(r.capacityRejected),
            heartbeatTimeouts = whole(r.heartbeatTimeouts), dbWriteErrors = whole(r.dbWriteErrors), heartbeatAge = whole(r.heartbeatAge);
        if (uptime === null || statsOk === null || statsFailed === null || sockets === null || accepted === null || closed === null ||
            capacityRejected === null || heartbeatTimeouts === null || dbWriteErrors === null || (r.heartbeatAge !== null && heartbeatAge === null) ||
            typeof r.processingMs !== 'number' || !Number.isFinite(r.processingMs) || r.processingMs < 0)
            return null;
        return {uptime,statsOk,statsFailed,sockets,accepted,closed,capacityRejected,heartbeatTimeouts,dbWriteErrors,heartbeatAge,processingMs:r.processingMs,pressure:decodeHealthPressure(r.pressure),storage:decodeHealthStorage(r.storage)};
    }
    function healthDuration(seconds: number): string {
        const n = Math.max(0, Math.floor(seconds));
        return Math.floor(n/86400)+'d '+Math.floor(n%86400/3600)+'h '+Math.floor(n%3600/60)+'m '+n%60+'s';
    }
    function clearHealth(): void {
        liveHealth = null;
        healthLastSuccess = null;
        healthLatency = null;
        healthFailures = 0;
        healthSuccesses = 0;
        healthConsecutive = 0;
        healthPending = 0;
        healthFirstAttempt = null;
        healthSamples.length = 0;
        for (const id of ['lm-health-api','lm-health-ws','lm-health-latency','lm-health-refresh','lm-health-uptime','lm-health-process','lm-health-db','lm-health-sockets','lm-health-heartbeat','lm-health-counters','lm-health-status','lm-health-pressure','lm-health-storage','lm-health-latency-window','lm-health-pending'])
            required(id).textContent = '–';
    }
    function renderHealth(): void {
        if (!monitorKey())
            return;
        const data = liveHealth;
        const age = healthLastSuccess === null ? null : Math.max(0,Math.floor((Date.now()-healthLastSuccess)/1000));
        const waiting = healthFirstAttempt !== null && Date.now()-healthFirstAttempt >= 15000;
        const stale = healthConsecutive > 0 || (age !== null && age >= 15);
        const put = (id: string, value: string): void => { required('lm-health-'+id).textContent = value; };
        put('api', healthConsecutive ? 'Refresh failed' : stale ? 'Refresh overdue' : healthLastSuccess === null ? (waiting?'Response overdue':'Awaiting response') : 'Responding');
        put('ws', healthSocketState);
        put('latency', healthLatency === null ? '–' : Math.round(healthLatency)+' ms'+(stale?' (last success)':''));
        put('refresh', healthLastSuccess === null ? 'No successful refresh' : new Date(healthLastSuccess).toLocaleTimeString()+
            (age === null?'':' · '+age+'s ago')+(healthConsecutive?' · '+healthConsecutive+' consecutive failures':''));
        put('uptime', data ? healthDuration(data.uptime) : '–');
        put('process', data ? data.processingMs.toFixed(1)+' ms' : '–');
        put('db', data ? 'Last stats read succeeded' : 'Not reported');
        put('sockets', data ? String(data.sockets) : '–');
        put('heartbeat', data ? (data.heartbeatAge === null ? 'Not yet observed' : data.heartbeatAge+' s before sample') : '–');
        put('counters', data ? 'Stats '+data.statsOk+' ok / '+data.statsFailed+' errors · '+data.accepted+' accepted / '+data.closed+
            ' finalized sockets · '+data.capacityRejected+' capacity rejects · '+data.heartbeatTimeouts+' heartbeat timeouts · '+data.dbWriteErrors+' observed DB write errors' : 'Server counters unavailable');
        const pressure = data?.pressure;
        put('pressure', pressure ? pressure.budgetRejected+' per-socket budget / '+pressure.globalSearchRejected+' global search / '+pressure.queueRejected+' queue rejects · '+pressure.sendErrors+' send exceptions · '+pressure.socketErrors+' socket errors' : 'Not reported');
        const storage = data?.storage;
        put('storage', storage && storage.databaseBytes !== null ? (storage.databaseBytes/1048576).toFixed(2)+' MiB SQLite pages (excludes WAL)' : 'Not reported');
        if (pressure && pressure.capacity !== null && data)
            put('sockets',data.sockets+' / '+pressure.capacity);
        const summary = healthLatencySummary(healthSamples);
        put('latency-window',summary ? 'p50 '+Math.round(summary.median)+' ms · p95 '+Math.round(summary.p95)+' ms · '+healthSamples.length+' samples' : 'No successful samples');
        put('pending',String(healthPending));
        put('status', (stale ? 'Stale server metrics; last successful sample retained. ' : !data ? 'Server health metadata unavailable on this API version. ' : 'Latest accepted stats sample. ')+
            'This monitor session: '+healthSuccesses+' successful / '+healthFailures+' failed refreshes.');
    }

async function fetchStats() {
    const key = monitorKey();
    if (!key) return;
    const session = worldMapSession, request = ++worldMapRequest;
    const started = Date.now();
    if (healthFirstAttempt === null) healthFirstAttempt = started;
    ++healthPending;
    renderHealth();
    try {
        const resp = await apiFetch(API_URL);
        if (!resp.ok) throw new Error("Stats response failed");
        const data: unknown = await resp.json();
        if (session !== worldMapSession || key !== monitorKey() || request < worldMapApplied) return;
        const nextPlayers = decodeLiveRows(data);
        worldMapApplied = request;
        players = nextPlayers;
        worldMapCities = decodeGeoIpCities(record(data)?.geoipCities);
        liveVersionAnalytics = decodeVersionAnalytics(record(data)?.versionAnalytics);
        liveHealth = decodeHealth(record(data)?.health);
        healthLatency = Math.max(0,Date.now()-started);
        healthLastSuccess = Date.now();
        healthSample(healthLatency);
        lmMonLearnTags(players);
        updateUI();
        required('last-update').textContent = new Date().toLocaleTimeString();
        LMMonitorView.activity(players.length, players.filter(p => !!p.isPlaying).length);
        LMMonitorView.refreshError(false);
        ++healthSuccesses;
        healthConsecutive = 0;
        renderHealth();
        worldMapReady = true;
        worldMapStale = false;
        renderWorldMap();
        void worldMapRefreshNames();
    } catch (e) {
        if (session !== worldMapSession || key !== monitorKey() || request < worldMapApplied) return;
        worldMapApplied = request;
        LMMonitorView.refreshError(true);
        ++healthFailures;
        ++healthConsecutive;
        renderHealth();
        console.error('Stats fetch failed:', e);
        worldMapStale = true;
        renderWorldMap();
    } finally {
        if (session === worldMapSession && key === monitorKey()) {
            healthPending = Math.max(0,healthPending-1);
            renderHealth();
        }
    }
}

// --- WebSocket live connection ---
function connectWS() {
    const dot = required('ws-dot');
    const status = required('ws-status');

    try { ws = new WebSocket(WS_URL); } catch (e) {
        dot.className = 'live-dot off';
        status.textContent = _lmMonT('site.monitor.error', 'Error');
        return;
    }

    healthSocketState = 'Connecting';
    renderHealth();
    const socket = ws;
    socket.onopen = function() {
        if (ws !== socket) return;
        healthSocketState = 'Connected';
        renderHealth();
        dot.className = 'live-dot on';
        status.textContent = _lmMonT('site.monitor.live', 'Live');
        socket.send(JSON.stringify({ type: 'search', data: '' }));
    };

    socket.onmessage = function(evt: MessageEvent) {
        if (ws !== socket) return;
        try {
            const msg = record(JSON.parse(String(evt.data)) as unknown);
            if (!msg) return;
            if (msg.type === 'players_list') {
                fetchStats();
            } else if (msg.type === 'ping') {
                socket.send(JSON.stringify({ type: 'pong' }));
                socket.send(JSON.stringify({ type: 'search', data: '' }));
            }
        } catch (e) {}
    };

    socket.onclose = function() {
        if (ws !== socket) return;
        ws = null;
        healthSocketState = 'Reconnecting';
        renderHealth();
        dot.className = 'live-dot off';
        status.textContent = _lmMonT('site.monitor.reconnecting', 'Reconnecting...');
        setTimeout(connectWS, 5000);
    };

    socket.onerror = function() {
        if (ws !== socket) return;
        healthSocketState = 'Socket error';
        renderHealth();
        dot.className = 'live-dot off';
        status.textContent = _lmMonT('site.monitor.error', 'Error');
    };
}

// --- Sort ---
document.querySelectorAll<HTMLElement>('th[data-col]').forEach(th => {
    th.addEventListener('click', function() {
        const col = this.dataset.col;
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
    type LiveEnrichedRow = LiveRow & { server_id: string; region: string; mode: string; _srv: LmMonitorServerParts };
    interface LiveFilters { search: string; region: string; mode: string; country: string; activity: string; server: string; }
    interface LiveModeGroup { mode: string; online: number; playing: number; }
    interface LiveServerGroup extends LiveModeGroup { key: string; id: string; region: string; }
    interface LiveAnalytics { assigned: number; servers: LiveServerGroup[]; modes: LiveModeGroup[]; regions: string[]; countries: string[]; }
    const liveFilters: LiveFilters = { search: '', region: '', mode: '', country: '', activity: '', server: '' };
    let liveServerOpen = false;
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
    function liveSearchText(row: LiveEnrichedRow): string {
        const cc = liveCountry(row);
        return [row.nickname, row.server_id, liveRegion(row), liveMode(row), cc !== 'un' ? cc : '',
            cc !== 'un' ? ipPopCountry(cc) : ''].join(' ').toLowerCase();
    }
    function filterLiveRows(rows: LiveEnrichedRow[], filter: LiveFilters): LiveEnrichedRow[] {
        const terms = filter.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
        return rows.filter(row => {
            if (filter.region && liveRegion(row) !== filter.region)
                return false;
            if (filter.mode && liveMode(row) !== filter.mode)
                return false;
            if (filter.country && liveCountry(row) !== filter.country)
                return false;
            if (filter.activity && (filter.activity === 'playing') !== row.isPlaying)
                return false;
            if (filter.server && row.server !== filter.server)
                return false;
            return !terms.length || terms.every(term => liveSearchText(row).includes(term));
        });
    }
    function buildLiveAnalytics(rows: LiveEnrichedRow[]): LiveAnalytics {
        const servers = new Map<string, LiveServerGroup>(), modes = new Map<string, LiveModeGroup>(), regions = new Set<string>(), countries = new Set<string>();
        let assigned = 0;
        for (const row of rows) {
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
            regions: [...regions].sort(), countries: [...countries].sort() };
    }
    function liveModeLabel(mode: string): string {
        const labels: Record<string, string> = { ffa: 'FFA', experimental: 'Experimental', teams: 'Teams', party: 'Party', battleroyale: 'Battle Royale', unknown: 'Unknown mode' };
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
    interface LiveVersionRow { version:string; count:number; }
    interface LiveVersionGroup { known:number; versions:LiveVersionRow[]; other:number; }
    interface LiveVersionAnalytics { total:number; build:LiveVersionGroup; loader:LiveVersionGroup; }
    let liveVersionAnalytics:LiveVersionAnalytics|null = null;
    function decodeVersionAnalytics(value:unknown):LiveVersionAnalytics|null {
        const root = record(value);
        if (!root || root.schema !== 1 || typeof root.total !== 'number' || !Number.isSafeInteger(root.total) || root.total < 0)
            return null;
        const total = root.total;
        function group(raw:unknown):LiveVersionGroup|null {
            const item = record(raw);
            if (!item || typeof item.known !== 'number' || !Number.isSafeInteger(item.known) ||
                item.known < 0 || item.known > total || !Array.isArray(item.versions) || item.versions.length > 20)
                return null;
            const versions:LiveVersionRow[] = [], seen = new Set<string>();
            let sum = 0;
            for (const rawRow of item.versions) {
                const row = record(rawRow);
                if (!row || typeof row.version !== 'string' || !/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(row.version) ||
                    seen.has(row.version) || typeof row.count !== 'number' || !Number.isSafeInteger(row.count) || row.count <= 0)
                    return null;
                seen.add(row.version);
                sum += row.count;
                if (sum > item.known)
                    return null;
                versions.push({version:row.version,count:row.count});
            }
            return {known:item.known,versions:versions.sort((a,b)=>b.count-a.count||a.version.localeCompare(b.version)),other:item.known-sum};
        }
        const build=group(root.build),loader=group(root.loader);
        return build&&loader?{total,build,loader}:null;
    }
    function renderVersionAnalytics():void {
        const status=required('lm-live-version-status');
        const data=liveVersionAnalytics;
        if(!data){
            status.textContent='Version analytics unavailable on this API version.';
            for(const id of ['lm-live-build-list','lm-live-loader-list']) worldMapMarkup(required(id),'');
            return;
        }
        status.textContent=data.total+' live connections · self-reported release labels';
        for(const [id,group] of [['lm-live-build-list',data.build],['lm-live-loader-list',data.loader]] as const){
            const rows=group.versions.map(row=>({label:row.version,count:row.count}));
            if(group.other) rows.push({label:'Other reported versions',count:group.other});
            if(data.total-group.known) rows.push({label:'Unknown / legacy',count:data.total-group.known});
            const coverage=data.total?Math.round(group.known*100/data.total):0;
            const markup='<p class="lm-live-note">'+group.known+' / '+data.total+' reported ('+coverage+'%)</p>'+
                rows.map(row=>{
                    const percent=data.total?Math.round(row.count*100/data.total):0;
                    return '<div class="lm-live-mode-row lm-live-version-row"><span>'+esc(row.label)+'</span><span class="lm-live-meter" aria-hidden="true"><i style="width:'+percent+'%"></i></span><strong>'+row.count+' · '+percent+'%</strong></div>';
                }).join('');
            worldMapMarkup(required(id),markup);
        }
    }
    function renderLiveDashboard(rows: LiveEnrichedRow[], filteredCount: number, analytics: LiveAnalytics): void {
        renderVersionAnalytics();
        liveSelectOptions('lm-live-region', analytics.regions, liveFilters.region, 'All regions', v => v);
        liveSelectOptions('lm-live-mode', analytics.modes.map(row => row.mode), liveFilters.mode, 'All modes', liveModeLabel);
        liveSelectOptions('lm-live-country', analytics.countries, liveFilters.country, 'All countries', ipPopCountry);
        required('lm-live-results').textContent = filteredCount + ' / ' + rows.length + ' online';
        const serverLabel = liveFilters.server ? parseServer(liveFilters.server).id || liveFilters.server : '';
        required('lm-live-server-filter').textContent = serverLabel ? 'Server filter: ' + serverLabel : '';
        const modeMarkup = analytics.modes.map(row => {
            const percent = analytics.assigned ? Math.round(row.online * 100 / analytics.assigned) : 0;
            return '<button type="button" class="lm-live-mode-row" data-live-mode="' + esc(row.mode) +
                '" aria-pressed="' + (liveFilters.mode === row.mode) + '"><span>' + esc(liveModeLabel(row.mode)) +
                '</span><span class="lm-live-meter" aria-hidden="true"><i style="width:' + percent + '%"></i></span><strong>' +
                row.online + ' · ' + percent + '%</strong></button>';
        }).join('');
        worldMapMarkup(required('lm-live-mode-list'), modeMarkup || '<p class="lm-live-empty">No active server modes.</p>');
        required('lm-live-mode-summary').textContent = analytics.assigned + ' online with a server';
        if (!liveServerOpen)
            return;
        required('lm-live-server-summary').textContent = analytics.servers.length + ' active servers · ' + analytics.assigned + ' online';
        const serverMarkup = analytics.servers.map(row => {
            const percent = Math.round(row.playing * 100 / row.online);
            return '<button type="button" class="lm-live-server-row" data-live-server="' + esc(row.key) +
                '" aria-pressed="' + (liveFilters.server === row.key) + '"><span class="lm-live-server-label"><strong>' +
                esc(row.id || 'Unknown server') + '</strong><small>' + esc(row.region) + ' · ' + esc(liveModeLabel(row.mode)) +
                '</small></span><span class="lm-live-server-count"><strong>' + row.online + '</strong><small>' +
                row.playing + ' playing · ' + (row.online - row.playing) + ' idle</small><span class="lm-live-meter" aria-hidden="true"><i style="width:' +
                percent + '%"></i></span></span></button>';
        }).join('');
        worldMapMarkup(required('lm-live-server-list'), serverMarkup || '<p class="lm-live-empty">No active servers.</p>');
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
        liveVersionAnalytics = null;
        clearHealth();
        for(const id of ['lm-live-version-status','lm-live-build-list','lm-live-loader-list']) required(id).textContent='';
        clearLiveFilters();
        closeLiveServers(false);
        for (const id of ['lm-live-mode-list', 'lm-live-mode-summary', 'lm-live-results', 'lm-live-server-filter'])
            required(id).textContent = '';
        for (const id of ['lm-live-region', 'lm-live-mode', 'lm-live-country'])
            liveFilterControl(id).innerHTML = '<option value="">All</option>';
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
            const server = button?.dataset.liveServer;
            if (!monitorKey() || !server || !players.some(row => row.server === server))
                return;
            liveFilters.server = liveFilters.server === server ? '' : server;
            currentPage = 0;
            updateUI();
        });
        required('lm-live-mode-list').addEventListener('click', event => {
            const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-live-mode]') : null;
            const mode = button?.dataset.liveMode;
            if (!monitorKey() || !mode)
                return;
            liveFilters.mode = liveFilters.mode === mode ? '' : mode;
            currentPage = 0;
            updateUI();
        });
    }

// --- Render ---
function updateUI() {
    // Enrich players with parsed server data for sorting
    const enriched = players.map(p => {
        const srv = parseServer(p.server);
        return { ...p, server_id: srv.id, region: srv.region, mode: srv.mode, _srv: srv };
    });

    const analytics = buildLiveAnalytics(enriched);
    const sorted = filterLiveRows(enriched, liveFilters).sort((a, b) => {
        const va = (a[sortCol] || '').toString().toLowerCase();
        const vb = (b[sortCol] || '').toString().toLowerCase();
        // Keep original numeric parseInt semantics, no locale sorting change.
        const cmp = (x: string | number,y: string | number): number =>
            x < y ? -1 : x > y ? 1 : 0;
        const comparison = sortCol === 'agario_level' || sortCol === 'updated'
            ? cmp(parseInt(va)||0,parseInt(vb)||0) : cmp(va,vb);
        return sortState.sortAsc ? comparison : -comparison;
    });

    const tbody = required('players-body');
    if (sorted.length === 0) {
        tbody.innerHTML = '<tr><td colspan="20" class="no-players">' +
                esc(enriched.length ? 'No players match the current filters.' : _lmMonT('site.monitor.noPlayersOnline', 'No players online')) + '</td></tr>';
        required('pagination').innerHTML = '';
    } else {
        const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
        if (currentPage >= totalPages) currentPage = totalPages - 1;
        const start = currentPage * PAGE_SIZE;
        const pageItems = sorted.slice(start, start + PAGE_SIZE);

        tbody.innerHTML = pageItems.map((p, idx) => {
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

            const modeColors: Record<string,string> = { ffa: '#00b894', 'teams': '#0984e3', 'experimental': '#6c5ce7', 'party': '#e17055', 'battleroyale': '#d63031' };
            const modeColor = modeColors[srv.mode] || '#636e72';

            return `<tr>
                <td style="color:#b2bec3;font-size:11px">${globalIdx}</td>
                <td><span class="status-dot ${isPlaying ? 'playing' : 'idle'}"></span><span class="nick ${isPlaying ? 'playing' : 'idle'}">${esc(p.nickname || '—')}</span></td>
                <td>${skinURL ? '<img class="skin-thumb" src="' + esc(skinURL) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'" data-skin-url="' + esc(skinURL) + '" data-skin-nick="' + esc(p.nickname || '') + '">' : '<span class="skin-none">—</span>'}</td>
                <td>${lmMonTagCell(p)}</td>
                <td class="name-text">${esc(name)}</td>
                <td><span style="font-size:11px; font-family:monospace; color:#636e72; max-width:120px; overflow:hidden; text-overflow:ellipsis; display:inline-block;">${esc(uid)}</span></td>
                <td>${hasServer ? '<a href="https://agar.io/?ip=' + encodeURI(p.server) + '" target="_blank" style="font-size:11px; color:#0984e3; background:#f0f4ff; padding:2px 6px; border-radius:3px; text-decoration:none; font-family:monospace;" title="Click to join server" rel="noopener">' + esc(srv.id) + '</a>' : '<span style="color:#dfe6e9">—</span>'}</td>
                <td class="server-text">${hasServer ? esc(srv.region) : ''}</td>
                <td>${hasServer ? '<span style="display:inline-block; background:' + modeColor + '15; color:' + modeColor + '; font-weight:600; padding:2px 8px; border-radius:4px; font-size:11px;">' + esc(srv.mode.toUpperCase()) + '</span>' : ''}</td>
                <td>${level > 0 ? '<span class="level-badge">⭐ ' + level + '</span>' : ''}</td>
                <td><button type="button" class="country-cell flag-btn" data-ip="${esc(p.ip || '')}" data-pid="${esc(p.playerId || '')}" data-cc="${cc}" data-hidden="${p.hidecountry ? '1' : ''}" title="${esc(_lmMonT('site.monitor.ipPop.show', 'Show IP and connection details'))}">${flagSpan} <span class="country-code">${cc !== 'un' ? cc : ''}</span></button></td>
                <td class="time-ago">${ago}</td>
            </tr>`;
        }).join('');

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
    const result: Record<string,string> = {};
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
    const learned = !p.tagPlain && p.tag ? _lmMonTags[p.tag] : '';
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
    if (p) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.ipPop.thisPlayer', 'This player')) + '</div>';
        h += ipPopRow(_lmMonT('site.monitor.ipPop.firstSeen', 'First seen'), esc(ipPopTime(p.first_seen)));
        h += ipPopRow(_lmMonT('site.monitor.ipPop.lastSeen', 'Last seen'), esc(ipPopTime(p.last_seen)));
        h += ipPopRow(_lmMonT('site.monitor.ipPop.sessions', 'Sessions'), esc(p.total_sessions || 0));
        h += ipPopRow(_lmMonT('site.monitor.ipPop.playTime', 'Play time'), esc(ipPopDur(p.total_play_secs)));
    }
    const otherIps = ((info && info.player_ips) || []).filter(r => r.ip !== ip);
    if (otherIps.length) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.ipPop.otherIps', 'Other IPs of this player')) + '</div><ul class="ip-pop-list">'
            + otherIps.map(r => '<li><span>' + ipPopFlag(ccOf(r.country)) + ' <span class="mono">' + esc(r.ip) + '</span></span><span>' + esc(r.sessions) + ' × · ' + esc(ipPopTime(r.last_seen)) + '</span></li>').join('') + '</ul>';
    }
    const others = ((info && info.ip_players) || []).filter(r => r.player_id !== d.pid);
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
    const left = Math.max(8, Math.min(a.left, window.scrollX + vw - w - 8));
    const below = a.bottom + 6, above = a.top - ht - 6;
    ipPop.style.left = left + 'px';
    ipPop.style.top = (below + ht > window.scrollY + window.innerHeight && above > window.scrollY ? above : below) + 'px';
}
function closeIpPop() { if (ipPop) { ipPop.remove(); ipPop = null; ipPopKey = ''; ipPopToken++; } }
function openIpPop(btn: HTMLElement): void {
    const d = { ip: btn.dataset.ip || '', pid: btn.dataset.pid || '', sid: btn.dataset.sid || '', cc: ccOf(btn.dataset.cc), hidden: btn.dataset.hidden === '1' };
    const key = [d.ip, d.pid, d.sid, d.cc].join('|');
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
    apiFetch(IP_INFO_URL + '?' + q).then(res => res.ok ? res.json() : null)
        .then((j: unknown) => {
            // Preserve the existing authorized endpoint response contract.
            // This narrow assertion is NOT a complete server schema validation.
            const data = record(j);
            show(data && 'geo' in data ? data as PopupInfo : null, 'done');
        })
        .catch(() => show(null, 'done'));
}
// --- Skin lightbox: click a skin thumbnail to enlarge ---
function openSkinLightbox(img: HTMLImageElement): void {
    const url = img.dataset.skinUrl;
    if (!url) return;
    closeSkinLightbox();
    const overlay = document.createElement('div');
    overlay.className = 'skin-lightbox';
    overlay.setAttribute('role', 'dialog');
    const bigImg = document.createElement('img');
    bigImg.src = url;
    bigImg.alt = img.dataset.skinNick || 'Skin';
    bigImg.referrerPolicy = 'no-referrer';
    bigImg.onerror = function() { closeSkinLightbox(); };
    overlay.appendChild(bigImg);
    const nick = img.dataset.skinNick;
    if (nick) {
        const label = document.createElement('div');
        label.className = 'skin-lb-nick';
        label.textContent = nick;
        overlay.appendChild(label);
    }
    const closeBtn = document.createElement('button');
    closeBtn.className = 'skin-lb-close';
    closeBtn.innerHTML = '×';
    closeBtn.setAttribute('aria-label', _lmMonT('site.close', 'Close'));
    overlay.appendChild(closeBtn);
    document.body.appendChild(overlay);
    overlay.addEventListener('click', function(ev) {
        if (ev.target === overlay || ev.target === bigImg || ev.target === closeBtn || (ev.target instanceof Node && closeBtn.contains(ev.target))) closeSkinLightbox();
    });
}
function closeSkinLightbox() {
    const lb = document.querySelector('.skin-lightbox');
    if (lb) lb.remove();
}

document.addEventListener('click', function (e) {
    const target = e.target instanceof Element ? e.target : null;
    const skinImg = target?.closest<HTMLImageElement>('.skin-thumb');
    if (skinImg) { e.preventDefault(); e.stopPropagation(); openSkinLightbox(skinImg); return; }
    const btn = target?.closest<HTMLElement>('.flag-btn');
    if (btn) { e.preventDefault(); e.stopPropagation(); openIpPop(btn); return; }
    if (ipPop && (!target || !ipPop.contains(target) || target.closest('.ip-pop-x'))) closeIpPop();
}, true);
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeSkinLightbox(); closeIpPop(); } });

// --- Init ---
/* Logging in again after a 401 must not start a second timer and WebSocket. */
let appStarted = false;
function startApp() {
    worldMapStale = false;
    fetchStats();
    if (appStarted) return;
    appStarted = true;
    connectWS();
    setInterval(fetchStats, 5000);
}

bindWorldMap();
bindLiveDashboard();
if (checkAuth()) startApp();
})();
