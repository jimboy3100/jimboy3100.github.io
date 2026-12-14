// @ts-check
/* Launch-parameter auto-joiners (?sip=, ?player=, ?room=, ?replay=, ?autoplayer=yes),
 * private room share links, and crowd-sourced server region/mode lookup.
 *
 * Extracted from LMexpress.js (L6612-6988).
 * Depends on: boot/boot-state.js, server/server-search.js, server/snez-relay.js,
 *             utils/clipboard.js, utils/html-escape.js, i18n/i18n-bridge.js;
 *             at call time engine/core/stats/history-badges.js (_lmServerKey)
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
    }
    /* #146 LM-B40: a newer explicit server choice (a Join or Connect that is not the launch's own,
     * app-ui-bindings.js) ends the pending launch joins (the ?sip= wait, the player search, the room and
     * replay timers): none of them connects over it later. Unlike cancelLaunchWork nothing is abandoned
     * for good: a later lookup (joinSERVERfindinfo) and launch call work as usual. */
    /* the launch work's generation: supersedeLaunchWork moves it on, so a launch step that is still on
     * the stack (joinSIPonstart1 inside the synchronous gameModeChange of its mode write) sees that a
     * newer explicit choice owns the connection (#253 ROOT-A03-02) */
    var launchGen = 0;
    function supersedeLaunchWork() {
        launchGen++;
        if (sipCancel) sipCancel();
        if (roomTimer !== null) { clearTimeout(roomTimer); roomTimer = null; roomPendingCode = null; }
        if (replayTimer !== null) { clearTimeout(replayTimer); replayTimer = null; }
        if (playerCancel) playerCancel();
        if (infoCancel) infoCancel();
    }
    /* server tokens are compared by _lmServerKey (stats/history-badges.js): the codec's canonical
     * host:port and the typed wss://host:port are one server */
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
        var sipToken = (LM.server && LM.server.sipToken) || String;
        var gen = launchGen;
        if (window.master) window.master.setServerToken(sipValue ? sipToken(sipValue) : '');
        if (window.region != null && window.realmode != null) {
            window.currentIPopened = true;
            /* a Private link's m= is a Private list entry: the mode that entry plays (runtime-globals.js) */
            window.lmSetGameMode(window.region === 'Private' && typeof window._lmPrivateGameMode === 'function' ? window._lmPrivateGameMode(window.realmode) : window.realmode, 'launch');
        }
        /* #253 ROOT-A03-02: a gameModeChange listener chose another server (its Connect or Join superseded
         * the launch) or the launch was abandoned: this launch joins nothing over it */
        if (gen !== launchGen || launchFailed()) return;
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
            var sipToken = (LM.server && LM.server.sipToken) || String;
            var sipTarget = sipToken(rawSip);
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
    /* One player launch owns both phases: 8 s for the relay, then at most 10 s for
     * destination readiness. Only an authoritative empty result may autoplay here.
     * A newer query/choice, close, timeout or page hide cancels the entire operation. */
    function joinPLAYERonstart() {
        if (launchFailed()) return;
        if (playerCancel) playerCancel();
        var autoplay = launch.autoplayplayer === 'yes';
        if (launch.searchedplayer != null) {
            if (typeof window.getSNEZServers !== 'function') return;
            var player = launch.searchedplayer;
            $('#searchInput').val(player);
            var root = document.documentElement;
            var client: LmSnezClient = window.getSNEZServers('NoText');
            var timer: ReturnType<typeof setTimeout> | null = null;
            var stopReady: () => void = function () { };
            function clearDeadline() {
                if (timer !== null) { clearTimeout(timer); timer = null; }
            }
            function ownsPlayer() {
                return playerCancel === cancelPlayer && client.isCurrent() && !launchFailed() &&
                    document.documentElement === root && launch.searchedplayer === player && $('#searchInput').val() === player;
            }
            function cancelPlayer() {
                if (playerCancel !== cancelPlayer) return;
                playerCancel = null;
                clearDeadline();
                stopReady();
                stopReady = function () { };
                client.onDataReady = null;
                client.onCloseCallback = null;
                client.disconnect();
            }
            playerCancel = cancelPlayer;
            client.onCloseCallback = cancelPlayer;
            client.onDataReady = function (_count: number, results: LmSnezRecord[]) {
                if (!ownsPlayer()) { cancelPlayer(); return; }
                try {
                    clearDeadline();
                    client.onDataReady = null;
                    client.disconnect();
                    if (!Array.isArray(results)) { cancelPlayer(); return; }
                    var record = results.length ? playerRecord(results, player) : null;
                    if (!record) { cancelPlayer(); if (autoplay) startAutoplay(); return; }
                    if (typeof window.connectto !== 'function') { cancelPlayer(); return; }
                    toastr.info(xT('lmx.ex.playerFoundConnected', [
                        "<font color='yellow'>" + esc(record.nickname) + '</font>',
                        "<font color='yellow'>" + esc(player) + '</font>'
                    ]), '', { lmPrivate: 'server' });
                    var want = _lmServerKey(record.token);
                    var joining = true;
                    var earlyReady: string | null = null;
                    function playIfReady(ready: unknown) {
                        var app = window.application;
                        var play = ownsPlayer() && !!want && _lmServerKey(ready) === want &&
                            (!app || _lmServerKey(app.serverToken) === want);
                        cancelPlayer();
                        if (play) startAutoplay();
                    }
                    if (autoplay) {
                        var wait = LM.server && LM.server.whenServerTokenReady;
                        if (typeof wait === 'function') {
                            var stop = wait(function (ready) {
                                if (!ownsPlayer()) { cancelPlayer(); return; }
                                if (joining) { earlyReady = ready; return; }
                                playIfReady(ready);
                            }, { allowCurrentToken: false });
                            if (playerCancel === cancelPlayer) stopReady = stop;
                            else stop();
                        }
                        if (!ownsPlayer()) { cancelPlayer(); return; }
                        timer = setTimeout(function () {
                            var app = window.application;
                            playIfReady(app && app.serverToken);
                        }, 10000);
                    }
                    if (!ownsPlayer()) { cancelPlayer(); return; }
                    window.connectto(record.token, 'lm-launch');
                    if (!ownsPlayer()) { cancelPlayer(); return; }
                    if (record.region && typeof window.connectto2 === 'function') window.connectto2(record.region);
                    if (!ownsPlayer()) { cancelPlayer(); return; }
                    if (record.mode && typeof window.connectto3 === 'function') window.connectto3(record.mode);
                    joining = false;
                    if (!autoplay) cancelPlayer();
                    else if (earlyReady !== null) playIfReady(earlyReady);
                } catch (e) { cancelPlayer(); throw e; }
            };
            timer = setTimeout(cancelPlayer, 8000);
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
    /* Button joins ask after superseding the old operation and wait for the real session
     * token. Other callers look up the current session immediately. The editable draft
     * is never authority for a live application's metadata. */
    function joinSERVERfindinfo(waitForReady?: boolean) {
        if (launchFailed()) return;
        if (infoCancel) infoCancel();
        if (typeof window.getSNEZServers !== 'function') return;
        var root = document.documentElement;
        var client: LmSnezClient | null = null;
        var timer: ReturnType<typeof setTimeout> | null = null;
        var stopReady: () => void = function () { };
        function clearDeadline() {
            if (timer !== null) { clearTimeout(timer); timer = null; }
        }
        function cancelInfo() {
            if (infoCancel !== cancelInfo) return;
            infoCancel = null;
            clearDeadline();
            stopReady();
            stopReady = function () { };
            if (client) {
                client.onDataReady = null;
                client.onCloseCallback = null;
                client.disconnect();
                client = null;
            }
        }
        infoCancel = cancelInfo;
        function begin(readyToken?: string) {
            if (infoCancel !== cancelInfo) return;
            if (launchFailed() || document.documentElement !== root || typeof window.getSNEZServers !== 'function') { cancelInfo(); return; }
            clearDeadline();
            stopReady();
            stopReady = function () { };
            var app = window.application;
            var main = window.legendmod;
            var sessionToken = app && app.serverToken;
            var sessionWs = app && app.ws;
            var sequence = main && main._connectSeq;
            var searchedtoken = String((app ? sessionToken : (readyToken ?? $('#server-token').val())) || '').trim();
            var wanted = _lmServerKey(searchedtoken);
            var draftKey = _lmServerKey($('#server-token').val());
            /* The relay owns its public endpoint policy. If it is not loaded, retain
             * the conservative previous guard instead of publishing an unknown query. */
            var publicToken = LM.server && LM.server.relayPublicToken;
            if (searchedtoken.length < 4 || (typeof publicToken === 'function' ? !publicToken(searchedtoken) : /[?#]/.test(searchedtoken)) ||
                (readyToken !== undefined && _lmServerKey(readyToken) !== wanted)) { cancelInfo(); return; }
            try { client = window.getSNEZServers('NoText', searchedtoken); }
            catch (e) { cancelInfo(); throw e; }
            var owner = client;
            owner.onCloseCallback = cancelInfo;
            owner.onDataReady = function (_count: number, results: LmSnezRecord[]) {
                if (infoCancel !== cancelInfo) return;
                var valid = owner.isCurrent() && !launchFailed() && document.documentElement === root &&
                    window.application === app && window.legendmod === main &&
                    (!main || main._connectSeq === sequence) && _lmServerKey($('#server-token').val()) === draftKey &&
                    (!app || (app.serverToken === sessionToken && app.ws === sessionWs));
                cancelInfo();
                if (!valid || !results || results.length === 0) return;
                var nicknameToIgnore = $('#nick').val() || '';
                /* only the players on this server vote, and each complete record votes for its own
                 * (region, mode) pair (#146 LM-SEARCH-09 / RA-14-04): independent tallies could mix
                 * a top region from one source with a top mode from another or combine partial records */
                var votes = new Map<string, { region: string; mode: string; count: number }>();
                for (var i = 0; i < results.length; i++) {
                    var record = results[i];
                    if (record.nickname === nicknameToIgnore || _lmServerKey(record.token) !== wanted) continue;
                    if (!record.region || record.region === 'null' || !window._lmSelectHasValue('#region', record.region) ||
                        !record.mode || record.mode === 'null' || !window._lmSelectHasValue('#gamemode', record.mode)) continue;
                    var key = JSON.stringify([record.region, record.mode]);
                    var vote = votes.get(key);
                    if (vote) vote.count++;
                    else votes.set(key, { region: record.region, mode: record.mode, count: 1 });
                }
                var maxRegion: string | null = null, maxMode: string | null = null, maxCount = 0;
                for (var pair of votes.values()) {
                    if (pair.count > maxCount) {
                        maxCount = pair.count;
                        maxRegion = pair.region;
                        maxMode = pair.mode;
                    }
                }
                if (!maxRegion || !maxMode) return;
                window.realmode = maxMode;
                if (window.master) window.master.setRegionCopies(maxRegion, ['launch']);
                /* one query value each (server-search.js queryValue, #146 LM-SEARCH-11) */
                var qv = (LM.server && LM.server.queryValue) || String;
                /* The address bar can lag the confirmed session, especially while a draft is
                 * focused. Use only a matching alias; otherwise derive the existing share format. */
                var sip = window.currentIP;
                var legacyAddress = 'live-arena-' + searchedtoken + '.agar.io';
                if (app && sip !== searchedtoken && sip !== legacyAddress) {
                    sip = main && !main.integrity ? searchedtoken : legacyAddress;
                }
                if (document.URL.includes('jimboy3100.github.io')) {
                    history.pushState(launch.stateObj, 'page 2', '/play?sip=' + qv(sip));
                } else if (window.legendmod && window.legendmod.integrity) {
                    history.pushState(launch.stateObj, 'page 2', '?sip=' + qv(sip) + '&r=' + qv(maxRegion) + '&m=' + qv(maxMode));
                } else {
                    history.pushState(launch.stateObj, 'page 2', '?sip=' + qv(sip));
                }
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
            timer = setTimeout(cancelInfo, 8000);
            try { owner.connect(); } catch (e) { cancelInfo(); throw e; }
        }
        if (!waitForReady) { begin(); return; }
        var wait = LM.server && LM.server.whenServerTokenReady;
        if (typeof wait !== 'function') { cancelInfo(); return; }
        timer = setTimeout(cancelInfo, 10000);
        try {
            var stop = wait(begin, { allowCurrentToken: false });
            if (infoCancel === cancelInfo) stopReady = stop;
            else stop();
        } catch (e) { cancelInfo(); throw e; }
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
