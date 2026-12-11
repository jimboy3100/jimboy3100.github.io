// @ts-check
/* Menu, HUD, Tools tab, minimap shortcut rows, leaderboard dropdowns & footer DOM setup.
 * Extracted cleanly from initializeLM in LMexpress.js (L5645-5973, L6393-6435).
 *
 * Depends on: utils/html-escape.js, i18n/i18n-bridge.js, boot/boot-state.js
 */
(function () {
    'use strict';
    if (window._lmBootDomSetupLoaded) return;
    window._lmBootDomSetupLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    var xT = window._lmxT || String;
    var _lmxE = window._lmxE || String;
    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    function snapshotThemeInputs() {
        window.legbgcolor   = $('#menuPanelColor').val();
        window.legbgpic     = $('#menuBg').val();
        window.legmaincolor = $('#hudMainColor ').val();
    }

    function buildOverlaysAndNotes() {
        $("button[data-itr='page_spectate'], button:contains('Spectate')").html('<span class="glyphicon glyphicon-globe"></span>').attr('data-toggle', 'tooltip').prop('title', xT('pack.spectate'));
        $("button[data-itr='page_logout'], button:contains('Logout')").html('<span class="glyphicon glyphicon-off"></span>').attr('data-toggle', 'tooltip').prop('title', xT('pack.logout'));
        $("button:contains('Copy')").removeClass('btn-info').addClass('btn-link');

        $('#create-party-btn-2').html('<span class="glyphicon glyphicon-plus"></span>').attr('data-toggle', 'tooltip').prop('title', xT('lmx.ex.createParty'));
        $('#join-party-btn').html('<span class="glyphicon glyphicon-save"></span>').attr('data-toggle', 'tooltip').prop('title', xT('lmx.ex.joinParty')).attr('style', 'width: 49% !important; float: right;');

        $('body').prepend('<div id="backgroundFade" style="width: 100%; height: 100%; position: absolute; background: black; z-index: 100; opacity: 0.6; display: none;"></div>');

        $('#overlays-hud').prepend(
            '<div id="statsInfo" class="main-color" style="pointer-events: auto;display: none;font-size: 13px;margin-top: 3px;float: left;font-weight: 700;background-color: rgba(0, 0, 0, 0.2);padding: 3px;border-radius: var(--lm-radius-s,4px);width: 65%;height: 44px;z-index: 15;margin: auto;top: 0px;right: 0px;left: 0px;bottom: 85px;position: fixed;pointer-events: auto;color: #ffffff;">' +
            '<p style="float: right; margin-right: 10px;"><span id="notesServer">' + _lmxE('pack.servers') + ': </span><span id="numServers"></span> (<span id="pps"></span> <span data-toggle="tooltip" data-placement="top" data-i18n-title="lmx.ex.playersPerServer" data-original-title="' + _lmxE('lmx.ex.playersPerServer') + '">PPS</span>)</p>' +
            '<p style="float: right;margin-right: 100px;"><span id="notesPlayers">' + _lmxE('pack.players') + ': </span><span id="numPlayers"></span> / <span id="totalPlayers"  data-toggle="tooltip" data-placement="top" data-i18n-title="lmx.ex.totalPlayersOnline" data-original-title="' + _lmxE('lmx.ex.totalPlayersOnline') + '"></span></p></div>' +
            '<div id="searchHud" class="hud" style="width: 65%; height: 60px; z-index: 15; margin: auto; top: 0; right: 0; left: 0; bottom: 0; position: fixed;">' +
            '<div id="" style="margin-top: 10px;">' +
            '<input id="searchInput" class="form-control" title="" placeholder="' + _lmxE('pack.enterFriendTokenIp') + '" style="pointer-events: auto;background-color: var(--lm-pc2, #002f52);color: var(--lm-tc, #fff);border: 1px solid var(--lm-pc2, #002f52);margin-bottom: 10px;float: left;width: 80% !important;text-align: center;">' +
            '<button id="searchBtn" class="btn btn-copy-token copy-party-token btn-primary" data-toggle="tooltip" data-placement="bottom" data-i18n-title="lmx.ex.cancelSearch" data-original-title="' + _lmxE('lmx.ex.cancelSearch') + '" style="pointer-events: auto;margin-bottom:10px;width: 15%;"><span id="searchSpan"><i class="fa fa-search"></i></span></button>' +
            '</div></div>'
        );
        $('#regionmodecheck').hide();
        $('#clantag').attr('placeholder', xT('pack.passwordTag'));

        $('#videoSkins').parent().parent().tooltip({
            title: function () { return xT('lmx.ex.videoSkinsTip', ['https://www.legendmod.ml/developers/videoskins.html']); },
            placement: 'top'
        });

        $('#statsInfo').before(
            '<div id="notes" class="main-color" style="display:none;font-size: 13px;float: left;font-weight: 700;border-radius: var(--lm-radius-s,4px);width: 65%;height: 147px;z-index: 15;margin: auto;top: 0px;right: 0px;left: 0px;bottom: 400px;position: fixed;pointer-events: auto;color: rgb(255, 255, 255);padding: 10px;background-color: rgba(0, 0, 0, 0.2);"><h5 id="notesaveforlater" class="main-color text-center" style="margin-top: 0px;">' + _lmxE('pack.saveForLater') + '</h5>' +
            '<input id="note1" class="form-control main-color note" style="background: transparent;color: lightgrey;  width: 25%;float:left; border: none; border-bottom: 1px solid; border-color: darkgrey; margin-right: 7px; text-align: center;">' +
            '<input id="note2" class="form-control main-color note" style="background: transparent;color: lightgrey;  width: 24%; float: left; border: none; border-bottom: 1px solid; border-color: darkgrey; margin-left: 0px; margin-right: 7px; text-align: center; ">' +
            '<input id="note3" class="form-control main-color note" style="background: transparent;color: lightgrey; width: 49%; border: none; border-bottom: 1px solid; border-color: darkgrey; margin-left: 10px; text-align: center; ">' +
            '<input id="note4" class="form-control main-color note" style="background: transparent;color: lightgrey;  width: 25%; float: left; border: none; border-bottom: 1px solid; border-color: darkgrey; margin-right: 7px; text-align: center; ">' +
            '<input id="note5" class="form-control main-color note" style="background: transparent;color: lightgrey;  width: 24%; float: left; border: none; border-bottom: 1px solid; border-color: darkgrey; margin-left: 0px; margin-right: 7px; text-align: center; ">' +
            '<input id="note6" class="form-control main-color note" style="background: transparent;color: lightgrey;  width: 49%; border: none; border-bottom: 1px solid; border-color: darkgrey; margin-left: 10px; text-align: center; ">' +
            '<input id="note7" class="form-control main-color note" style="background: transparent;color: lightgrey;  border: none; border-bottom: 1px solid; border-color: darkgrey; text-align: center; ">' +
            '</div>'
        );
        $('#notes').append('<button id="closeBtn" class="btn btn-danger" style="margin-top: 20px;" data-original-title="" title="">' + _lmxE('pack.close') + '</button>');
    }

    function buildToolsTab() {
        var langOptions = typeof window._lmxLanguageOptions === 'function' ? window._lmxLanguageOptions() : '';

        /* its tooltip text follows the language through LMi18n.apply (data-i18n-data-original-title, DUP-15b) */
        $('.menu-tabs>:nth-child(2)').after('<li class="legend-tab" style="width: 16.66%; padding:12px;" data-toggle="tooltip" data-i18n-data-original-title="pack.tools" data-original-title="' + _lmxE('pack.tools') + '" data-placement="top"><a style="margin-top: 2px; height: 100%; padding:12px;" onclick="$(\'#main-menu\').children(\'div\').hide(); $(\'.menu-tabs\').children(\'li\').removeClass(\'active\'); $(\'.menu-tabs\').children(\'li\').children(\'a\').removeClass(\'active\'); $(\'#legend\').fadeIn(); $(this).addClass(\'active\'); $(this).parent().addClass(\'active\'); " href="javascript:void(0);" class="fa fa-puzzle-piece fa-lg"></a></li>');
        $('.menu-tabs').children().attr('style', 'width: 16.66%');

        $('#main-menu>#profile').after(
            '<div id="legend" class="menu-panel"><div class="agario-panel legend-panel">' +
            '<button id="SHOSHOBtn" type="button" class="btn btn-sm btn-warning" aria-pressed="false" autocomplete="off" style="margin-top: 2px; width: 49.5%; border-color: darkslategrey; margin-right: 0.5%;"><i class="fa fa-puzzle-piece"></i>' + esc(window.Premadeletter42) + '</button>' +
            '<button id="HideAllBthn" type="button" class="btn btn-sm btn-danger" aria-pressed="false" autocomplete="off" data-toggle="tooltip" data-placement="right" data-original-title="' + _lmxE('lmx.ex.hideAllTip') + '" style="margin-top: 2px; width: 49.5%; border-color: darkslategrey; margin-left: 0.5%;"><i class="fa fa-exclamation-triangle"></i>' + esc(window.Premadeletter49) + '</button>' +
            '<button id="OpenuserScripts" type="submit" class="btn btn-primary btn 2" style="margin-top: 2px; display: block; width: 100%; padding: 4px 0 6px 0;"><i class="fa fa-code"></i>' + _lmxE('pack.userScripts') + '</button>' +
            '<button id="SpecialDealsBtn" class="btn btn-primary btn btn-shop" type="submit" disabled="disabled" onclick="BeforeSpecialDeals(); return false;" style=" width: 100%; padding: 4px 0px 6px; margin-top: 2px; position: relative; overflow: hidden; opacity: 0.5; filter: grayscale(35%); cursor: not-allowed; pointer-events: none;" title="' + _lmxE('lmx.ex.loginPlayFirst') + '" data-itr="page_shop"><i class="fa fa-paint-brush"></i><span data-i18n="lmx.ex.agarioSkins">' + _lmxE('lmx.ex.agarioSkins') + '</span><div class="lm-ribbon-badge" style="position: absolute; top: 0; right: 0; background: linear-gradient(135deg, #ff0044 0%, #ff6600 100%); color: #ffffff; font-size: 7px; font-weight: 800; padding: 2px 4px; border-bottom-left-radius: 4px; letter-spacing: 0.3px; text-transform: uppercase; line-height: 1; box-shadow: 0 1px 3px rgba(0,0,0,0.5); text-shadow: 0 1px 1px rgba(0,0,0,0.8); pointer-events: none; z-index: 10; opacity: 1 !important; filter: none !important;" data-i18n="needLogin">' + _lmxE('needLogin') + '</div></button>' +
            '<button id="LegendmodShop" class="btn btn-primary btn" type="submit" onclick="BeforeLegendmodShop(); return false;" style=" width: 100%; padding: 4px 0px 6px; margin-top: 2px;" data-itr="page_shop"><i class="fa fa-briefcase"></i>' + _lmxE('agario.page_shop') + '</button>' +
            '<div id="lm-tools-imgs" class="input-box" style="text-align: center; font-size: 12px; margin-top: 2px; padding: 4px 0 0px 0;">' +
            '<input id="minimapPicture" class="form-control" placeholder="' + _lmxE('pack.minimapImageUrl') + '" value="" style="margin-top: 2px; display: block;" onblur="setminbgname();" data-toggle="tooltip" data-placement="right" data-original-title="' + _lmxE('pack.urlOfImageStarting') + '" >' +
            '<input id="leadbPicture" class="form-control" placeholder="' + _lmxE('pack.leaderboardImageUrl') + '" value="" style="margin-top: 2px; display: none;" onblur="setleadbgname();" data-toggle="tooltip" data-placement="right" data-original-title="' + _lmxE('pack.urlOfImageStarting') + '" >' +
            '<input id="leadbtext" class="form-control" placeholder="' + _lmxE('lmx.ex.leaderboardLogoText') + '" value="" style="margin-top: 2px; display: none; " onblur="setleadbtext();">' +
            '<input id="teambPicture" class="form-control" placeholder="' + _lmxE('pack.teamboardImageUrl') + '" value="" style="margin-top: 2px; display: none;" onblur="setteambgname();" data-toggle="tooltip" data-placement="right"  data-original-title="' + _lmxE('pack.urlOfImageStarting') + '" >' +
            '<input id="teambtext" class="form-control" data-i18n-placeholder="pack.teamboardLogoText" placeholder="' + _lmxE('pack.teamboardLogoText') + '" value="" style="margin-top: 2px; display: none; " onblur="setteambtext();">' +
            '<input id="canvasPicture" class="form-control" placeholder="' + _lmxE('pack.mainCanvasImageUrl') + '" value="" style="margin-top: 2px; display: none;" onblur="setcanvasbgname();" data-toggle="tooltip" data-placement="right" data-original-title="' + _lmxE('pack.urlOfImageStarting') + '" >' +
            '</div>' +
            '<div class="input-box" style="text-align: center; font-size: 12px; margin-top: 0px; padding: 4px 0 0px 0;"><span id="legendmanualmess" class="title" style="">' + _lmxE('pack.manualMessageIconsYoutube') + ':  </span>' +
            '<select id="changephotos" class="form-control" onchange="changePhotoFun();" required="" data-original-title="" title="" style="display:inline; width: 35%" >' +
            '<option value="1" data-itr="">' + _lmxE('pack.icon') + ' 1</option><option value="2" data-itr="">' + _lmxE('pack.icon') + ' 2</option>' +
            '<option value="3" data-itr="">' + _lmxE('pack.icon') + ' 3</option><option value="4" data-itr="">' + _lmxE('pack.icon') + ' 4</option>' +
            '<option value="5" data-itr="">' + _lmxE('pack.icon') + ' 5</option><option value="6" data-itr="">' + _lmxE('pack.icon') + ' 6</option>' +
            '<option value="7" data-itr="">Youtube 1</option><option value="8" data-itr="">Youtube 2</option>' + // i18n-ok: brand name
            '<option value="9" data-itr="">Youtube 3</option><option value="10" data-itr="">Youtube 4</option>' + // i18n-ok: brand name
            '<option value="11" data-itr="">Youtube 5</option><option value="12" data-itr="">Youtube 6</option>' + // i18n-ok: brand name
            '</select>' +
            '</div></div>' +
            '<div class="input-box" style="text-align: center; font-size: 12px; margin-top: 0px; padding: 0px 0 0px 0;"><span id="legendlanguagetext" class="title" style=""><span data-i18n="lmx.ex.chooseLanguage">' + _lmxE('lmx.ex.chooseLanguage') + '</span>:  </span>' +
            '<select id="legendlanguages" class="form-control" onchange="changeModLanguage(true);" required="" data-original-title="" title="" style="display:inline; width: 50%" ></select></div>' +
            '<div class="input-box" style="text-align: center; font-size: 12px; margin-top: 4px; padding: 0px 0 0px 0;"><span id="legenddiscordwebh" class="title" style="">' + _lmxE('pack.discordWebhookUrlFor') + '  </span>' +
            '<input id="discwebhook1" class="form-control" placeholder="' + _lmxE('pack.discordWebhookUrl') + ' 1" value="" data-toggle="tooltip" data-placement="right" data-original-title="' + _lmxE('pack.mustBeFilledFor') + '. https://discord.com/api/webhooks/.../..." style="margin-top: 2px; width: 49.5%; border-color: darkslategrey; margin-left: 0.5%; display: inline-block; " onblur="setdiscwebhook1();">' +
            '<input id="discwebhook2" class="form-control" placeholder="' + _lmxE('pack.discordWebhookUrl') + ' 2" value="" data-toggle="tooltip" data-placement="right" data-original-title="' + _lmxE('pack.secondaryWebhookOptional') + '. https://discord.com/api/webhooks/.../..." style="margin-top: 2px; width: 49.5%; border-color: darkslategrey; margin-right: 0.5%; display: inline-block;" onblur="setdiscwebhook2();">' +
            '<div class="input-box" style="text-align: center; font-size: 12px; margin-top: 4px; padding: 0px 0 0px 0;"><span id="legendotherscripts" class="title" style="">' + _lmxE('pack.expansions') + ': </span></div>' +
            '<div id="LEGENDAds2"></div><div id="LEGENDAds3"></div></div></div>'
        );

        var msgInputsFrag = document.createDocumentFragment();
        var makeMsgInput = function (id: string, placeholder: string, display: string, onblur: string, tooltip?: string) {
            var inp = document.createElement('input');
            inp.id = id;
            inp.className = 'form-control';
            inp.placeholder = placeholder;
            inp.value = '';
            inp.style.marginTop = '2px';
            inp.style.display = display;
            inp.setAttribute('onblur', onblur);
            if (tooltip) {
                inp.setAttribute('data-toggle', 'tooltip');
                inp.setAttribute('data-placement', 'right');
                inp.setAttribute('data-original-title', tooltip);
            }
            msgInputsFrag.appendChild(inp);
        };
        for (var i = 1; i <= 6; i++) makeMsgInput('pic' + i + 'data', xT('pack.messageIconText') + ' ' + i, i === 1 ? 'block' : 'none', 'setpic' + i + 'data();');
        for (var i = 1; i <= 6; i++) makeMsgInput('yt' + i + 'data', xT('pack.youtubeMessageText') + ' ' + i, 'none', 'setyt' + i + 'data();');
        for (var i = 1; i <= 6; i++) makeMsgInput('pic' + i + 'url', xT('pack.messageIconImgurUrl') + ' ' + i, i === 1 ? 'block' : 'none', 'setpic' + i + 'url();', xT('pack.eG') + ' https://i.imgur.com/RVBi3T1.gif');
        for (var i = 1; i <= 6; i++) makeMsgInput('yt' + i + 'url', xT('pack.youtubeMessageUrl') + ' ' + i, 'none', 'setyt' + i + 'url();', xT('pack.urlOfYoutubeTo'));
        $('#changephotos').after(msgInputsFrag);
        if (langOptions) $('#legendlanguages').html(langOptions);

        /* Relocate HUD/screen image inputs to Theme tab beside matching settings */
        var rows = [
            ['#theme-minimap', 'minimapPicture', 'pack.minimapImageUrl'],
            ['#theme-hud', 'leadbPicture', 'pack.leaderboardImageUrl'],
            ['#theme-hud', 'leadbtext', 'lmx.ex.leaderboardLogoText'],
            ['#theme-hud', 'teambPicture', 'pack.teamboardImageUrl'],
            ['#theme-hud', 'teambtext', 'pack.teamboardLogoText'],
            ['#theme-images', 'canvasPicture', 'pkg.d1.screenBg']
        ];
        rows.forEach(function (r) {
            var host = $(r[0]), inp = $('#' + r[1]);
            if (!host.length || !inp.length) { inp.css('display', 'block'); return; }
            var row = $('<div class="input-box lm-manual-img"><span class="title-box"></span></div>');
            row.find('.title-box').attr('data-i18n', r[2]).text(xT(r[2]));
            inp.css({ display: '', marginTop: '' }).appendTo(row);
            var after = r[1] === 'canvasPicture' ? $('#backgroundAlpha-slider').closest('.slider-box') : $();
            if (after.length && after.parent().is(host)) row.insertAfter(after); else row.appendTo(host);
        });
        [['minimapPicture', 'minimapbckimg'], ['leadbPicture', 'leadbimg'], ['teambPicture', 'teambimg']].forEach(function (f) {
            var el = /** @type {HTMLInputElement | null} */ ((document.getElementById(f[0])) as HTMLInputElement | null), v = window.lmUtil.lsGet(f[1]);
            if (el && !el.value && v && v !== 'null') el.value = v;
        });
        var src = $('#lm-tools-imgs');
        if (src.length && !src.children().length) src.remove();
    }

    function buildHudShortcutsAndLeaderboardMenu() {
        $('#UserProfile').css('font-size', '12px');
        $('#leaderboard-menu').css('pointer-events', 'auto');
        if (typeof window.changeFrameWorkStart === 'function') window.changeFrameWorkStart();

        for (var n = 1; n <= 7; n++) $('#note' + n).val(window.lmUtil.lsGet('note' + n)); /* null when the storage is blocked */
        $('.note').on('input change keyup', /** @param {{ target: HTMLElement }} event jQuery's event */ function (event: { target: HTMLElement }) {
            window.lmUtil.lsSet(event.target.id, $(event.target).val()); /* false when full or blocked (it threw on every key) */
        });

        $('#exp-bar > .icon-user').addClass('fa fa-cog fa-spin fa-3x fa-fw').removeClass('icon-user');
        $('#import-settings-btn').attr('class', 'btn btn-success');

        $('#searchHud').after(
            '<div id="searchLog" class="main-color" style="font-size: 13px;float: left;font-weight: 700;border-radius: var(--lm-radius-s,4px);width: 65%;height: 270px;z-index: 15;margin: auto;top: 0px;right: 0px;left: 0px;bottom: -390px;position: fixed;pointer-events: auto;color: rgb(255, 255, 255);padding: 10px;display: none;background-color: rgba(0, 0, 0, 0.2);"><h5 id="logTitle" class="main-color text-center" style="margin-top: 0px;">' + _lmxE('lmx.ex.results') + '</h5>' +
            '<div id="log" style="font-weight: normal; overflow-x: hidden; overflow-y: auto;height: 90%;"></div></div>'
        );

        $('#minimap-hud').prepend(
            '<div id="shortcuts-hud" class="hud" style="width: 70%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -30px; display: block;">' +
            '<button type="button" id="VoiceSpeakerBtn" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" aria-pressed="true"><i id="VoiceSpeakerIcon" class="fa fa-volume-up" aria-hidden="true"></i></button>' +
            '<button type="button" id="VoiceBtn" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%; opacity: .45;" aria-pressed="false"><i id="VoiceMicIcon" class="fa fa-microphone-slash" aria-hidden="true"></i></button>' +
            '<button id="MiniScripts" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="setscriptingfunction();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.miniScripts') + '"><i id="MiniScripts1" class="fa fa-linode" style="padding-left: 0px;"></i></button>' +
            '<button id="SendCommands" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="setmessagecomfunction();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.messageScriptCommands') + '"><i id="SendCommands1" class="fa fa-sitemap" style="padding-left: 0px;"></i></button>' +
            '<button id="Images" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="seticonfunction();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.messageImgurIcons') + '"><i id="Images1" class="fa fa-picture-o" style="padding-left: 0px;"></i></button>' +
            '<button id="yout" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="setytfunction();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.messageYoutubeVideos') + '"><i id="yout1" class="fa fa-youtube" style="padding-left: 0px;"></i></button></div>'
        );

        $('#minimap-hud').prepend(
            '<div id="images-hud" class="hud" style="width: 70%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -60px; display: none;">' +
            '<button id="sendicon1" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendicon1();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.icon1') + '"><i id="sendicon11" class="fa fa-exclamation-triangle" style="padding-left: 0px;"></i></button>' +
            '<button id="sendicon2" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendicon2();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.icon2') + '"><i id="sendicon21" class="fa fa-question-circle" style="padding-left: 0px;"></i></button>' +
            '<button id="sendicon3" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendicon3();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.icon3') + '"><i id="sendicon31" class="fa fa-wheelchair" style="padding-center: 0px;"></i></button>' +
            '<button id="sendicon4" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendicon4();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.icon4') + '"><i id="sendicon41" class="fa fa-cutlery" style="padding-center: 0px;"></i></button>' +
            '<button id="sendicon5" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendicon5();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.icon5') + '"><i id="sendicon51" class="fa fa-bed" style="padding-left: 0px;"></i></button>' +
            '<button id="sendicon6" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendicon6();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.icon6') + '"><i id="sendicon61" class="fa fa-telegram" style="padding-left: 0px;"></i></button></div>'
        );

        $('#minimap-hud').prepend(
            '<div id="yt-hud" class="hud" style="width: 70%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -60px; display: none;">' +
            '<button id="sendyt1" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendyt1();" data-toggle="tooltip" data-original-title="Rick Astley - Never Gonna Give You Up"><i id="sendyt11" class="fa fa-music" style="padding-left: 0px;"></i></button>' + // i18n-ok: song title (proper name), the player can change it
            '<button id="sendyt2" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendyt2();" data-toggle="tooltip" data-original-title="Survivor - Eye Of The Tiger"><i id="sendyt21" class="fa fa-music" style="padding-left: 0px;"></i></button>' + // i18n-ok: song title (proper name), the player can change it
            '<button id="sendyt3" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendyt3();" data-toggle="tooltip" data-original-title="Lion king - The Lion Sleeps Tonight"><i id="sendyt31" class="fa fa-music" style="padding-center: 0px;"></i></button>' + // i18n-ok: song title (proper name), the player can change it
            '<button id="sendyt4" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendyt4();" data-toggle="tooltip" data-original-title="Agario - Jumbo Solo vs Teams"><i id="sendyt41" class="fa fa-video-camera" style="padding-center: 0px;"></i></button>' + // i18n-ok: video title (proper name), the player can change it
            '<button id="sendyt5" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendyt5();" data-toggle="tooltip" data-original-title="Agario - Kill3r vs Teams"><i id="sendyt51" class="fa fa-video-camera" style="padding-left: 0px;"></i></button>' + // i18n-ok: video title (proper name), the player can change it
            '<button id="sendyt6" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="sendyt6();" data-toggle="tooltip" data-original-title="' + _lmxE('lmx.ex.promoVideo') + '"><i id="sendyt61" class="fa fa-telegram" style="padding-left: 0px;"></i></button></div>'
        );

        $('#minimap-hud').prepend(
            '<div id="msgcommands-hud" class="hud" style="width: 70%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -60px; display: none;">' +
            '<button id="msgcommand1" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="msgcommand1f();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.helloTeam') + '"><i id="msgcommand11" class="fa fa-coffee" style="padding-left: 0px;"></i></button>' +
            '<button id="msgcommand2" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="msgcommand2f();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.laughToTeam') + '"><i id="msgcommand21" class="fa fa-smile-o" style="padding-left: 0px;"></i></button>' +
            '<button id="msgcommand3" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="msgcommand3f();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.teamChangeNameTo') + '"><i id="msgcommand31" class="fa fa-magic" style="padding-center: 0px;"></i></button>' +
            '<button id="msgcommand4" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="msgcommand4f();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.trollOnDeath') + '"><i id="msgcommand41" class="fa fa-bath" style="padding-center: 0px;"></i></button>' +
            '<button id="msgcommand6" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 16%; height: 100%;" onclick="msgcommand6f();" data-toggle="tooltip" data-original-title="' + _lmxE('pack.insaneModeHideEverything') + '"><i id="msgcommand" class="fa fa-exclamation-triangle" style="padding-left: 0px;"></i></button></div>'
        );

        $('#minimap-hud').prepend(
            '<div id="scripting-hud" class="hud" style="width: 12.5%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -60px; display: none;">' +
            '<button id="Cutnames" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 100%; height: 100%;" data-toggle="tooltip" data-original-title="' + _lmxE('pack.editNames') + '"><i id="Cutnames1" class="fa fa-scissors" style="padding-left: 0px;"></i></button></div>'
        );

        var mc = window.legmaincolor;
        $('#leaderboard-hud').append(
            '<div id="leaderboard-menu" style="pointer-events: auto;">' +
            '<a id="searchShortcut" class="btn btn-info" data-toggle="tooltip" data-placement="left" data-original-title="' + _lmxE('pack.joinServerBackspace') + '" style="width: 33.3%;text-shadow: 0.3px 0.3px #000000;font-size: small;margin-top: 0px;border-top-color: rgb(141, 201, 64);border-bottom-style: none;border-left-style: none;border: none;margin-top: 0px; background-color: transparent;color: ' + esc(mc) + ' ; " title=""><i class="fa fa-search fa-lg"></i></a>' +
            '<a id="copySIPBtn" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="background-color: transparent;color: ' + esc(mc) + ' ; width: 33.3%;text-shadow: 0.3px 0.3px #000000;font-size: small;margin-top: 0px;/* border: none; */border-left-style: none;border-right-style: none;border-bottom-style: none;border: none; user-drag: none; user-select: none; -moz-user-select: none; -webkit-user-drag: none; -webkit-user-select: none; -ms-user-select: none;" data-toggle="tooltip" data-placement="left" data-original-title="' + _lmxE('pack.copyTokenSip') + '">' + _lmxE('pack.copy') + '</a>' +
            '<a id="reconnectBtn" class="btn btn-info" title="" data-toggle="tooltip" data-placement="bottom" data-original-title="' + _lmxE('pack.changeServer') + '" style="background-color: transparent;color: ' + esc(mc) + ' ;width: 33.3%; text-shadow: 0.3px 0.3px #000000; font-size: small; margin-top: 0px; border: none;"><i class="fa fa-refresh fa-lg"></i></a>' + // i18n-ok: CSS
            '<div id="dropDown3" class="hud" style="position: absolute; pointer-events: auto; width: 33%; height: 60px; left: 0px; padding: 0px; border-radius: 0px;">' +
            '<a id="checkServerBots" data-disabled="true" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="width: 100%;text-shadow: 0.3px 0.3px #000000;font-size: small;margin-top: 0px;border-top-color: rgb(141, 201, 64);border-bottom-style: none;border-left-style: none;border: none;margin-top: 0px; background-color: transparent;color: ' + esc(mc) + ' ;" data-toggle="tooltip" data-html="true" data-placement="left" data-original-title="<p style=&quot;margin-top:3px; margin-bottom:0px; margin-right: 2px;&quot; align=&quot;center&quot;><span class=&quot;hud-main-color&quot; style=&quot;position:absolute; left: 15px;&quot;></span>  ' + _lmxE('lmx.ex.botNames') + '</p><hr style=&quot;margin-top:5px; margin-bottom:10px; border-color:darkslategray;&quot;/><p class=&quot;&quot; style=&quot;margin-bottom:3px; font-weight:normal;&quot; align=&quot;justify&quot;>   ' + _lmxE('lmx.ex.botNamesHint') + '</p>"><i class="fa fa-exclamation fa-lg"></i></a><br>' + // i18n-ok: attribute markup
            '<a id="lastIPBtn" data-disabled="true" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="width: 100%;text-shadow: 0.3px 0.3px #000000;font-size: small;margin-top: 0px;border-top-color: rgb(141, 201, 64);border-bottom-style: none;border-left-style: none;border: none;margin-top: 0px; background-color: transparent;color: ' + esc(mc) + ' ;" data-toggle="tooltip" data-html="true" data-placement="left" data-original-title="<p style=&quot;margin-top:3px; margin-bottom:0px; margin-right: 2px;&quot; align=&quot;center&quot;><span class=&quot;hud-main-color&quot; style=&quot;position:absolute; left: 15px;&quot;></span>' + _lmxE('lmx.ex.joinBack') + '</p><hr style=&quot;margin-top:5px; margin-bottom:10px; border-color:darkslategray;&quot;/><p class=&quot;&quot; style=&quot;margin-bottom:3px; font-weight:normal;&quot; align=&quot;justify&quot;>' + _lmxE('lmx.ex.joinBackHint') + '</p>"><i class="fa fa-arrow-circle-down fa-lg"></i></a></div>' + // i18n-ok: attribute markup
            '<div id="dropDown2" class="hud" style="position: absolute; pointer-events: auto; width: 33%; height: 90px; left: 67px; padding: 0px; border-radius: 0px;">' +
            '<a id="copySIPandPass" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="background-color: transparent;color: ' + esc(mc) + ' ; width: 100%;text-shadow: rgb(0, 0, 0) 0.3px 0.3px;font-size: small;margin-top: 0px;display: block;border: none; user-drag: none; user-select: none; -moz-user-select: none; -webkit-user-drag: none; -webkit-user-select: none; -ms-user-select: none;" data-toggle="tooltip" data-placement="left" data-original-title="' + _lmxE('pack.copyTokenSipPassword') + '">' + _lmxE('pack.tkPw') + '</a>' +
            '<a id="copyLBBtn" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="background-color: transparent;color: ' + esc(mc) + ' ; width: 100%;text-shadow: rgb(0, 0, 0) 0.3px 0.3px;font-size: small;margin-top: 0px;display: block;border: none; user-drag: none; user-select: none; -moz-user-select: none; -webkit-user-drag: none; -webkit-user-select: none; -ms-user-select: none;" data-toggle="tooltip" data-placement="left" data-original-title="' + _lmxE('pack.copyLeaderboardL') + '">' + _lmxE('pack.board') + '</a>' +
            '<a id="copySIPPassLB" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="background-color: transparent;color: ' + esc(mc) + ' ; width: 100%;text-shadow: rgb(0, 0, 0) 0.3px 0.3px;font-size: small;margin-top: 0px;display: block;border: none; user-drag: none; user-select: none; -moz-user-select: none; -webkit-user-drag: none; -webkit-user-select: none; -ms-user-select: none;" data-toggle="tooltip" data-placement="left" data-original-title="' + _lmxE('pack.copyTokenSipPassword2') + '">' + _lmxE('pack.tkAll') + '</a></div>' +
            '<div id="dropDown" class="hud" style="position: absolute; pointer-events: auto; width: 33%; height: 30px; left: 67px; padding: -30px; border-radius: 0px;">' +
            '<a id="copyLBBtn2" href="javascript:void(0);" class="btn btn-sm btn-copy-leaderboard btn-info" style="background-color: transparent;color: ' + esc(mc) + ' ; width: 100%;text-shadow: rgb(0, 0, 0) 0.3px 0.3px;font-size: small;margin-top: 0px;display: block;border: none; user-drag: none; user-select: none; -moz-user-select: none; -webkit-user-drag: none; -webkit-user-select: none; -ms-user-select: none;" data-toggle="tooltip" data-placement="left" data-original-title="' + _lmxE('pack.copyLeaderboardL') + '">' + _lmxE('pack.board') + '</a></div>' +
            '<input id="tempCopy" style="display: none;" value=""></div>'
        );

        /* the menus appended just above */
        ($('#dropDown')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
        ($('#dropDown2')[0] as HTMLElement).style.setProperty('display', 'none', 'important');
        ($('#dropDown3')[0] as HTMLElement).style.setProperty('display', 'none', 'important');

        if (window.legendModFromWebsite) {
            $('#leaderboard-menu').hide();
            $('#server-reconnect').hide();
            $('#gamemode').css('width', '100%');
        }

        $('#logTitle').after('<a href="#" id="notesclear" style="color: lightgrey;float: right;position: absolute;right: 12px;top: 9px;" class="main-color" onclick="$(\'#log\').html(\'\');" data-toggle="" data-placement="left" data-original-title="' + _lmxE('pack.clearList') + '"><i class="fa fa-trash fa-2"></i></a>');
        $('#searchBtn').tooltip('disable');
    }

    /** @param {string} modVersion */
    function buildFooterAndCloudButtons(modVersion: string) {
        $('#menu-footer').text('').css('position', 'relative');
        $('#menu-footer').prepend(
            '<span style="float: left; font-size: 13px;"><a target="_blank" href="https://jimboy3100.github.io" style="color: #ffffff;" data-toggle="tooltip" data-title="' + _lmxE('lmx.ex.website') + '" data-placement="left">v' + esc(modVersion) + '</a></span>' +
            '<span class="lm-footer-fps" style="position: absolute; left: 50%; top: 5px; transform: translateX(-50%); white-space: nowrap; font-size: 13px;"><a id="MorefpsText" href="https://www.legendmod.ml/?nav=FPS" data-toggle="tooltip" data-title="' + _lmxE('lmx.ex.improvePerformance') + '" data-placement="top" style ="font-size: 13px"; target="_blank">' + _lmxE('pack.moreFps') + '</a></span>' +
            '<a style="float: right;  margin-top: -2px" target="_blank" href="https://www.buymeacoffee.com/legendmod">☕︎</a>'
        );

        if (window.OgVer && !$('#menu-footer .lm-ogver').length) {
            $('#menu-footer a[href="https://jimboy3100.github.io"]').first()
                .append('<small class="lm-ogver"> · ' + (typeof window.OgVer === 'number' ? window.OgVer.toFixed(3) : esc(window.OgVer)) + '</small>');
            try {
                var seenVer = localStorage.getItem('lmLastSeenOgVer');
                if (seenVer && seenVer !== String(window.OgVer) && window.toastr) {
                    toastr.info('<b>' + _lmxE('lmx.ex.updatedTitle', [String(window.OgVer)]) + '</b><br>' + (window.lmT ? window.lmT('lmx.ex.updatedNews') : 'lmx.ex.updatedNews'), '', { timeOut: 14000, extendedTimeOut: 4000 });
                }
                localStorage.setItem('lmLastSeenOgVer', String(window.OgVer));
            } catch (e) { }
        }

        $('#shortcuts-hud').hide();
        $('#exp-bar').hide();
        if (!(window.legendmod5 && window.legendmod5.showTime)) $('#time-hud').hide();
        $('#TimesUsed').text(window.timesopened);

        $('#close-exp-imp').before('<button id="SNEZOgarUploadBtn" onclick="SNEZOgarUpload(); return false" style="margin-right: 25px;" class="btn btn-success" data-original-title="" title="">' + esc(window.Premadeletter109) + '</button>');
        $('#close-exp-imp').before('<button id="SNEZOgarDownloadBtn" onclick="SNEZOgarDownload(event); return false" style="margin-right: 25px;" class="btn btn-success" data-original-title="" title="">' + esc(window.Premadeletter109a) + '</button>');
        if (typeof window._lmOnLegendWebsite === 'function' && window._lmOnLegendWebsite()) {
            $('#close-exp-imp').after('<br><div id="UserProfileUID2">' + _lmxE('pack.socialId') + ': <input id="UserProfileID2a" class="user-name" style="display:inline-block"></div>');
            var savedUid = window.lmUtil.lsGet('userid');
            if (savedUid && savedUid !== 'null') {
                window.userid = savedUid;
                $('#UserProfileID2a').val(window.userid);
            }
            $('#UserProfileID2a').blur(function () {
                if (typeof window.IdfromLegendmod === 'function') window.IdfromLegendmod();
            });
        }
    }

    LM.boot.snapshotThemeInputs = snapshotThemeInputs;
    LM.boot.buildDom = /** @param {string} modVersion */ function (modVersion: string) {
        snapshotThemeInputs();
        buildOverlaysAndNotes();
        buildToolsTab();
        buildHudShortcutsAndLeaderboardMenu();
        if (LM.voice && LM.voice.roomInit) LM.voice.roomInit();
        buildFooterAndCloudButtons(modVersion);
    };
})();
