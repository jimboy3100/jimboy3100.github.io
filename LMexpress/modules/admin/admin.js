// @ts-check
/* Admin Tools panel & moderator commands (adminstuff, administrationtools,
 * banlistLM, disconnect2min, disconnectnow, showstatsphp2, dosendadmincommand).
 *
 * Extracted cleanly from LMexpress.js (L8070-8199). Ban list / UID checking
 * lives exclusively in admin/ban-system.js (no duplicated/stub BannedUIDS here).
 *
 * Depends on: theme/ui-kit.js (lmUiKit), theme/theme-data.js (lmThemeUrl),
 *             admin/ban-system.js (BannedUIDS), i18n/i18n-bridge.js (_lmxT, _lmxE)
 */
(function () {
    'use strict';
    if (window._lmAdminLoaded) return;
    window._lmAdminLoaded = true;

    /** @type {LmModules} */ var LM = window.LM = window.LM || {};
    LM.admin = LM.admin || {};

    /** @param {string} key */
    function xE(key) { return typeof window._lmxE === 'function' ? window._lmxE(key) : String(key); }
    /** @param {string} key @param {any} [args] _lmxT vars (any, as lmT) */
    function xT(key, args) { return typeof window._lmxT === 'function' ? window._lmxT(key, args) : String(key); }

    function adminstuff() {
        if (!document.getElementById('lm-banneduid-script')) {
            var bannedScript = document.createElement('script');
            bannedScript.id = 'lm-banneduid-script';
            bannedScript.src = 'https://www.legendmod.ml/LMexpress/bannedUID.js';
            document.head.appendChild(bannedScript);
        }

        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        if (!document.getElementById('lm-admin-css')) {
            $('head').append($('<style id="lm-admin-css">').text(
                '#administrationtools{width:500px;max-width:calc(100vw - 16px);min-height:165px;box-sizing:border-box;padding-bottom:8px;color:var(--lm-tc,#fff);font-size:var(--lm-w-fs,12px);' + // i18n-ok: CSS
                'background-color:var(--lm-pc,#00243e);background-image:var(--lm-menu-bg,none);background-size:cover;background-position:center;' +
                'border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);border-radius:var(--lm-radius,6px)}' +
                '#administrationtools h5{font-size:var(--lm-w-title,14px);font-weight:700;letter-spacing:1px;text-transform:uppercase}' +
                '#administrationtools p{color:var(--lm-tc2,#fff);font-size:var(--lm-w-fs,12px)}'
            ));
        }

        $('#menu-footer').after(
            '<div id="administrationtools" style="display: none;">' +
            '<div id="administrationtoolshud" style="display:block; margin-left: 10px; margin-right: 10px;">' +
            '<div id="administrationtoolshud1" align="middle"><h5 class="main-color">' + xE('lmx.ex.adminTools') + '</h5>' +
            '<p align="middle">' + xE('lmx.ex.adminEnter') + '</p>' +
            '<input id="AdminClanSymbol" class="form-control" placeholder="' + xE('lmx.ex.clanSymbol') + '" value="" style="margin-top: 2px; margin-right: 2px; width: 40%; display: inline;" data-toggle="tooltip" data-placement="top" data-original-title="' + xE('lmx.ex.clanSymbolTip') + '" >' +
            '<input id="AdminPassword" type="password" class="form-control" placeholder="' + xE('roomPass') + '" value="" style="margin-top: 2px; margin-left: 2px; width: 40%; display: inline;" data-toggle="tooltip" data-placement="top" data-original-title="' + xE('lmx.ex.adminPasswordTip') + '" >' +
            '</div><p align="middle">' + xE('lmx.ex.adminNotice') + '</p>' +
            '</div></div>'
        );
        $('#administrationtoolshud').after('<button id="AdminBacktomenu" onclick="administrationtools(); return false" class="btn btn-danger" style="margin-left: 10px;" data-original-title="" title="">' + xE('pack.close') + '</button>');

        $('#AdminClanSymbol').val('℄');
        if (localStorage.getItem('AdminClanSymbol') && localStorage.getItem('AdminClanSymbol') !== '') {
            $('#AdminClanSymbol').val(localStorage.getItem('AdminClanSymbol'));
        }
        $('#AdminPassword').val(localStorage.getItem('AdminPassword'));

        $('#AdminClanSymbol').blur(function () {
            window.AdminClanSymbol = $('#AdminClanSymbol').val();
            localStorage.setItem('AdminClanSymbol', window.AdminClanSymbol);
        });

        $('#AdminPassword').blur(/** @returns {number | void} */ function () {
            window.AdminPassword = $('#AdminPassword').val();
            if ($('#AdminClanSymbol').val() !== '') {
                if (window.AdminPassword == atob('TEVHRU5ENjk=')) {
                    localStorage.setItem('AdminPassword', window.AdminPassword);
                    toastr.warning('<b>' + xT('lmx.ex.adminWelcome', ['<font color="yellow">' + $('<div>').text(/** @type {HTMLInputElement} */ (document.getElementById('nick')).value).html() + '</font>']) + '</b>');
                    $('#main-menu').show();
                    $('#skins-panel').show();
                    $('#quick-menu').show();
                    $('#exp-bar').show();
                    $('#administrationtools').hide();
                    $('#minimap-hud').prepend(
                        '<div id="administrationtool-hud" class="hud" style="width: 55.5%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -120px; display: block;">' +
                        '<button id="administrationtool0" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="banlistLM();"><i id="administrationtool01" class="fa fa-address-book" style="padding-left: 0px;"></i></button>' +
                        '<button id="administrationtool1" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="disconnect2min();"><i id="administrationtool11" class="fa fa-bomb" style="padding-left: 0px;"></i></button>' +
                        '<button id="administrationtool2" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="disconnectnow();"><i id="administrationtoo21" class="fa fa-ban" style="padding-left: 0px;"></i></button>' +
                        '<button id="administrationtool4" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="showstatsphp2();"><i id="administrationtoo41" class="fa fa-wpexplorer" style="padding-left: 0px;"></i></button>' +
                        '</div>'
                    );
                    return (window.AdminRights = 1);
                }
                toastr.info(xT('lmx.ex.accessDenied'));
            } else {
                toastr.info(xT('lmx.ex.registerClanFirst'));
            }
        });

        $('#nick').blur(function () {
            if ($('#administrationtool-hud').is(':hidden') || $('#administrationtool-hud').length === 0) {
                if ($('#nick').val() === '℄🌀Jimboy3100' || $('#nick').val() === '℄🌀JustWatchPro') {
                    $('#main-menu').hide();
                    $('#skins-panel').hide();
                    $('#quick-menu').hide();
                    $('#exp-bar').hide();
                    $('#administrationtools').show();
                }
            }
        });

        if ($('#AdminPassword').val() === 'LEGEND69') {
            $('#AdminPassword').blur();
        }
    }

    function banlistLM() {
        if (typeof window.BannedUIDS === 'function') window.BannedUIDS();
    }

    function disconnect2min() {
        if (window.AdminRights == 1) {
            window.commandMsg = 'EU-London';
            window.otherMsg = '';
            dosendadmincommand();
            if (window.toastr) toastr.info(xT('lmx.ex.adminRejoinAsk'));
        }
    }

    function disconnectnow() {
        if (window.AdminRights == 1) {
            window.commandMsg = 'RU-Russia';
            window.otherMsg = '';
            dosendadmincommand();
            if (window.toastr) toastr.info(xT('lmx.ex.adminRejoinNow'));
        }
    }

    function showstatsphp2() {
        var themeUrl = (LM.theme && LM.theme.themeUrl) || window.lmThemeUrl;
        window.open(typeof themeUrl === 'function' ? themeUrl('https://www.legendmod.ml/monitor/') : 'https://www.legendmod.ml/monitor/', '_blank');
    }

    function dosendadmincommand() {
        if (window.AdminRights == 1) {
            if ($('#message-box').css('display') === 'none' && window.KeyEvent) {
                window.KeyEvent.simulate(13, 13);
            }
            setTimeout(function () {
                $('#message').val('https://agar.io/sip=151.80.91.73:1511&?do=' + (window.otherMsg || '') + '&?com=' + (window.commandMsg || ''));
                if (window.KeyEvent) {
                    window.KeyEvent.simulate(13, 13);
                    if ($('#message').css('display') === 'block') window.KeyEvent.simulate(13, 13);
                    if ($('#message-box').css('display') === 'block') window.KeyEvent.simulate(13, 13);
                }
            }, 100);
        } else if (window.toastr) {
            toastr.info(xT('lmx.ex.somethingWrong'));
        }
    }

    function administrationtools() {
        $('#main-menu').show();
        $('#skins-panel').show();
        $('#quick-menu').show();
        $('#exp-bar').show();
        $('#administrationtools').hide();
    }

    LM.admin.adminStuff       = adminstuff;
    LM.admin.adminClose       = administrationtools;
    LM.admin.banList          = banlistLM;
    LM.admin.disconnect2min   = disconnect2min;
    LM.admin.disconnectnow    = disconnectnow;
    LM.admin.showStats        = showstatsphp2;
    LM.admin.sendAdminCommand = dosendadmincommand;

    if (typeof window.adminstuff !== 'function')          window.adminstuff          = adminstuff;
    if (typeof window.banlistLM !== 'function')           window.banlistLM           = banlistLM;
    if (typeof window.disconnect2min !== 'function')      window.disconnect2min      = disconnect2min;
    if (typeof window.disconnectnow !== 'function')       window.disconnectnow       = disconnectnow;
    if (typeof window.showstatsphp2 !== 'function')       window.showstatsphp2       = showstatsphp2;
    if (typeof window.dosendadmincommand !== 'function')  window.dosendadmincommand  = dosendadmincommand;
    if (typeof window.administrationtools !== 'function') window.administrationtools = administrationtools;
})();
