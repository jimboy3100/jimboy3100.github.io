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

    /** @type {LmModules} */ var LM = window.LM = window.LM || {};
    LM.server = LM.server || {};

    /** @type {typeof _lmxT} */ var xT = window._lmxT || String;
    /** @type {typeof _lmxE} */ var xE = window._lmxE || String;
    var esc = /** @type {(s: unknown) => string} */ ((LM.utils && LM.utils.escapeHtml) || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }); /* owner: utils/html-escape.js */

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
        var sipValue = window.getParameterByName('sip', window.url);
        $('#server-token').val(sipValue ? sipValue.replace('live-arena-', '').replace('.agar.io', '') : '');
        if (window.region != null && window.realmode != null) {
            window.currentIPopened = true;
            /* a Private link's m= is a Private list entry: the mode that entry plays (runtime-globals.js) */
            if (window.legendmod) window.legendmod.gameMode = window.region === 'Private' && typeof window._lmPrivateGameMode === 'function' ? window._lmPrivateGameMode(window.realmode) : window.realmode;
        }
        $('#server-join').click();
    }

    function joinSIPonstart() {
        if (window.searchSip != null) {
            var _lmRoomSip = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(String(window.getParameterByName('sip', window.url) || ''));
            if (_lmRoomSip) {
                setTimeout(function () {
                    if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('join', /** @type {RegExpExecArray} */ (_lmRoomSip)[1]);  /* checked just before */
                }, 1500);
                return;
            }
            /* searchSip (checked above) is this parameter of the same url (boot/boot-state.js) */
            var sipTarget = /** @type {string} */ (window.getParameterByName('sip', window.url)).replace('live-arena-', '').replace('.agar.io', '');

            if (window.realmodePS != null && window.region != null && window.region === 'Private') {
                $('#region').val(window.region);
                if (typeof window.deleteGamemode === 'function') window.deleteGamemode();
                /* after deleteGamemode: it rebuilds the Private list and selects 5001; the link's mode
                 * (m=) is shown when the list has it */
                var _lmSipMode = String(window.realmodePS).replace(/[^0-9]/g, '');
                if (_lmSipMode && $('#gamemode option[value="' + _lmSipMode + '"]').length) $('#gamemode').val(_lmSipMode);
                /* the room window puts this back when it closes without joining (no change event here,
                 * and _lmSyncPrivateList skips an entry already shown) */
                window._lmPrivGmPrev = String($('#gamemode').val() || '');
            }

            if (sipTarget === $('#server-token').val()) return;
            joinSIPonstart1();

            var _sipRetries = 0;
            var _sipHandler = function () {
                if (sipTarget === $('#server-token').val()) return;
                _sipRetries++;
                if (_sipRetries >= 2) {
                    toastr.error(xT('lmx.ex.serverNotFound'));
                    return;
                }
                joinSIPonstart1();
                $(document).one('lm:serverTokenReady', _sipHandler);
            };
            if ($('#server-token').val()) _sipHandler();
            else $(document).one('lm:serverTokenReady', _sipHandler);

            setTimeout(function () { $(document).off('lm:serverTokenReady', _sipHandler); }, 5000);
        } else if (window.url && window.url.includes('https://agar.io/#') === true) {
            $('#gamemode').val(':party');
            if (typeof window.realmodereturnfromStart === 'function') window.realmodereturnfromStart();
            if (typeof window.joinpartyfromconnect === 'function') {
                window.joinpartyfromconnect(String(window.url.split('https://agar.io/#')[1] || '').split(/[?&]/)[0]);
            }
        }
    }

    function autoplayplaying() {
        $('#nick').val('LM Autoplay'); // i18n-ok: autoplay bot default nick
        var lm5 = window.legendmod5;
        if (lm5) {
            lm5.customSkins = false;
            lm5.videoSkins = false;
            lm5.jellyPhisycs = false;
            lm5.rainbowFood = false;
            lm5.virusGlow = false;
            lm5.borderGlow = false;
            lm5.showBgSectors = false;
            lm5.showMapBorders = false;
            lm5.showMiniMapGhostCells = false;
            lm5.showExtraMiniMapGuides = false;
            lm5.oppColors = false;
            lm5.oppRings = false;
            lm5.virColors = false;
            lm5.splitRange = false;
            lm5.virusesRange = false;
            lm5.teammatesInd = false;
            lm5.showGhostCells = false;
            lm5.showChatImages = false;
            lm5.showChatVideos = false;
            lm5.chatSounds = false;
            lm5.autoResp = true;
        }
        if (window.defaultmapsettings) window.defaultmapsettings.top5skins = false;
        $('.btn.btn-play-guest.btn-success.btn-needs-server').click();
    }

    function joinPLAYERonstart() {
        if (window.searchedplayer != null && typeof window.getSNEZServers === 'function') {
            $('#searchInput').val(window.searchedplayer);
            var client = window.getSNEZServers('NoText');
            client.onDataReady = /** @param {number} count @param {any[]} results the search records (server data) */ function (count, results) {
                if (!results || results.length === 0) return;
                var record = results[0];
                toastr.info(xT('lmx.ex.playerFoundConnected', [
                    "<font color='yellow'>" + esc(record.nickname) + '</font>',
                    "<font color='yellow'>" + esc(window.searchedplayer) + '</font>'
                ]));
                if (typeof window.connectto === 'function') window.connectto(record.token);
                if (record.region && typeof window.connectto2 === 'function') window.connectto2(record.region);
                if (record.mode && typeof window.connectto3 === 'function') window.connectto3(record.mode);
            };
            client.connect();
        }
        if (window.autoplayplayer === 'yes') {
            autoplayplaying();
            window.autoPlay = true;
        }
    }

    function joinROOMonstart() {
        var code = String(window.getParameterByName('room', location.href) || '').toUpperCase().replace(/\s+/g, '');
        if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return;
        setTimeout(function () {
            if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('join', code);
        }, 1500);
    }

    function joinreplayURLonstart() {
        setTimeout(function () {
            if (window.replayURL && typeof window.lmReplayStudio === 'function') {
                window.lmReplayStudio('url', [window.replayURL, window.replayStart, window.replayEnd]);
            }
        }, 3000);
    }

    function ModeRegionregion() {
        window.realmode = $('#gamemode').val();
        window.region   = $('#region').val();
        return window.realmode, window.region;
    }

    function joinSERVERfindinfo() {
        var searchedtoken = $('#server-token').val();
        if (searchedtoken && String(searchedtoken).trim().length >= 4 && typeof window.getSNEZServers === 'function') {
            /* the token is looked up on its own: the player's search box and search results stay */
            var client = window.getSNEZServers('NoText', String(searchedtoken).trim());
            client.onDataReady = /** @param {number} count @param {any[]} results the search records (server data) */ function (count, results) {
                if (!results || results.length === 0) return;
                var /** @type {Record<string, number>} */ regionCounts = {}, /** @type {Record<string, number>} */ modeCounts = {};
                var nicknameToIgnore = $('#nick').val() || '';
                for (var i = 0; i < results.length; i++) {
                    var record = results[i];
                    if (record.nickname === nicknameToIgnore) continue;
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
                window.region   = maxRegion;
                if (document.URL.includes('jimboy3100.github.io')) {
                    history.pushState(window.stateObj, 'page 2', '/play?sip=' + window.currentIP);
                } else if (window.legendmod && window.legendmod.integrity) {
                    history.pushState(window.stateObj, 'page 2', '?sip=' + window.currentIP + '&r=' + maxRegion + '&m=' + maxMode);
                } else {
                    history.pushState(window.stateObj, 'page 2', '?sip=' + window.currentIP);
                }
                ModeRegionregion();
                if ($('#region').val() !== maxRegion || $('#gamemode').val() !== maxMode) {
                    var finalText = "<font color='yellow'>" +
                        xE('lmx.ex.bestChoice', [esc(maxRegion), esc(maxMode)]) +
                        '</font><br>' + xE('lmx.ex.infoChanged');
                    toastr.info(finalText).css('width', '350px');
                    $('#region').val(maxRegion);
                    if (window.master) window.master.region = maxRegion;
                    $('#gamemode').val(maxMode);
                    if (window.master) window.master.gameMode = maxMode;
                    if (window.legendmod) window.legendmod.gameMode = maxMode;
                }
            };
            client.connect();
        }
    }

    LM.server.roomShareFor        = _lmRoomShareFor;
    LM.server.roomCopyLink        = _lmRoomCopyLink;
    LM.server.joinSIPonstart      = joinSIPonstart;
    LM.server.joinPLAYERonstart   = joinPLAYERonstart;
    LM.server.joinROOMonstart     = joinROOMonstart;
    LM.server.joinreplayURLonstart = joinreplayURLonstart;
    LM.server.autoplayplaying     = autoplayplaying;
    LM.server.joinSERVERfindinfo  = joinSERVERfindinfo;
    LM.server.ModeRegionregion    = ModeRegionregion;

    /** @type {Record<string, Function>} */
    var globals = {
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
        if (typeof window[name] !== 'function') window[name] = globals[name];
    });
})();
