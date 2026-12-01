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

    /** @type {LmModules} */ var LM = window.LM = window.LM || {};
    LM.server = LM.server || {};

    /** a search result (parseSnezPlayerRecord)
     * @typedef {{ nickname: string, token: string, region: string, mode: string, country: string }} LmSnezRecord */
    /** the search client of getSNEZServers (window.client2)
     * @typedef {{ server: string, ws: WebSocket | null, isOpen: boolean, generation: number, ifcalled: string | undefined,
     *   onOpenCallback: (() => void) | null, onCloseCallback: (() => void) | null, onMessageCallback: unknown,
     *   onDataReady: ((count: number, results: LmSnezRecord[]) => void) | null,
     *   isCurrent(): boolean, connect(): void, disconnect(): void, onMessage(event: MessageEvent): void, isEmpty(obj: unknown): boolean,
     *   updatePlayers(rawData: unknown): LmSnezClient, finish(results: LmSnezRecord[]): void, send(data: unknown): void }} LmSnezClient */
    /** @type {LmSnezClient | null} */
    var activeSnezClient = null;
    var snezClientGeneration = 0;
    var presenceStarted = false;

    function _lmPresenceSkinURL() {
        var settings = window.defaultmapsettings;
        if (!settings || settings.hideSkinUrl || settings.streamMode) return '';
        /* skinURLBefore: kept on it by ui/leaderboard-skins.js while a fake skin is shown */
        var profile = /** @type {LmProfileBefore} */ (window.ogarcopythelb);
        var app = window.application;
        var list = window.profiles;
        if ((!profile || typeof profile.skinURL !== 'string') && app && list) profile = list[app.selectedProfile];
        var input = /** @type {HTMLInputElement | null} */ (document.getElementById('skin'));
        var raw = profile && typeof profile.skinURL === 'string'
            ? (typeof profile.skinURLBefore === 'string' ? profile.skinURLBefore : profile.skinURL)
            : input && input.value;
        var resolver = window.LMSkinResolver;
        /** @param {string | null | undefined} value */
        function usable(value) {
            if (typeof value !== 'string') return '';
            value = value.trim();
            if (!value || value.length > 500) return '';
            try {
                var u = new URL(value);
                if (u.protocol !== 'https:' || u.username || u.password) return '';
                return u.href.length <= 500 ? u.href : '';
            } catch (e) { return ''; }
        }
        /** @param {string | null | undefined} value */
        function resolved(value) {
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
        /** @type {ReturnType<typeof setInterval> | null} */
        var uiWaitTimer = null;
        /** @type {ReturnType<typeof setTimeout> | null} */
        var reconnectTimer = null;
        var onUILoaded = /** @param {(params: unknown) => void} callback @param {unknown} params */ function (callback, params) {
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

        /** @param {string | null | undefined} tag */
        function _lmTagHash(tag) {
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

        /** the presence sent to the relay (agarioUID, AID, agarioLEVEL: untyped window values)
         * @type {{ nickname: string | null, server: string | null, tag: string | null, tagPlain: string | null, hidecountry: boolean,
         *   isPlaying: boolean, AID: unknown, agarioUID: unknown, agarioLEVEL?: unknown, userfirstname: string, userlastname: string, skinURL: string }} */
        var state = {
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
            skinURL: ''
        };
        /* Consent covers the exact displayed name, not future mutations of the profile object. */
        var /** @type {{ profile: unknown, first: string, last: string } | null} */ nameConsent = null, /** @type {HTMLInputElement | null} */ nameCheckbox = null;

        function currentNameProfile() {
            var m = window.master, p = m && m._lmMonitorProfile;
            return p && m.accessToken && p.token === m.accessToken && p.provider === m.context && (p.first || p.last) ? p : null;
        }
        function syncNamePermission() {
            var p = currentNameProfile();
            if (!p || !nameConsent || nameConsent.profile !== p ||
                nameConsent.first !== (p.first || '') || nameConsent.last !== (p.last || '')) nameConsent = null;
            if (nameCheckbox) {
                nameCheckbox.disabled = !p;
                nameCheckbox.checked = !!nameConsent;
            }
            return nameConsent ? p : null;
        }
        function installNamePermission() {
            var anchor = document.getElementById('UserProfileName');
            if (anchor && nameCheckbox && anchor.contains(nameCheckbox)) return;
            // A removed or replaced control cannot continue to authorize sharing invisibly.
            nameConsent = null;
            if (nameCheckbox && nameCheckbox.parentElement) nameCheckbox.parentElement.remove();
            nameCheckbox = null;
            if (!anchor) return;
            var label = document.createElement('label');
            label.style.display = 'block';
            label.style.fontSize = '11px';
            label.style.fontWeight = 'normal';
            nameCheckbox = document.createElement('input');
            nameCheckbox.type = 'checkbox';
            nameCheckbox.id = 'lmMonitorShareName';
            label.appendChild(nameCheckbox);
            label.appendChild(document.createTextNode(' Share my Google/Facebook name with the private Player Monitor (may be retained in player history).')); // i18n-ok: privacy consent notice
            var checkbox = nameCheckbox;
            checkbox.addEventListener('change', function () {
                if (suspended || nameCheckbox !== checkbox) return;
                var p = checkbox.checked ? currentNameProfile() : null;
                nameConsent = p ? { profile: p, first: p.first || '', last: p.last || '' } : null;
                socket.updateDetails();
            });
            anchor.appendChild(label);
            syncNamePermission();
        }

        var elements = { nickname: 'nick', server: 'server-token', tag: 'clantag', reconnectButton: 'server-reconnect' };
        /** @type {ReturnType<typeof setTimeout> | null} */
        var retryTimer = null;
        var presenceDirty = true;
        /** @type {{ server: string, client: WebSocket | null, _retryDelay?: number, _updateIntervalId?: ReturnType<typeof setInterval>,
         *   connect(): void, reconnect(): void, updateServerDetails(): void, updateDetails(force?: unknown): void,
         *   send(msg: unknown): boolean, onMessage(message: MessageEvent): void }} */
        var socket = {
            server: 'wss://api.legendmod.ml/lm-ws',
            client: null,
            connect: function () {
                if (suspended || socket.client || retryTimer !== null) return;
                /** @type {WebSocket} */
                var ws;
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
                    presenceDirty = !id || !socket.send({ id: id, type: 'update_details', data: state });
                } catch (e) {
                    // Restricted storage must not interrupt the update loop or publish an incomplete packet.
                    presenceDirty = true;
                }
            },
            updateDetails: function (force) {
                if (suspended) return;
                var nick = /** @type {HTMLInputElement | null} */ (document.getElementById(elements.nickname));
                var servertemp = (window.realmode != null && window.region != null)
                    ? 'live-arena-' + $('#server-token').val() + '.agar.io&r=' + $('#region').val() + '&m=' + window.realmode
                    : 'live-arena-' + $('#server-token').val() + '.agar.io';
                var tag = /** @type {HTMLInputElement | null} */ (document.getElementById(elements.tag));
                if (!nick || !tag) return;
                installNamePermission();
                var name = syncNamePermission();
                /* names only with the "share my name" checkbox ticked: no stored or profile fallback */
                var first = name ? (name.first || '') : '';
                var last  = name ? (name.last || '') : '';
                var skin = _lmPresenceSkinURL();
                var tagHash = _lmTagHash(tag.value);
                var hideCountry = !!(window.defaultmapsettings && window.defaultmapsettings.hidecountry);
                var isPlaying = !!(window.ogario && window.ogario.play);
                if (force === true || state.nickname !== nick.value ||
                    state.server !== servertemp ||
                    state.tag !== tagHash ||
                    state.tagPlain !== tag.value ||
                    state.isPlaying != isPlaying ||
                    state.agarioLEVEL !== window.agarioLEVEL ||
                    state.agarioUID !== (window.agarioUID || null) ||
                    state.AID !== (window.agarioID || null) ||
                    state.hidecountry !== hideCountry ||
                    state.userfirstname !== first ||
                    state.userlastname !== last ||
                    state.skinURL !== skin) {
                    state.nickname      = nick.value;
                    state.server        = servertemp;
                    state.tag           = tagHash;
                    state.tagPlain      = tag.value;
                    state.hidecountry   = hideCountry;
                    state.agarioLEVEL   = window.agarioLEVEL;
                    state.agarioUID     = window.agarioUID || null;
                    state.AID           = window.agarioID || null;
                    state.isPlaying     = isPlaying;
                    state.userfirstname = first;
                    state.userlastname  = last;
                    state.skinURL       = skin;
                    presenceDirty = true;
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
                    var data = JSON.parse(message.data);
                    if (data.type === 'ping') socket.send({ type: 'pong' });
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

        /** @param {string | null} value */
        function usableSessionID(value) {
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
        /** @param {string} cname */
        function getCookie(cname) {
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

    /** @param {string | null | undefined} value @param {number} maxLength */
    function normalizeSnezText(value, maxLength) {
        value = String(value == null ? '' : value).replace(/[\u0000-\u001F\u007F]/g, '').trim();
        if (value.length > maxLength) value = value.substring(0, maxLength);
        return value;
    }

    /** @param {string | null | undefined} serverValue */
    function parseSnezServer(serverValue) {
        var server = normalizeSnezText(serverValue, 500);
        var result = { token: '', region: '', mode: '' };
        if (!server) return null;
        /* the presence string updateDetails sends: 'live-arena-' + token + '.agar.io' [+ '&r=' + region + '&m=' + mode];
           the token can be packed, host:port, host/path or a whole wss:// arena address */
        var presence = server.match(/^live-arena-(.+?)\.agar\.io(?=&r=|&m=|$)/);
        if (presence && /^(wss?:\/\/)?[A-Za-z0-9._:\/-]{1,200}$/.test(presence[1])) {
            result.token = presence[1];
            var rest = server.slice(presence[0].length);
            if (rest && typeof window.getParameterByName === 'function') {
                result.region = normalizeSnezText(window.getParameterByName('r', rest), 50);
                result.mode   = normalizeSnezText(window.getParameterByName('m', rest), 50);
            }
            return result;
        }
        try {
            var parsedUrl = new URL(server.indexOf('://') === -1 ? 'wss://' + server : server);
            var host = parsedUrl.hostname;
            var arenaMatch = host.match(/^live-arena-([A-Za-z0-9._-]+)\.agar\.io$/i);
            result.token = arenaMatch ? arenaMatch[1] : host;
            result.region = normalizeSnezText(parsedUrl.searchParams.get('r'), 50);
            result.mode   = normalizeSnezText(parsedUrl.searchParams.get('m'), 50);
        } catch (error) {
            var fallbackMatch = server.match(/live-arena-([A-Za-z0-9._-]+)\.agar\.io/i);
            if (!fallbackMatch) return null;
            result.token = fallbackMatch[1];
            if (typeof window.getParameterByName === 'function') {
                result.region = normalizeSnezText(window.getParameterByName('r', server), 50);
                result.mode   = normalizeSnezText(window.getParameterByName('m', server), 50);
            }
        }
        if (!result.token || result.token.length > 200 || !/^[A-Za-z0-9._:-]+$/.test(result.token)) return null;
        return result;
    }

    /** @param {any} player a players_list entry (relay server data) @returns {LmSnezRecord | null} */
    function parseSnezPlayerRecord(player) {
        if (!player || typeof player !== 'object') return null;
        var serverInfo = parseSnezServer(player.server);
        if (!serverInfo) return null;
        var country = 'un';
        if (player.hidecountry !== true && player.extra && player.extra.ip_info &&
            typeof player.extra.ip_info.country === 'string' && /^[A-Za-z]{2}$/.test(player.extra.ip_info.country)) {
            country = player.extra.ip_info.country.toLowerCase();
        }
        return {
            nickname: normalizeSnezText(player.nickname, 100),
            token: serverInfo.token,
            region: serverInfo.region,
            mode: serverInfo.mode,
            country: country
        };
    }

    /** @param {LmSnezRecord | null} record */
    function appendSafeSnezLog(record) {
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
        link.dataset.region = record.region;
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

    /** @param {unknown} v */
    function showonceusers3returner(v) {
        return v;
    }

    /** @param {string} [ifcalled] 'NoText': no result toasts
     * @param {string} [term] a lookup of its own (auto-join.js joinSERVERfindinfo): searches this instead of #searchInput
     *   and adds no line to the search log, so the player's search box and results stay as they are */
    function getSNEZServers(ifcalled, term) {
        var lookup = term == null ? null : String(term);
        var generation = ++snezClientGeneration;
        if (activeSnezClient) activeSnezClient.disconnect();

        /** @type {LmSnezClient} */
        var client = {
            server: 'wss://api.legendmod.ml/lm-ws',
            ws: null,
            isOpen: false,
            generation: generation,
            ifcalled: ifcalled,
            onOpenCallback: null,
            onCloseCallback: null,
            onMessageCallback: null,
            onDataReady: null,
            isCurrent: function () {
                return activeSnezClient === client && client.generation === snezClientGeneration;
            },
            connect: function () {
                if (!client.isCurrent()) return;
                /** @type {WebSocket} */
                var socket;
                try { socket = new WebSocket(client.server); }
                catch (error) { console.warn('[SNEZ] WebSocket creation failed:', error); return; }
                client.ws = socket;
                socket.onopen = function () {
                    if (!client.isCurrent() || client.ws !== socket) return;
                    client.isOpen = true;
                    client.send({ type: 'search', data: lookup != null ? lookup : String($('#searchInput').val() || '') });
                    if (typeof client.onOpenCallback === 'function') client.onOpenCallback();
                };
                socket.onclose = function () {
                    if (client.ws === socket) { client.ws = null; client.isOpen = false; }
                    if (client.isCurrent() && typeof client.onCloseCallback === 'function') client.onCloseCallback();
                };
                socket.onerror = function (error) {
                    if (!client.isCurrent()) return;
                    console.warn('[SNEZ] WebSocket error:', error);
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
                var packet;
                try { packet = JSON.parse(event.data); }
                catch (error) { console.warn('[SNEZ] Invalid packet JSON:', error); return; }
                if (!packet || typeof packet.type !== 'string') return;
                if (packet.type === 'ping') { client.send({ type: 'pong' }); return; }
                if (packet.type === 'players_list') client.updatePlayers(packet.data);
            },
            isEmpty: function (obj) {
                if (obj === undefined || obj === null) return true;
                if (typeof obj === 'string' || Array.isArray(obj)) return obj.length === 0;
                if (typeof obj === 'object') return Object.keys(obj).length === 0;
                return false;
            },
            updatePlayers: function (rawData) {
                if (!client.isCurrent()) return client;
                var data = rawData;
                if (typeof data === 'string') {
                    try { data = JSON.parse(data); }
                    catch (error) { console.warn('[SNEZ] Invalid players_list JSON:', error); client.finish([]); return client; }
                }
                if (!Array.isArray(data)) { client.finish([]); return client; }
                var searchValue = lookup != null ? lookup : String($('#searchInput').val() || '');
                /** @type {LmSnezRecord[]} */
                var results = [];
                for (var playerIndex = 0; playerIndex < data.length; playerIndex++) {
                    var player = data[playerIndex];
                    if (!player || typeof player !== 'object') continue;
                    var nickname = String(player.nickname || '');
                    var server = String(player.server || '');
                    var matchesNickname = searchValue.length > 0 && nickname.toLowerCase().indexOf(searchValue.toLowerCase()) !== -1;
                    var matchesServer = searchValue.length >= 4 && server.indexOf(searchValue) !== -1;
                    if (!matchesNickname && !matchesServer) continue;
                    var record = parseSnezPlayerRecord(player);
                    if (!record) continue;
                    results.push(record);
                    if (lookup == null) appendSafeSnezLog(record);
                }
                window.showonceusers3 = results.length;
                showonceusers3returner(window.showonceusers3);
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
                catch (error) { console.warn('[SNEZ] Send failed:', error); }
            }
        };

        activeSnezClient = client;
        window.client2 = client;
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
