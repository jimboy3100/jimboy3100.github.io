// @ts-check
/* SNEZ / lm-ws real-time player presence & search relay.
 * Extracts _lmPresenceSkinURL, SNEZServers, normalizeSnezText, parseSnezServer,
 * parseSnezPlayerRecord, appendSafeSnezLog, getSNEZServers, showonceusers3returner
 * from LMexpress.js (L4550-5620).
 */
(function () {
    'use strict';
    if (window._lmSnezRelayLoaded) return;
    window._lmSnezRelayLoaded = true;
     var LM: LmModules = window.LM = window.LM || {};
    LM.server = LM.server || {};
    /* the current relay search client of each purpose: 'search' (a player search, the search box)
     * and 'lookup' (a term of its own: auto-join.js's server info). A lookup closed the player's
     * search and its fallback never ran (#146 LM-SEARCH-06); a newer one of a purpose replaces the older */
    var activeSnezClients: { search: LmSnezClient | null, lookup: LmSnezClient | null } = { search: null, lookup: null };
    var snezClientGeneration = 0;
    var presenceStarted = false;
    function _lmPresenceSkinURL() {
        var settings = window.defaultmapsettings;
        if (!settings || settings.hideSkinUrl || settings.streamMode) return '';
        /* skinURLBefore: kept on it by ui/leaderboard-skins.js while a fake skin is shown */
        var profile =  ((window.ogarcopythelb) as LmProfileBefore);
        var app = window.application;
        var list = window.profiles;
        if ((!profile || typeof profile.skinURL !== 'string') && app && list) profile = list[app.selectedProfile];
        var input =  ((document.getElementById('skin')) as HTMLInputElement | null);
        var raw = profile && typeof profile.skinURL === 'string'
            ? (typeof profile.skinURLBefore === 'string' ? profile.skinURLBefore : profile.skinURL)
            : input && input.value;
        var resolver = window.LMSkinResolver;
        function usable(value: string | null | undefined) {
            if (typeof value !== 'string') return '';
            value = value.trim();
            if (!value || value.length > 500) return '';
            try {
                var u = new URL(value);
                if (u.protocol !== 'https:' || u.username || u.password) return '';
                return u.href.length <= 500 ? u.href : '';
            } catch (e) { return ''; }
        }
        function resolved(value: string | null | undefined) {
            var u = usable(value);
            if (!u) return '';
            var r = resolver && resolver.resolve(u);
            return usable(r && r.cands && r.cands[0]) || u;
        }
        var skin = resolved(raw);
        if (skin) return skin;
        var m = window.master, lm = window.legendmod;
        var id = window.serverEquippedSkinId;
        if (!m || !m.accessToken || !lm || lm.loginConfirmed !== true || typeof id !== 'string' || !id || id === 'skin_empty') return '';
        if (resolver) skin = resolved(resolver.idUrl(id));
        if (!skin && typeof window.findSkinInConfig === 'function' && typeof window.resolveSkinAssetUrl === 'function') {
            var info = window.findSkinInConfig(id);
            if (info) skin = resolved(window.resolveSkinAssetUrl(id, info.image));
        }
        return skin;
    }
    function SNEZServers() {
        if (presenceStarted) return;
        presenceStarted = true;
        var suspended = false, initialized = false;
        var uiWaitTimer: ReturnType<typeof setInterval> | null = null;
        var reconnectTimer: ReturnType<typeof setTimeout> | null = null;
        var onUILoaded =  function (callback: (params: unknown) => void, params: unknown) {
            if (suspended || initialized || uiWaitTimer !== null) return;
            var timerID = setInterval(function () {
                if (suspended || uiWaitTimer !== timerID) return;
                var elements = ['nick', 'server-token', 'clantag', 'server-reconnect'];
                var loaded = true;
                elements.forEach(function (elementId) {
                    if (!document.getElementById(elementId)) loaded = false;
                });
                if (loaded) {
                    clearInterval(timerID);
                    uiWaitTimer = null;
                    callback(params);
                }
            }, 100);
            uiWaitTimer = timerID;
        };
        function _lmTagHash(tag: string | null | undefined) {
            tag = String(tag || '');
            if (!tag) return '';
            var bytes;
            try { bytes = unescape(encodeURIComponent(tag)); } catch (e) { bytes = tag; }
            var h = 0x811c9dc5;
            for (var i = 0; i < bytes.length; i++) {
                h ^= bytes.charCodeAt(i);
                h = Math.imul(h, 0x01000193) >>> 0;
            }
            return 'h:' + ('0000000' + h.toString(16)).slice(-8);
        }
        /* the presence sent to the relay (agarioUID, AID, agarioLEVEL: untyped window values) */
        var FEATURE_FULL_MAP = 1;
        var FEATURE_BOTS = 2;
        var FEATURE_MULTIBOX = 4;
        var FEATURE_AUTOPLAY = 8;
        var FEATURE_APP = 16;
        var FEATURE_ONLY_COOLDOWN_MS = 20000;
        var lastPresenceSentAt = 0;
        var hookFullMap = false;
        var hookBots = false;
        if (window._lmHooks && typeof window._lmHooks.on === 'function') {
            window._lmHooks.on('presenceFeatures', function (d) {
                if (!d) return;
                if (typeof d.fullMap === 'boolean') hookFullMap = d.fullMap;
                if (typeof d.bots === 'boolean') hookBots = d.bots;
            });
        }
        var state: { nickname: string | null, server: string | null, tag: string | null, tagPlain: string | null, hidecountry: boolean, isPlaying: boolean, AID: unknown, agarioUID: unknown, agarioLEVEL?: unknown, userfirstname: string, userlastname: string, skinURL: string, features: number } = {
            nickname: null,
            server: null,
            tag: null,
            tagPlain: null,
            hidecountry: false,
            isPlaying: false,
            AID: null,
            agarioUID: null,
            userfirstname: '',
            userlastname: '',
            skinURL: '',
            features: 0
        };
        function readPresenceFeatures(): number {
            var bits = 0;
            var lm = window.legendmod;
            var sp = typeof window.spects !== 'undefined' && Array.isArray(window.spects) ? window.spects : null;
            var pf = window.LM && window.LM.presenceFeatures ? window.LM.presenceFeatures : null;
            if ((pf && typeof pf.fullMap === 'boolean' ? pf.fullMap : hookFullMap)) {
                bits |= FEATURE_FULL_MAP;
            } else if (sp) {
                for (var fi = 0; fi < sp.length; fi++) {
                    if (sp[fi] && !sp[fi].player && sp[fi].staticX != null) {
                        bits |= FEATURE_FULL_MAP;
                        break;
                    }
                }
            }
            if ((pf && typeof pf.bots === 'boolean' ? pf.bots : hookBots)) {
                bits |= FEATURE_BOTS;
            }
            var mb = !!(lm && lm.multiBoxPlayerExists);
            if (!mb && sp) {
                for (var mi = 0; mi < sp.length; mi++) {
                    if (sp[mi] && sp[mi].player) {
                        mb = true;
                        break;
                    }
                }
            }
            if (mb) bits |= FEATURE_MULTIBOX;
            /* window.autoPlay: written only by lmSetAutoPlay (lib-guard.js); polled here like Multibox */
            if (window.autoPlay === true) bits |= FEATURE_AUTOPLAY;
            /* the Legend Mod Android app (expandingland apps/android/legendmod-android) adds its Java bridge
             * __lmxAndroid to the agar.io page the mod is written into; static per page, not the user agent */
            if ('__lmxAndroid' in window && !!window.__lmxAndroid) bits |= FEATURE_APP;
            return bits;
        }
        // Report only existing release labels; no new identifiers or browser fingerprint.
        function presenceVersion(value: unknown): string {
            var version = typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) ? String(value) : '';
            return /^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(version) ? version : '';
        }
        function currentNameProfile() {
            var m = window.master, p = m && m._lmMonitorProfile;
            return p && m.accessToken && p.token === m.accessToken && p.provider === m.context && (p.first || p.last) ? p : null;
        }
        var elements = { nickname: 'nick', server: 'server-token', tag: 'clantag', reconnectButton: 'server-reconnect' };
        var retryTimer: ReturnType<typeof setTimeout> | null = null;
        var presenceDirty = true;
        var socket: { server: string, client: WebSocket | null, _retryDelay?: number, _updateIntervalId?: ReturnType<typeof setInterval>, connect(): void, reconnect(): void, updateServerDetails(): void, updateDetails(force?: unknown): void, send(msg: unknown): boolean, onMessage(message: MessageEvent): void } = {
            server: 'wss://api.legendmod.ml/lm-ws',
            client: null,
            connect: function () {
                if (suspended || socket.client || retryTimer !== null) return;
                var ws: WebSocket;
                try { ws = new WebSocket(socket.server); }
                catch (e) { return socket.reconnect(); }
                socket.client = ws;
                var opened = false;
                ws.onopen = function () {
                    if (socket.client !== ws || opened) return;
                    opened = true;
                    socket._retryDelay = 5000;
                    socket.updateDetails(true);
                };
                ws.onclose = function () {
                    if (socket.client !== ws) return;
                    socket.client = null;
                    presenceDirty = true;
                    socket.reconnect();
                };
                ws.onmessage = function (message) {
                    if (socket.client === ws) socket.onMessage(message);
                };
            },
            reconnect: function () {
                if (suspended || socket.client || retryTimer !== null) return;
                var delay = socket._retryDelay || 5000;
                socket._retryDelay = Math.min(delay * 2, 120000);
                console.log('Reconnecting in ' + Math.round(delay / 1000) + ' seconds...');
                var scheduled = setTimeout(function () {
                    if (retryTimer !== scheduled) return;
                    retryTimer = null;
                    socket.connect();
                }, delay + Math.random() * 3000);
                retryTimer = scheduled;
            },
            updateServerDetails: function () {
                if (!socket.client || socket.client.readyState !== socket.client.OPEN) return;
                try {
                    var id = getSessionID();
                    // Do not publish a new, unpersisted identity when the browser denies storage.
                    presenceDirty = !id || !socket.send({ id: id, type: 'update_details', data: {
                        ...state, gameBuild: presenceVersion(window.OgVer), loaderVersion: presenceVersion(LM.launch && LM.launch.LMVersion)
                    } });
                    if (!presenceDirty) lastPresenceSentAt = Date.now();
                } catch (e) {
                    // Restricted storage must not interrupt the update loop or publish an incomplete packet.
                    presenceDirty = true;
                }
            },
            updateDetails: function (force) {
                if (suspended) return;
                var nick =  ((document.getElementById(elements.nickname)) as HTMLInputElement | null);
                /* the current server's token, not the player's typing in the box (runtime-globals.js
                 * _lmTokenBoxValue): a typed, not joined token was sent as where the player is (#146 LM-SEARCH-08) */
                var serverToken = typeof _lmTokenBoxValue === 'function' ? _lmTokenBoxValue('server-token') : $('#server-token').val();
                var servertemp = (window.realmode != null && window.region != null)
                    ? 'live-arena-' + serverToken + '.agar.io&r=' + $('#region').val() + '&m=' + window.realmode
                    : 'live-arena-' + serverToken + '.agar.io';
                var tag =  ((document.getElementById(elements.tag)) as HTMLInputElement | null);
                if (!nick || !tag) return;
                var name = currentNameProfile();
                var first = name ? (name.first || '') : '';
                var last  = name ? (name.last || '') : '';
                var skin = _lmPresenceSkinURL();
                var tagHash = _lmTagHash(tag.value);
                var hideCountry = !!(window.defaultmapsettings && window.defaultmapsettings.hidecountry);
                var isPlaying = !!(window.ogario && window.ogario.play);
                var features = readPresenceFeatures();
                var rawProfileName = typeof window.agarioProfileName === 'string' ? window.agarioProfileName.trim() : '';
                var aidValue: string | null = (rawProfileName && rawProfileName.toLowerCase() !== 'guest' ? rawProfileName : '') || (window.agarioID || null);
                var coreChanged = force === true || state.nickname !== nick.value ||
                    state.server !== servertemp ||
                    state.tag !== tagHash ||
                    state.tagPlain !== tag.value ||
                    state.isPlaying != isPlaying ||
                    state.agarioLEVEL !== window.agarioLEVEL ||
                    state.agarioUID !== (window.agarioUID || null) ||
                    state.AID !== aidValue ||
                    state.hidecountry !== hideCountry ||
                    state.userfirstname !== first ||
                    state.userlastname !== last ||
                    state.skinURL !== skin;
                var featuresChanged = state.features !== features;
                var canSendFeaturesOnly = featuresChanged && (!lastPresenceSentAt || (Date.now() - lastPresenceSentAt) >= FEATURE_ONLY_COOLDOWN_MS);
                if (coreChanged || canSendFeaturesOnly) {
                    state.nickname      = nick.value;
                    state.server        = servertemp;
                    state.tag           = tagHash;
                    state.tagPlain      = tag.value;
                    state.hidecountry   = hideCountry;
                    state.agarioLEVEL   = window.agarioLEVEL;
                    state.agarioUID     = window.agarioUID || null;
                    state.AID           = aidValue;
                    state.isPlaying     = isPlaying;
                    state.userfirstname = first;
                    state.userlastname  = last;
                    state.skinURL       = skin;
                    state.features      = features;
                    presenceDirty = true;
                } else if (presenceDirty && featuresChanged) {
                    state.features = features;
                }
                if (presenceDirty) socket.updateServerDetails();
            },
            send: function (msg) {
                if (!socket.client || socket.client.readyState !== socket.client.OPEN) return false;
                try { socket.client.send(JSON.stringify(msg)); return true; }
                catch (e) { return false; }
            },
            onMessage: function (message) {
                try {
                    /* the relay's JSON (a null packet throws into the catch below) */
                    var data: { type?: unknown } = JSON.parse(message.data);
                    if (data.type === 'ping') socket.send({ type: 'pong' });
                    /* #130: the relay says this socket's account has a restriction (or no longer has one) */
                    else if (data.type === 'restriction') {
                        var admin = window.LM && window.LM.admin;
                        if (admin && typeof admin.onRelayRestriction === 'function') admin.onRelayRestriction(data);
                    }
                } catch (e) { console.log(e); }
            }
        };
        function startUpdates() {
            if (suspended || socket._updateIntervalId !== undefined) return;
            var interval = setInterval(function () {
                if (!suspended && socket._updateIntervalId === interval) socket.updateDetails();
            }, 5000);
            socket._updateIntervalId = interval;
            socket.connect();
        }
        var initLc = function () {
            if (suspended || initialized) return;
            var nick = document.getElementById(elements.nickname);
            var server = document.getElementById(elements.server);
            var tag = document.getElementById(elements.tag);
            var reconnectButton = document.getElementById(elements.reconnectButton);
            if (!nick) {
                console.log('Could not initialize Info sending');
                return;
            }
            initialized = true;
            nick.addEventListener('change', socket.updateDetails);
            if (server) server.addEventListener('change', socket.updateDetails);
            if (tag) tag.addEventListener('change', socket.updateDetails);
            if (reconnectButton) {
                reconnectButton.addEventListener('click', function () {
                    if (suspended) return;
                    if (reconnectTimer !== null) clearTimeout(reconnectTimer);
                    var scheduled = setTimeout(function () {
                        if (suspended || reconnectTimer !== scheduled) return;
                        reconnectTimer = null;
                        socket.updateDetails();
                    }, 5000);
                    reconnectTimer = scheduled;
                });
            }
            startUpdates();
        };
        function usableSessionID(value: string | null) {
            return typeof value === 'string' && value.trim() !== '' && value !== 'null' && value !== 'undefined' && !/[\u0000-\u001f\u007f;]/.test(value);
        }
        function getSessionID() {
            var cookie = getCookie('__cfduid');
            if (usableSessionID(cookie)) return cookie;
            try {
                var id = localStorage.getItem('lm_session_id');
                if (usableSessionID(id)) return id;
                id = 'lm-' + Math.random().toString(36).substr(2) + Date.now().toString(36);
                localStorage.setItem('lm_session_id', id);
                return localStorage.getItem('lm_session_id') === id ? id : null;
            } catch (e) { return null; }
        }
        function getCookie(cname: string) {
            var name = cname + '=';
            // Split the raw header first. Encoded semicolons in another cookie are not separators.
            try {
                var ca = document.cookie.split(';');
                for (var i = 0; i < ca.length; i++) {
                    var c = ca[i].replace(/^\s+/, '');
                    if (c.indexOf(name) !== 0) continue;
                    try { return decodeURIComponent(c.substring(name.length)); }
                    catch (e) { return ''; }
                }
            } catch (e) { }
            return '';
        }
        // A hidden tab is still a live game. Stop only when the document is leaving.
        window.addEventListener('pagehide', function () {
            if (suspended) return;
            suspended = true;
            if (uiWaitTimer !== null) { clearInterval(uiWaitTimer); uiWaitTimer = null; }
            if (socket._updateIntervalId !== undefined) {
                clearInterval(socket._updateIntervalId);
                delete socket._updateIntervalId;
            }
            if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null; }
            if (reconnectTimer !== null) { clearTimeout(reconnectTimer); reconnectTimer = null; }
            var ws = socket.client;
            socket.client = null;
            presenceDirty = true;
            if (ws) {
                ws.onopen = ws.onclose = ws.onmessage = null;
                try { ws.close(); } catch (e) { }
            }
        });
        window.addEventListener('pageshow', function (event) {
            if (!event.persisted || !suspended) return;
            suspended = false;
            if (initialized) startUpdates();
            else onUILoaded(initLc, null);
        });
        onUILoaded(initLc, null);
    }
    function normalizeSnezText(value: string | null | undefined, maxLength: number) {
        value = String(value == null ? '' : value).replace(/[\u0000-\u001F\u007F]/g, '').trim();
        if (value.length > maxLength) value = value.substring(0, maxLength);
        return value;
    }
    /* the r= and m= of a player's server string as a search record (its own region, not window.region) */
    function snezRegionMode(region: string | null | undefined, mode: string | null | undefined) {
        return { region: normalizeSnezText(region, 50), mode: normalizeSnezText(mode, 50) };
    }
    function parseSnezServer(serverValue: string | null | undefined) {
        var server = normalizeSnezText(serverValue, 500);
        var token = '', where = snezRegionMode('', '');
        if (!server) return null;
        /* the presence string updateDetails sends: 'live-arena-' + token + '.agar.io' [+ '&r=' + region + '&m=' + mode];
           the token can be packed, host:port, host/path or a whole wss:// arena address */
        var presence = server.match(/^live-arena-(.+?)\.agar\.io(?=&r=|&m=|$)/);
        if (presence && /^(wss?:\/\/)?[A-Za-z0-9._:\/-]{1,200}$/.test(presence[1])) {
            token = presence[1];
            var rest = server.slice(presence[0].length);
            if (rest && typeof window.getParameterByName === 'function') {
                where = snezRegionMode(window.getParameterByName('r', rest), window.getParameterByName('m', rest));
            }
            return { token: token, region: where.region, mode: where.mode };
        }
        try {
            var parsedUrl = new URL(server.indexOf('://') === -1 ? 'wss://' + server : server);
            var host = parsedUrl.hostname;
            var arenaMatch = host.match(/^live-arena-([A-Za-z0-9._-]+)\.agar\.io$/i);
            /* another address keeps its port and path, as a token of the presence string: two servers
             * of one host were one token, the default port's (#146 LM-SEARCH-07) */
            var path = parsedUrl.pathname && parsedUrl.pathname !== '/' ? parsedUrl.pathname : '';
            token = arenaMatch ? arenaMatch[1] : parsedUrl.host + path;
            where = snezRegionMode(parsedUrl.searchParams.get('r'), parsedUrl.searchParams.get('m'));
        } catch (error) {
            var fallbackMatch = server.match(/live-arena-([A-Za-z0-9._-]+)\.agar\.io/i);
            if (!fallbackMatch) return null;
            token = fallbackMatch[1];
            if (typeof window.getParameterByName === 'function') {
                where = snezRegionMode(window.getParameterByName('r', server), window.getParameterByName('m', server));
            }
        }
        if (!token || token.length > 200 || !/^[A-Za-z0-9._:\/-]+$/.test(token)) return null;
        return { token: token, region: where.region, mode: where.mode };
    }
    /* a players_list entry (relay server data) */
    function parseSnezPlayerRecord(player: unknown): LmSnezRecord | null {
        if (!player || typeof player !== 'object') return null;
        var p: Record<string, unknown> = Object(player);
        var serverInfo = parseSnezServer(typeof p.server === 'string' ? p.server : (p.server == null ? null : String(p.server)));
        if (!serverInfo) return null;
        var country = 'un';
        var extra: { ip_info?: unknown } | null = p.extra && typeof p.extra === 'object' ? Object(p.extra) : null;
        var ipInfo: { country?: unknown } | null = extra && extra.ip_info && typeof extra.ip_info === 'object' ? Object(extra.ip_info) : null;
        if (p.hidecountry !== true && ipInfo &&
            typeof ipInfo.country === 'string' && /^[A-Za-z]{2}$/.test(ipInfo.country)) {
            country = ipInfo.country.toLowerCase();
        }
        return {
            nickname: normalizeSnezText(typeof p.nickname === 'string' ? p.nickname : (p.nickname == null ? null : String(p.nickname)), 100),
            token: serverInfo.token,
            region: serverInfo.region,
            mode: serverInfo.mode,
            country: country
        };
    }
    function appendSafeSnezLog(record: LmSnezRecord | null) {
        var log = document.getElementById('log');
        if (!log || !record) return;
        var paragraph = document.createElement('p');
        paragraph.style.display = 'none';
        paragraph.style.whiteSpace = 'nowrap';
        paragraph.style.marginBottom = '10px';
        var link = document.createElement('a');
        link.href = '#'; // i18n-ok: DOM element attribute
        link.className = 'logEntry';
        link.style.color = 'lightgrey';
        link.style.fontSize = '14px';
        link.dataset.token  = record.token;
        link.dataset.player = record.nickname;
        link.setAttribute('data-region', record.region);   /* the record's region (dataset.region), not the region state */
        link.dataset.mode   = record.mode;
        if (record.region || record.mode) {
            link.appendChild(document.createTextNode('Region: ')); // i18n-ok: structured log line
            var regionSpan = document.createElement('span');
            regionSpan.className = 'regioninfo';
            regionSpan.textContent = record.region;
            link.appendChild(regionSpan);
            link.appendChild(document.createTextNode(', Mode: ')); // i18n-ok: structured log line
            var modeSpan = document.createElement('span');
            modeSpan.className = 'modeinfo';
            modeSpan.textContent = record.mode;
            link.appendChild(modeSpan);
            link.appendChild(document.createTextNode('. '));
        }
        var playerSpan = document.createElement('span');
        playerSpan.className = 'playerinfo main-color';
        playerSpan.textContent = record.nickname;
        link.appendChild(playerSpan);
        link.appendChild(document.createTextNode(' '));
        var countrySpan = document.createElement('span');
        countrySpan.className = 'country-icon flag-icon flag-icon-' + record.country;
        link.appendChild(countrySpan);
        link.appendChild(document.createTextNode(' ('));
        var tokenSpan = document.createElement('span');
        tokenSpan.className = 'tokeninfo';
        tokenSpan.textContent = record.token;
        link.appendChild(tokenSpan);
        link.appendChild(document.createTextNode(')'));
        link.addEventListener('click', function (event) {
            event.preventDefault();
            if (typeof window.connectto === 'function') window.connectto(record.token);
            if (record.region && typeof window.connectto2 === 'function') window.connectto2(record.region);
            if (record.mode && typeof window.connectto3 === 'function') window.connectto3(record.mode);
        });
        paragraph.appendChild(link);
        log.insertBefore(paragraph, log.firstChild);
        $(paragraph).show(100);
        if (typeof window.bumpLog === 'function') window.bumpLog();
    }
    function showonceusers3returner(v: unknown) {
        return v;
    }
    /* 'NoText': no result toasts
 * a lookup of its own (auto-join.js joinSERVERfindinfo): searches this instead of #searchInput
 * and adds no line to the search log, so the player's search box and results stay as they are */
    function getSNEZServers(ifcalled?: string, term?: string) {
        var lookup = term == null ? null : String(term);
        var purpose: 'search' | 'lookup' = lookup == null ? 'search' : 'lookup';
        /* the query, read once: the request sends it and the reply is matched with it (an edit of
         * the box before the socket opened or before the reply changed them: #146 LM-SEARCH-03) */
        var query = lookup != null ? lookup : String($('#searchInput').val() || '').trim();
        var generation = ++snezClientGeneration;
        var previous = activeSnezClients[purpose];
        /* A transport failure is not an authoritative empty players list. The same
         * terminal callback also settles a superseded owner (after it is no longer current). */
        function settleFailure(owner: LmSnezClient) {
            var callback = owner.onCloseCallback;
            owner.onCloseCallback = null;
            owner.onDataReady = null;
            owner.disconnect();
            if (typeof callback === 'function') callback();
        }
        var client: LmSnezClient = {
            server: 'wss://api.legendmod.ml/lm-ws',
            ws: null,
            isOpen: false,
            generation: generation,
            onOpenCallback: null,
            onCloseCallback: null,
            onDataReady: null,
            isCurrent: function () {
                return activeSnezClients[purpose] === client && client.generation === generation;
            },
            connect: function () {
                if (!client.isCurrent()) return;
                var socket: WebSocket;
                try { socket = new WebSocket(client.server); }
                catch (error) { console.warn('[SNEZ] WebSocket creation failed:', error); settleFailure(client); return; }
                client.ws = socket;
                socket.onopen = function () {
                    if (!client.isCurrent() || client.ws !== socket) return;
                    client.isOpen = true;
                    client.send({ type: 'search', data: query });
                    if (client.isCurrent() && client.ws === socket && typeof client.onOpenCallback === 'function') client.onOpenCallback();
                };
                socket.onclose = function () {
                    if (!client.isCurrent() || client.ws !== socket) return;
                    settleFailure(client);
                };
                socket.onerror = function (error) {
                    if (!client.isCurrent() || client.ws !== socket) return;
                    console.warn('[SNEZ] WebSocket error:', error);
                    settleFailure(client);
                };
                socket.onmessage = function (event) {
                    if (!client.isCurrent() || client.ws !== socket) return;
                    client.onMessage(event);
                };
            },
            disconnect: function () {
                var socket = client.ws;
                client.ws = null;
                client.isOpen = false;
                if (!socket) return;
                socket.onopen = null; socket.onclose = null; socket.onerror = null; socket.onmessage = null;
                try { socket.close(); } catch (error) { console.warn('[SNEZ] WebSocket close failed:', error); }
            },
            onMessage: function (event) {
                if (!client.isCurrent() || !event || typeof event.data !== 'string') return;
                var packet: { type?: unknown, data?: unknown } | null;
                try { packet = JSON.parse(event.data); }
                catch (error) { console.warn('[SNEZ] Invalid packet JSON:', error); return; }
                if (!packet || typeof packet.type !== 'string') return;
                if (packet.type === 'ping') { client.send({ type: 'pong' }); return; }
                if (packet.type === 'players_list') client.updatePlayers(packet.data);
            },
            updatePlayers: function (rawData) {
                if (!client.isCurrent()) return client;
                var data = rawData;
                if (typeof data === 'string') {
                    try { data = JSON.parse(data); }
                    catch (error) { console.warn('[SNEZ] Invalid players_list JSON:', error); settleFailure(client); return client; }
                }
                if (!Array.isArray(data)) { settleFailure(client); return client; }
                var searchValue = query;
                var results: LmSnezRecord[] = [];
                var malformedMatch = false;
                for (var playerIndex = 0; playerIndex < data.length; playerIndex++) {
                    /* a players_list entry: any JSON value (the test below keeps the objects) */
                    var player: { nickname?: unknown, server?: unknown } | null = data[playerIndex];
                    if (!player || typeof player !== 'object') continue;
                    var nickname = String(player.nickname || '');
                    var server = String(player.server || '');
                    var matchesNickname = searchValue.length > 0 && nickname.toLowerCase().indexOf(searchValue.toLowerCase()) !== -1;
                    var matchesServer = searchValue.length >= 4 && server.indexOf(searchValue) !== -1;
                    if (!matchesNickname && !matchesServer) continue;
                    var record = parseSnezPlayerRecord(player);
                    if (!record) { malformedMatch = true; continue; }
                    results.push(record);
                    if (lookup == null) appendSafeSnezLog(record);
                }
                /* A matching record without a usable destination is not proof of absence. */
                if (malformedMatch && ifcalled === 'NoText') { settleFailure(client); return client; }
                window.showonceusers3 = results.length;
                if (results.length > 0 && ifcalled == null) toastr.info(window._lmxT('lmx.ex.resultFound'));
                if (results.length === 0 && ifcalled == null) toastr.warning(window._lmxT('lmx.ex.notFound'));
                client.finish(results);
                return client;
            },
            finish: function (results) {
                if (!client.isCurrent()) return;
                var callback = client.onDataReady;
                client.onDataReady = null;
                client.disconnect();
                if (typeof callback === 'function') callback(results.length, results);
            },
            send: function (data) {
                if (!client.isCurrent() || !client.ws || client.ws.readyState !== WebSocket.OPEN) return;
                try { client.ws.send(JSON.stringify(data)); }
                catch (error) { console.warn('[SNEZ] Send failed:', error); if (client.isCurrent()) settleFailure(client); }
            }
        };
        activeSnezClients[purpose] = client;
        window.client2 = client;
        if (previous) settleFailure(previous);
        return client;
    }
    LM.server.presenceSkinURL   = _lmPresenceSkinURL;
    LM.server.startRelay        = SNEZServers;
    LM.server.searchRelay       = getSNEZServers;
    LM.server.parseServer       = parseSnezServer;
    LM.server.parsePlayerRecord = parseSnezPlayerRecord;
    LM.server.appendSafeLog     = appendSafeSnezLog;
    if (typeof window._lmPresenceSkinURL !== 'function')    window._lmPresenceSkinURL    = _lmPresenceSkinURL;
    if (typeof window.SNEZServers !== 'function')           window.SNEZServers           = SNEZServers;
    if (typeof window.normalizeSnezText !== 'function')     window.normalizeSnezText     = normalizeSnezText;
    if (typeof window.parseSnezServer !== 'function')       window.parseSnezServer       = parseSnezServer;
    if (typeof window.parseSnezPlayerRecord !== 'function') window.parseSnezPlayerRecord = parseSnezPlayerRecord;
    if (typeof window.appendSafeSnezLog !== 'function')     window.appendSafeSnezLog     = appendSafeSnezLog;
    if (typeof window.getSNEZServers !== 'function')        window.getSNEZServers        = getSNEZServers;
    if (typeof window.showonceusers3returner !== 'function') window.showonceusers3returner = showonceusers3returner;
})();
