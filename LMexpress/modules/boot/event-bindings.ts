// @ts-check
/* UI, HUD, search, copy, nickname/EasterEgg & server connection event bindings.
 * Extracted cleanly from initializeLM in LMexpress.js (L5955-6529).
 *
 * Depends on: server/*, ui/*, settings/*, utils/*
 */
(function () {
    'use strict';
    if (window._lmBootEventBindingsLoaded) return;
    window._lmBootEventBindingsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    var xT = window._lmxT || String;
    /* the menu, search HUD, easter egg and copy tool owners of modules/ui, called through LM.ui (their
     * window aliases, window.hideMenu, showMenu2 ..., stay for scripts) */
    function callUi(name: 'showMenu' | 'hideMenu' | 'showSearchHud' | 'hideSearchHud' | 'showBotNameHud' | 'openBleedMod' |
        'openRotatingMod' | 'StartEditGameNames' | 'ContinueEditGameNames' | 'StopEditGameNames') {
        var fn = LM.ui && LM.ui[name];
        if (typeof fn === 'function') fn();
    }
    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    function bindLeaderboardCopyAndServerButtons() {
        $('#copySIPBtn').mouseenter(function () {
            ($('#dropDown3')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
            $('#copySIPBtn').text(xT('pack.token'));
            if ($('#clantag').val() !== '') ($('#dropDown2')[0] as HTMLElement).style.setProperty('display', 'block', 'important');
            else ($('#dropDown')[0] as HTMLElement).style.setProperty('display', 'block', 'important');
        });
        $('#leaderboard-menu').mouseleave(function () {
            ($('#dropDown')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
            ($('#dropDown2')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
            ($('#dropDown3')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
            $('#copySIPBtn').text(xT('pack.copy'));
        });

        var copyLb = function () {
            if (window.application && typeof window.application.copyLb === 'function') window.application.copyLb();
            else if (typeof window.copy === 'function') window.copy($('#leaderboard-positions').text());
        };
        $('#copyLBBtn').click(copyLb);
        $('#copyLBBtn2').click(copyLb);

        $('#lastIPBtn').click(function () {
            window.lastIP = window.lmUtil.lsGet('lastIP'); /* null when the storage is blocked */
            if (window.lastIP) {
                $('#server-token').val(window.lastIP);
                $('#server-join').click();
                setTimeout(function () {
                    if ($('#server-token').val() !== window.lastIP) {
                        toastr.error(window.Premadeletter31).css('width', '210px');
                    }
                }, 1000);
            }
        });
        $('#checkServerBots').click(function () {
            callUi('hideMenu');
            callUi('showBotNameHud');
        });

        $('#copyIPBtn').click(function () {
            var qv = (LM.server && LM.server.queryValue) || String;   /* one query value each (#146 LM-SEARCH-11) */
            var q = window.searchSip != null
                ? 'https://agar.io/?r=' + qv(window.region) + '&m=' + qv(window.realmode) + '&search=wss://' + qv(window.searchSip)
                : 'https://agar.io/?r=' + qv($('#region').val()) + '&m=' + qv(window.realmode) + '&search=wss://' + qv(window.currentIP);
            if (typeof window.copy === 'function') window.copy(q);
        });

        /** @param {boolean} withPass */
        function buildSipUrl(withPass: boolean) {
            /* the token is one query value (server-search.js queryValue): a private address with its
             * own ?a=1&b=2 lost b in the copied link (#146 LM-SEARCH-11) */
            var qv = (LM.server && LM.server.queryValue) || String;
            var token = qv($('#server-token').val());
            var passPart = withPass ? '&pass=' + encodeURIComponent($('#clantag').val()) : '';
            if (window.realmode === ':party') return 'https://agar.io/?sip=' + token + passPart;
            if (window.realmode != null && (withPass || window.region != null)) {
                var base = (typeof window._lmOnLegendWebsite === 'function' && window._lmOnLegendWebsite())
                    ? 'https://agar.io/play?sip='
                    : 'https://agar.io/?sip=';
                return base + token + passPart + '&r=' + qv($('#region').val()) + '&m=' + qv(window.realmode);
            }
            return 'https://agar.io/?sip=' + token + passPart;
        }

        $('#copySIPBtn').click(function () {
            if (typeof window._lmRoomCopyLink === 'function' && window._lmRoomCopyLink()) return;
            window.CopyTkPwLb2 = buildSipUrl(false);
            if (typeof window.copy === 'function') window.copy(window.CopyTkPwLb2);
        });
        $('#copySIPandPass').click(function () {
            if (typeof window._lmRoomCopyLink === 'function' && window._lmRoomCopyLink()) return;
            window.CopyTkPwLb2 = buildSipUrl(true);
            if (typeof window.copy === 'function') window.copy(window.CopyTkPwLb2);
        });
        $('#copySIPPassLB').click(function () {
            var roomUrl = typeof window._lmRoomShareFor === 'function' ? window._lmRoomShareFor() : '';
            if (roomUrl) {
                window.CopyTkPwLb2 = roomUrl;
                if (typeof window.copyToClipboardAll === 'function') window.copyToClipboardAll();
                return;
            }
            window.CopyTkPwLb2 = buildSipUrl(true);
            if (typeof window.copyToClipboardAll === 'function') window.copyToClipboardAll();
        });

        $('#message').click(function () { $('#message').focus(); });
        $('#reconnectBtn').click(function () { $('#server-reconnect').click(); });
        $('#reconnectBtn').mouseenter(function () {
            ($('#dropDown')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
            ($('#dropDown2')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
            $('#copySIPBtn').text(xT('pack.copy'));
        });
    }

    /* the relay search the search button started and has not settled: its cancel (one at a time) */
    var pendingRelaySearch: (() => void) | null = null;
    function cancelRelaySearch() {
        var cancel = pendingRelaySearch;
        pendingRelaySearch = null;
        if (cancel) cancel();
    }

    function bindSearchHandlers() {
        $('#searchInput').bind('paste', /** @param {{ originalEvent: { clipboardData: DataTransfer } }} e jQuery's event (a paste always has clipboardData) */ function (e: { originalEvent: { clipboardData: DataTransfer } }) {
            if (!window.searching) {
                var pastedData = e.originalEvent.clipboardData.getData('text');
                $('#searchInput').val(pastedData);
                $('#searchInput').select();
                $('#searchBtn').click();
            }
        });

        $('#searchBtn').click(function () {
            if (!window.searching) {
                /* a new search (a link, an address or a name) replaces the relay search still pending:
                 * its fallback no longer starts the old query's server search (#146 LM-SEARCH-01) */
                cancelRelaySearch();
                var q = String($('#searchInput').val() || '').trim();
                var ql = q.toLowerCase();
                var isLink = ql.indexOf('agar.io/#') >= 0 || ql.indexOf('ws://') === 0 || ql.indexOf('wss://') === 0 ||
                    ql.indexOf('sip=') >= 0 || ql.indexOf('search=') >= 0 || /^[0-9.]+:[0-9]+$/.test(ql);
                if (q && isLink) {
                    if (typeof window.searchHandler === 'function') window.searchHandler(q);
                    return;
                }
                if (typeof window.getSNEZServers !== 'function') {   /* snez-relay.js did not load: the server search */
                    if (q && typeof window.searchHandler === 'function') window.searchHandler(q);
                    return;
                }
                /* the relay searches q (snez-relay.js reads the box once, now) */
                var client = window.getSNEZServers();
                var settled = false;
                var timer: ReturnType<typeof setTimeout> | null = null;
                /* one outcome: the relay's list, the fallback, or a cancel (the HUD closed, a new search) */
                var settle = function () {
                    if (settled) return false;
                    settled = true;
                    if (timer !== null) { clearTimeout(timer); timer = null; }
                    if (pendingRelaySearch === cancel) pendingRelaySearch = null;
                    return true;
                };
                var cancel = function () {
                    if (!settle()) return;
                    client.onDataReady = null;
                    client.onCloseCallback = null;
                    client.disconnect();
                };
                /* no list within 8 s (an open socket that never answers too: #146 LM-SEARCH-02) or the
                 * socket closed first: the server search of server-search.js, once */
                var fallback = function () {
                    if (!settle()) return;
                    /* a newer relay search replaced this client: that search reports */
                    if (!client.isCurrent()) return;
                    client.onDataReady = null;
                    client.onCloseCallback = null;
                    client.disconnect();
                    if (window.toastr) toastr.warning(xT('lmx.ex.searchServerDown'));
                    if (q && typeof window.searchHandler === 'function') window.searchHandler(q);
                };
                client.onDataReady = function () { settle(); };
                client.onCloseCallback = fallback;
                pendingRelaySearch = cancel;
                timer = setTimeout(fallback, 8000);
                client.connect();
            } else {
                $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
                clearInterval(window.timerId);
                window.searching = false;
                toastr.error(esc(window.Premadeletter32) + '!').css('width', '210px');
            }
        });

        $('#searchInput').keyup(/** @param {{ keyCode: number }} event jQuery's event */ function (event: { keyCode: number }) {
            if (event.keyCode === 13) $('#searchBtn').click();
        });
        $('#closeBtn').click(function () {
            /* closing the HUD cancels the relay search too: its fallback started a server search with
             * server hops after the HUD was gone (#146 LM-SEARCH-01) */
            cancelRelaySearch();
            if (window.searching) {
                clearInterval(window.timerId);
                window.searching = false;
                $('#searchSpan>i').removeClass('fa fa-times').addClass('fa fa-search');
            }
            callUi('hideSearchHud');
            callUi('showMenu');
        });
        $('#searchShortcut').mouseenter(function () {
            $('#dropDown').hide();
            $('#dropDown3').show(100);
            $('#copySIPBtn').text(xT('pack.copy'));
        });
        $('#searchHud').css('pointer-events', 'auto');
        $('#searchShortcut').click(function () {
            callUi('hideMenu');
            $('#regioncheck').val($('#region').val());
            $('#gamemodecheck').val($('#gamemode').val());
            callUi('showSearchHud');
            $('#searchInput').focus().select();
        });
    }

    function bindNickAndControls() {
        $('#nick').blur(function () {
            window.previousnickname = $('#nick').val();
            /* a full or blocked storage threw here and skipped the reserved-nick notice */
            window.lmUtil.lsSet('previousnickname', String(window.previousnickname));
            if (window.animatedskins) {
                for (var animatedkey in window.animatedskins) {
                    if (animatedkey === $('#nick').val()) {
                        toastr.info(xT('lmx.ex.nickReserved', ["<font color='yellow'><b>", '</b></font>']));
                    }
                }
            }
            if (window.clickedname === 'YES' && typeof window.fancyCount2 === 'function' && window.fancyCount2($('#nick').val()) >= 16) {
                toastr.warning('<b>[' + esc(window.Premadeletter123) + ']:</b> ' + esc(window.Premadeletter2) + ':<br>' + esc($('#nick').val()));
            }
            if ($('#nick').val() === 'EasterEgg1') {
                toastr.info(window.Premadeletter3).css('width', '210px');
                $('#nick').val('Easter Egg');
                $('.btn.btn-play-guest.btn-success.btn-needs-server').click();
                callUi('openBleedMod');
            } else if ($('#nick').val() === 'EasterEgg2') {
                toastr.info(window.Premadeletter4).css('width', '210px');
                $('#nick').val('Easter Egg');
                $('.btn.btn-play-guest.btn-success.btn-needs-server').click();
                callUi('openRotatingMod');
            } else if ($('#nick').val() === 'EasterEgg3') {
                toastr.info(esc(window.Premadeletter5) + ',<br>' + esc(window.Premadeletter6) + '<a target="_blank" href="https://github.com/jimboy3100">https://github.com/jimboy3100</a>');
                $('#nick').val('Video');
                if (typeof window.openvidmod === 'function') window.openvidmod();
            }
        });

        $('#nick').on('input', function () {
            if (typeof window.fancyCount2 !== 'function') return;
            if (window.fancyCount2($('#nick').val()) > 15) {
                while (window.fancyCount2($('#nick').val()) > 15) {
                    $('#nick').val(($('#nick').val() as string).slice(0, -1)); /* #nick is an <input>: val() is a string */
                }
            }
        });

        $(document).keyup(/** @param {{ which: number }} event jQuery's event */ function (event: { which: number }) {
            if (event.which === 8) {
                if (!$(document.activeElement).is('input, textarea, select, [contenteditable], [contenteditable] *')) {
                    $('#searchShortcut').click();
                }
            }
        });

        $('#Cutnames').click(/** @returns {number | void} jQuery handler: the value is ignored */ function (): number | void {
            if (typeof window.CutNameConflictwithMessageFunction === 'function') window.CutNameConflictwithMessageFunction();
            if (window.checkedGameNames === 0) {
                callUi('StartEditGameNames');
                return (window.checkedGameNames = 2);
            } else if (window.checkedGameNames === 1) {
                callUi('ContinueEditGameNames');
                return (window.checkedGameNames = 2);
            } else if (window.checkedGameNames === 2) {
                callUi('StopEditGameNames');
                return (window.checkedGameNames = 1);
            }
        });

        $('#VoiceBtn').click(function () {
            var currentIP2 = String($('#server-token').val() || '');
            var pass2 = String($('#clantag').val() || '');
            setTimeout(function () { $('#VoiceBtn').focusout(); }, 100);
            /* without a tag the room is the server token itself, if it is a plain room name; a token
             * that is a whole server address (wss://..., a region the short token cannot pack) made a
             * broken talky.io link, so it is hashed like a tagged room */
            if (pass2 === '' && /^[A-Za-z0-9._-]+$/.test(currentIP2)) {
                window.semiurl2 = currentIP2;
                window.url2 = 'https://talky.io/' + window.semiurl2;
                window.open(window.url2, '_blank');
                return;
            }
            /* the clan tag is the team's password: talky.io gets a room named after a SHA-256 of
             * server + tag (the same room for the whole team), never the tag itself */
            var subtle = window.crypto && window.crypto.subtle;
            if (!subtle || typeof TextEncoder !== 'function') { console.warn('[LM] voice chat: no SHA-256 in this page'); return; }
            /* opened now, in the click: a window opened after the hash would be a blocked popup */
            var win = window.open('', '_blank');
            subtle.digest('SHA-256', new TextEncoder().encode(currentIP2 + '\n' + pass2)).then(function (buf) {
                var hex = '', b = new Uint8Array(buf);
                for (var i = 0; i < 16; i++) hex += ('0' + b[i].toString(16)).slice(-2);
                window.semiurl2 = 'lm-' + hex;
                window.url2 = 'https://talky.io/' + window.semiurl2;
                if (win && !win.closed) { try { win.opener = null; } catch (e) { } win.location.href = window.url2; }
                else window.open(window.url2, '_blank');
            }, function () { if (win) win.close(); });
        });

        $('#clantag').css('width', '95.5px');
        $('#nick').css('width', '171px');

        $('.btn.btn-block.btn-success.btn-export').click(function () {
            setTimeout(function () {
                if (window.LegendSettingsfirstclicked === 'false') {
                    if (typeof window.LegendSettingsfirst === 'function') window.LegendSettingsfirst();
                    return (window.LegendSettingsfirstclicked = 'true');
                }
                $('#export-settings-btn').click();
                return false;
            }, 100);
        });

        $('*[data-itr="page_play"]').click(function () {
            if (String($('#server-token').val() || '').indexOf('/el-room/') === -1) {
                /* a full or blocked storage threw out of the Play click (window.lastIP not set) */
                window.lmUtil.lsSet('lastIP', $('#server-token').val());
            }
            return (window.lastIP = $('#server-token').val());
        });

        $('#HideAllBthn').tooltip({ title: function () { return xT('lmx.ex.hideAllTip'); }, placement: 'bottom' });

        $('#SHOSHOBtn').click(/** @this {HTMLElement} */ function (this: HTMLElement) {
            var checked = $(this).attr('aria-pressed') !== 'true';
            $(this).attr('aria-pressed', String(checked)).toggleClass('active', checked);
            /* the saved choice ('true' / 'false', read back as text by boot-state.js) is best effort: a full
             * or blocked storage (lsSet) no longer stops the row and its label after the button changed */
            if (checked) {
                window.lmUtil.lsSet('SHOSHOBtn', 'true');
                $('#shortcuts-hud').show();
                $(this).html('<i class="fa fa-puzzle-piece"></i>' + esc(window.Premadeletter43));
            } else {
                window.lmUtil.lsSet('SHOSHOBtn', 'false');
                $('#shortcuts-hud, #images-hud, #scripting-hud, #msgcommands-hud, #yt-hud').hide();
                $(this).html('<i class="fa fa-puzzle-piece"></i>' + esc(window.Premadeletter42));
                /* its rows close through panel-toggles.js, which also resets their flags: one press reopens a row */
                var ui = /** @type {{ hidePanel?: (name: string) => void, PANELS?: Record<string, unknown> }} */ ((LM.ui || {}) as { hidePanel?: (name: string) => void, PANELS?: Record<string, unknown> });
                if (ui.hidePanel && ui.PANELS) Object.keys(ui.PANELS).forEach(ui.hidePanel);
            }
        });

        $('#HideAllBthn').click(/** @this {HTMLElement} */ function (this: HTMLElement) {
            var checked = $(this).attr('aria-pressed') !== 'true';
            $(this).attr('aria-pressed', String(checked)).toggleClass('active', checked);
            var hudSel = '#shortcuts-hud,#exp-bar,#time-hud,#leaderboard-hud,#minimap-hud,#stats-hud,#top5-hud,#target-hud,#target-panel-hud';
            /* the shortcuts row and HUD elements whose settings were turned off during Hide All stay off (#146 LM-SOFT-HUD-02 / RA-19-05) */
            var noRow = $('#SHOSHOBtn').attr('aria-pressed') !== 'true' ? '#shortcuts-hud' : '';
            if (checked) {
                window._lmHiddenHuds = $(hudSel).filter(/** @this {HTMLElement} */ function (this: HTMLElement) { return $(this).css('display') !== 'none'; });
                $(hudSel).hide();
                $(this).html('<i class="fa fa-exclamation-triangle"></i>' + esc(window.Premadeletter48));
            } else {
                var hiddenSels: string[] = [];
                if (noRow) hiddenSels.push(noRow);
                var ms = typeof window.defaultmapsettings !== 'undefined' ? window.defaultmapsettings : null;
                if (ms) {
                    if (ms.showTop5 === false) hiddenSels.push('#top5-hud');
                    if (ms.showMiniMap === false) hiddenSels.push('#minimap-hud');
                    if (ms.showStats === false) hiddenSels.push('#stats-hud');
                    if (ms.showTime === false) hiddenSels.push('#time-hud');
                    if (ms.showTargeting === false) hiddenSels.push('#target-hud', '#target-panel-hud');
                }
                var skipSel = hiddenSels.join(',');
                if (window._lmHiddenHuds) {
                    (skipSel ? window._lmHiddenHuds.not(skipSel) : window._lmHiddenHuds).show();
                    window._lmHiddenHuds = null;
                    $(this).html('<i class="fa fa-exclamation-triangle"></i>' + esc(window.Premadeletter49));
                } else {
                    var fallback = ['#shortcuts-hud', '#exp-bar', '#leaderboard-hud', '#minimap-hud', '#stats-hud', '#top5-hud', '#target-panel-hud', '#target-hud']
                        .filter(function (s) { return hiddenSels.indexOf(s) < 0; }).join(',');
                    if (fallback) $(fallback).show();
                    $(this).html('<i class="fa fa-exclamation-triangle"></i>' + esc(window.Premadeletter49));
                }
            }
        });

        $('#OpenuserScripts').click(function () {
            $('#main-menu, #skins-panel, #quick-menu, #exp-bar').hide();
            $('#userscripts').show();
        });
    }

    function bindServerConnectionHooks() {
        /* window.core.disconnect with this wrapper's mark (set below: it is wrapped once) */
        var coreDisconnect: ((() => void) & { _lmExpressWrapped?: boolean }) | null = window.core && typeof window.core.disconnect === 'function' ? window.core.disconnect : null;
        if (coreDisconnect && !coreDisconnect._lmExpressWrapped) {
            var originalCoreDisconnect = coreDisconnect;
            var wrappedCoreDisconnect = /** @this {unknown} */ function (this: unknown) {
                if (typeof window.adres === 'function') window.adres(null, $('#gamemode').val(), $('#region').val());
                if (typeof window.pauseVideos === 'function') window.pauseVideos();
                /* it takes no arguments */
                return originalCoreDisconnect.call(this);
            };
            (wrappedCoreDisconnect as typeof wrappedCoreDisconnect & { _lmExpressWrapped?: boolean })._lmExpressWrapped = true;
            window.core.disconnect = wrappedCoreDisconnect;
        }
        $('#server-reconnect').click(function () {
            setTimeout(function () {
                if (typeof window.adres === 'function') window.adres(null, $('#gamemode').val(), $('#region').val());
            }, 100);
        });
        $('#gamemode').off('change.lmAddress').on('change.lmAddress', function () {
            setTimeout(function () {
                if (typeof window.adres === 'function') window.adres(null, $('#gamemode').val(), $('#region').val());
            }, 50);
        });
        $('#region').off('change.lmAddress').on('change.lmAddress', function () {
            setTimeout(function () {
                if (typeof window.adres === 'function') window.adres(null, $('#gamemode').val(), $('#region').val());
            }, 50);
        });
        /* Join/Connect address waits are installed by app-ui-bindings, after the new
         * explicit choice cancels old launch and metadata work, before the actual join. */
    }

    LM.boot.bindEvents = function () {
        bindLeaderboardCopyAndServerButtons();
        bindSearchHandlers();
        bindNickAndControls();
        bindServerConnectionHooks();
    };
})();
