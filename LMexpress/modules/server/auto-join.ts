// @ts-check
/* Launch-parameter auto-joiners (?sip=, ?player=, ?room=, ?replay=, ?autoplayer=yes),
 * private room share links, and crowd-sourced server region/mode lookup.
 *
 * Extracted from LMexpress.js (L6612-6988).
 * Depends on: boot/boot-state.js, server/server-search.js, server/snez-relay.js,
 *             utils/clipboard.js, utils/html-escape.js, i18n/i18n-bridge.js
 */
(function () {
    'use strict';
    if (window._lmAutoJoinLoaded) return;
    window._lmAutoJoinLoaded = true;
     var LM: LmModules = window.LM = window.LM || {};
    LM.server = LM.server || {};
     var xT: typeof _lmxT = window._lmxT || String;
     var xE: typeof _lmxE = window._lmxE || String;
    var esc =  (((LM.utils && LM.utils.escapeHtml) || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return  (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]; }); }) as (s: unknown) => string); /* owner: utils/html-escape.js */
     var sipCancel: (() => void) | null = null;
     var roomTimer: ReturnType<typeof setTimeout> | null = null;
     var replayTimer: ReturnType<typeof setTimeout> | null = null;
     var playerCancel: (() => void) | null = null;
     var infoCancel: (() => void) | null = null;
     var roomPendingCode: string | null = null;
    /* the launch state (the link, ?sip=, ?player=, ?replay= ...): the frozen LM.launch of
     * boot/launch-params.js, which loads before this file on every page that has it */
    var launch: Partial<LmLaunch> = LM.launch || {};
    var launchAbandoned = false;
    function launchFailed() {
        return launchAbandoned || !!(LM.boot && (LM.boot.requiredFailed || LM.boot.initState === 'failed'));
    }
    function cancelLaunchWork() {
        launchAbandoned = true;
        supersedeLaunchWork();
        if (infoCancel) infoCancel();
    }
    /* #146 LM-B40: a newer explicit server choice (a Join or Connect that is not the launch's own,
     * app-ui-bindings.js) ends the pending launch joins (the ?sip= wait, the player search, the room and
     * replay timers): none of them connects over it later. Unlike cancelLaunchWork nothing is abandoned
     * for good: a later lookup (joinSERVERfindinfo) and launch call work as usual. */
    function supersedeLaunchWork() {
        if (sipCancel) sipCancel();
        if (roomTimer !== null) { clearTimeout(roomTimer); roomTimer = null; roomPendingCode = null; }
        if (replayTimer !== null) { clearTimeout(replayTimer); replayTimer = null; }
        if (playerCancel) playerCancel();
    }
    /* a server token as the lookup compares it: no scheme, no trailing slash, lower case (the codec's
     * canonical host:port and the typed wss://host:port are one server) */
    function tokenKey(v: unknown) {
        return String(v == null ? '' : v).trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/+$/, '').toLowerCase();
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', function (event) {
        if (!event.persisted) cancelLaunchWork();
    });
    function scheduleRoomJoin(code: string) {
        if (launchFailed() || roomPendingCode === code) return;
        if (roomTimer !== null) clearTimeout(roomTimer);
        var root = document.documentElement;
        roomPendingCode = code;
        var timer = setTimeout(function () {
            if (roomTimer !== timer) return;
            roomTimer = null; roomPendingCode = null;
            if (launchFailed() || document.documentElement !== root) return;
            if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('join', code);
        }, 1500);
        roomTimer = timer;
    }
    function _lmRoomShareFor() {
        var m = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(String(window.legendmod && window.legendmod.ws || ''));
        return m && typeof window._lmRoomShareLink === 'function' ? window._lmRoomShareLink(m[1]) : '';
    }
    function _lmRoomCopyLink() {
        var l = _lmRoomShareFor();
        if (l && typeof window.copy === 'function') window.copy(l);
        return !!l;
    }
    function joinSIPonstart1() {
        if (typeof window.realmodereturnfromStart === 'function') window.realmodereturnfromStart();
        var sipValue = window.getParameterByName('sip', launch.url);
        if (window.master) window.master.setServerToken(sipValue ? sipValue.replace('live-arena-', '').replace('.agar.io', '') : '');
        if (window.region != null && window.realmode != null) {
            window.currentIPopened = true;
            /* a Private link's m= is a Private list entry: the mode that entry plays (runtime-globals.js) */
            window.lmSetGameMode(window.region === 'Private' && typeof window._lmPrivateGameMode === 'function' ? window._lmPrivateGameMode(window.realmode) : window.realmode, 'launch');
        }
        /* an automatic start: it keeps a pending private room request (app-menu.js supersedeRoomRequest) */
        $('#server-join').trigger('click', ['lm-launch']);
    }
    function joinSIPonstart() {
        if (launchFailed() || sipCancel) return;
        if (launch.searchSip != null) {
            var _lmRoomSip = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(String(window.getParameterByName('sip', launch.url) || ''));
            if (_lmRoomSip) {
                scheduleRoomJoin(_lmRoomSip[1]);
                return;
            }
            var rawSip = window.getParameterByName('sip', launch.url);
            if (!rawSip) return;
            var sipTarget = rawSip.replace('live-arena-', '').replace('.agar.io', '');
            if (launch.realmodePS != null && window.region != null && window.region === 'Private') {
                if (window.master) window.master.setRegionCopies(window.region, ['list']);
                if (typeof window.deleteGamemode === 'function') window.deleteGamemode();
                /* after deleteGamemode: it rebuilds the Private list and selects 5001; the link's mode
                 * (m=) is shown when the list has it */
                var _lmSipMode = String(launch.realmodePS).replace(/[^0-9]/g, '');
                if (_lmSipMode && $('#gamemode option[value="' + _lmSipMode + '"]').length) $('#gamemode').val(_lmSipMode);
                /* the room window puts this back when it closes without joining (no change event here,
                 * and _lmSyncPrivateList skips an entry already shown) */
                window._lmPrivGmPrev = String($('#gamemode').val() || '');
            }
            if (sipTarget === $('#server-token').val()) return;
            var root = document.documentElement;
            var main = window.legendmod;
            var _sipRetries = 0, active = true;
             var deadline: ReturnType<typeof setTimeout> | null = null;
            function cancel() {
                if (!active) return;
                active = false;
                $(document).off('lm:serverTokenReady', _sipHandler);
                if (deadline !== null) clearTimeout(deadline);
                deadline = null;
                if (sipCancel === cancel) sipCancel = null;
            }
            function _sipHandler() {
                if (!active) return;
                if (launchFailed() || document.documentElement !== root || window.legendmod !== main) { cancel(); return; }
                if (sipTarget === $('#server-token').val()) { cancel(); return; }
                _sipRetries++;
                if (_sipRetries >= 2) {
                    cancel();
                    toastr.error(xT('lmx.ex.serverNotFound'));
                    return;
                }
                try {
                    joinSIPonstart1();
                    if (active) $(document).one('lm:serverTokenReady', _sipHandler);
                } catch (e) { cancel(); throw e; }
            }
            sipCancel = cancel;
            try {
                joinSIPonstart1();
                if ($('#server-token').val()) _sipHandler();
                else if (active) $(document).one('lm:serverTokenReady', _sipHandler);
                if (active) deadline = setTimeout(cancel, 5000);
            } catch (e) { cancel(); throw e; }
        } else if (launch.url && launch.url.includes('https://agar.io/#') === true) {
            $('#gamemode').val(':party');
            if (typeof window.realmodereturnfromStart === 'function') window.realmodereturnfromStart();
            if (typeof window.joinpartyfromconnect === 'function') {
                window.joinpartyfromconnect(String(launch.url.split('https://agar.io/#')[1] || '').split(/[?&]/)[0]);
            }
        }
    }
    function autoplayplaying() {
        $('#nick').val('LM Autoplay'); // i18n-ok: autoplay bot default nick
        /* the launch settings of an autoplay player: a session override of owner 'autoplay'
         * (setting-writer.js), never saved; lmSetAutoPlay(false) gives the player's values back (STATE-10) */
        if (typeof lmSettingsOverride === 'function') lmSettingsOverride('autoplay', {
            customSkins: false, videoSkins: false, cellPhysicsMode: 'classic', rainbowFood: false,
            virusGlow: false, borderGlow: false, showBgSectors: false, showMapBorders: false,
            showMiniMapGhostCells: false, showExtraMiniMapGuides: false, oppColors: false,
            oppRings: false, virColors: false, splitRange: false, virusesRange: false,
            teammatesInd: false, showGhostCells: false, showChatImages: false, showChatVideos: false,
            chatSounds: false, autoResp: true, top5skins: false
        });
        $('.btn.btn-play-guest.btn-success.btn-needs-server').click();
    }
    /* the record a launch's ?player= follows: the relay lists nickname and server matches of the query,
     * newest first; the first was taken, a longer nickname (AliceFan for Alice) or a server-only match
     * before the player himself (#146 LM-SEARCH-15). An exact nickname (case and spaces aside) first, else
     * the first nickname that contains it; a record that matched only by its server is no player.
     * @param {LmSnezRecord[]} results @param {string} player @returns {LmSnezRecord | null} */
    function playerRecord(results: LmSnezRecord[], player: string): LmSnezRecord | null {
        var want = String(player).trim().toLowerCase(), part: LmSnezRecord | null = null;
        if (!want) return null;
        for (var i = 0; i < results.length; i++) {
            var nick = String(results[i] && results[i].nickname || '').trim().toLowerCase();
            if (nick === want) return results[i];
            if (!part && nick.indexOf(want) !== -1) part = results[i];
        }
        return part;
    }
    function startAutoplay() {
        autoplayplaying();
        lmSetAutoPlay(true);
    }
    /* ?player= with ?autoplayer=yes: the autoplay starts on the player's server, once its join made the
     * connection (the session's lm:serverTokenReady with that server; it started at once, before the
     * lookup, on the server open then: #146 LM-SEARCH-16). Bounded: 10 s, then it starts only when the
     * session is on that server. Another server joined meanwhile, an explicit choice or a page hide
     * (playerCancel) end it without autoplay. @param {string} token @param {object} root */
    function autoplayAt(token: string, root: object) {
        var want = tokenKey(token), done = false, stop: () => void = function () { }, deadline: ReturnType<typeof setTimeout> | null = null;
        var onServer = function (t: unknown) { return !launchFailed() && document.documentElement === root && tokenKey(t) === want; };
        function cancelAutoplay() {
            if (done) return;
            done = true;
            stop();
            if (deadline !== null) clearTimeout(deadline);
            if (playerCancel === cancelAutoplay) playerCancel = null;
        }
        playerCancel = cancelAutoplay;
        var wait = LM.server && LM.server.whenServerTokenReady;
        if (typeof wait === 'function') {
            stop = wait(function (ready) {
                if (done) return;
                cancelAutoplay();
                if (onServer(ready)) startAutoplay();
            }, { allowCurrentToken: false });
        }
        if (done) return;
        deadline = setTimeout(function () {
            if (done) return;
            cancelAutoplay();
            var app = window.application;
            if (app && onServer(app.serverToken)) startAutoplay();
        }, 10000);
    }
    function joinPLAYERonstart() {
        if (launchFailed()) return;
        if (playerCancel) playerCancel();
        var autoplay = launch.autoplayplayer === 'yes';
        if (launch.searchedplayer != null && typeof window.getSNEZServers === 'function') {
            var player = launch.searchedplayer;
            $('#searchInput').val(player);
            var root = document.documentElement;
            var client: LmSnezClient = window.getSNEZServers('NoText');
            function cancelPlayer() {
                if (playerCancel !== cancelPlayer) return;
                playerCancel = null;
                client.onDataReady = null;
                client.disconnect();
            }
            playerCancel = cancelPlayer;
            client.onDataReady = /* the search records (server data) */ function (_count: number, results: LmSnezRecord[]) {
                if (playerCancel !== cancelPlayer) return;
                playerCancel = null;
                if (launchFailed() || document.documentElement !== root || launch.searchedplayer !== player || $('#searchInput').val() !== player) return;
                var record = results && results.length ? playerRecord(results, player) : null;
                /* not found: the autoplay of the launch where the page is (as without ?player=) */
                if (!record) { if (autoplay) startAutoplay(); return; }
                toastr.info(xT('lmx.ex.playerFoundConnected', [
                    "<font color='yellow'>" + esc(record.nickname) + '</font>',
                    "<font color='yellow'>" + esc(launch.searchedplayer) + '</font>'
                ]));
                /* before the join: its socket can be made (and the token said ready) inside the click */
                if (autoplay) autoplayAt(record.token, root);
                if (typeof window.connectto === 'function') window.connectto(record.token, 'lm-launch');
                if (record.region && typeof window.connectto2 === 'function') window.connectto2(record.region);
                if (record.mode && typeof window.connectto3 === 'function') window.connectto3(record.mode);
            };
            try { client.connect(); } catch (e) { cancelPlayer(); throw e; }
            return;
        }
        if (autoplay) startAutoplay();
    }
    function joinROOMonstart() {
        var roomHref = String(launch.url || window.url || location.href);
        var code = String(window.getParameterByName('room', roomHref) || '').toUpperCase().replace(/\s+/g, '');
        if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return;
        scheduleRoomJoin(code);
    }
    function joinreplayURLonstart() {
        if (launchFailed() || !launch.replayURL || replayTimer !== null) return;
        var root = document.documentElement;
        var url = launch.replayURL, start = launch.replayStart, end = launch.replayEnd;
        var timer = setTimeout(function () {
            if (replayTimer !== timer) return;
            replayTimer = null;
            if (launchFailed() || document.documentElement !== root || launch.replayURL !== url) return;
            if (typeof window.lmReplayStudio === 'function') {
                window.lmReplayStudio('url', [url, start, end]);
            }
        }, 3000);
        replayTimer = timer;
    }
    function ModeRegionregion() {
        window.realmode = $('#gamemode').val();
        if (window.master) window.master.setRegionCopies($('#region').val(), ['launch']);
        return window.realmode, window.region;
    }
    /* a server token as the search records and the token box write it, without a ws:// or wss:// */
    function sameToken(token: unknown) {
        return String(token == null ? '' : token).trim().replace(/^wss?:\/\//i, '');
    }
    function joinSERVERfindinfo() {
        if (launchFailed()) return;
        if (infoCancel) infoCancel();
        var searchedtoken = $('#server-token').val();
        if (searchedtoken && String(searchedtoken).trim().length >= 4 && typeof window.getSNEZServers === 'function') {
            /* the token is looked up on its own: the player's search box and search results stay */
            var root = document.documentElement;
            var client: LmSnezClient = window.getSNEZServers('NoText', String(searchedtoken).trim());
            function cancelInfo() {
                if (infoCancel !== cancelInfo) return;
                infoCancel = null;
                client.onDataReady = null;
                client.disconnect();
            }
            infoCancel = cancelInfo;
            client.onDataReady = /* the search records (server data) */ function (_count: number, results: LmSnezRecord[]) {
                if (infoCancel !== cancelInfo) return;
                infoCancel = null;
                if (launchFailed() || document.documentElement !== root) return;
                /* #146 LM-B41: the records are the looked-up server's: after a switch to another server
                 * (no new lookup started) they set no region, mode or address of the new one */
                if (tokenKey($('#server-token').val()) !== tokenKey(searchedtoken)) return;
                if (!results || results.length === 0) return;
                var  regionCounts: Record<string, number> = Object.create(null),  modeCounts: Record<string, number> = Object.create(null);
                var nicknameToIgnore = $('#nick').val() || '';
                /* only the players on this server vote: the relay also lists a nickname or a longer
                 * token that contains it, whose region and mode were applied here (#146 LM-SEARCH-09) */
                var wanted = sameToken(String(searchedtoken));
                for (var i = 0; i < results.length; i++) {
                    var record = results[i];
                    if (record.nickname === nicknameToIgnore || sameToken(record.token) !== wanted) continue;
                    if (record.region && record.region !== 'null' && window._lmSelectHasValue('#region', record.region)) {
                        regionCounts[record.region] = (regionCounts[record.region] || 0) + 1;
                    }
                    if (record.mode && record.mode !== 'null' && window._lmSelectHasValue('#gamemode', record.mode)) {
                        modeCounts[record.mode] = (modeCounts[record.mode] || 0) + 1;
                    }
                }
                var maxRegion = null, maxRegionCount = 0;
                for (var r in regionCounts) {
                    if (regionCounts[r] > maxRegionCount) { maxRegionCount = regionCounts[r]; maxRegion = r; }
                }
                var maxMode = null, maxModeCount = 0;
                for (var m in modeCounts) {
                    if (modeCounts[m] > maxModeCount) { maxModeCount = modeCounts[m]; maxMode = m; }
                }
                if (!maxRegion || !maxMode) return;
                window.realmode = maxMode;
                if (window.master) window.master.setRegionCopies(maxRegion, ['launch']);
                /* one query value each (server-search.js queryValue, #146 LM-SEARCH-11) */
                var qv = (LM.server && LM.server.queryValue) || String;
                if (document.URL.includes('jimboy3100.github.io')) {
                    history.pushState(launch.stateObj, 'page 2', '/play?sip=' + qv(window.currentIP));
                } else if (window.legendmod && window.legendmod.integrity) {
                    history.pushState(launch.stateObj, 'page 2', '?sip=' + qv(window.currentIP) + '&r=' + qv(maxRegion) + '&m=' + qv(maxMode));
                } else {
                    history.pushState(launch.stateObj, 'page 2', '?sip=' + qv(window.currentIP));
                }
                ModeRegionregion();
                if ($('#region').val() !== maxRegion || $('#gamemode').val() !== maxMode) {
                    var finalText = "<font color='yellow'>" +
                        xE('lmx.ex.bestChoice', [esc(maxRegion), esc(maxMode)]) +
                        '</font><br>' + xE('lmx.ex.infoChanged');
                    toastr.info(finalText).css('width', '350px');
                    if (window.master) window.master.setRegionCopies(maxRegion, ['list', 'master']);
                    $('#gamemode').val(maxMode);
                    window.lmSetGameMode(maxMode, 'best choice', ['master']);
                }
            };
            try { client.connect(); } catch (e) { cancelInfo(); throw e; }
        }
    }
    LM.server.roomShareFor         = _lmRoomShareFor;
    LM.server.roomCopyLink         = _lmRoomCopyLink;
    LM.server.joinSIPonstart       = joinSIPonstart;
    LM.server.joinPLAYERonstart    = joinPLAYERonstart;
    LM.server.joinROOMonstart      = joinROOMonstart;
    LM.server.joinreplayURLonstart = joinreplayURLonstart;
    LM.server.autoplayplaying      = autoplayplaying;
    LM.server.joinSERVERfindinfo   = joinSERVERfindinfo;
    LM.server.ModeRegionregion     = ModeRegionregion;
    LM.server.cancelLaunchWork     = cancelLaunchWork;
    LM.server.supersedeLaunchWork  = supersedeLaunchWork;
    var globals: Record<string, () => unknown> = {
        _lmRoomShareFor: _lmRoomShareFor,
        _lmRoomCopyLink: _lmRoomCopyLink,
        joinSIPonstart: joinSIPonstart,
        joinSIPonstart1: joinSIPonstart1,
        joinPLAYERonstart: joinPLAYERonstart,
        joinROOMonstart: joinROOMonstart,
        joinreplayURLonstart: joinreplayURLonstart,
        autoplayplaying: autoplayplaying,
        joinSERVERfindinfo: joinSERVERfindinfo,
        ModeRegionregion: ModeRegionregion
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
