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

    /* ---- #263 the server toolbar below the leaderboard (dom-setup.js): one popover list at a time ----
     * A row icon opens its list (Copy, Recent, Favourites, Server) and closes it again; a pick, a click outside or
     * the Hotkeys window's Close window key (Escape) closes it, the key gives the focus back to its icon. Its lists
     * are read when it opens from LMServerBrowser.quick() (the finder's saved store and current arena: no request,
     * no timer). Joins go through LMServerBrowser.join (its confirmation and rules); the copy items keep their
     * handlers below (Streamer Mode blocks the token, password and room link ones). */
    var saKind = '';
    var saOwner: HTMLElement | null = null;
    function saPop(): HTMLElement | null { return document.getElementById('lm-sa-pop'); }
    function saRows(box: Element | null, rows: LmSbQuickRow[]) {
        if (!box) return;
        box.textContent = '';
        rows.forEach(function (r) {
            var b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'menuitem');
            b.textContent = r.text;
            b.title = r.title;
            if (r.current) b.className = 'lm-sa-cur';
            if (r.join) b.setAttribute('data-sa-join', r.host);
            else b.disabled = true;
            box.appendChild(b);
        });
    }
    function saFill(kind: string, pop: HTMLElement) {
        var sb = window.LMServerBrowser;
        var q = sb && typeof sb.quick === 'function' ? sb.quick() : null;
        var sec = pop.querySelector('[data-sa-sec="' + kind + '"]');
        var list = sec ? sec.querySelector('.lm-sa-list') : null;
        if (kind === 'copy') {
            /* the password items only with a password typed (#clantag), as the old Copy menu */
            var pass = $('#clantag').val() !== '';
            ['copySIPandPass', 'copySIPPassLB'].forEach(function (id) { var b = document.getElementById(id); if (b) b.hidden = !pass; });
        } else if (kind === 'recent') {
            saRows(list, q ? q.recent : []);
        } else if (kind === 'favs') {
            var star = document.getElementById('lm-sa-star') as HTMLButtonElement | null;
            if (star) {
                star.textContent = (q && q.fav ? '★ ' : '☆ ') + xT(q && q.fav ? 'game2.sbFavRemove' : 'game2.sbFavAdd');
                star.disabled = !q || !q.canFav;
            }
            saRows(list, q ? q.favs : []);
        } else if (kind === 'info' && list) {
            var box = list;
            box.textContent = '';
            (q ? q.info : [{ text: xT('game2.unknown'), title: '' }]).forEach(function (l) {
                var d = document.createElement('div');
                d.className = 'lm-sa-line';
                d.textContent = l.text;
                if (l.title) d.title = l.title;
                box.appendChild(d);
            });
        }
    }
    function saPlace(pop: HTMLElement) {
        /* below the row; above it when the leaderboard sits low (a HUD layout) and there is more room there */
        pop.classList.remove('lm-sa-up');
        var r = pop.getBoundingClientRect(), vh = window.innerHeight || 600;
        var row = pop.parentElement ? pop.parentElement.getBoundingClientRect() : null;
        if (row && r.bottom > vh - 4 && row.top > vh - row.bottom) pop.classList.add('lm-sa-up');
    }
    function saClose(refocus: boolean) {
        var pop = saPop(), owner = saOwner;
        if (!saKind) return;
        saKind = '';
        saOwner = null;
        document.removeEventListener('pointerdown', saOutside, true);
        window.removeEventListener('keydown', saKey, true);
        if (pop) {
            pop.hidden = true;
            Array.prototype.forEach.call(pop.querySelectorAll('[data-sa-sec]'), function (s: HTMLElement) { s.hidden = true; });
        }
        if (owner) {
            owner.setAttribute('aria-expanded', 'false');
            if (refocus && owner.getClientRects().length) { try { owner.focus(); } catch (e) { } }
        }
    }
    function saOutside(e: Event) {
        var t = e.target instanceof Node ? e.target : null;
        var menu = document.getElementById('leaderboard-menu');
        if (!t || !menu || !menu.contains(t)) saClose(false);
    }
    function saKey(e: KeyboardEvent) {
        var ws = window.LMWinStack;
        if (!saKind || !(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape' || e.keyCode === 27)) return;
        e.preventDefault();
        e.stopPropagation();
        saClose(true);
    }
    function saOpen(btn: HTMLElement, byKey: boolean) {
        var kind = btn.getAttribute('data-sa-pop') || '';
        var pop = saPop();
        var again = saKind === kind;
        saClose(false);
        if (again || !pop || !kind) return;
        var sec = pop.querySelector('[data-sa-sec="' + kind + '"]') as HTMLElement | null;
        if (!sec) return;
        if (typeof $(btn).tooltip === 'function') { try { $(btn).tooltip('hide'); } catch (e) { } }
        saFill(kind, pop);
        sec.hidden = false;
        pop.hidden = false;
        saPlace(pop);
        saKind = kind;
        saOwner = btn;
        btn.setAttribute('aria-expanded', 'true');
        document.addEventListener('pointerdown', saOutside, true);
        window.addEventListener('keydown', saKey, true);
        if (byKey) {
            var first = sec.querySelector('button:not([disabled]):not([hidden])') as HTMLElement | null;
            if (first) { try { first.focus(); } catch (e) { } }
        }
    }
    function bindServerToolbar() {
        var menu = document.getElementById('leaderboard-menu');
        var found = saPop();
        if (!menu || !found) return;
        var pop: HTMLElement = found;
        Array.prototype.forEach.call(menu.querySelectorAll('[data-sa-pop]'), function (b: HTMLElement) {
            b.addEventListener('click', function (e) {
                e.preventDefault();
                saOpen(b, e.detail === 0);
                /* a pointer click gives the focus back to the game (Space must not press it again) */
                if (e.detail > 0) { try { b.blur(); } catch (e2) { } }
            });
        });
        /* the list's clicks are not the game's (no split, feed or spectator pick through it) */
        ['mousedown', 'contextmenu', 'wheel'].forEach(function (n) { pop.addEventListener(n, function (e) { e.stopPropagation(); }); });
        /* after an item's own handler (the copy and join back items keep theirs): join, star, browse, then close */
        pop.addEventListener('click', function (e) {
            var t = e.target instanceof Element ? e.target.closest('button') : null;
            if (!t || !pop.contains(t) || (t as HTMLButtonElement).disabled) return;
            var sb = window.LMServerBrowser;
            var act = t.getAttribute('data-sa-act');
            var host = t.getAttribute('data-sa-join');
            if (act === 'star') {
                if (sb && typeof sb.favCurrent === 'function') sb.favCurrent();
                saFill('favs', pop);
                return;
            }
            saClose(e.detail === 0);
            if (host && sb) sb.join(host);
            else if (act === 'browse' && sb) sb.open();
        });
    }

    function bindLeaderboardCopyAndServerButtons() {
        bindServerToolbar();

        var copyLb = function () {
            if (window.application && typeof window.application.copyLb === 'function') window.application.copyLb();
            else if (typeof window.copy === 'function') window.copy($('#leaderboard-positions').text());
        };
        $('#copyLBBtn').click(copyLb);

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
            if (typeof window.copy === 'function') window.copy(window.CopyTkPwLb2);
        });
        $('#copySIPandPass').click(function () {
            if (streamerBlocksShare()) return;
            if (typeof window._lmRoomCopyLink === 'function' && window._lmRoomCopyLink()) return;
            window.CopyTkPwLb2 = buildSipUrl(true);
            if (typeof window.copy === 'function') window.copy(window.CopyTkPwLb2);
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
