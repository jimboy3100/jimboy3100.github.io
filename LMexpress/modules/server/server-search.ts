// @ts-check
/* Server token watcher, address-bar URL state sync, connect helpers, and
 * search handlers (?sip=, ?search=, party token, IP:port, player leaderboard search).
 *
 * Extracted from LMexpress.js (L598-1234, L2696-2725, L6793-6798, L7340).
 */
(function () {
    'use strict';
    if (window._lmServerSearchLoaded) return;
    window._lmServerSearchLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.server = LM.server || {};

    var serverTokenWaitId = 0;
    /** @type {(() => void) | null} */
    var _lmAdresCancelWait: (() => void) | null = null;
    /** @type {(() => void) | null} */
    var openingCancelWait: (() => void) | null = null;

    /* the launch state (the link, ?sip=, the address bar history state): the frozen LM.launch of
     * boot/launch-params.js, which loads before this file on every page that has it */
    var launch: Partial<LmLaunch> = LM.launch || {};

    function addressFailed() {
        return !!(LM.boot && (LM.boot.requiredFailed || LM.boot.initState === 'failed'));
    }

    function cancelAddressWaits() {
        if (_lmAdresCancelWait) { _lmAdresCancelWait(); _lmAdresCancelWait = null; }
        if (openingCancelWait) { openingCancelWait(); openingCancelWait = null; }
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', function (event) {
        if (!event.persisted) cancelAddressWaits();
    });

    /** @type {typeof _lmxT} */ var xT: typeof _lmxT = window._lmxT || String;
    var esc = /** @type {(s: unknown) => string} */ (((LM.utils && LM.utils.escapeHtml) || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return /** @type {Record<string, string>} */ (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]; }); }) as (s: unknown) => string); /* owner: utils/html-escape.js */

    function enableshortcuts() {
        if ($('#IPBtn').attr('aria-pressed') === 'false') $('#IPBtn').click();
        /* Settings > HUD Show Shortcuts (#203), through the normal setter: its switch follows */
        var ms = window.defaultmapsettings, app = window.application;
        if (ms && ms.showShortcuts === false && app && typeof app.setSettings === 'function') app.setSettings('showShortcuts', true);
        /* the row is shown as the toast says: also when Show Everything is off (#203 review) */
        if (ms && ms.showEverything === false && app && typeof app.setSettings === 'function') app.setSettings('showEverything', true);
    }

    /** @param {string} sel @param {unknown} value */
    function _lmSelectHasValue(sel: string, value: unknown) {
        value = String(value);
        return $(sel + ' option').filter(/** @this {HTMLOptionElement} */ function (this: HTMLOptionElement) { return this.value === value; }).length > 0;
    }

    /** @param {(token: string) => void} callback
     * @param {{ previousToken?: unknown, allowCurrentToken?: boolean }} [options]
     * @returns {() => void} cancels the wait */
    function whenServerTokenReady(callback: (token: string) => void, options?: { previousToken?: unknown, allowCurrentToken?: boolean }): () => void {
        if (typeof callback !== 'function') return function () { };
        options = options || {};
        var expectedPreviousToken = options.previousToken == null ? null : String(options.previousToken).trim();
        var allowCurrentToken = options.allowCurrentToken !== false;
        var currentValue = String($('#server-token').val() || '').trim();

        if (allowCurrentToken && currentValue && (expectedPreviousToken === null || currentValue !== expectedPreviousToken)) {
            callback(currentValue);
            return function () { };
        }

        var active = true;
        var namespace = '.lmState' + (++serverTokenWaitId);
        /** @param {unknown} _event @param {unknown} emittedToken */
        function handler(_event: unknown, emittedToken: unknown) {
            if (!active) return;
            /* Preserve explicit empty emitted payload rather than reading unconfirmed typed DOM input;
             * missing/nullish argument keeps legacy DOM fallback. */
            var readyToken = String((emittedToken == null ? $('#server-token').val() : emittedToken) || '').trim();
            if (!readyToken) return;
            if (expectedPreviousToken !== null && readyToken === expectedPreviousToken) return;
            active = false;
            $(document).off('lm:serverTokenReady' + namespace, handler);
            callback(readyToken);
        }
        $(document).on('lm:serverTokenReady' + namespace, handler);
        return function cancelServerTokenWait() {
            if (!active) return;
            active = false;
            $(document).off('lm:serverTokenReady' + namespace, handler);
        };
    }

    /** @param {(token: string) => void} callback
     * @param {{ previousToken?: unknown, allowCurrentToken?: boolean }} [options] */
    function whenAddressTokenReady(callback: (token: string) => void, options?: { previousToken?: unknown, allowCurrentToken?: boolean }) {
        var root = document.documentElement;
        return whenServerTokenReady(function (token) {
            if (addressFailed() || document.documentElement !== root) return;
            callback(token);
        }, options);
    }

    /** @param {unknown} _info @param {string | null} [thismode] @param {string | null} [thisregion] */
    function adres(_info: unknown, thismode?: string | null, thisregion?: string | null) {
        if (addressFailed()) { cancelAddressWaits(); return; }
        if (thismode == null || thisregion == null) {
            if (typeof window.joinSERVERfindinfo === 'function') window.joinSERVERfindinfo(_info === 'lm-join');
        }
        if (_lmAdresCancelWait) {
            _lmAdresCancelWait();
            _lmAdresCancelWait = null;
        }
        if ($('#gamemode').val() !== ':party') {
            var previousServerToken = String($('#server-token').val() || '').trim();
            _lmAdresCancelWait = whenAddressTokenReady(function (readyToken) {
                _lmAdresCancelWait = null;
                var _lmRoomM = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:\?|$)/.exec(String(readyToken || ''));
                if (_lmRoomM) {
                    history.replaceState(launch.stateObj, 'page 2', (_lmOnLegendWebsite() ? '/play' : '') + '?room=' + _lmRoomM[1]);
                    return;
                }
                window.currentIP = 'live-arena-' + readyToken + '.agar.io';
                if (window.legendmod && !window.legendmod.integrity) window.currentIP = readyToken;
                if (window.realmode !== ':party') {
                    window.realmode = !thismode ? $('#gamemode').val() : thismode;
                    if (window.master) window.master.setRegionCopies(!thisregion ? $('#region').val() : thisregion, ['launch']);
                    var prefix = _lmOnLegendWebsite() ? '/play' : '';
                    /* the token is one query value: a private address with its own ?a=1&b=2 lost b (#146 LM-SEARCH-11) */
                    if (window.currentIPopened === true) {
                        history.replaceState(launch.stateObj, 'page 2', prefix + '?sip=' + _lmQv(window.currentIP) + '&r=' + _lmQv($('#region').val()) + '&m=' + _lmQv(window.realmode));
                        window.currentIPopened = false;
                        return;   /* the address callback's value is not read */
                    } else if (thismode != null && thisregion != null) {
                        history.replaceState(launch.stateObj, 'page 2', prefix + '?sip=' + _lmQv(window.currentIP) + '&r=' + _lmQv($('#region').val()) + '&m=' + _lmQv(window.realmode));
                    } else {
                        history.replaceState(launch.stateObj, 'page 2', prefix + '?sip=' + _lmQv(window.currentIP));
                        window.realmode = null;
                        if (window.master) window.master.setRegionCopies(null, ['launch']);
                        return;
                    }
                } else if (window.realmode === ':party') {
                    if (window.legendModFromWebsite) {
                        window.realmode = thismode || $('#gamemode').val();
                        return;
                    }
                    window.history.pushState(null, /** @type {string} */ ((/** @type {unknown} */ (((null)) as unknown)) as string), window.location.pathname);  /* the unused title */
                    window.location.href = 'https://agar.io/#' + $('#party-token').val();
                }
            }, { previousToken: previousServerToken, allowCurrentToken: true });
        } else {
            if (window.legendModFromWebsite) return;
            _lmAdresCancelWait = whenAddressTokenReady(function () {
                _lmAdresCancelWait = null;
                window.history.pushState(null, /** @type {string} */ ((/** @type {unknown} */ (((null)) as unknown)) as string), window.location.pathname);  /* the unused title */
                window.location.href = 'https://agar.io/#' + $('#party-token').val();
            });
        }
    }

    function LMserverbox() {
        if (typeof window.joinSIPonstart === 'function')       window.joinSIPonstart();
        if (typeof window.joinPLAYERonstart === 'function')    window.joinPLAYERonstart();
        if (typeof window.joinreplayURLonstart === 'function') window.joinreplayURLonstart();
        if (typeof window.joinROOMonstart === 'function')      window.joinROOMonstart();
    }

    /* a value for the address bar query (an & or # in it broke the link); ":" and "/" stay readable */
    /** @param {unknown} v */
    function _lmQv(v: unknown) {
        return encodeURIComponent(String(v)).replace(/%3A/gi, ':').replace(/%2F/gi, '/');
    }

    function urlIpWhenOpened() {
        if (addressFailed()) { cancelAddressWaits(); return; }
        if (openingCancelWait) openingCancelWait();
        openingCancelWait = whenAddressTokenReady(function (readyToken) {
            openingCancelWait = null;
            var _lmRoomM = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:\?|$)/.exec(String(readyToken || ''));
            if (_lmRoomM) {
                history.replaceState(launch.stateObj, 'page 2', (_lmOnLegendWebsite() ? '/play' : '') + '?room=' + _lmRoomM[1]);
                return;
            }
            window.currentIP = 'live-arena-' + readyToken + '.agar.io';
            if (window.legendmod && !window.legendmod.integrity) window.currentIP = readyToken;
            var prefix = _lmOnLegendWebsite() ? '/play' : '';
            if (launch.searchSip != null) {
                if (window.region == null) {
                    history.pushState(launch.stateObj, 'page 2', prefix + '?sip=' + _lmQv(launch.searchSip));
                } else {
                    history.pushState(launch.stateObj, 'page 2', prefix + '?sip=' + _lmQv(launch.searchSip) + '&r=' + _lmQv(window.region) + '&m=' + _lmQv(window.realmode));
                }
            } else if (launch.searchSip == null) {
                history.pushState(launch.stateObj, 'page 2', prefix + '?sip=' + _lmQv(window.currentIP) + '&r=' + _lmQv($('#region').val()) + '&m=' + _lmQv($('#gamemode').val()));
                if (window.master) window.master.setRegionCopies($('#region').val(), ['launch']);
                window.realmode = $('#gamemode').val();
            }
        });
    }

    function play() {
        $('*[data-itr="page_play"]').click();
    }

    /** @param {boolean} [fromSearchTimer] */
    function changeServer(fromSearchTimer?: boolean) {
        /* a search retry never moves a living player of ours: P1 or a multibox unit (lmMbLiving of
         * mb-players.js, the one rule; P1's play without the multibox core) (#146 LM-DEEP-SEARCH-01) */
        var alive = typeof lmMbLiving === 'function' ? lmMbLiving() > 0 : !!(window.legendmod && window.legendmod.play);
        if (fromSearchTimer && alive) {
            if (window.timerId) clearInterval(window.timerId);
            window.searching = false;
            $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
            toastr.info(xT('lmx.ex.searchStoppedPlaying')).css('width', '210px');
            return;
        }
        $('#server-reconnect').click();
        if (typeof window.appendLog === 'function') window.appendLog($('#leaderboard-positions').text());
    }

    /** @param {string} input @param {number} min @param {number} max */
    function validateNum(input: string, min: number, max: number) {
        var num = +input;
        return num >= min && num <= max && input == num.toString();
    }

    /** @param {string} input */
    function isValidIpAndPort(input: string) {
        var parts = input.split(':');
        var ip = parts[0].split('.');
        var port = parts[1];
        /* exactly IPv4:port: '1.2.3.4:443:x' was valid and searched for (#146 LM-SEARCH-05) */
        return parts.length === 2 && validateNum(port, 1, 65535) && ip.length === 4 && ip.every(function (s) { return validateNum(s, 0, 255); });
    }

    /** @param {string} token */
    function joinToken(token: string) {
        if (typeof window.appendLog === 'function') window.appendLog($('#leaderboard-positions').text());
        $('#joinPartyToken').val(token);
        $('#join-party-btn').click();
        $('#joinPartyToken').val('');
        window.currentToken = token;
        $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
    }

    /** @param {string} str */
    function searchHandler(str: string) {
        str = str.trim();
        /* An explicit WebSocket URL owns its query. Only the exact legacy wss://IPv4:port
         * spelling remains an arena scan; outer share/search links are handled below. */
        if (/^wss?:\/\//i.test(str) && !(/^wss:\/\//.test(str) && isValidIpAndPort(str.slice(6)))) {
            searchWsHandler(str);
            return;
        }
        if (_lmSearchSipHandler(str)) {
        } else if (searchIPHandler(str)) {
        } else if (searchTKHandler(str)) {
        } else if (searchWsHandler(str)) {
        } else {
            searchPlayer(str);
        }
    }

    /* a ws:// or wss:// address that is no IPv4:port (those keep the arena scan of findIP): the
     * address is connected (#server-connect, which also opens a private room), never searched for as
     * a nickname with server hops (#146 LM-SEARCH-05) @param {string} str */
    function searchWsHandler(str: string) {
        if (!/^wss?:\/\//i.test(str)) return false;
        /* Reject an invalid explicit address without treating it as a player or an outer link.
         * Do not serialize URL: the endpoint's case, escaping, path and query are significant. */
        try {
            var parsed = new URL(str);
            if (!/^wss?:\/\/[^\s\/?#\\]+/i.test(str) || /[\s\\#]/.test(str) ||
                !parsed.hostname || parsed.username || parsed.password) throw new Error('Invalid WebSocket address');
        } catch (_error) {
            toastr.error(xT('lmx.ex.serverNotFound'));
            $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
            return true;
        }
        /* gameServerAddress accepts lowercase schemes; preserve every byte after the scheme. */
        $('#server-ws').val(str.replace(/^wss?:\/\//i, function (scheme) { return scheme.toLowerCase(); }));
        $('#server-connect').click();
        $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
        if (typeof window.hideSearchHud === 'function') window.hideSearchHud();
        if (typeof window.showMenu2 === 'function') window.showMenu2();
        return true;
    }

    /* Only the legacy bare arena envelope is unwrapped. A direct endpoint's
     * path/query may itself contain "live-arena-" or ".agar.io". */
    function sipToken(value: string): string {
        var match = /^live-arena-([a-z0-9._-]+)\.agar\.io$/i.exec(value);
        return match ? match[1] : value;
    }
    /** @param {string} str */
    function _lmSearchSipHandler(str: string) {
        var sipLink = str;
        if (/^sip=/i.test(sipLink)) sipLink = '?' + sipLink;
        var sipValue = window.getParameterByName('sip', sipLink);
        if (!sipValue) return false;
        var sipR = window.getParameterByName('r', sipLink);
        var sipM = window.getParameterByName('m', sipLink);
        if (sipR && sipR !== 'Private' && $('#region').val() !== 'Private' && _lmSelectHasValue('#region', sipR)) {
            if (window.master) window.master.setRegionCopies(sipR, ['list', 'launch']);
            if (sipM && _lmSelectHasValue('#gamemode', sipM)) {
                $('#gamemode').val(sipM);
                window.realmode = sipM;
                window.currentIPopened = true;
                window.lmSetGameMode(sipM, 'sip link');
            }
        }
        if (window.master) window.master.setServerToken(sipToken(sipValue));
        $('#server-join').click();
        $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
        if (typeof window.hideSearchHud === 'function') window.hideSearchHud();
        if (typeof window.showMenu2 === 'function') window.showMenu2();
        return true;
    }

    /** @param {string} str */
    function searchTKHandler(str: string) {
        str = str.trim();
        /* a party link in any spelling of its address (http or https, www., capitals); before, only the exact
         * 'https://agar.io/#' and 'agar.io/#' joined and the rest was searched as a nickname with server hops (#229) */
        var link = /^(https?:\/\/)?(?:www\.)?agar\.io\/#(.+)$/i.exec(str);
        if (!link) return false;
        if (link[1]) joinpartyfromconnect(String(link[2]));
        else joinToken(String(link[2]));
        realmodereturn();
        $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
        if (typeof window.hideSearchHud === 'function') window.hideSearchHud();
        if (typeof window.showMenu2 === 'function') window.showMenu2();
        return true;
    }

    function realmodereturn() {
        if (window.master) window.master.setRegionCopies($('#region').val(), ['launch']);
        window.realmode = $('#gamemode').val();
        return window.realmode, window.region;
    }

    function realmodereturnfromStart() {
        if (window.master) window.master.setRegionCopies(window.getParameterByName('r', launch.url), ['launch']);
        window.realmode = window.getParameterByName('m', launch.url);
        return window.region, window.realmode;
    }

    /** @param {string} str */
    function searchIPHandler(str: string) {
        if (window.master) window.master.setRegionCopies($('#regioncheck').length ? $('#regioncheck').val() : $('#region').val(), ['launch']);
        window.realmode = $('#gamemodecheck').length ? $('#gamemodecheck').val() : $('#gamemode').val();
        try {
            var _lmSearchR = window.getParameterByName('r', str);
            var _lmSearchM = window.getParameterByName('m', str);
            if (_lmSearchR && window.master) window.master.setRegionCopies(_lmSearchR, ['launch']);
            if (_lmSearchM) window.realmode = _lmSearchM;
        } catch (e) { }
        if (typeof window.hideMenu === 'function') window.hideMenu();
        if (typeof window.showSearchHud === 'function') window.showSearchHud();
        str = str.trim();
        if (isValidIpAndPort(str)) {
            findIP(str);
        } else if (isValidIpAndPort(str.replace('wss://', ''))) {
            findIP(str.replace('wss://', ''));
        } else if (isValidIpAndPort(str.replace('agar.io/?search=wss://', ''))) {
            findIP(str.replace('agar.io/?search=wss://', ''));
        } else if (isValidIpAndPort(str.replace('https://agar.io/?search=wss://', ''))) {
            findIP(str.replace('https://agar.io/?search=wss://', ''));
        } else if (window.getParameterByName('search', str)) {
            if (window.region) {
                $('#region option').filter(/** @this {HTMLOptionElement} */ function (this: HTMLOptionElement) { return this.value === window.region; }).prop('selected', 'selected').change();
                if (!_lmOnLegendWebsite() && typeof window.getInfo === 'function') window.getInfo();
            }
            findIP(/** @type {string} */ ((window.getParameterByName('search', str)) as string).replace('wss://', '')); /* checked by the else if */
        } else {
            return false;
        }
        return true;
    }

    function showFoundServerToast() {
        toastr.info(
            esc(window.Premadeletter29) + '! </br> <button  class="btn btn-play btn-primary btn-needs-server" onclick=hideSearchHud();play(); style="margin-top: 10px;border-color: darkblue;">' +
            esc(window.Premadeletter13) + '</button><br><button class="btn btn-sm btn-warning btn-spectate btn-spectate-shortcut" onclick=hideSearchHud(); style="width: 100%;margin-top: 10px;">' +
            esc(window.Premadeletter14) + '</button>', '', { timeOut: 20000, extendedTimeOut: 20000 }
        ).css('width', '210px');
    }

    /** @param {string} searchIP */
    function findIP(searchIP: string) {
        var _lmModeOpt = window.realmode ? $('#gamemode option').filter(/** @this {HTMLOptionElement} */ function (this: HTMLOptionElement) { return this.value === window.realmode; }) : $();
        if (_lmModeOpt.length && $('#gamemode').val() !== window.realmode) _lmModeOpt.prop('selected', 'selected').change();
        if (!window.searching) {
            if ($.trim(searchIP) !== '') {
                window.searching = true;
                /* #229 F4 (owner 2026-12-13): the cancel icon while the search runs; every end, cancel and
                 * failure below puts the search icon back */
                $('#searchSpan>i').removeClass('fa fa-search').addClass('fa fa-times');
                var interval = 1800, maxTries = 8, numTries = 0, numAttempts = 0, maxAttempts = 2;
                toastr.success(esc(window.Premadeletter21) + " 'wss://" + esc(searchIP) + "'...", '', { lmPrivate: 'server' }).css('width', '210px');
                numTries++;
                if (window.currentIP === searchIP) {
                    $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                    window.searching = false;
                    showFoundServerToast();
                } else {
                    changeServer();
                    if (window.timerId) clearInterval(window.timerId);
                    window.timerId = setInterval(function () {
                        if (numAttempts === maxAttempts) {
                            numAttempts = 0;
                            numTries++;
                            toastr.success(esc(window.Premadeletter30) + ': ' + Number(numTries) + '/' + Number(maxTries)).css('width', '210px');
                            if (window.currentIP === searchIP) {
                                $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                                clearInterval(window.timerId);
                                window.searching = false;
                                showFoundServerToast();
                            } else if (numTries >= maxTries) {
                                $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                                clearInterval(window.timerId);
                                window.searching = false;
                                toastr.error(window.Premadeletter31).css('width', '210px');
                            } else {
                                changeServer(true);
                            }
                        } else {
                            numAttempts++;
                        }
                    }, interval);
                }
            }
        } else {
            $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
            clearInterval(window.timerId);
            window.searching = false;
            toastr.error(esc(window.Premadeletter32) + '!').css('width', '210px');
        }
    }

    /* the names the search looks for: P1's leaderboard rows as the server sent them (array of
     * distinct nicknames), not the shown column, which the row limit, the bot fold and Battle Royale
     * cut (#146 LM-SEARCH-13); the shown column only when no board came, parsed into rows without
     * joining distinct players into one string (RA-14-01) */
    function rankedRows(text: string, compact: boolean): string[] {
        var value = text.trim();
        if (!value) return [];
        var lines = value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (lines.length > 1 && lines.every(function (line, i) { return new RegExp('^' + (i + 1) + '\\.\\s+').test(line); })) {
            return lines.map(function (line) { return line.replace(/^\d+\.\s+/, '').trim(); }).filter(Boolean);
        }
        if (!/^1\.\s+/.test(value)) return [value];
        var re = compact ? /(\d+)\.\s+/g : /(?:^|\s)(\d+)\.\s+/g;
        var markers: Array<{ start: number; end: number }> = [];
        var expected = 1;
        var m: RegExpExecArray | null;
        while ((m = re.exec(value)) !== null) {
            if (Number(m[1]) !== expected) continue;
            markers.push({ start: m.index, end: re.lastIndex });
            expected++;
        }
        return markers.map(function (marker, i) {
            return value.slice(marker.end, i + 1 < markers.length ? markers[i + 1]!.start : value.length).trim();
        }).filter(Boolean);
    }

    function boardRows(): string[] {
        var lb = window.legendmod && window.legendmod.leaderboard;
        if (lb && lb.length) return lb.map(function (row) { return String(row && row.nick || ''); });
        return rankedRows(String($('#leaderboard-positions').text() || ''), true);
    }

    /** Distinct-row bipartite match with augmenting reassignment so one row cannot satisfy multiple
     * queried nicknames and greedy order cannot hide a valid pairing (RA-14-01). */
    function matchingRows(rows: string[], names: string[], minNamesFound: number): boolean {
        var unique = Array.from(new Set(names.filter(function (name) { return name.length > 0; })));
        if (minNamesFound <= 0) return true;
        if (unique.length < minNamesFound || rows.length < minNamesFound) return false;
        var owners = new Array<number>(rows.length).fill(-1);
        function assign(n: number, seen: Set<number>): boolean {
            for (var j = 0; j < rows.length; j++) {
                if (seen.has(j) || !rows[j]!.includes(unique[n]!)) continue;
                seen.add(j);
                if (owners[j]! < 0 || assign(owners[j]!, seen)) {
                    owners[j] = n;
                    return true;
                }
            }
            return false;
        }
        var count = 0;
        for (var i = 0; i < unique.length; i++) {
            if (assign(i, new Set<number>()) && ++count >= minNamesFound) return true;
        }
        return false;
    }

    /** @param {string} leaderboard @param {string} name */
    function foundName(leaderboard: string, name: string) {
        return matchingRows(rankedRows(leaderboard, true), [name], 1);
    }

    /** @param {string} leaderboard @param {string[]} names @param {number} minNamesFound */
    function foundNames(leaderboard: string, names: string[], minNamesFound: number) {
        return matchingRows(rankedRows(leaderboard, true), names, minNamesFound);
    }

    function searchMatches(searchString: string, rows: string[]): boolean {
        var names = Array.from(new Set(rankedRows(searchString, false)));
        return names.length > 0 && matchingRows(rows, names, Math.min(3, names.length));
    }

    /** @param {string} searchString */
    function searchPlayer(searchString: string) {
        if (!window.searching) {
            if ($.trim(searchString) !== '') {
                window.searching = true;
                /* #229 F4: the cancel icon while the search runs (as findIP) */
                $('#searchSpan>i').removeClass('fa fa-search').addClass('fa fa-times');
                var interval = 1800, maxTries = 8, numTries = 0, numAttempts = 0, maxAttempts = 2;
                toastr.success(esc(window.Premadeletter30) + " '" + esc(searchString) + "'...", '', { lmPrivate: 'server' }).css('width', '210px');
                var leaderboard = boardRows();
                var found = false;
                numTries++;
                toastr.success(esc(window.Premadeletter30) + ': ' + Number(numTries) + '/' + Number(maxTries)).css('width', '210px');
                found = searchMatches(searchString, leaderboard);

                if (found) {
                    $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                    window.searching = false;
                    showFoundServerToast();
                } else {
                    changeServer();
                    if (window.timerId) clearInterval(window.timerId);
                    window.timerId = setInterval(function () {
                        if (numAttempts === maxAttempts) {
                            numAttempts = 0;
                            leaderboard = boardRows();
                            found = searchMatches(searchString, leaderboard);
                            numTries++;
                            toastr.success(esc(window.Premadeletter30) + ': ' + Number(numTries) + '/' + Number(maxTries)).css('width', '210px');
                            if (found) {
                                $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                                clearInterval(window.timerId);
                                window.searching = false;
                                showFoundServerToast();
                            } else if (numTries >= maxTries) {
                                $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                                clearInterval(window.timerId);
                                window.searching = false;
                                toastr.error(window.Premadeletter31).css('width', '210px');
                            } else {
                                changeServer(true);
                            }
                        } else {
                            numAttempts++;
                        }
                    }, interval);
                }
            }
        } else {
            $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
            clearInterval(window.timerId);
            window.searching = false;
            toastr.error(window.Premadeletter32).css('width', '210px');
        }
    }

    /** @param {string} [thismode] */
    function joinpartyfromconnect(thismode?: string) {
        $('#party-token').val(String(thismode || $('#server').val() || '').trim());
        $('#join-party-btn-2').click();
        window.lmSetGameMode(':party', 'party join');
        return (window.realmode = ':party');
    }

    /* origin 'lm-launch': an automatic start (auto-join.js player search), passed to the Join handler
     * (app-menu.js) so it keeps a pending private room request; other callers: a new choice */
    /** @param {string} message2 @param {'lm-launch'} [origin] */
    function connectto(message2: string, origin?: 'lm-launch') {
        var check = joinOutcome(message2);
        if (window.master) window.master.setServerToken(message2);
        if (origin === 'lm-launch') $('#server-join').trigger('click', [origin]);
        else $('#server-join').click();
        check();
    }

    /** @param {string} message2 */
    function connectto1a(message2: string) {
        var check = joinOutcome(message2);
        $('#server-ws').val('wss://' + message2);
        $('#server-connect').click();
        check();
    }

    /* the "server not available" notice of a join asked by connectto / connectto1a: 1.5 s later the
     * server session's own token (application.serverToken, written when the join's socket is made) is
     * compared, not the token box, which connectto had already written and the player may be typing in
     * (a join that never started said nothing). Only the newest such join speaks, and not when another
     * server was joined meanwhile (a replaced join said its server was not available; #146 LM-SEARCH-14).
     * Without the session (a page without it) the box as before. @param {string} want @returns {() => void} */
    var joinOutcomeGen = 0;
    function sessionToken(): string | null {
        var app = window.application;
        return app && typeof app.serverToken === 'string' ? app.serverToken : null;
    }
    function joinOutcome(want: string): () => void {
        var gen = ++joinOutcomeGen, before = sessionToken();
        return function () {
            setTimeout(function () {
                if (gen !== joinOutcomeGen) return;
                var now = sessionToken();
                if (now === null) {
                    if ($('#server-token').val() != want) toastr.error(xT('lmx.ex.serverNotAvailable'));
                    return;
                }
                if (_lmServerKey(now) === _lmServerKey(want) || now !== before) return; /* stats/history-badges.js */
                toastr.error(xT('lmx.ex.serverNotAvailable'));
            }, 1500);
        };
    }

    /** @param {string} message3 */
    function connectto2(message3: string) {
        if (_lmSelectHasValue('#region', message3) && window.master) window.master.setRegionCopies(message3, ['list']);
    }

    /** @param {string} message4 */
    function connectto3(message4: string) {
        if (_lmSelectHasValue('#gamemode', message4)) $('#gamemode').val(message4);
    }

    function LegendModServerConnect() { }

    LM.server.enableshortcuts     = enableshortcuts;
    LM.server.selectHasValue      = _lmSelectHasValue;
    LM.server.whenServerTokenReady = whenServerTokenReady;
    LM.server.cancelAddressWaits  = cancelAddressWaits;
    LM.server.adres               = adres;
    LM.server.serverBox           = LMserverbox;
    LM.server.urlIpWhenOpened     = urlIpWhenOpened;
    LM.server.play                = play;
    LM.server.changeServer        = changeServer;
    LM.server.searchHandler       = searchHandler;
    LM.server.connectTo           = connectto;
    LM.server.queryValue          = _lmQv;
    LM.server.sipToken            = sipToken;

    /** @type {Record<string, (...args: never[]) => unknown>} */
    var globals: Record<string, (...args: never[]) => unknown> = {
        enableshortcuts: enableshortcuts,
        _lmSelectHasValue: _lmSelectHasValue,
        whenServerTokenReady: whenServerTokenReady,
        adres: adres,
        LMserverbox: LMserverbox,
        urlIpWhenOpened: urlIpWhenOpened,
        play: play,
        changeServer: changeServer,
        validateNum: validateNum,
        isValidIpAndPort: isValidIpAndPort,
        joinToken: joinToken,
        searchHandler: searchHandler,
        _lmSearchSipHandler: _lmSearchSipHandler,
        searchTKHandler: searchTKHandler,
        searchWsHandler: searchWsHandler,
        realmodereturn: realmodereturn,
        realmodereturnfromStart: realmodereturnfromStart,
        searchIPHandler: searchIPHandler,
        findIP: findIP,
        foundName: foundName,
        foundNames: foundNames,
        searchPlayer: searchPlayer,
        joinpartyfromconnect: joinpartyfromconnect,
        connectto: connectto,
        connectto1a: connectto1a,
        connectto2: connectto2,
        connectto3: connectto3,
        LegendModServerConnect: LegendModServerConnect
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
