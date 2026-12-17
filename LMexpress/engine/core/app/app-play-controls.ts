// @ts-check
/* app-play-controls.js — The main controls: the skins panel, unlockButtons and setMainButtons.
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-menu-panels.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        setShowSkinsPanel() {
            if (typeof this._lmCloseMbSlotMenu === 'function') this._lmCloseMbSlotMenu();
            if (defaultmapsettings.showSkinsPanel) {
                $("#skins-panel").fadeIn(500);
            } else {
                $("#skins-panel").fadeOut(500);
            }
        },
        unlockButtons() {
            /* one writer of the menu's play buttons (#117): the play gate enables them, not while the
             * server does not work (lmMenuPlayReason), and leaves toast buttons of these classes alone */
            if (typeof lmPlayGate === 'function') {
                lmPlayGate(true);
                return;
            }
            $('.btn-play, .btn-play-guest, .btn-login-play, .btn-spectate').prop('disabled', false);
        },
        setMainButtons() {
            var app = this;
            $(document).on("click", ".btn-play", /** @this {HTMLElement} */ function (this: HTMLElement) {
                /* Toast buttons reuse these classes for styling; they are not the menu buttons. */
                if ($(this).closest('#toast-container, .toast').length) return;
                var _lmConn = window.legendmod || {}; var isLegend = _lmOnLegend(app);
                /* app.play is the play() method; the alive flag lives on legendmod.play */
                if (isLegend && _lmConn.play === true) {
                    app.hideMenu();
                    return;
                }
                app.onPlay();
            });
            $(document).on("click", ".btn-play-guest", /** @this {HTMLElement} */ function (this: HTMLElement) {
                /* Toast buttons reuse these classes for styling; they are not the menu buttons. */
                if ($(this).closest('#toast-container, .toast').length) return;
                var _lmConn = window.legendmod || {}; var isLegend = _lmOnLegend(app);
                /* app.play is the play() method; the alive flag lives on legendmod.play */
                if (isLegend && _lmConn.play === true) {
                    app.hideMenu();
                    return;
                }
                app.onPlay();
            });
            if ($(".btn-full-map-spec").length === 0) {
                /* World Spectate — same inline style as .btn-spectate needs:
                 * width:100% + margin overrides required by the parent container. */
                $(".btn-spectate").after('<button class="btn btn-warning btn-full-map-spec btn-needs-server" style="display:none; width:100%; margin-left:0; margin-top:2px; margin-bottom:5px;" ' + _lmG1a('title', 'game1.menu.worldSpectate') + '>' + _lmG1s('game1.menu.worldSpectate') + '</button>');

                /* #266 FX-UI-38: one owner of the button's visibility (_lmWorldSpecSync below): typing a server address,
                 * the connect (connectTarget) and the open (ws-client.js, window._lwUpdateWorldSpecBtn) ask it */
                window._lwUpdateWorldSpecBtn = function () { _lmWorldSpecSync(''); };
                $(document).on("input change", "#server-ws, #server-token", function () { _lmWorldSpecSync(''); });
                /* an address already in the boxes */
                _lmWorldSpecSync('');            }
            $(document).on("click", ".btn-full-map-spec", function () {
                var connUrl = legendmod.ws || (typeof app.ws === "string" ? app.ws : "") || "";
                /* the connection now is Expanding Land (as updateWorldSpecButton tells it) */
                var connEl = legendmod.serverType === "expandingland" || app.serverType === "expandingland" || _lmAddrHostIs(connUrl, ["legendmod.ml", "expanding.land"]);
                var typedTok = String($("#server-token").val() || "");
                /* the address typed in the server box, or a server address typed in the token box */
                var typed = String($("#server-ws").val() || "") || (/^wss?:\/\//.test(typedTok) ? typedTok : "");
                /* connected elsewhere (agar.io): the Expanding Land address typed, joined below
                 * (the connected server's address is not Legend: the click did nothing) */
                var gameUrl = connEl ? (connUrl || typed) : (_lmAddrHostIs(typed, ["legendmod.ml", "expanding.land"]) ? typed : "");

                if (!connEl && !gameUrl) {
                    return;
                }

                if (!gameUrl) {
                    gameUrl =
                        "wss://ffa.legendmod.ml:8080";
                }
                /* an address typed without its scheme (ffa.legendmod.ml:8080, accepted above) gets the
                 * one Connect adds (gameServerConnect): new WebSocket() threw on the raw text */
                gameUrl = app.gameServerAddress(gameUrl);

                /* Hide the menu and auto-hide food only once opcode 55 is actually sent for this
                 * connection/socket (either right away or when _lmWorldSpectateFlush sends it, #146 RA-07-04). */
                var wsLive = !!(connEl && legendmod.isSocketOpen() && legendmod._lmConnIs('live'));
                var reqSeq = legendmod._connectSeq || 0;
                var reqSock = legendmod.socket;
                var uiDone = false;
                var commitWorldSpecUi = function (conn: LmConnection) {
                    if (uiDone || !conn || conn !== legendmod) return;
                    var seqOk = wsLive ? ((conn._connectSeq || 0) === reqSeq && conn.socket === reqSock) : ((conn._connectSeq || 0) >= reqSeq && conn.ws === gameUrl);
                    if (!seqOk || conn.play || conn.serverType !== "expandingland") return;
                    if (typeof conn.isSocketOpen === "function" && !conn.isSocketOpen()) return;
                    if (typeof conn._lmConnIs === "function" && !conn._lmConnIs("live")) return;
                    uiDone = true;
                    app.hideMenu();
                    if (defaultmapsettings.autoHideFood && ogario.showFood) {
                        /* only food that is shown: food the player hid stays his (setShowFood);
                         * his choice showFood is not written (drawFood) */
                        ogario._lmFoodAutoHid = true;
                    }
                };

                if (wsLive) {
                    legendmod._lmClearWorldSpectatePending();
                    legendmod._lmWorldSpectateOnSend = commitWorldSpecUi;
                    /* the mode starts only when the 55 went out (ws-actions); refused (no key yet):
                     * the request waits for the key on this connection without hiding food/menu (#146 LM-B75 / RA-07-04) */
                    if (!legendmod._lmWorldSpectateSend()) {
                        legendmod._worldSpectatePending = true;
                        legendmod._worldSpectatePendingUrl = legendmod.ws;
                    } else {
                        commitWorldSpecUi(legendmod);
                    }
                } else {
                    legendmod._worldSpectatePending = true;
                    legendmod._worldSpectatePendingUrl = gameUrl;
                    legendmod._lmWorldSpectateOnSend = commitWorldSpecUi;

                    var gameSocket = legendmod.socket;

                    /* not on Expanding Land now: the typed server replaces the connection */
                    if (
                        !connEl ||
                        !gameSocket ||
                        gameSocket.readyState ===
                        WebSocket.CLOSING ||
                        gameSocket.readyState ===
                        WebSocket.CLOSED
                    ) {
                        if (window._lmIsRoomUrl && window._lmIsRoomUrl(gameUrl)) {
                            legendmod._worldSpectatePending = false;
                            legendmod._worldSpectatePendingUrl = null;
                            legendmod._lmWorldSpectateOnSend = null;
                            if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('rejoin');
                        } else
                        core.connect(
                            gameUrl
                        );
                    }
                }
            });
            $(document).on("click", ".btn-spectate", /** @this {HTMLElement} */ function (this: HTMLElement) {
                /* Toast buttons reuse these classes for styling; they are not the menu buttons. */
                if ($(this).closest('#toast-container, .toast').length) return;
                app.onSpectate();
            });
            $(document).on("click", "#create-party-btn-2", function () {
                app.onCreate();
            });
            $(document).on("click", "#join-party-btn-2", function () {
                _lmTokenBoxDone('#party-token, .party-token');
                app.skipServerData = true;
                app.joinParty();
                app.onJoin();
            });
            $("#closePartyAlert").click(function () {
                $("#helloContainer").attr("data-party-state", "0");
                //$("#helloContainer").attr("data-party-state", "6");
            })
            $(document).on("click", "#statsContinue2", function () {
                var isLegend = _lmOnLegend(app);
                /* a server that does not work: back to the menu, where Play says why it waits */
                if (isLegend && !(typeof lmPlayGate === 'function' && lmPlayGate(false))) {
                    // On private LW server: spawn and hide menu, same as spectate hides it
                    app.onPlay();
                } else {
                    $("#stats, #main-panel").toggle();
                }
            });
        },
    });
    /* the connection (or the one being joined) is Expanding Land (a Legend World server): Play there only hides the menu
     * while alive, Continue spawns (one test for the three buttons, #266 FX-UI-38) */
    /** @param {LmApplication} app */
    function _lmOnLegend(app: LmApplication): boolean {
        var c = window.legendmod || {};
        return c.serverType === "expandingland" || !!c.isLegendWorld || _lmAddrHostIs(app.ws, ["legendmod.ml", "expanding.land"]);
    }
    /* World Spectate is shown for Expanding Land: an address of it typed in the server boxes, the connection, or the
     * server being joined now (target: its type from connectTarget, '' when not asked from a connect). Shown, its
     * text and height again (agar.io's injection overwrites them). */
    /** @param {string} target */
    function _lmWorldSpecSync(target: string): void {
        var el = ["legendmod.ml", "expanding.land"], lm = window.legendmod || {};
        var on = target === 'expandingland' || _lmAddrHostIs($("#server-ws").val(), el) || _lmAddrHostIs($("#server-token").val(), el) ||
            (!target && (lm.serverType === "expandingland" || _lmAddrHostIs(lm.ws, el)));
        var $btn = $(".btn-full-map-spec");
        if (on) { _applyWorldSpecStyle($btn); $btn.show(); } else $btn.hide();
    }
    /* the World Spectate button's text, tooltip and the native Spectate button's height (agar.io's
     * btn-full-map-spec injection overwrites its content with glyphicon-globe and the title "Spectate") */
    /** @param {LmJq} $btn */
    function _applyWorldSpecStyle($btn: LmJq) {
        /* Match height of native Spectate button (tall due to glyphicon line-height) */
        var specH = $(".btn-spectate").outerHeight();
        $btn.html(_lmG1s('game1.menu.worldSpectate'))
            .attr("title", lmT('game1.menu.worldSpectate')).attr("data-i18n-title", 'game1.menu.worldSpectate')
            .attr("data-original-title", lmT('game1.menu.worldSpectate'));
        if (specH && specH > 0) {
            $btn.css({ "height": specH + "px", "line-height": specH + "px", "padding-top": "0", "padding-bottom": "0" });
        }
    }
    /* the page's side of a connect (the connectTarget hook of LM.connect, ws-client.js; ARCH-A8): a server
     * other than agar.io selects the Private region (and lists it); the social login buttons work only
     * on agar.io and Expanding Land (disabled, not hidden, elsewhere); Expanding Land shows Spectate and
     * World Spectate, the other servers Spectate only */
    if (window._lmHooks) window._lmHooks.on('connectTarget', function (c) {
        if (c.serverType !== 'agario') {
            if ($('#region').length && $('#region option[value="Private"]').length === 0) {
                $('#region').append('<option value="Private" data-i18n="game1.region.private">' + _lmG1e(lmT('game1.region.private')) + '</option>');
            }
            $('#region').val('Private');
            _lmSyncPrivateList(c.url);
        }
        // Provider controls follow the selected game, not the page hostname.
        var agarLogin = c.serverType === 'agario', elLogin = c.serverType === 'expandingland';
        $('.btn-fb').toggle(agarLogin).prop('disabled', !agarLogin);
        $('.btn-discord').toggle(elLogin).prop('disabled', !elLogin);
        $('.btn-gplus, #gplusLogin').toggle(agarLogin || elLogin).prop('disabled', !(agarLogin || elLogin));
        if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh(true);
        if (typeof window.lmMbAccRender === 'function') {
            // connectTarget precedes the authoritative serverType commit.
            setTimeout(function () { window.lmMbAccRender!(); }, 0);
        }
        /* the tab's visibility as the connection opens (the play gate, ws-lifecycle.js _lmNetDiagVis) */
        if (typeof c.conn._lmNetDiagVis === 'function') c.conn._lmNetDiagVis(!!document.hidden, 0);
        $(".btn-spectate").show();
        _lmWorldSpecSync(c.serverType);
    });

    if (window._lmHooks) {
        window._lmHooks.on('disconnectRequested', function (c) {
            if (c.conn !== window.legendmod) return;
            $('.btn-fb, .btn-discord, .btn-gplus, #gplusLogin').hide().prop('disabled', true);
            if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh(true);
        });
        window._lmHooks.on('connectionCloseEnd', function (c) {
            if (c.conn === window.legendmod && typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh(true);
        });
    }

    /* the main connection's play gate does not judge a hidden tab, nor one shown again 3 s ago */
    try {
        document.addEventListener('visibilitychange', function () {
            var conn = window.legendmod;
            if (conn && typeof conn._lmNetDiagVis === 'function') conn._lmNetDiagVis(!!document.hidden, performance.now());
        });
    } catch (e) { }
    window._lmCore_app_play_controls = true;
})();
