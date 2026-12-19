// @ts-check
/* app-menu-build.js — setMenu: builds the menu and binds its controls.
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-menu-controls.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var Settings = window.Settings;

    window._lmMergeDescriptors(application, {
        setMenu() {
            document.title = this.name;
            $("#mainPanel").before('<div id="exp-bar" class="agario-panel"><span class="ogicon-user"></span><div class="agario-exp-bar progress" style="transform: scale(0.9); transform-origin: center;"><span class="progress-bar-text">★★ <strong class="progress-bar-star3">0</strong></span><div class="progress-bar progress-bar-striped" style="width: 0%;"></div></div></div>' +
                '<div id="exp-bar" class="agario-panel"><div class="agario-exp-bar progress" style="transform: scale(0.9); transform-origin: center;"><span class="progress-bar-text">★★★ <strong class="progress-bar-star2">0</strong></span><div class="progress-bar progress-bar-striped2" style="width: 0%;"></div></div></div>' +
                '<div id="main-menu" class="agario-panel"><ul class="menu-tabs"><li class="start-tab active"><a href="#main-panel" class="active ogicon-home" data-toggle="tab-tooltip" title=""' +
                _lmG1a('data-original-title', 'pack.home') + _lmG1a('aria-label', 'pack.home') + '></a></li><li class="settings-tab"><a href="#og-settings" class="ogicon-cog" data-toggle="tab-tooltip" title=""' + _lmG1a('data-original-title', 'pack.settings') + _lmG1a('aria-label', 'pack.settings') + '></a></li>' +
                /* the API/Tools tab (#197): a native tab of the shared switchMenuTabs path; its look, tooltip
                 * (on the li, data-placement top) and panel id as dom-setup.js injected them, which fills
                 * the panel (buildToolsTab). Every tab takes its 16.666% from ogario.v3.css .menu-tabs li */
                '<li class="legend-tab" data-toggle="tooltip"' + _lmG1a('data-original-title', 'pack.tools') + ' data-placement="top"><a href="#legend" class="fa fa-puzzle-piece fa-lg"' + _lmG1a('aria-label', 'pack.tools') + ' style="margin-top: 2px; height: 100%; padding:12px;"></a></li>' +
                '<li class="theme-tab"><a href="#theme" class="ogicon-droplet" data-toggle="tab-tooltip" title=""' + _lmG1a('data-original-title', 'pack.theme') + _lmG1a('aria-label', 'pack.theme') + '></a></li>' +
                /* the Hotkeys tab (#197): its panel #hotkeys is filled by hotkeysSetup.setHotkeysMenu; the class
                 * hotkeys-link stays (SmallTools jumps, the settings search, accessibility) */
                '<li class="hotkeys-tab"><a href="#hotkeys" class="hotkeys-link ogicon-keyboard" data-toggle="tab-tooltip" title=""' +
                _lmG1a('data-original-title', 'pack.hotkeys') + _lmG1a('aria-label', 'pack.hotkeys') + '></a></li><li class="profile-tab"><a href="#profile" class="ogicon-user" data-toggle="tab-tooltip" title=""' + _lmG1a('data-original-title', 'pack.user') + _lmG1a('aria-label', 'pack.user') + '></a></li></ul><div id="main-panel" class="menu-panel"></div><div id="profile" class="menu-panel"></div><div id="legend" class="menu-panel"></div><div id="og-settings" class="menu-panel"><div class="submenu-panel"></div></div><div id="theme" class="menu-panel"></div><div id="hotkeys" class="menu-panel"></div></div>');
            $("#main-panel").append('<a href="#" class="quick quick-menu ogicon-menu"' + _lmG1a('aria-label', 'pack.menu') + '></a><a href="#" class="quick quick-bots ogicon-trophy" style="display: none;"' + _lmG1a('aria-label', 'game1.bots.title') + '></a><a href="#" class="quick quick-br ogicon-target" style="display: none;"' + _lmG1a('aria-label', 'pack.battleRoyale') + '></a><a href="#" class="quick quick-custom-skin ogicon-trophy" style="display: none;"></a>' +
                /* Purchase: opens and closes the Delta HUD (#quick-delta) as the bots button its HUD; shown on delt.io only (syncQuickPanels) */
                '<a href="#" class="quick quick-purchase ogicon-cart" style="display: none;"' + _lmG1a('title', 'lmx.ex.purchase') + _lmG1a('aria-label', 'lmx.ex.purchase') + '></a>' +
                '<a href="#" class="quick quick-replay ogicon-file-play"' + _lmG1a('aria-label', 'modules.replaystudio.title') + '></a>' +
                '<a href="#" class="quick quick-skins ogicon-images"' + _lmG1a('aria-label', 'pack.skins') + '></a><div id="profiles"><div id="prev-profile"' + _lmG1a('aria-label', 'modules.profile.prev') + '></div><div id="skin-preview"></div><div id="next-profile"' + _lmG1a('aria-label', 'modules.profile.next') + '></div></div>');
            $("#mainPanel div[role=form]").appendTo($("#main-panel"));
            $("#main-panel div[role=form] .form-group:first").remove();
            $("#nick").before('<input id="clantag" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.clanTagPh') + ' maxlength="10"><div class="input-group nick"></div>');
            $("#nick").appendTo($(".nick"));
            /* the eye: the one Streamer Mode (#195), its label and state set by its owner (LM.ui.streamer,
             * the same as the Mini Scripts button's), so no data-i18n-title that a language change would reset */
            $(".nick").append('<span class="input-group-btn"><button id="stream-mode" type="button" class="btn active ogicon-eye" aria-pressed="false" title="' + _lmG1e(lmT('lmx.mini.streamer.offTip')) + '"></button></span>');
            $(".nick").after('<div class="input-group skin"><input id="skin" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.skinUrlPh') + ' maxlength="150"><input type="hidden" id="color" maxlength="7" /><span class="input-group-addon"><i></i></span><span class="input-group-btn"><button id="hide-url" class="btn active ogicon-eye"' + _lmG1a('title', 'pkg.pt.hideSkinUrl') + ' style="display: none"></button></span></div>');
            /* the profile colour set as a value, not written into the HTML (a stored or imported one ran as markup) */
            $('#color').val(ogarcopythelb.color);
            $('#stream-mode').before('<button id="opennamechars" class="btn btn-info" style="background-color: transparent;" onclick="opennamechars();return false;"><i class="fa fa-language"></i></button>');
            $('#opennamechars').tooltip({
                title: function () { return lmT('game1.menu.nickFont'); },
                placement: "bottom"
            });
            /* the one entry point of the Fake / Nick-Switch Detector window and its Report as fake
             * (ui/hud-logs.js; the ReportFakesSkin forwarders of ui/skin-changer.js open it too) */
            $('#hide-url').before('<button id="openskinchanger" class="btn btn-info" style="background-color: transparent;"><i class="fa fa-wpexplorer"></i></button>');
            $('#openskinchanger').on('click', function (e) {
                e.preventDefault();
                if (window.LM && window.LM.ui && typeof window.LM.ui.openFakeDetectorModal === 'function') {
                    window.LM.ui.openFakeDetectorModal();
                }
            }).tooltip({
                title: function () { return lmT('game1.menu.fakeDetector'); },
                placement: "bottom"
            });
            $("#locationKnown, #locationUnknown").insertAfter($(".skin"));
            $("#region").before('<button class="btn btn-warning btn-server-info ogicon-cogs" style="display: none;"></button>');
            $(".btn-spectate, .btn-logout").appendTo("#agario-main-buttons");
            $("#agario-main-buttons").addClass("clearfix").before('<div id="server-info" class="form-group clearfix"><input id="server-ws" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.serverWsPh') + ' style="display: none;">' +
                '<button id="server-connect" class="btn btn-primary ogicon-redo2" style="display: none;"></button><input id="server-token" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.serverTokenPh') + '><button id="server-join" class="btn btn-success" data-itr="page_join_party">' + _lmG1e(lmT('agario.page_join_party')) + '</button></div>');
            $(".btn.btn-warning.btn-server-info.ogicon-cogs").after('<button id="server-reconnect" class="btn btn-success" style="display: inline-block; float: left; width: 11%; text-transform: capitalize;"><i class="fa fa-refresh"></i></button>');
            $("#server-join").after('<div id="ogario-party" class="clearfix"><input id="party-token" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.partyTokenPh') + '></div>');
            $(".clearfix").show();
            /* LW: show server-reconnect and leaderboard on legendmod.ml too */
            //if (window.legendModFromWebsite && !window.expandingLand) {
            //    $("#server-reconnect").hide();
            $("#ogario-party").append('<button id="join-party-btn-2" class="btn btn-success" data-itr="page_join_party">' + _lmG1e(lmT('agario.page_join_party')) + '</button><button id="create-party-btn-2" class="btn btn-primary" data-itr="page_create_party" style="display: none;">' + _lmG1e(lmT('agario.page_create_party')) + '</button>');
            $("#pre-join-party-btn:first, #join-party-btn:first, #create-party-btn:first, #leave-party-btn:first, #joinPartyToken:first, .party-icon-back:first").appendTo($("#ogario-party"));
            $("#settingsChoice, #options").appendTo($("#og-settings .submenu-panel"));
            $("#stats").appendTo($("#main-menu")).addClass("menu-panel");
            $("#statsContinue").attr("id", "statsContinue2");
            /* On expanding.land, preserve login/play buttons before
             * #mainPanel is destroyed — they live inside it in play.html */
            if (window.expandingLand) {
                $(".btn-login-play, #socialLoginContainer").appendTo("#og-main");
                $(".btn-play, .btn-play-guest").appendTo("#og-main");
            }

            /*
             * CRITICAL: Preserve the Vue mount point BEFORE #mainPanel is destroyed.
             *
             * Timeline:
             *   1. Our mod (ogario.v4.js) runs  → destroys #mainPanel
             *   2. bundle_end.js mounts Vue on `el: '#home'` (AFTER us)
             *
             * #home is inside #mainPanel.  If we destroy #mainPanel first,
             * #home is gone and Vue silently fails to mount, so #mainui-app
             * (which contains the promo buttons) is never created.
             *
             * Fix: detach #home into a hidden container on body so Vue
             * can still find and mount on it later.
             */
            var homeEl = document.getElementById('home');
            var mainuiApp = document.getElementById('mainui-app');

            /* If #mainui-app already exists (Vue already mounted), save it directly */
            if (mainuiApp) {
                mainuiApp.style.position = 'fixed';
                mainuiApp.style.left = '-10000px';
                mainuiApp.style.top = '-10000px';
                mainuiApp.style.width = '1px';
                mainuiApp.style.height = '1px';
                mainuiApp.style.overflow = 'hidden';
                mainuiApp.style.pointerEvents = 'none';
                mainuiApp.setAttribute('aria-hidden', 'true');
                document.body.appendChild(mainuiApp);

                console.log(
                    '[LM] Preserved #mainui-app (already mounted) before #mainPanel destroy'
                );
            } else if (homeEl) {
                /*
                 * Vue hasn't mounted yet. Move #home to body (hidden)
                 * so Vue can mount on it after #mainPanel is destroyed.
                 */
                homeEl.style.position = 'fixed';
                homeEl.style.left = '-10000px';
                homeEl.style.top = '-10000px';
                homeEl.style.width = '1px';
                homeEl.style.height = '1px';
                homeEl.style.overflow = 'hidden';
                homeEl.style.pointerEvents = 'none';
                homeEl.setAttribute('aria-hidden', 'true');
                document.body.appendChild(homeEl);

                console.log(
                    '[LM] Preserved #home (Vue mount point) before #mainPanel destroy'
                );
                /* #266 FX-UI-35: the observers that only logged Vue's mount are gone (the move is what matters) */
            } else {
                /*
                 * Neither #mainui-app nor #home exist yet.
                 * Create #home on body so Vue can mount on it
                 * when bundle_end.js runs later.
                 */
                var newHome = document.createElement('div');
                newHome.id = 'home';
                newHome.style.position = 'fixed';
                newHome.style.left = '-10000px';
                newHome.style.top = '-10000px';
                newHome.style.width = '1px';
                newHome.style.height = '1px';
                newHome.style.overflow = 'hidden';
                newHome.style.pointerEvents = 'none';
                newHome.setAttribute('aria-hidden', 'true');
                document.body.appendChild(newHome);
            }

            $("#mainPanel").empty().remove();
            $(".center-container").addClass("ogario-menu");
            $(".center-container").append('<div id="menu-footer" class="menu-main-color"> <a href="https://www.legendmod.ml" target="_blank">jimboy3100.github.io</a> | ' + this.escapeHTML(this.version) + ' <a href="https://www.legendmod.ml" class="release ogicon-info" target="_blank"></a></div>');
            $("#leftPanel, #rightPanel").addClass("ogario-menu").removeAttr("id");
            $(".agario-profile-panel, .agario-panel-freecoins, .agario-panel-gifting, .agario-shop-panel, #dailyquests-panel").appendTo($("#profile")).removeClass("agario-side-panel");
            /* data-i18n: LMi18n puts both texts in the chosen language on every change (#266 FX-OTHER-18) */
            $(".agario-profile-panel").after('<div id="block-warn"><span data-i18n="settings.blockWarn">' + this.escapeHTML(textLanguage['blockWarn']) + '</span><br><a href="#" id="unblock-popups" data-i18n="settings.unblockPopups">' + this.escapeHTML(textLanguage['unblockPopups']) + "</a></div>");
            $("#exp-bar").addClass("agario-profile-panel");

            $(".left-container").empty();
            //$(".agario-shop-panel").after('<div class="agario-panel ogario-yt-panel"><h5 class="menu-main-color">The Legend Mod Project</h5><div class="g-ytsubscribe" data-channelid="UCoj-ZStcJ0jLMOSK7FOBTbA" data-layout="full" data-theme="dark" data-count="default"></div></div>');

            $("#tags-container").appendTo($("#profile"));
            //$('.btn.btn-warning.btn-spectate.btn-needs-server').after('<button id="logoutbtn" onclick="logout(); return false;" class="btn btn-danger btn-logout" data-itr="page_logout">Logout</button>');
            //$(".btn-logout").appendTo($("#profile"));
            /* no Skins link here: the skins panel's "Add skins" button (#more-skins) opens the same page */
            $(".left-container").append('<div id="quick-menu" class="agario-panel agario-side-panel">' +
                //'<a href="https://www.youtube.com/watch?v=CnIfNSpCf70" class="quick-yt ogicon-youtube2" id="legendid" target="_blank" data-toggle="tab-tooltip" data-placement="left" title="Legend Promo Video"></a>' +
                '<a id="themesBtn" target="_blank" href="https://www.legendmod.ml/themes/" class="fa fa-tint" data-toggle="tab-tooltip" data-container="body" data-placement="left" title=""' + _lmG1a('data-original-title', 'game1.menu.themes') + _lmG1a('aria-label', 'game1.menu.themes') + '></a>' +
                //'<a id= "LegGoogleForm" class="fa fa-check-square-o" data-toggle="tab-tooltip" data-container="body" data-placement="left" title="" data-original-title="New Ideas & Statistics Form" onclick="legendformIframe();return false;"></a>' +
                '<a id="ModInfoQuick" href="#" role="button" class="fa fa-info" data-toggle="tab-tooltip" data-container="body" data-placement="left" title=""' + _lmG1a('data-original-title', 'game1.menu.modInfo') + _lmG1a('aria-label', 'game1.menu.modInfo') + ' onclick="openhelper();return false;"></a>' +
                (window.legendModFromWebsite ? '<a id="PrivacyLink" href="https://help.expanding.land/" target="_blank" class="fa fa-question-circle" data-toggle="tab-tooltip" data-container="body" data-placement="left" title=""' + _lmG1a('data-original-title', 'game1.menu.help') + _lmG1a('aria-label', 'game1.menu.help') + '></a>' : ''));
            //'<a id= "LegendClanDiscord" href="https://discord.gg/JUfpR9k" target="_blank" class="fa fa-globe" data-toggle="tab-tooltip" data-container="body" data-placement="left" title="" data-original-title="Legend clan Discord"></a></div>');

            // i18n-ok: the bots panel below: "browser" and ws://localhost:1337 are values to type, every other text comes from the packs
            $(".left-container").append(`<div id="quick-bots" class="agario-panel agario-side-panel"><h2 id="botsInfo"></h2>
					<h5 id="botsAuthor" class="main-color">${_lmG1s('game1.bots.title')}</h5>
					<div id="botClient" style="margin-left:15px; margin-right:15px; font-family: Tahoma; color: rgb(255, 255, 255); z-index: 9999; border-radius: var(--lm-radius,6px); min-height: 16px; min-width: 200px; background-color: rgba(2, 0, 0, 0.4);">
					<div><b>${_lmG1s('game1.bots.count')}</b>: <span id="botCount" class="label label-info pull-right">${_lmG1e(lmT('game1.bots.waiting'))}</span></div>
					<div><b>${_lmG1s('game1.bots.onServer')}</b>: <span id="botsServerPlayers" class="label label-info pull-right">${_lmG1e(lmT('game1.bots.waiting'))}</span></div>
					</div>
					<span id="statusTextBots">${_lmG1s('game1.bots.status')} <b id="userStatus" data-i18n="game1.bots.disconnected">${_lmG1e(lmT('game1.bots.disconnected'))}</b></span>
					<span id="aiTextBots" role="button" tabindex="0" aria-pressed="false" aria-disabled="true" style="opacity:0.6">${_lmG1s('game1.bots.ai')} <b id="botsAI">${_lmG1e(lmT('game1.bots.disabled'))}</b></span>
					<br>
					<input type="text" id="botsNameLM" ${_lmG1a('placeholder', 'game1.bots.namePh')} maxlength="15" spellcheck="false" style="display:inline-block;">
					<input type="number" id="botsAmount" ${_lmG1a('placeholder', 'game1.bots.amountPh')} min="0" max="20" spellcheck="false">
					<br>
					<button id="startBots" class="btn btn-primary btn" data-i18n="game1.bots.start">${_lmG1e(lmT('game1.bots.start'))}</button>
					<button id="stopBots" class="btn btn-danger" disabled data-i18n="game1.bots.stop">${_lmG1e(lmT('game1.bots.stop'))}</button>
					</div>`);
            /* Battle Royale HUD: its own panel (opens by itself on agar.io Battle Royale, see syncQuickPanels); Fill lobby uses the bots settings above */
            $(".left-container").append(`<div id="quick-br" class="agario-panel agario-side-panel" style="display:none"><h2 id="brInfo"></h2>
					<h5 id="brHudTitle" class="main-color">${_lmG1s('game2.brHudTitle')}</h5>
					<div id="brBotsSection" style="display:none;margin:8px 15px;padding:8px;border-radius:var(--lm-radius,6px);background:var(--lm-pc2,rgba(0,0,0,0.3))">
					<b style="color:var(--lm-mc,#01d9cc)"><span data-i18n="game2.brLobbyTitle">${_lmG1e(lmT('game2.brLobbyTitle'))}</span></b><br>
					<span id="brLobbyStatus" style="font-size:12px" data-i18n="game2.brWaitingData">${_lmG1e(lmT('game2.brWaitingData'))}</span><br>
					<button id="brFillLobby" class="btn btn-warning btn-sm" style="margin-top:4px" data-i18n="game2.brFillLobby">${_lmG1e(lmT('game2.brFillLobby'))}</button>
					<button id="brStopFill" class="btn btn-danger btn-sm" style="margin-top:4px;display:none" data-i18n="game2.brStop">${_lmG1e(lmT('game2.brStop'))}</button>
					</div>
					</div>`);
            /* the Delta HUD (delt.io only): its contents drawn by renderDeltaHud while it is open */
            $(".left-container").append(`<div id="quick-delta" class="agario-panel agario-side-panel" style="display:none">
					<h5 class="main-color">${_lmG1s('lmx.dh.title')}</h5>
					<div class="lm-delta-acc"></div>
					<div class="lm-delta-items"></div>
					</div>`);
            $(".party-dialog, .partymode-info").remove();
            $(".agario-party-6").appendTo($(".center-container"));
            $(".right-container").empty();
            $(".right-container").append('<div class="agario-party"></div>');
            $(".agario-party-6").appendTo($(".agario-party")).addClass("agario-panel agario-side-panel");
            $(".agario-party h4, #cancel-party-btn").remove();
            $(".agario-party .btn").addClass("btn-sm");
            $(".right-container").append('<div id="skins-panel" class="agario-panel agario-side-panel"><div id="skins"></div><a href="https://www.legendmod.ml/skins/" id="more-skins" class="btn btn-block btn-success" target="_blank">' + this.escapeHTML(textLanguage['moreSkins']) + "</a></div>");
            /* Skin editor removed — use the standalone Skin Checker & Editor at legendmod.ml/skins/skinchecker.html */
            $(".btn-settings, .text-muted, .tosBox, .agario-promo, #agario-web-incentive, span[data-itr='page_option_dark_theme'], #options #darkTheme").remove();
            _lmSuppressAgarAds();
            /* Remove agar.io's native settings checkboxes that Legend Mod replaces with its own in #og-options.
             * Remove the whole label to avoid orphaned text. */
            $("#noNames, #noSkins, #noColors, #showMass").each(/** @this {HTMLElement} */ function (this: HTMLElement) {
                var $el = $(this), $lbl = $el.closest('label');
                if ($lbl.length) $lbl.remove(); else $el.remove();
            });
            $("#og-settings .submenu-panel").append('<div id="og-options"></div>');
            /* Settings search: ~300 options in many sections. Typing hides the options (and
             * sections) whose text does not match; clearing the box shows everything again.
             * Display only: no setting is read or changed. */
            (function () {
                /* the shared list search (_lmListSearch): the sections of #og-options, their rows (not the heading) */
                var search = application._lmListSearch({
                    id: 'lm-settings-search', emptyId: 'lm-ss-empty', placeholder: 'searchSettings', wrapClass: 'lm-settings-search-wrap',
                    sections: function () { return $('#og-options > .options-box').get(); },
                    items: function (sec) { return $(sec).children().not('h5').get(); },
                    head: function (sec) { return $(sec).children('h5').text(); },
                    before: function (q) { return beforeApply(q); },
                    after: function () { afterApply(); }
                });
                var box = $(search.box);
                $('#og-options').before(box);
                $('#og-options').before(search.empty);
                var norm = search.fold;
                /* #226: the Settings tab in six categories, as the Theme tab's six parts (its tab row, icons and
                 * tooltips). One #og-options keeps every section (options-box) with its switches and handlers; each
                 * section is in one category by its class (CATS), a section no category names is in General. The
                 * category shows by one class on #og-options and one stylesheet rule per category (lm-ss-style), so a
                 * section mounted later (Mobile / Touch, Voice) follows it with no second pass. Navigation only: kept
                 * for this page, it changes no setting. A typed search looks in every category (the class is off
                 * meanwhile); clearing it shows the chosen category again. */
                var CATS: LmSettingsCategory[] = [
                    { id: 'gameplay', key: 'settings.catGameplay', icon: 'ogicon-pacman', groups: ['zoomGroup', 'respGroup', 'helpersGroup', 'mergeGroup', 'clanGroup', 'lineSplitGroup', 'macroGroup'] },
                    { id: 'graphics', key: 'settings.catGraphics', icon: 'ogicon-image', groups: ['animationGroup', 'namesGroup', 'massGroup', 'skinsGroup', 'foodGroup', 'transparencyGroup', 'gridGroup'] },
                    { id: 'hud', key: 'settings.catHud', icon: 'ogicon-display', groups: ['hudGroup', 'boardGroup', 'miniMapGroup', 'statsGroup', 'expandingLandGroup'] },
                    { id: 'chat', key: 'settings.catChatAudio', icon: 'ogicon-bubbles3', groups: ['chatGroup', 'notifyGroup', 'soundsGroup', 'musicFxGroup', 'voiceGroup'] },
                    { id: 'multibox', key: 'settings.catMultiboxTouch', icon: 'ogicon-users', groups: ['multiBox', 'vibrationGroup', 'mobileTouchGroup'] },
                    { id: 'general', key: 'settings.catGeneral', icon: 'ogicon-cogs', groups: ['accessibilityGroup', 'profiles', 'extrasGroup'] }
                ];
                application._lmSettingsCats = CATS;
                /* the category shown with no search (the first one when the page opens) */
                var cat = 'gameplay';
                /** @param {Element | null} sec a section of #og-options @returns {string} its category */
                var catOf = function (sec: Element | null): string {
                    for (var ci = 0; sec && ci < CATS.length; ci++) {
                        for (var gi = 0; gi < CATS[ci]!.groups.length; gi++) if (sec.classList.contains(CATS[ci]!.groups[gi]!)) return CATS[ci]!.id;
                    }
                    return 'general';
                };
                application._lmSettingsCatOf = catOf;
                var nav = $('<ul class="submenu-tabs lm-set-cats" role="tablist"></ul>');
                CATS.forEach(function (c) {
                    var on = c.id === cat, t = lmT(c.key);
                    $('<li></li>').toggleClass('active', on).append($('<a href="#og-options" data-toggle="tab-tooltip" role="tab"></a>').addClass(c.icon).toggleClass('active', on)
                        .attr({ 'data-lm-cat': c.id, title: t, 'aria-label': t, 'aria-selected': String(on), 'data-i18n-title': c.key, 'data-i18n-aria-label': c.key })).appendTo(nav);
                });
                $('#og-settings > .submenu-panel').first().before(nav);
                /* (HK248-R02: one Tab stop, the list the tabpanel) */
                application._lmTabsMark(nav[0], 'data-lm-cat', cat, document.getElementById('og-options'));
                $('#og-options').addClass('lm-cat-' + cat);
                /** @returns {HTMLElement | undefined} the Settings tab's scroll list */
                var panelEl = function (): HTMLElement | undefined { return $('#og-settings > .submenu-panel')[0]; };
                /** @param {string} c @param {boolean} [keepQuery] a typed search stays (a jump to a row it shows) */
                var setCat = function (c: string, keepQuery?: boolean) {
                    if (!CATS.some(function (x) { return x.id === c; })) c = 'general';
                    cat = c;
                    application._lmTabsMark(nav[0], 'data-lm-cat', c, document.getElementById('og-options'));
                    search.reset(keepQuery);
                };
                /* a category tab (the one .submenu-tabs click handler of app-ui-bindings.js calls it): a typed search
                 * is cleared, the category opens at its top */
                application._lmSettingsCategory = function (c: string) {
                    setCat(c);
                    var p = panelEl();
                    if (p) { p.scrollTop = 0; try { $(p).perfectScrollbar('update'); } catch (e) { } }
                };
                /* a jump to a setting (LMSmallTools.jump): its category is chosen; a search that hides its row is
                 * cleared. false: not a row of the Settings tab */
                application._lmSettingsReveal = function (id: string): boolean {
                    var o = document.getElementById('og-options');
                    var el = document.getElementById(id) || document.getElementById(id + '-slider');
                    if (!o || !el || !o.contains(el)) return false;
                    var hidden = !!search.query() && $(el).closest('.lm-ss-hide').length > 0;
                    setCat(catOf($(el).closest('#og-options > .options-box')[0] || null), !hidden);
                    return true;
                };
                /* the mouse buttons and gamepad are in the Hotkeys tab: a match there is listed
                 * under the box, and a click opens that tab at it (LMSmallTools.jump) */
                var hkHint = $('<div id="lm-ss-hk" style="display:none;padding:4px 0 0;font-size:11px;line-height:1.9;"></div>');
                box.append(hkHint);
                /** @param {string} q @returns {number} the hints listed (a Hotkeys or Theme tab hit is a result too,
                 * so the empty note does not say "nothing" beside them) */
                var hkMatches = function (q: string): number {
                    hkHint.empty();
                    /** @type {[string, string][]} */
                    var hits: [string, string][] = [];
                    if (q) $('#lm-hk-controls .lm-hk-ctl').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
                        var r = $(this), ctl = r.find('input[id], button[id]').first();
                        var txt = $.trim(r.children('.key-label').text() || r.find('.btn').text());
                        if (ctl.length && txt && norm(txt).indexOf(q) >= 0) hits.push([ctl.attr('id'), txt]);
                    });
                    /* mouse buttons are bound in the key fields: the Hotkeys tab's Keyboard heading,
                     * whose tooltip says how (#hotkeys-help, hotkeysSetup.setHotkeysMenu) */
                    var mLab = lmT('pkg.mb.mouseButtons');
                    if (q && document.getElementById('hotkeys-help') && (norm(mLab).indexOf(q) >= 0 || (q.length >= 4 && norm(lmT('pkg.mb.hkInstMouse')).indexOf(q) >= 0))) hits.push(['hotkeys-help', mLab]);
                    /* gameplay settings whose slider is in the Theme tab (HUD text size, Theme > HUD):
                     * found here as before they moved, a click opens the Theme tab at them */
                    /** @type {[string, string][]} */
                    var thHits: [string, string][] = [];
                    if (q) $('#theme .slider-box input[type="range"][id$="-slider"]').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                        var k = this.id.slice(0, -7), txt = $.trim($(this).closest('.slider-box').find('.value-label').first().text()).replace(/:$/, '');
                        if (Object.prototype.hasOwnProperty.call(defaultmapsettings, k) && txt && norm(txt).indexOf(q) >= 0) thHits.push([k, txt]);
                    });
                    if (!hits.length && !thHits.length) { hkHint.hide(); return 0; }
                    /** @type {[[string, string][], string][]} */ (([[hits, 'pkg.hk.searchHint'], [thHits, 'pkg.r26bw.themeHint']]) as [[string, string][], string][]).forEach(function (g) {
                        if (!g[0].length) return;
                        hkHint.append($('<span style="margin-right:4px;"></span>').attr('data-i18n', g[1]).text(lmT(g[1])));
                        g[0].forEach(function (h) {
                            $('<button type="button" class="btn btn-xs btn-info lm-ss-hk-go" style="margin:0 4px 2px 0;white-space:normal;"></button>')
                                .attr('data-hk-id', h[0]).text(h[1]).appendTo(hkHint);
                        });
                    });
                    hkHint.show();
                    return hits.length + thHits.length;
                };
                hkHint.on('click', '.lm-ss-hk-go', /** @this {HTMLElement} @param {Event} e */ function (this: HTMLElement, e: Event) {
                    e.preventDefault();
                    var id = this.getAttribute('data-hk-id');
                    var sl = document.getElementById(id + '-slider');
                    if (sl && $(sl).closest('#theme').length) {
                        /* #226: the Theme tab at the part that holds the slider (HUD), at the slider */
                        $('.menu-tabs a[href="#theme"]').first().trigger('click');
                        var sub = $(sl).closest('#theme .submenu-panel').attr('id');
                        if (sub) $('#theme > .submenu-tabs a[href="#' + sub + '"]').first().trigger('click');
                        var bx = $(sl).closest('.slider-box')[0];
                        if (bx) { try { bx.scrollIntoView({ block: 'center' }); } catch (eS) { } }
                        try { $('#theme .submenu-panel').perfectScrollbar('update'); } catch (eP) { }
                    }
                    else if (window.LMSmallTools && typeof window.LMSmallTools['jump'] === 'function') window.LMSmallTools['jump'](id);
                    else $('.hotkeys-link').first().trigger('click');
                });
                /* the Settings part of a filter: the Hotkeys / Theme hints first, the category class off while a search is typed
                 * (#226: the chosen category while nothing is typed, every category while a search is) */
                var beforeApply = function (q: string): number {
                    var crossHits = hkMatches(q);
                    var optsEl = document.getElementById('og-options');
                    if (optsEl) for (var ci = 0; ci < CATS.length; ci++) optsEl.classList.toggle('lm-cat-' + CATS[ci]!.id, !q && CATS[ci]!.id === cat);
                    return crossHits;
                };
                /* #226: the switches and sliders of the sections now shown, the first time (_lmPanelWidgets makes
                 * only those on screen; the others wait), then the scroll bar measures the list */
                var afterApply = function () {
                    var p = panelEl();
                    if (p) {
                        if (p.getClientRects().length && typeof application._lmPanelWidgets === 'function') { try { application._lmPanelWidgets(p); } catch (eW) { } }
                        try { $(p).perfectScrollbar('update'); } catch (eP) { }
                    }
                };
                /* keys typed here are text, not hotkeys (the hotkey handler skips inputs) */
                if (!document.getElementById('lm-ss-style')) {
                    var st = document.createElement('style');
                    st.id = 'lm-ss-style';
                    /* #226: per category, the sections of the others hidden (General: also every section no
                     * category names) */
                    var catCss = CATS.map(function (c) {
                        if (c.id !== 'general') return '#og-options.lm-cat-' + c.id + '>.options-box' + c.groups.map(function (g) { return ':not(.' + g + ')'; }).join('') + '{display:none!important}';
                        var others: string[] = [];
                        CATS.forEach(function (o) { if (o.id !== 'general') o.groups.forEach(function (g) { others.push('#og-options.lm-cat-general>.options-box.' + g); }); });
                        return others.join(',') + '{display:none!important}';
                    }).join('');
                    /* (the hidden rows and the box's width: _lmListSearch's own stylesheet) */
                    st.textContent = catCss;
                    document.head.appendChild(st);
                }
                /* Presets, next to the search box. A preset changes only its own
                 * keys, after confirm(), through the same paths as the switches and sliders (so
                 * their side effects run); the old values are kept for Undo. Nothing changes
                 * without a click. */
                /* The one list of starter setups: this row applies one (application.lmPresets for
                 * scripts and checks). lbl: text keys of settings that have no menu label. */
                /** @type {Record<string, LmPreset>} */
                var presets: Record<string, LmPreset> = {
                    /* with the switches its options need: Stats for FPS / PPS; Cursor tracking (its
                     * line, with split prediction, or bubble look stays the player's) */
                    competitive: { key: 'lmPresetCompetitive', en: 'Competitive', set: { oppColors: true, oppRings: true, virColors: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showStats: true, showStatsFPS: true, showStatsPPS: true, cursorTracking: true } },
                    /* its values: LM_PRESET_BATTERY (map-settings.js; the one-time High DPI step reads them too) */
                    battery: { key: 'lmPresetBattery', en: 'Battery saver', set: LM_PRESET_BATTERY },
                    /* tip: what it changes and what it leaves (not a privacy guarantee: nothing drawn
                     * in the game is hidden) */
                    streamer: { key: 'lmPresetStreamer', en: 'Streamer', tip: 'pkg.pt.streamerTip', set: { hidecountry: true, showChat: false, showChatImages: false, showChatVideos: false, showDevConsole: false, streamMode: true, hideSkinUrl: true }, lbl: { streamMode: 'pkg.pt.streamMode', hideSkinUrl: 'pkg.pt.hideSkinUrl' } },
                    reducedMotion: { key: 'lmPresetReducedMotion', en: 'Reduced motion', set: { reducedMotion: true, cellPhysicsMode: 'classic', suckAnimation: false, animatedRainbowColor: false, rainbowMapBorders: false, tweenMaxEffect: false } },
                    cleanHud: { key: 'lmPresetCleanHud', en: 'Clean HUD', set: { showTop5: false, showTargeting: false, showTime: false, showLbData: false, top5skins: false, showStatsN16: false, showStatsWorldSize: false, showStatsDecayInfo: false, showStatsServerHz: false, showMiniMapGuides: false, showExtraMiniMapGuides: false } },
                    ffa: { key: 'pkg.pt.presetFfa', en: 'FFA', set: { oppColors: true, oppRings: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showTop5: false, showTargeting: false } },
                    teams: { key: 'pkg.pt.presetTeams', en: 'Teams', set: { showTop5: true, teammatesInd: true, showTargeting: true, showMiniMap: true, showMiniMapGhostCells: true, hideTeammatesNames: false, oneColoredTeammates: false, showChat: true } },
                    multibox: { key: 'pkg.pt.presetMultibox', en: 'Multibox', set: { mbSwitchAfterDeath: true, mbAutoRespawn: false, mbInactive: 'move', middleMultiViewWhenClose: true, cameraSmoothLerp: true } }
                };
                application.lmPresets = presets;
                /** @param {string} k @param {unknown} v */
                var setOpt = function (k: string, v: unknown) {
                    /* setSettings applies it with or without the menu: its effects, a slider's
                     * callback, the copy in ogario, the save; the switch, list or slider follows
                     * silently. Through a change event sent to the switch a failing handler gave
                     * no error back, and without the menu the value was only stored. */
                    /* the cell physics also at its value: under an override (autoplay) it is the player's choice.
                     * Likewise any setting a session override holds (Cinematic's FPS limit, autoplay): the value in
                     * effect can equal v while the player's own differs; the setter then changes the player's
                     * (lmSettingsHeldChoice), so a preset or its Undo is not skipped */
                    var userV = typeof lmSettingsUserView === 'function' ? (lmSettingsUserView() as LmSettingsByName)[k] : v;
                    if (/** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[k] !== v || userV !== v || k === 'cellPhysicsMode') application.setSettings(k, v);
                    /* the eye buttons next to the nick and the skin (no switch in Settings) */
                    /** @type {'' | 'setStreamMode' | 'setHideSkinUrl'} */
                    var after: '' | 'setStreamMode' | 'setHideSkinUrl' = k === 'streamMode' ? 'setStreamMode' : k === 'hideSkinUrl' ? 'setHideSkinUrl' : '';
                    if (after && typeof application[after] === 'function') application[after]();
                };
                /* The values from before the first of consecutive presets, for Undo (Restore defaults
                 * removes them and reloads; an import, applied without a reload, replaces or removes
                 * them and calls _lmPresetUndoSync). Undo puts
                 * back the keys the presets set, also over a change by hand made since (the
                 * confirmation says so: "Undo puts them back"). */
                var undoKey = 'lmPresetUndo';
                /** @type {Record<string, unknown> | null} */
                var undoSnap: Record<string, unknown> | null = null;
                /* #276 A5-PERSIST-10: the stored text this copy was read from or written as (undefined: unread): another
                 * tab's newer copy is read before this one is extended or consumed, never put over or removed unseen */
                var undoText: string | null | undefined;
                try { undoText = (window.lmStore || window.localStorage).getItem(undoKey); undoSnap = JSON.parse(undoText || 'null'); } catch (e) { }
                if (!undoSnap || typeof undoSnap !== 'object') undoSnap = null;
                /* the stored copy: never created or overwritten while the stored gameplay settings
                 * could not be read (_lmSettingsReadBlocked; their saves are refused too): Undo
                 * then works from this session's copy and the stored one stays as it was */
                /** @param {Record<string, unknown>} s */
                /* #276 A5-PERSIST-22: false when the store refused the copy (written and kept: lmStore.flush) */
                var writeUndo = function (s: Record<string, unknown>): boolean {
                    if (application._lmSettingsReadBlocked) return true;
                    try {
                        var t = JSON.stringify(s);
                        (window.lmStore || window.localStorage).setItem(undoKey, t);
                        undoText = t;
                        return !window.lmStore || window.lmStore.flush() === true;
                    } catch (e) { return false; }
                };
                /* true: the stored copy changed since this one (it is taken now, as after an import) */
                var undoStale = function (): boolean {
                    var now: string | null;
                    try { now = (window.lmStore || window.localStorage).getItem(undoKey); } catch (e) { return false; }
                    if (undoText === undefined || now === undoText || application._lmSettingsReadBlocked) return false;
                    if (application._lmPresetUndoSync) application._lmPresetUndoSync();
                    return true;
                };
                var row = $('<div class="lm-presets-row"></div>');
                /* data-i18n: the row follows a language change */
                row.append($('<span class="lm-presets-title"></span>').append($('<span data-i18n="lmPresets"></span>').text(_lmMhT('lmPresets', 'Presets')), ':'));
                Object.keys(presets).forEach(function (id) {
                    var pBtn = $('<button type="button" class="btn btn-xs btn-default lm-preset-btn"></button>').attr({ 'data-preset': id, 'data-i18n': presets[id].key }).text(_lmMhT(presets[id].key, presets[id].en)).appendTo(row);
                    if (presets[id].tip) pBtn.attr({ title: _lmMhT(/** @type {string} checked just before */ ((presets[id].tip) as string), ''), 'data-i18n-title': presets[id].tip });
                });
                var undoBtn = $('<button type="button" class="btn btn-xs btn-default lm-preset-undo" data-i18n="lmPresetUndo"></button>').text(_lmMhT('lmPresetUndo', 'Undo preset')).appendTo(row);
                undoBtn.toggle(!!undoSnap);
                /* the stored copy read again (after an import): Undo then puts back the imported
                 * copy, or nothing when the import had none, never the values from before it */
                application._lmPresetUndoSync = function () {
                    var s = null;
                    try { var t = (window.lmStore || window.localStorage).getItem(undoKey); undoText = t; s = JSON.parse(t || 'null'); } catch (e) { }
                    undoSnap = s && typeof s === 'object' && !Array.isArray(s) ? s : null;
                    undoBtn.toggle(!!undoSnap);
                };
                box.append(row);
                row.on('click', '.lm-preset-btn', /** @this {HTMLElement} */ function (this: HTMLElement) {
                    var p = presets[$(this).attr('data-preset')];
                    if (!p) return false;
                    var keys = Object.keys(p.set).filter(function (k) { return defaultmapsettings.hasOwnProperty(k); });
                    var lines = keys.map(function (k) {
                        var v = p.set[k];
                        /* a choice (a dropdown): the text of its option, not the stored value */
                        var vEl = typeof v === 'string' ? document.getElementById(k) : null;
                        var vOpt = !vEl ? '' : $('#' + k + ' option').filter(/** @this {HTMLOptionElement} */ function (this: HTMLOptionElement) { return this.value === v; }).first().text();
                        return '- ' + String(textLanguage[k] || (p.lbl && p.lbl[k] && _lmMhT(p.lbl[k], '')) || k).replace(/<[^>]*>/g, '').trim() + ': ' + (v === true ? lmT('modules.discovery.on') : v === false ? lmT('modules.discovery.off') : vOpt || v);
                    });
                    /* #292 CFG-10: explain in the confirm UI when an existing setting outside this partial
                     * preset still masks one of the enabled features (without mutating unrelated settings) */
                    var userNow = lmSettingsUserView() as LmSettingsByName;
                    var afterSet = Object.assign({}, userNow, p.set) as LmSettingsByName;
                    var notes: string[] = [];
                    var _optLbl = function (k: string) {
                        return String(textLanguage[k] || (p.lbl && p.lbl[k] && _lmMhT(p.lbl[k], '')) || k).replace(/<[^>]*>/g, '').trim();
                    };
                    var _hasNote = function (s: string) { if (notes.indexOf(s) < 0) notes.push(s); };
                    if (afterSet.showEverything === false && (p.set['showStats'] === true || p.set['showTop5'] === true || p.set['showMiniMap'] === true || p.set['showLbData'] === true)) {
                        _hasNote(_optLbl('showEverything') + ': ' + lmT('modules.discovery.off'));
                    }
                    if (afterSet.disableChat === true && p.set['showChat'] === true) {
                        _hasNote(lmT('pkg.hor0w.depOffWhile', [_optLbl('disableChat')]));
                    }
                    if (afterSet.hideEnemiesMass === true && p.set['showMass'] === true) {
                        _hasNote(_optLbl('hideEnemiesMass') + ': ' + lmT('modules.discovery.on'));
                    }
                    var tip = p.tip ? _lmMhT(p.tip, '') : '';
                    if (!window.confirm(_lmMhT(p.key, p.en) + '\n' + _lmMhT('lmPresetConfirm', 'Apply this preset? These settings change (Undo puts them back):') + '\n\n' + lines.join('\n') + (notes.length ? '\n\n' + notes.join('\n') : '') + (tip ? '\n\n' + tip : ''))) return false;
                    /* a Theme Workshop preview ends first: the save below would store its sounds */
                    if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
                    /* a second preset keeps the values from before the first one (another tab's newer copy: that one) */
                    undoStale();
                    var snap: Record<string, unknown> = Object.assign({}, undoSnap || {});
                    keys.forEach(function (k) { if (!snap.hasOwnProperty(k)) snap[k] = userNow[k]; });
                    /* #276 A5-PERSIST-22: the confirmation promises Undo: without its stored copy the preset is not applied */
                    var undoBefore = undoText;
                    if (!writeUndo(snap)) {
                        try {
                            var us = window.lmStore || window.localStorage;
                            if (undoBefore === null || undoBefore === undefined) us.removeItem(undoKey); else us.setItem(undoKey, undoBefore);
                            undoText = undoBefore;
                        } catch (eU) { }
                        if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull'));
                        return false;
                    }
                    undoSnap = snap;
                    /* every setting as it was: a preset key can change another one (the merge rings
                     * turn the seconds merge timer off), which Undo puts back too */
                    /** @type {Record<string, unknown>} */
                    var pBefore: Record<string, unknown> = {};
                    Object.keys(LM_SETTINGS_DEFAULTS).forEach(function (k) { pBefore[k] = /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[k]; });
                    /* one save for the whole preset (not one per key) */
                    var wasB = application._lmBatchSave;
                    application._lmBatchSave = true;
                    /* each key on its own: one that throws does not drop the rest; it is named */
                    /** @type {string[]} */
                    var pFailed: string[] = [];
                    try { keys.forEach(function (k) { try { setOpt(k, p.set[k]); } catch (e) { pFailed.push(k); } }); }
                    finally {
                        var pMore = false;
                        Object.keys(pBefore).forEach(function (k) {
                            var now = /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[k];
                            /* jellyPhisycs: the copy of the cell physics choice, which Undo puts back itself */
                            if (k === 'jellyPhisycs' || snap.hasOwnProperty(k) || now === pBefore[k] || JSON.stringify(now) === JSON.stringify(pBefore[k])) return;
                            snap[k] = pBefore[k];
                            pMore = true;
                        });
                        /* the settings the preset changed on the side: a refused copy of them is told (the preset is applied) */
                        if (pMore && !writeUndo(snap) && window.toastr) toastr.warning(lmT('modules.smalltools.storageFull'));
                        application._lmBatchSave = wasB;
                        undoBtn.show();
                        /* #212 review: the preset sets each of its values, also one this tab had already (another tab's newer one goes) */
                        if (typeof lmBagTouch === 'function') lmBagTouch('ogarioSettings', keys);
                        try { application.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { }
                    }
                    if (pFailed.length && window.toastr) toastr.warning(lmT('pkg.hor9w.notApplied', [lmSettingNames(pFailed)]));
                    return false;
                });
                undoBtn.on('click', function () {
                    if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
                    /* #276 A5-PERSIST-10: another tab stored a newer copy: this one is not put back; the button follows it */
                    if (undoStale()) return false;
                    var snap = undoSnap;
                    var undoExpected = undoText;
                    /* the copy goes only once every value is back and saved: what failed stays for
                     * another Undo (the button stays) */
                    /** @type {Record<string, unknown>} */
                    var failed: Record<string, unknown> = {}, nFailed = 0;
                    var v2Atomic = !!(window.LM && window.LM.settings && window.LM.settings.syncV2SaveGameplay && window.lmStore?.syncV2Active?.() && !application._lmSettingsReadBlocked);
                    var v2Done = false;
                    if (snap) {
                        /* the snapshot can come from an import: only values that fit their setting
                         * (an older Multibox preset's copy has the old keep-moving switch) */
                        lmFoldMbInactive(snap);
                        var wasB = application._lmBatchSave;
                        application._lmBatchSave = true;
                        Object.keys(snap).forEach(function (k) {
                            var v = lmSettingValue(k, /** @type {Record<string, unknown>} checked above (if snap) */ ((snap) as Record<string, unknown>)[k]);
                            if (v === undefined || !defaultmapsettings.hasOwnProperty(k)) return;
                            try { setOpt(k, v); } catch (e) { failed[k] = /** @type {Record<string, unknown>} */ ((snap) as Record<string, unknown>)[k]; nFailed++; }
                        });
                        application._lmBatchSave = wasB;
                        /* #212 review: Undo puts each value back, also one this tab had already */
                        if (typeof lmBagTouch === 'function') lmBagTouch('ogarioSettings', Object.keys(snap));
                        var v2FailWrite = false;
                        if (v2Atomic) {
                            application._lmSaveLocal = {
                                expected: { lmPresetUndo: undoExpected ?? null },
                                updates: { lmPresetUndo: nFailed ? JSON.stringify(failed) : null }
                            };
                        }
                        try {
                            if (application.saveSettings(defaultmapsettings, 'ogarioSettings') === false) { failed = snap; nFailed = 1; v2FailWrite = true; }
                            else if (v2Atomic) v2Done = true;
                        } catch (e) { failed = snap; nFailed = 1; v2FailWrite = true; }
                        finally { if (v2Atomic) delete application._lmSaveLocal; }
                        if (v2FailWrite && v2Atomic && undoStale()) return false;
                    }
                    if (nFailed) {
                        undoSnap = failed;
                        if (!v2Atomic) writeUndo(failed);
                        else if (v2Done && !application._lmSettingsReadBlocked && application._lmPresetUndoSync) application._lmPresetUndoSync();
                        if (window.toastr) toastr.warning(lmT('pkg.hor9w.notApplied', [lmSettingNames(Object.keys(failed))]));
                        return false;
                    }
                    /* #276 A5-PERSIST-11: the copy is gone only once the store removed it: a refused removal keeps it and
                     * the button (a reload showed the used copy's Undo again), and the player is told */
                    var removedOk = application._lmSettingsReadBlocked === true;
                    if (!removedOk) {
                        try {
                            var store = window.lmStore || window.localStorage;
                            if (v2Done && window.lmStore) {
                                var leftV2 = (window.lmStore.syncV2Snapshot()?.sections[undoKey] ?? null);
                                removedOk = leftV2 === null || leftV2 !== undoExpected;
                            } else {
                                if (store.getItem(undoKey) === undoText) store.removeItem(undoKey);
                                var flushed = !window.lmStore || window.lmStore.flush() === true, left = store.getItem(undoKey);
                                /* gone, or another tab's newer copy (left as it is) */
                                removedOk = flushed && (left === null || left !== undoText);
                            }
                        } catch (e) { removedOk = false; }
                    }
                    if (!removedOk) {
                        if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull'));
                        return false;
                    }
                    undoSnap = null;
                    undoBtn.hide();
                    /* what is stored now (none, or that newer copy, whose Undo the button offers) */
                    if (!application._lmSettingsReadBlocked && application._lmPresetUndoSync) application._lmPresetUndoSync();
                    return false;
                });
                /* the NEW badges and their "Show new options" toggle are gone: drop their stored flag */
                try { window.localStorage.removeItem('lmNewBadgesSeen'); } catch (e) { }
                if (!document.getElementById('lm-presets-style')) {
                    var st2 = document.createElement('style');
                    st2.id = 'lm-presets-style';
                    /* owner 2026-12-15: the theme's colours (btn-default, the one neutral button rule of setMenuButtons, as the small buttons of the windows), a row's 12px name */
                    st2.textContent = '.lm-presets-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding-top:4px;padding-bottom:4px;font-size:12px}' +
                        '.lm-presets-row .lm-presets-title{margin-right:2px}' +
                        '.lm-presets-row .btn{padding:1px 6px;font-size:11px;line-height:1.5;border-radius:var(--lm-radius-s,4px)}' +
                        '.lm-presets-row .btn.lm-preset-undo{border-color:var(--lm-mc,#01d9cc)!important}';
                    document.head.appendChild(st2);
                }
            })();
            /* Settings menu layout: one place per option. Ids and stored keys did not change when
             * options moved (reducedMotion to Expanding Land, the gameplay
             * sounds to Sounds, merge options to Merging, click spectate and the stream overlay to
             * Spectating, jelly physics and the eat animation from Skins to Animation). The cell physics
             * is one choice of three in a dropdown (#126; it was the Jelly physics switch). */
            this.addOptions(["highDPI", "glAntialias", "suckAnimation"], "animationGroup");
            this.addChoiceBox(".animationGroup", "cellPhysicsMode");
            /* Shop accessories swing with any cell physics (#208, on by default since 2026-12-13) */
            this.addOptionTo(".animationGroup", "accessoryPhysics");
            /* 3D Graphics: rolling, lit spheres (#222 Legend 3D, off by default; the PixiJS WebGL2 renderer) */
            this.addOptionTo(".animationGroup", "graphics3d");
            lmRenderBackendMenu(this); /* the Renderer select (render-backend-pref.js) */

            this.addOptions(["autoZoom", "centerWeightCamera", "cameraOriginalFeel"], "zoomGroup");
            this.addOptions([], "boardGroup");
            /* "Spawn special effects" is gone: its effect was taken out, and the switch only made every frame use the Canvas renderer */
            this.addOptions(["quickResp", "autoResp"], "respGroup");
            this.addOptions(["noNames", "optimizedNames", "autoHideNames", "hideMyName", "hideTeammatesNames", "namesStroke", "fitLongNames"], "namesGroup");
            /* the merge timer is in Merging, the potions in Macros (#226) */
            this.addOptions(["showMass", "autoHideMass", "hideMyMass", "hideEnemiesMass", "virusSpikes", "massStroke", "hudRelativeMass"], "massGroup");
            this.addChoiceBox(".massGroup", "virMassType");
            /* what the mothercell feeds are (#275): a note is a tooltip (owner 2026-12-15), here the row's */
            $('#virMassType').closest('.lm-choice-box').attr({ title: lmT('settings.virMassTypeTip'), 'data-i18n-title': 'settings.virMassTypeTip' });
            this.addSliderBox(".massGroup", "massUpdateInterval");
            this.addOptions(["noSkins", "customSkins", "imgurProxy", "vanillaSkins", "ownVanillaSkin", "gifSkins", "videoSkins", "videoDestorted", "videoSkinsMusic2", "videoOthersSkinSoundLevelproportion"], "skinsGroup");
            //this.addOptions(["optimizedFood", "autoHideFood", "autoHideFoodOnZoom", "rainbowFood"], "foodGroup");
            this.addOptions(["autoHideFood", "autoHideFoodOnZoom", "rainbowFood"], "foodGroup");
            this.addOptions(["noColors", "myCustomColor", "myTransparentSkin", "transparentSkins", "transparentCells", "transparentViruses", "virusGlow", 'cellContours', "showCellShadows", "animatedRainbowColor"], "transparencyGroup");
            this.addOptions(["showGrid", "showBgSectors", "showCustomMapBg", "showMapBorders", "borderGlow", "rainbowMapBorders"], "gridGroup");
            this.addOptions(["disableChat", "chatSounds", "chatEmoticons", "showChatImages", "showChatVideos", "showChatBox", "showChat", "showChatMyOwn", "voiceShowSpeaking", "showChatTranslation", "translateChatBubbles", "coloredNicks", "hidecountry", "mentionNotify", "chatShowId"], "chatGroup");
            /* Notifications (#226): the notification centre (it was in HUD), in Chat & Audio */
            this.addOptions(["notificationCentre"], "notifyGroup", "lmNotifTitle");
            //this.addOptions(["disableChat", "chatSounds", "chatEmoticons", "showChatImages", "showChatVideos", "showChatBox", "showChat", "showChatMyOwn", "showChatTranslation", "coloredNicks", "hidecountry"], "chatGroup"); // OLD: without universalChat
            /* Sounds: each sound's switch, file and volume, and the master volume, applied where each
             * sound plays (playSound through the mixer of LMexpress/modules/notifications.js, lmSoundVolume
             * without it; the video skin volume timer); all 1 = unchanged, audio ducking off by default.
             * The virus sound is one switch: a virus shot, and an own cell popping or eating one
             * (the separate virusPopSound / virusEatSound switches became it, lmFoldLegacySettings). */
            this.addChoiceBox(".soundsGroup", "audioProfile");
            this.addChoiceBox(".soundsGroup", "audioPack");
            this.addChoiceBox(".soundsGroup", "audioListener");
            this.addOptions(["menuSounds", "virusSound", "virusFeedSound", "x16Sound", "non16Sound", "splitMergeSound", "eatKillSound", "gameOverSound", "questCompletionSound", "massMilestoneSound", "teammatePingSound", "directionalTeamAlerts", "playerSwapSound", "audioMono", "audioDucking"], "soundsGroup");
            this.addSliderBox(".soundsGroup", "volMaster");
            this.addSliderBox(".soundsGroup", "volChat");
            this.addSliderBox(".soundsGroup", "volCommands");
            this.addSliderBox(".soundsGroup", "volGameplay");
            this.addSliderBox(".soundsGroup", "volNotifications");
            /* Music FX (#243, experimental, off): its switch (a click starts or stops the radio), the look, the radio's
             * own volume and mute, the teammates' effects; the panel (Play / Stop, the track and its artist's
             * channel, the station) is filled by modules/musicfx.js */
            this.addOptions(["musicFx", "musicFxMuted", "musicFxShowOthers"], "musicFxGroup");
            this.addChoiceBox(".musicFxGroup", "musicFxStyle");
            this.addChoiceBox(".musicFxGroup", "musicFxColor");
            this.addSliderBox(".musicFxGroup", "musicFxIntensity");
            this.addSliderBox(".musicFxGroup", "musicFxVolume");
            $(".musicFxGroup").append('<div id="lm-musicfx-panel"></div>');
            if (window.LMMusicFx && typeof window.LMMusicFx.mount === 'function') window.LMMusicFx.mount();
            /* no "Rotate Map" switch: it only started the old map orientation server (SLGconnect), long
             * gone; teammates' map orientation is matched without it */
            this.addOptions(["showMiniMap", "showMiniMapGrid", "showMiniMapGuides", "showExtraMiniMapGuides", "showMiniMapGhostCells", "showMiniMapTrail", "showMiniMapViews", "showMiniMapDrawings", "oneColoredTeammates"], "miniMapGroup");
            //            this.addOptions(["oppColors", "oppRings", "virColors", "splitRange", "qdsplitRange", "sdsplitRange", "virusesRange", "cursorTracking", "FBTracking", "bubbleInd", "bubbleCursorTracker", "onlineStatus", "teammatesInd", "showGhostCells", "showGhostCellsInfo", "reverseTrick", "showPartyBots"], "helpersGroup"); //Sonia2
            //this.addOptions(["oppColors", "oppRings", "virColors", "splitRange", "qdsplitRange", "sdsplitRange", "virusesRange", "cursorTracking", "FBTracking", "bubbleInd", "bubbleCursorTracker", "onlineStatus", "teammatesInd", "showGhostCells", "showGhostCellsInfo", "showPartyBots"], "helpersGroup"); //Sonia2
            this.addOptions(["oppColors", "oppRings", "virColors", "splitRange", "qdsplitRange", "sdsplitRange", "tripleSplitRange", "mbMultiSplitRange", "virusesRange", "cursorTracking", "bubbleCursorTracker", "mbMultiCursorTracking", "spawnWaveEffect", "fakeDetector", "FBTracking", "bubbleInd", "onlineStatus", "teammatesInd", "showGhostCells", "ghostCellsNames", "hudMoveDir", "hudEdgeTeammates", "hudEdgeThreats"], "helpersGroup"); //Sonia2
            /* Sticky cells: what the left and right button do on cells (a behaviour, not a binding,
             * so here and not in the Hotkeys window) */
            this.addOptionTo('.helpersGroup', 'stickyCell');
            /* Merging: sound and rings together, with what each needs from the server */
            this.addOptions(["hudMergeSound", "mergeRings", "mergeTimer"], "mergeGroup");
            /* Team and clan (#226): the clan trophy reports (opt-in, it was in Chat), in Gameplay */
            this.addOptions(["clanTrophyReports"], "clanGroup");
            /* The mouse buttons, sticky cells and gamepad support are in the Hotkeys window
             * (buildHotkeysControls): all input bindings live there, none in Settings. */
            //this.addOptions(["showTop5", "showTargeting", "showLbData", "centeredLb", "normalLb", "fpsAtTop", "tweenMaxEffect"], "hudGroup"),
            /* Show Shortcuts and Show Everything (#203): the Tools tab buttons before. Phones never show the
             * shortcut row (owner decision 2026-12-12), so they get no Show Shortcuts switch either. */
            this.addOptions(["showShortcuts", "showEverything", "showTop5", "showTargeting", "showLbData", "showLbSectors", "showLbTotal", "showLbBots", "lbRightAlign", "lbHideBots", "lbPassToast", "centeredLb", "tweenMaxEffect", "top5skins"].filter(function (k) { return k !== "showShortcuts" || window.isMobile !== true; }), "hudGroup");
            this.addOptions(["showStats", "showStatsMass", "showStatsScore", "showStatsESTE", "showStatsEMTE", "showStatsMTE", "showStatsSTE", "showStatsTTE", "showStatsPTE", "showStatsN16", "showStatsFPS", "showStatsFrameTime", "showStatsPING", "showStatsPPS", "showStatsAlive", "gameOverStats", "coachToast", "showTime"], "statsGroup");
            this.addChoiceBox(".statsGroup", "timeHudTemplate");
            /* OBS statistics output (#124): one plain text link, no switch; its panel (modules/obs-stats.js)
             * loads on the first click and starts nothing by itself. A normal row in the panel's text
             * colour (.lm-obs-entry, ogario.v3.css) */
            var _lmObsRow = $('<div class="lm-obs-entry"></div>');
            $('<a href="#" role="button"></a>').attr('data-i18n', 'pkg.obs.entry').text(lmT('pkg.obs.entry')).appendTo(_lmObsRow)
                .on('click', /** @param {Event} e */ function (e: Event) {
                    e.preventDefault();
                    if (window.LMObsStats && typeof window.LMObsStats.open === 'function') window.LMObsStats.open();
                });
            $(".statsGroup").append(_lmObsRow);
            this.addOptions(["oneColoredSpectator", "multiBoxShadow", "middleMultiViewWhenClose", "middleMultiView", "mbSkipCameraScroll", "mbSwitchAfterDeath", "mbAutoRespawn", "cameraSmoothLerp", "mbOffscreenArrows", "mbOffscreenDistance"], "multiBox");
            /* what the players you do not control do (the old switches "Inactive unit keeps moving"
             * and "Freeze inactive multibox unit", lmFoldMbInactive) */
            this.addChoiceBox(".multiBox", "mbInactive");
            /* spectators centred on each of your players where Full Map is refused (#137 gap 2) */
            this.addChoiceBox(".multiBox", "spectFollowViews");
            /* Vibration (#226): the gameplay switch (it was in Sounds), in Multibox & Touch on every device; the
             * phone's own feedback choices stay in Mobile / Touch (LMmobile.js, touch devices only) */
            this.addOptions(["mobileVibration"], "vibrationGroup");
            /* Line split section; its key is set in Hotkeys ("Line split"). */
            this.addOptions([], "lineSplitGroup");
            this.addSliderBox(".lineSplitGroup", "lineSplitCount");
            this.addSliderBox(".lineSplitGroup", "lineSplitHold");
            /* Starburst (its key is set in Hotkeys, "Starburst") */
            this.addSliderBox(".lineSplitGroup", "starburstSpokes");
            /* its usage note is the tooltip of the section's heading (owner 2026-12-15: notes are tooltips, one row per
             * setting); the heading takes the keyboard focus so the note is reachable without a mouse */
            var _lmSplitHead = $(".lineSplitGroup > h5").first();
            var _lmSplitTip = function () { _lmSplitHead.attr('title', String(lmT('game1.set.lineSplitHelp')).replace(/<[^>]*>/g, '')); };
            _lmSplitHead.attr('tabindex', '0');
            _lmSplitTip();
            if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(_lmSplitTip);
            /* Expanding Land: options that do something only there. The world size, decay and
             * server Hz parts of the stats line (still marked while the stats line is off) */
            this.addOptions(["showStatsWorldSize", "showStatsDecayInfo", "showStatsServerHz"], "expandingLandGroup");
            /* Accessibility section (LMexpress/modules/accessibility.js applies these; all off = unchanged).
             * Reduced motion (#226, it was in Expanding Land): the same setting, read where it was (the death
             * shake and particles, the Expanding Land entrance spin, the small tools' flash) */
            /* HEX colour fields (off by default): a text field in every in-game colour picker (app-theme-controls.js) */
            this.addOptions(["reducedMotion", "hexColorFields"], "accessibilityGroup");
            this.addSliderBox(".accessibilityGroup", "a11yTextScale");
            /* HUD text size is in Theme > HUD, next to the HUD scale (setThemeMenu) */
            /* the potions (#226, they were in Mass): still marked on servers without them (SRV below) */
            this.addOptions(["potionsDrinker", "autobrewing", "autoOpenFullPotions", "autoSkipBrewTokens"], "macroGroup");
            /* Configuration: keeps the 'profiles' class (the probes find the section by it); the cross-domain
             * settings sync (#226, it was in HUD) and the presets row (built above, beside the search before) */
            this.addOptions(["settingsAutoSync"], "profiles", "configGroup");
            /* #259 Legend Legacy: the one privacy control of the career sync and the Legend ranking (legend-legacy.js) */
            this.addOptionTo(".profiles", "legendRanking");
            /* #254 "Send anonymous error reports" (on by default): the error report sender (rooms/private-rooms.js
             * lmDiag) starts here, with the loaded setting; app-menu.js switches it on and off */
            this.addOptionTo(".profiles", "errorReports");
            if (window.lmDiag) window.lmDiag.setEnabled(defaultmapsettings.errorReports !== false);
            $('.lm-presets-row').first().appendTo($('#og-options > .options-box.profiles').first());
            /* #301 the one-time "Choose source" row, when a pull found it before this menu was built */
            if (window.LM && window.LM.settings && window.LM.settings.syncSourceChoice) window.LM.settings.syncSourceChoice.render();
            /* the developer console switch (#226, it was in Stats) is in Extras, beside Copy debug info */
            /* #266 FX-UI-34: protocol mode is always on (app-core.js): the branch without it (blockPopups) is gone */
            this.addOptions(["hideUserForms", "showDevConsole"], "extrasGroup");
            /* noSkins and noColors are LM's own checkboxes (created by addOptions with
             * class js-switch): they already get a Switchery from the js-switch loop.
             * Adding js-switch-vanilla to them caused a SECOND Switchery (duplicate toggle).
             * Only skipStats is a true agar.io vanilla checkbox here. */
            /* agar.io's page no longer has #skipStats: no label for it then (a dead row), wired again if it returns */
            if ($("#skipStats").length) {
                $("#skipStats").addClass("js-switch-vanilla");
                $(".extrasGroup h5").after('<label class="skipStats">' + this.escapeHTML(textLanguage['skipStats']) + " </label>");
                $("#skipStats").appendTo($(".skipStats"));
            }
            $("#options").remove();
            $("#settingsChoice").appendTo($(".extrasGroup")).addClass("select-wrapper");
            this.addSliderBox(".animationGroup", "animation");
            this.addSliderBox(".animationGroup", "fpsLimit");
            /* one choice for the mass text ("Short mass" was a second switch for the same) */
            this.addChoiceBox(".massGroup", "massFormat");
            this.addSliderBox(".hudGroup", "hudBlur", "applyHudBlur");
            this.applyHudBlur();

            this.addSliderBox(".zoomGroup", "zoomSpeedValue2");
            this.addSliderBox(".zoomGroup", "cameraSmoothness");
            this.addSliderBox(".skinsGroup", "videoSkinSoundLevel");
            this.addSliderBox(".boardGroup", "leaderboardlimit");
            this.addSliderBox(".boardGroup", "teamboardlimit");

            this.addSliderBox(".profiles", "profileNumber", "setProfileCount");
            this.addSliderBox(".macroGroup", "macroFeeding");
            this.addSliderBox(".macroGroup", "macroSplitDelay");
            this.addSliderBox(".macroGroup", "macroPopSplitDelay");
            /* no Hotkeys, mouse or gamepad controls here: they are only in the Hotkeys window (the
             * gamepad dead zone only in the Gamepad window) */
            /* Options that do something only while another option is on, or only on some servers.
             * They stay saved and can still be changed; while they have no effect their row is marked
             * (lm-dep-off, data-lm-why) and its tooltip says why; it looks like any other row. Nothing here
             * changes a setting. */
            (function (app) {
                /** @type {Record<string, string[]>} */
                var DEPS: Record<string, string[]> = {
                    showStats: ['showStatsMass', 'showStatsScore', 'showStatsWorldSize', 'showStatsDecayInfo', 'showStatsServerHz', 'showStatsESTE', 'showStatsEMTE', 'showStatsMTE', 'showStatsSTE', 'showStatsTTE', 'showStatsPTE', 'showStatsN16', 'showStatsFPS', 'showStatsPING', 'showStatsPPS', 'showStatsAlive'],
                    showStatsFPS: ['showStatsFrameTime'],
                    showMiniMap: ['showMiniMapGrid', 'showMiniMapGuides', 'showExtraMiniMapGuides', 'showMiniMapGhostCells', 'showMiniMapTrail', 'showMiniMapViews', 'showMiniMapDrawings'],
                    /* not Mass format: it also sets the team list, leaderboard and target
                     * mass texts (shortMassFormat), which show with the cell mass off too */
                    showMass: ['autoHideMass', 'hideMyMass', 'hideEnemiesMass', 'hudRelativeMass'],
                    videoSkins: ['videoDestorted', 'videoSkinsMusic2', 'videoOthersSkinSoundLevelproportion', 'videoSkinSoundLevel'],
                    /* Settings > Helpers: the bubble style of the opponent rings and the bubble look of
                     * Cursor tracking are drawn only with these on */
                    oppRings: ['bubbleInd'],
                    /* both looks of the split guide for every unit are drawn inside Cursor tracking
                     * (render-2d-guides.js drawPostCellOverlays, drawMiscRings) */
                    cursorTracking: ['bubbleCursorTracker', 'mbMultiCursorTracking'],
                    /* the split range of every unit is read only inside Split range (drawHelpers) */
                    splitRange: ['mbMultiSplitRange'],
                    showGhostCells: ['ghostCellsNames'],
                    /* the rainbow colour and the glow are used only where the map border is drawn
                     * (render-frame.js and the Expanding Land border of render-pixi-land-pack.js) */
                    showMapBorders: ['rainbowMapBorders', 'borderGlow'],
                    /* the custom sector name replaces the background sector names only (drawSectors
                     * type true, the Expanding Land sector labels), both drawn only with them on */
                    showBgSectors: ['customBgSectorsSymbol'],
                    /* team skins and the team list's length are read only while the team list is shown
                     * (app-hud.js displayTop5) */
                    showTop5: ['top5skins', 'teamboardlimit'],
                    /* the clock format is read only while the clock is shown (displayTime) */
                    showTime: ['timeHudTemplate'],
                    /* the sound files play only with their switch on (the virus sound: cell-labels.js,
                     * render-pixi-cell-pack.js, agar-world-updates.js; the chat and command sounds:
                     * app-chat-upload.js) */
                    virusSound: ['virusSoundurl'],
                    chatSounds: ['messageSound', 'commandSound'],
                    /* the distance is a part of the off-screen arrows' label (hudhelpers.js ownOffscreen) */
                    mbOffscreenArrows: ['mbOffscreenDistance'],
                    /* Show Everything hides #overlays-hud, #shortcuts-hud and #lm-stats via CSS */
                    showEverything: ['showShortcuts', 'showTime', 'showStats', 'showTop5', 'showMiniMap', 'showLbData', 'showLbSectors', 'showLbTotal', 'showLbBots', 'lbRightAlign', 'lbHideBots', 'centeredLb'],
                    showChat: ['showChatMyOwn', 'translateChatBubbles']
                };
                /* the other way round: options that do nothing while this switch is ON. No skins
                 * hides every custom, agar.io, own agar.io and animated cell skin (lmSkinsShown);
                 * videoSkins and Dying Light skins remain independent per contract.
                 * namesStroke and fitLongNames still format ghost cell names, so noNames leaves them active;
                 * voiceShowSpeaking still renders in the top5 team list, so disableChat leaves it active. */
                /** @type {Record<string, string[]>} */
                var DEPS_ON: Record<string, string[]> = {
                    noSkins: ['customSkins', 'vanillaSkins', 'ownVanillaSkin', 'gifSkins'],
                    /* "middle of all players" wins over "middle when close" (render-frame.js: mode 2
                     * before mode 1) */
                    middleMultiView: ['middleMultiViewWhenClose'],
                    noNames: ['optimizedNames', 'autoHideNames', 'hideMyName', 'hideTeammatesNames'],
                    noColors: ['myCustomColor', 'oneColoredSpectator'],
                    disableChat: ['showChat', 'showChatMyOwn', 'showChatBox', 'chatSounds', 'chatEmoticons', 'showChatImages', 'showChatVideos', 'showChatTranslation', 'translateChatBubbles', 'coloredNicks', 'hidecountry', 'mentionNotify', 'chatShowId']
                };
                /* option -> the server types it works on (checked against the code): the merge sound
                 * needs the merge times of agar.io or Expanding Land (hudhelpers.js mergeFrame:
                 * LM.integrity || LM.isLegendWorld) */
                /** @type {Record<string, string[]>} */
                var SRV: Record<string, string[]> = { hudMergeSound: ['agario', 'expandingland'], autobrewing: ['agario', 'expandingland'], autoOpenFullPotions: ['agario', 'expandingland'], autoSkipBrewTokens: ['agario', 'expandingland'], potionsDrinker: ['agario', 'expandingland'] };
                /* options of a GPU context: not applicable while this page draws with Canvas2D (the
                 * renderer canvas: lmRenderBackendPref, the setting or ?renderer=canvas); their note is
                 * the translated "No effect while {0} is on" with the Canvas 2D renderer's name */
                var GPU_ONLY = ['glAntialias'];
                /* server type (window.legendmod.serverType) -> its name; private servers: pkg.n56.protoPriv */
                // i18n-ok: server proper names
                /** @type {Record<string, string>} */
                var SRV_NAMES: Record<string, string> = { agario: 'agar.io', expandingland: 'Expanding Land', senpa: 'Senpa', garix: 'Garix', sigmally: 'Sigmally', imsolo: 'Imsolo', agar2: 'Agar2', deltio: 'delt.io', raga: 'Raga.pw', private: '' };
                /** @type {Record<string, string[]>} */
                var parentsOf: Record<string, string[]> = {}, /** @type {Record<string, string[]>} */ onParentsOf: Record<string, string[]> = {}, /** @type {string[]} */ keys: string[] = [];
                var addEdge = function (map: Record<string, string[]>, p: string, c: string) {
                    var list = map[c] || (map[c] = []);
                    if (list.indexOf(p) < 0) list.push(p);
                    if (keys.indexOf(c) < 0) keys.push(c);
                };
                Object.keys(DEPS).forEach(function (p) {
                    DEPS[p].forEach(function (c) { addEdge(parentsOf, p, c); });
                });
                Object.keys(DEPS_ON).forEach(function (p) {
                    DEPS_ON[p].forEach(function (c) { addEdge(onParentsOf, p, c); });
                });
                Object.keys(SRV).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
                GPU_ONLY.forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
                /** @param {unknown} s */
                var plain = function (s: unknown) { return String(s == null ? '' : s).replace(/<[^>]*>/g, '').trim(); };
                /** @param {string} k */
                var itemOf = function (k: string) { return app._lmOptionRow(k); };
                /* the connected server's type ('' when unknown or not connected) */
                /** @param {LmConnection | null | undefined} LM */
                var srvType = function (LM: LmConnection | null | undefined) {
                    if (!LM || typeof LM !== 'object') return '';
                    if (LM.isLegendWorld === true) return 'expandingland';
                    var t = typeof LM.serverType === 'string' ? LM.serverType : '';
                    return Object.prototype.hasOwnProperty.call(SRV_NAMES, t) ? t : '';
                };
                /* why an option does nothing on the connected server ('' when it works there) */
                /** @param {string[]} types */
                var srvNote = function (types: string[]) {
                    var type = srvType(window.legendmod);
                    if (!type || types.indexOf(type) >= 0) return '';
                    return app._lmMenuText('lmDepServer') + ' (' + (SRV_NAMES[type] || lmT('pkg.n56.protoPriv')) + ')';
                };
                /** @param {LmJq} it the option's row @param {string} why */
                var mark = function (it: LmJq, why: string) {
                    var was = it.hasClass('lm-dep-off');
                    if (!why) {
                        if (!was) return;
                        var t0 = it.attr('data-lm-title');
                        it.removeClass('lm-dep-off').removeAttr('data-lm-why').removeAttr('data-lm-title');
                        if (t0) it.attr('title', t0); else it.removeAttr('title');
                        return;
                    }
                    if (it.attr('data-lm-why') === why) return;
                    if (!was && it.attr('title')) it.attr('data-lm-title', it.attr('title'));
                    it.addClass('lm-dep-off').attr('data-lm-why', why).attr('title', why);
                };
                var _depReason = function (k: string, seen: Record<string, boolean>, depth: number): string {
                    if (depth > 5 || seen[k]) return '';
                    seen[k] = true;
                    var i: number, p: string, r: string;
                    var ons = onParentsOf[k];
                    if (ons) {
                        for (i = 0; i < ons.length; i++) {
                            p = ons[i]!;
                            if (defaultmapsettings.hasOwnProperty(p) && /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[p]) {
                                return lmT('pkg.hor0w.depOffWhile', [plain(app._lmMenuText(p))]);
                            }
                            r = _depReason(p, seen, depth + 1);
                            if (r) return r;
                        }
                    }
                    var ps = parentsOf[k];
                    if (ps) {
                        for (i = 0; i < ps.length; i++) {
                            p = ps[i]!;
                            r = _depReason(p, seen, depth + 1);
                            if (r) return r;
                            if (defaultmapsettings.hasOwnProperty(p) && !/** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[p]) {
                                return app._lmMenuText('lmDepNeeds') + ': ' + plain(app._lmMenuText(p));
                            }
                        }
                    }
                    return '';
                };
                var refresh = function () {
                    app._lmDepStale = false;
                    keys.forEach(function (k) {
                        var it = itemOf(k);
                        if (!it) return;
                        var why = _depReason(k, {}, 0);
                        if (!why && SRV[k]) why = srvNote(SRV[k]);
                        if (!why && GPU_ONLY.indexOf(k) >= 0 && lmRenderBackendPref() === 'canvas') why = lmT('pkg.hor0w.depOffWhile', [plain(app._lmMenuText('renderBackendCanvas'))]);
                        mark(it, why);
                    });
                };
                /* owner 2026-12-15: a dependent row looks like every other row (no fading, no line of its own: the
                 * same name, switch and dropdown) and stays usable; its why is the row's tooltip (title, set by mark) */
                /* #266 FX-UI-37: every applied setting (setSettings: a switch, a list, a hotkey, a preset, an import,
                 * a profile, a script) sends settingApplied with its value in place: one check after the batch;
                 * with the menu hidden, once it shows (menuVisibility) */
                if (window._lmHooks) {
                    window._lmHooks.on('settingApplied', function (d) {
                        if (d.same) return;
                        var ov = document.getElementById('overlays');
                        if (ov && ov.style && ov.style.display === 'none') { app._lmDepStale = true; return; }
                        if (!app._lmDepT) app._lmDepT = setTimeout(function () { app._lmDepT = null; refresh(); }, 0);
                    });
                    window._lmHooks.on('menuVisibility', function (d) { if (d.visible && app._lmDepStale) refresh(); });
                }
                /* kept: the silent writes (lmSettingSet: an owner's repair, the quick panels; lmSettingsOverride: a preview,
                 * Replay's cinema) send no settingApplied by design: check again on view */
                $('#og-settings').on('mouseenter', refresh);
                $(document).on('click', 'a[href="#og-settings"]', function () { setTimeout(refresh, 0); });
                try {
                    /* connectionReady (once per connection, the server type is known then); not serverChange:
                     * the common game events have no listener unless a feature is switched on */
                    if (window.LMEvents && typeof window.LMEvents.on === 'function') window.LMEvents.on('connectionReady', function () { setTimeout(refresh, 0); });
                } catch (e) { }
                app._lmDepRefresh = refresh;
                refresh();
            })(this);
            /* how many players Add Player may open (it opens nothing itself); #240: up to 54, used up to
             * the profile count (lmMbCapacity) */
            this.addSliderBox(".multiBox", "multiboxAmount");
            /* the saved multibox accounts: list, add, remove (spect/mb-login.js lmMbAccRender fills it) */
            if (!document.getElementById('lm-mb-accounts')) $(".multiBox").first().append('<div id="lm-mb-accounts"></div>');
            if (typeof window.lmMbPaccSyncUi === 'function') window.lmMbPaccSyncUi();
            else if (typeof window.lmMbAccRender === 'function') window.lmMbAccRender();
            //this.addSliderBox(".massGroup", "hideSizes");
            $("#og-settings").append('<button class="btn btn-block btn-success btn-export">' + this.escapeHTML(textLanguage['exportImport']) + "</button>");
            $("#og-settings").append('<div class="restore-settings"><a href="#" id="lm-restore-settings">' + this.escapeHTML(textLanguage['restoreSettings']) + "</a></div>");
            /* Bug reports: copy versions, browser, GPU, server and the last errors to the
             * clipboard. Nothing is sent anywhere; the player pastes it into Discord. */
            $("#og-settings").append('<div class="restore-settings"><a href="#" id="lm-copy-debug">' + _lmG1s('game1.set.copyDebug') + '</a></div>');
            /* The sound files are in Settings > Sounds next to their switch or volume (one place for the
             * sounds; they were a separate Sounds panel in the old Youtube & Sounds tab). Same ids and keys. */
            this.addInputBox(".gridGroup", "customBgSectorsSymbol", "game1.ph.customSector", "setCustomBgSectorsSymbol");
            this.addInputBox(".soundsGroup", "messageSound", "game1.ph.soundUrl", "setMessageSound");
            this.addInputBox(".soundsGroup", "commandSound", "game1.ph.soundUrl", "setCommandSound");
            this.addInputBox(".soundsGroup", "virusSoundurl", "game1.ph.soundUrl", "setvirusSound");
            $('#messageSound').closest('.input-box').insertAfter($('#volChat-slider').closest('.slider-box'));
            $('#commandSound').closest('.input-box').insertAfter($('#volCommands-slider').closest('.slider-box'));
            $('#virusSoundurl').closest('.input-box').insertAfter($('#virusSound').closest('label'));
            /* the "Needs: ..." notes of the boxes made after the first check (the sound files, the sector name) */
            if (typeof this._lmDepRefresh === 'function') this._lmDepRefresh();
            $("body").append('<div id="overlays-hud" data-gamemode=":ffa"><div id="stats-hud" class="hud hud-top stats-hud-color"></div> <div id="top5-hud" class="hud"><h5 class="hud-main-color" style="font-size: 19px">' + _lmG1s('game1.menu.team') + '<span class="team-top"></span></h5><ol id="top5-pos"></ol><div id="top5-total"><span class="hud-main-color ogicon-users"></span> ' + //<div class="hud-main-color team-top-menu"><a href="#" data-limit="5" class="team-top-limit active">5</a> | <a href="#" data-limit="10" class="team-top-limit">10</a> | <a href="#" data-limit="100" class="team-top-limit">100</a></div><ol id="top5-pos"></ol><div id="top5-total"><span class="hud-main-color ogicon-users"></span> ' +
                this.escapeHTML(textLanguage['totalPartyPlayers']) + ': <span id="top5-total-players" class="top5-mass-color">0</span>   <span class="hud-main-color ogicon-pacman"></span> ' +
                this.escapeHTML(textLanguage['totalPartyMass']) + ': <span id="top5-total-mass" class="top5-mass-color">0</span></div></div> <div id="time-hud" class="hud time-hud-color"></div> <div id="pause-hud" class="hud">' +
                //textLanguage.pause + '</div> <div id="leaderboard-hud" class="hud-b"><h5 class="hud-main-color">jimboy3100.github.io</h5><div id="leaderboard-data"></div><div id="leaderboard-positions"></div></div> <div id="btl-leaderboard-hud"><div class="hud hud-c"><span id="btl-players-status">Players ready</span>: <span id="btl-players-count">0</span></div></div> <div id="minimap-hud" class="hud-b"><canvas id="minimap-sectors"></canvas><canvas id="minimap"></canvas></div><div id="target-hud" class="hud"><div id="target-player"><span id="target-skin"><img src="https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png" alt=""> </span><span id="target-nick"></span><span id="target-status" class="hud-main-color">' + //class="hud-main-color">[' +
                this.escapeHTML(textLanguage['pause']) + '</div> <div id="leaderboard-hud" class="hud-b"><h5 class="hud-main-color">' + this.escapeHTML(textLanguage['leaderboard']) + '</h5><div id="leaderboard-data"></div><div id="leaderboard-positions"></div></div> <div id="btl-leaderboard-hud"><div class="hud hud-c"></div></div> <div id="minimap-hud" class="hud-b"><canvas id="minimap-sectors"></canvas><canvas id="minimap"></canvas></div><div id="target-hud" class="hud"><div id="target-player"><span id="target-skin"><img src="https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png" alt=""> </span><span id="target-nick"></span><span id="target-status" class="hud-main-color">' + //class="hud-main-color">[' +
                this.escapeHTML(textLanguage['targetNotSet']) + '</span></div><div id="target-summary"></div>' +
                /* #228 Team Target: the actions of the one entry (#lm-target-btn below), shown by app-targeting.js */
                '<div id="lm-target-actions" role="group"' + _lmG1a('aria-label', 'teamtarget.title') + '>' +
                '<a href="#" id="set-targeting" role="button" aria-pressed="false"><span class="ogicon-target" aria-hidden="true"></span> ' + _lmG1s('pack.startStopTargetingFollowing') + '</a>' +
                '<a href="#" id="change-target" role="button"><span class="ogicon-arrow-right" aria-hidden="true"></span> ' + _lmG1s('pack.changeTarget') + '</a>' +
                '<a href="#" id="set-private-minimap" role="button" aria-pressed="false"><span class="ogicon-location2" aria-hidden="true"></span> ' + _lmG1s('teamtarget.selectedOnly') + '</a>' +
                '<a href="#" id="cancel-targeting" role="button"><span class="ogicon-cancel-circle" aria-hidden="true"></span> ' + _lmG1s('pack.cancelTargeting') + '</a>' +
                '</div></div><div id="target-panel-hud" class="hud">' +
                '<a href="#" id="set-debug" class="ogicon-location"></a>' +
                '<a href="#" id="set-fullSpectator" class="ogicon-eye"  style="display: none"></a>' +
                '<a href="#" id="set-ingameSpectator" class="ogicon-power"  style="display: none"></a>' +
                '<a href="#" id="fullscreenBtn" onclick="toggleFullScreen();"  class="ogicon-display"></a>' +
                '<a href="#" id="RotateLeft" onclick="rotateminimapsectors();"  class="ogicon-loop2"></a>' +
                '<a href="#" id="Bino" onclick="legendmod.sendFreeSpectate()"  class="ogicon-pacman"></a>' +
                '<a href="#" id="lm-target-btn" class="ogicon-target" role="button" aria-expanded="false" aria-controls="lm-target-actions"' + _lmG1a('title', 'teamtarget.title') + _lmG1a('aria-label', 'teamtarget.title') + '></a></div>' +
                '<div id="btl-hud" class="hud"></div></div>');
            /* the saved Theme > HUD images at once, not only at the end of LMexpress.js's start */
            try { window.lmHudBg.restore(); } catch (e) { }
            $('body').append('<ul id="messages"></ul>');
            /* LW: show debug/spectate buttons on legendmod.ml too */
            $("body").append('<div id="message-box"><div id="chat-emoticons"></div><div id="message-menu"><a href="#" class="chat-sound-notifications ogicon-volume-high"></a><a href="#" class="chat-active-users ogicon-user-check"></a><a href="#" class="chat-muted-users ogicon-user-minus"></a><a href="#" class="show-chat-emoticons ogicon-smile"></a></div><input type="text" id="message" class="form-control" placeholder="' +
                this.escapeHTML(textLanguage['enterChatMsg']) + '..." maxlength="80"></div>');
            $("body").append('<div id="chat-box"></div>');
            /* #266 FX-UI-07: the HUD and chat boxes are made: a HUD layout drawn before measures them now */
            if (window.LMHudEditor) window.LMHudEditor.refresh();
            var typingInput = document.getElementById('message') as HTMLInputElement | null;
            if (typingInput) _lmBindChatTypingInput(typingInput, this);
            //$("#chat-emoticons").disMojiPicker();
            if ($("#chat-emoticons").disMojiPicker) $("#chat-emoticons").disMojiPicker();
            /* One handler for all browsers. The picker read only twemoji's <img alt> ("undefined"
             * was typed when the twemoji CDN was blocked), Opera got tab/whitespace text, and
             * the emoji was appended at the end past the 80-character limit. */
            $("#chat-emoticons").on("click", ".picker-emoji-content span", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var $s = $(this);
                var txt = $s.children("img").attr("alt") || $s.text();
                var el = /** @type {HTMLInputElement | null} the chat input */ ((document.getElementById("message")) as HTMLInputElement | null);
                if (!txt || !el) return false;
                var s = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
                var e = typeof el.selectionEnd === "number" ? el.selectionEnd : s;
                var v = el.value.slice(0, s) + txt + el.value.slice(e);
                if (el.maxLength > 0 && v.length > el.maxLength) return false;
                el.value = v;
                try { el.focus(); el.selectionStart = el.selectionEnd = s + txt.length; } catch (err) { }
                return false;
            });


            //var twemoji; if (twemoji) twemoji.parse(document.getElementsByClassName("emoji-content")[0]); this needs on LMexpress.sniff3.js
            //var twemoji; if (twemoji) twemoji.parse(document.body);
            /*
            for (const emoji in emoticonicons) {
                if (emoticonicons.hasOwnProperty(emoji)) {
                    $("#chat-emoticons").append('<img src="https://www.legendmod.ml/LMexpress/assets/icons/emoticons/' + emoticonicons[emoji] + '" alt="' + emoji + '" class="emoticon">');
                }
            }*/
            $("body").append('<div id="exp-imp"><div id="exp-imp-menu"><button id="close-exp-imp" class="btn btn-danger">' + this.escapeHTML(textLanguage['close']) + '</button></div><div id="exp-imp-settings"></div></div>');
            /* ids: the language pack handler names these by id, not by position */
            $("#exp-imp-settings").append('<h1 id="lm-exp-title">' + this.escapeHTML(textLanguage['exportSettings']) + '</h1><h2 id="lm-exp-info">' + this.escapeHTML(textLanguage['exportInfo']) + "</h2>");
            this.addOption("#exp-imp-settings", "export-ogarioCommands", textLanguage['commands'], true);
            this.addOption("#exp-imp-settings", "export-ogarioHotkeys", textLanguage['hotkeys'], true);
            this.addOption("#exp-imp-settings", "export-ogarioPlayerProfiles",
                textLanguage['profiles'], true), this.addOption("#exp-imp-settings", "export-ogarioSettings", textLanguage['settings'], true);
            this.addOption("#exp-imp-settings", "export-ogarioThemeSettings", textLanguage['theme'], true);
            $("#exp-imp-settings").append('<textarea id="export-settings" class="form-control" rows="14" cols="100" spellcheck="false" readonly></textarea><button id="export-settings-btn" class="btn btn-block btn-success">' + this.escapeHTML(textLanguage['exportSettings']) + "</button>");
            $("#exp-imp-settings").append('<h1 id="lm-imp-title">' + this.escapeHTML(textLanguage['importSettings']) + '</h1><h2 id="lm-imp-info">' +
                this.escapeHTML(textLanguage['importInfo']) + "</h2>"), this.addOption("#exp-imp-settings", "import-ogarioCommands", textLanguage['commands'], true);
            this.addOption("#exp-imp-settings", "import-ogarioHotkeys", textLanguage['hotkeys'], true);
            this.addOption("#exp-imp-settings", "import-ogarioPlayerProfiles", textLanguage['profiles'], true);
            this.addOption("#exp-imp-settings", "import-ogarioSettings", textLanguage['settings'], true);
            this.addOption("#exp-imp-settings", "import-ogarioThemeSettings", textLanguage['theme'], true);
            $("#exp-imp-settings").append('<textarea id="import-settings" class="form-control" rows="14" cols="100" spellcheck="false"></textarea><button id="import-settings-btn" class="btn btn-block btn-success">' +
                this.escapeHTML(textLanguage['importSettings']) + "</button>");
            if (Settings) Settings.setThemeMenu();
            /* the Theme workshop's button, at the top of the Theme tab where the Theme preset list was:
             * the window (LMexpress/modules/themeworkshop.js) is loaded the first time it is opened
             * (feature-loaders.js LMThemeWorkshop) */
            $('<button type="button" class="btn btn-block btn-info lm-tw-open" data-i18n="modules.themeworkshop.title"></button>')
                .text(lmT('modules.themeworkshop.title')).prependTo('#theme-main')
                .on('click', /** @param {LmJqEvent} ev a jQuery event */ function (ev: LmJqEvent) {
                    ev.preventDefault();
                    if (window.LMThemeWorkshop && typeof window.LMThemeWorkshop.open === 'function') window.LMThemeWorkshop.open();
                });
            /** @type {number} */
            var e: number = 0;
            for (; e < profiles.length; e++) {
                $("#skins").append(this._lmProfileBoxHtml(e));
                this.setSkinPreview(profiles[e].skinURL, "profile-" + e);
                if (e === this.selectedProfile) {
                    $("#profile-" + e).addClass("selected");
                }
            }
            this._lmProfileLabels();
            this.setHideUserForms();
        },
        /* The one search of a menu list (Settings, Theme, Hotkeys): the box, the accent and case folding, a 120 ms
         * debounce, the rows (and sections) that do not match hidden (.lm-ss-hide), the no-match line, the clearing.
         * Display only: no setting is read or changed. The timer is its own; the caller places box and empty. */
        _lmListSearch(o) {
            /* the same folding as the skin shop's search (shop/skin-shop-core.js _lmSkinFold); two copies on purpose
             * (#80 F4.3): the standalone shop page has no engine, and the engine runs without the LMexpress utils */
            var fold = function (s: unknown): string {
                var t = String(s || '');
                try { t = t.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { }
                return t.toLowerCase();
            };
            /* a row's own text: a dropdown's choices (e.g. every hotkey command) matched everything */
            var ownText = function (n: Node): string {
                if (n.nodeType === 3) return n.nodeValue || '';
                if (n.nodeType !== 1 || /^(SELECT|OPTION|SCRIPT|STYLE)$/i.test(n.nodeName)) return '';
                var s = '';
                for (var c = n.firstChild; c; c = c.nextSibling) s += ownText(c);
                return s;
            };
            var ph = function () { return '🔍 ' + ((window.lmT && window.lmT(o.placeholder)) || ''); };
            var box = document.createElement('div');
            box.className = 'lm-list-search' + (o.wrapClass ? ' ' + o.wrapClass : '');
            /* the same distance from the tab row in every tab (owner 2026-12-16): the Settings box is inside its panel
             * (its top padding and the sub-tab row's spacing), the Theme and Hotkeys boxes sit above theirs and add it themselves:
             * their tab row (39px tall) lies over the top of the box, so 39px + the Settings box's 18px (owner's measurement:
             * row 169-208, box 169-240, input 208-238 with 38px) */
            box.setAttribute('style', o.abovePanel ? 'padding:57px 8px 2px;' : 'padding:6px 8px 2px;');
            var input = document.createElement('input');
            input.type = 'search';
            input.id = o.id;
            input.className = 'form-control input-sm';
            input.setAttribute('autocomplete', 'off');
            input.setAttribute('placeholder', ph());
            box.appendChild(input);
            /* shown when the search finds nothing (data-i18n: follows a language change) */
            var empty = document.createElement('div');
            empty.id = o.emptyId;
            empty.setAttribute('role', 'status');
            empty.setAttribute('data-i18n', 'settings.ssNoMatch');
            empty.setAttribute('style', 'display:none;padding:6px 10px;font-size:12px;opacity:.8;');
            empty.textContent = lmT('settings.ssNoMatch');
            var timer: number | null = null;
            var query = function (): string { return fold(input.value).trim(); };
            var apply = function () {
                var q = query();
                var crossHits = o.before ? o.before(q) : 0;
                var shown = 0;
                var secs = o.sections();
                for (var si = 0; si < secs.length; si++) {
                    var sec = secs[si]!, items = o.items(sec);
                    if (!q) {
                        for (var ii = 0; ii < items.length; ii++) items[ii]!.classList.remove('lm-ss-hide');
                        sec.classList.remove('lm-ss-hide');
                        shown++;
                        continue;
                    }
                    var headHit = !!o.head && fold(o.head(sec)).indexOf(q) >= 0;
                    var any = false;
                    for (var ri = 0; ri < items.length; ri++) {
                        var row = items[ri]!;
                        /* #226: a row its device does not offer (hidden in its own style, Mobile / Touch) is no result */
                        if (row.style.display === 'none') continue;
                        var hit = headHit || fold(o.text ? o.text(row) : ownText(row)).indexOf(q) >= 0;
                        row.classList.toggle('lm-ss-hide', !hit);
                        if (hit) any = true;
                    }
                    var vis = any || headHit;
                    sec.classList.toggle('lm-ss-hide', !vis);
                    if (vis) shown++;
                }
                empty.style.display = shown === 0 && !!q && !crossHits ? '' : 'none';
                if (o.after) o.after(q);
            };
            var soon = function () { clearTimeout(timer); timer = setTimeout(apply, 120); };
            input.addEventListener('input', function (e: Event) { if (o.quiet) e.stopPropagation(); soon(); });
            if (o.quiet) input.addEventListener('change', function (e: Event) { e.stopPropagation(); });
            /* #217: a language change renames the rows: a typed query is matched again against the new texts */
            if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
                input.setAttribute('placeholder', ph());
                if (query()) soon();
            });
            if (!document.getElementById('lm-list-search-style')) {
                var st = document.createElement('style');
                st.id = 'lm-list-search-style';
                st.textContent = '.lm-ss-hide{display:none!important}.lm-list-search input[type=search]{display:block;width:100%;max-width:none;box-sizing:border-box}';
                document.head.appendChild(st);
            }
            return {
                box: box, input: input, empty: empty, query: query, fold: fold, apply: apply,
                reset: function (keep?: boolean) {
                    if (!keep && query()) input.value = '';
                    clearTimeout(timer);
                    timer = null;
                    apply();
                }
            };
        },
    });

    function _lmBindChatTypingInput(input: HTMLInputElement & { _lmTypingBound?: boolean }, app: LmApplication): void {
        // Bound once per element. Only the timestamp is retained, never the draft.
        if (input._lmTypingBound) return;
        input._lmTypingBound = true;
        input.addEventListener('input', function () {
            app._lmChatTypingAt = input.value.trim() ? Date.now() : 0;
        });
        input.addEventListener('blur', function () { app._lmChatTypingAt = 0; });
    }
    /* ── Persistent Agario Ad Suppression (called from setMenu) ──
     * One-time hide is not enough — agario's code re-shows ads dynamically.
     * This uses multiple layers: DOM removal + function nooping + MutationObserver + CSS.
     * The observer watches only the direct children of the ad containers' parents and of
     * the body (where agario re-appends them), not the whole body subtree.
     * Declared after the merge call (hoisted): the test rebuild of source-paths.js wants the merge
     * call within the first 1000 characters. */
    function _lmSuppressAgarAds(): void {
        var _adList = "#advertisement, #adbg, #a320x250, #g320x250, #s320x250, #adsBottom, .agario-promo-container, #adContainer, #preroll-container";
        var _adParents: HTMLElement[] = [];
        document.querySelectorAll(_adList).forEach(function (ad) {
            var p = ad.parentElement;
            if (p && _adParents.indexOf(p) === -1) _adParents.push(p);
        });
        $(_adList).remove();
        /* Noop ad display functions if they exist on the Core/UI objects */
        try {
            if (window.Core && window.Core.ui && window.Core.ui.mainUI) {
                window.Core.ui.mainUI.showAds = function () { };
                if (window.Core.ui.mainUI.showInterstitial) window.Core.ui.mainUI.showInterstitial = function () { };
            }
        } catch (e) { }
        /* MutationObserver: catch dynamically injected ad containers */
        var _adSelectors = ['advertisement', 'adbg', 'a320x250', 'g320x250', 's320x250', 'adsBottom', 'adContainer', 'preroll-container', 'agario-promo-container'];
        var _adObserver = new MutationObserver(function (mutations) {
            for (var m = 0; m < mutations.length; m++) {
                var added = mutations[m].addedNodes;
                for (var n = 0; n < added.length; n++) {
                    var node = /** @type {Element} used only when nodeType is 1 (an element), checked next */ ((added[n]) as Element);
                    if (node.nodeType !== 1) continue;
                    if (_adSelectors.indexOf(node.id) !== -1 || (node.className && typeof node.className === 'string' && (node.className.includes('agario-promo') || node.className.includes('ad-container')))) {
                        node.remove();
                    }
                }
            }
        });
        _adParents.forEach(function (p) { _adObserver.observe(p, { childList: true }); });
        if (_adParents.indexOf(document.body) === -1) _adObserver.observe(document.body, { childList: true });
        /* CSS safety net: hide any surviving ad elements */
        var _adStyle = document.createElement('style');
        _adStyle.textContent = '#advertisement,#adbg,#a320x250,#g320x250,#s320x250,#adsBottom,#adContainer,#preroll-container,.agario-promo-container,.agario-promo{display:none!important;visibility:hidden!important;width:0!important;height:0!important;overflow:hidden!important;pointer-events:none!important}';
        document.head.appendChild(_adStyle);
    }

    window._lmCore_app_menu_build = true;
})();
