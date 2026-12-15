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
    /* the menu, search HUD and easter egg owners of modules/ui, called through LM.ui (their
     * window aliases, window.hideMenu, showMenu2 ..., stay for scripts) */
    function callUi(name: 'showMenu' | 'hideMenu' | 'showSearchHud' | 'hideSearchHud' | 'showBotNameHud' | 'openBleedMod' |
        'openRotatingMod') {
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
            /* #264 DCE-07a: no server played yet (or none readable): said, as Replay Studio's "Back to game" says it */
            if (!window.lastIP && window.toastr) toastr.info(esc(xT('noPrevServer')));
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
            copyLink(q);
        });
        /* #264 DCE-07d: a copy the browser refused is told; one that worked stays silent, as before */
        function copyLink(text: string) {
            if (typeof window.copy === 'function' && !window.copy(text) && window.toastr) toastr.warning(esc(xT('game2.copyFailed')));
        }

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

        /* Streamer Mode (#195): no token, password or room link goes to the clipboard while it hides them */
        function streamerBlocksShare(): boolean {
            var s = LM.ui && LM.ui.streamer;
            if (!s || !s.isActive()) return false;
            s.notice('share');
            return true;
        }
        $('#copySIPBtn').click(function () {
            if (streamerBlocksShare()) return;
            if (typeof window._lmRoomCopyLink === 'function' && window._lmRoomCopyLink()) return;
            window.CopyTkPwLb2 = buildSipUrl(false);
            copyLink(window.CopyTkPwLb2);
        });
        $('#copySIPandPass').click(function () {
            if (streamerBlocksShare()) return;
            if (typeof window._lmRoomCopyLink === 'function' && window._lmRoomCopyLink()) return;
            window.CopyTkPwLb2 = buildSipUrl(true);
            copyLink(window.CopyTkPwLb2);
        });
        $('#copySIPPassLB').click(function () {
            if (streamerBlocksShare()) return;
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

    /* a running server search ends through its owner (server/server-search.js LM.server.search, #253 A6-05);
     * window.searching is only set by it, so without it nothing runs */
    function stopServerSearch() {
        var search = window.LM && window.LM.server && window.LM.server.search;
        if (search) search.stop();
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
                /* the running server search ends (its owner: server/server-search.js, #253 A6-05) */
                stopServerSearch();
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
            if (window.searching) stopServerSearch();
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
                toastr.warning('<b>[' + esc(window.Premadeletter123) + ']:</b> ' + esc(window.Premadeletter2) + ':<br>' + esc($('#nick').val()), '', { lmPrivate: 'account' });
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

        /* the Mini Scripts row (#195, ui/mini-scripts.js); a mouse click gives the focus back to the game,
         * so Space does not press the button again */
        $('#lm-mini-diagnostics, #lm-mini-history, #lm-mini-streamer').click(/** @this {HTMLElement} */ function (this: HTMLElement, e: { detail?: number }) {
            var ui = LM.ui || {};
            if (this.id === 'lm-mini-streamer') { if (ui.streamer) ui.streamer.toggle(); }
            else if (ui.miniScripts) ui.miniScripts.select(this.id === 'lm-mini-diagnostics' ? 'diagnostics' : 'history');
            if (e && e.detail) this.blur();
        });
        /* the row is built now: its Streamer Mode button shows the saved state (the one mode, as the eye) */
        if (LM.ui && LM.ui.streamer) LM.ui.streamer.sync();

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

        /* Show Shortcuts and Show Everything are Settings > HUD switches (#203; app-visibility.js setShortcutsRow /
         * setShowEverything): the Tools tab buttons SHOSHOBtn and HideAllBthn are gone */

        $('#OpenuserScripts').click(function () {
            /* the panels' owner (team-panels.js): Close gives back only the panels that were shown (the skins
             * panel turned off in the settings, the experience bar of a logged-out player stayed visible) */
            if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
            else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').hide();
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
