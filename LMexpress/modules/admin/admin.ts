// @ts-check
/* Admin Tools panel & moderator commands (adminstuff, administrationtools,
 * banlistLM, disconnect2min, disconnectnow, showstatsphp2, dosendadmincommand).
 *
 * Extracted cleanly from LMexpress.js (L8070-8199). Ban list / UID checking
 * lives exclusively in admin/ban-system.js (no duplicated/stub BannedUIDS here).
 *
 * The admin tools unlock only with the Ban 2.0 admin key that the server accepts (ban-system.js
 * verifyBanAdminKey: GET /moderation/bans with header x-lm-admin; 401/403 = rejected). There is no password
 * in this script: the key is typed once in the panel (or is already in localStorage lmBanAdminKey, kept by
 * ban-system.js) and checked by the server on every page load. window.AdminRights = 1 only after the
 * server accepted it; a rejected key sets it back to 0 (ban-system.js).
 *
 * Depends on: theme/ui-kit.js (lmUiKit), theme/theme-data.js (lmThemeUrl),
 *             admin/ban-system.js (BannedUIDS, verifyBanAdminKey), i18n/i18n-bridge.js (_lmxT, _lmxE)
 */
(function () {
    'use strict';
    if (window._lmAdminLoaded) return;
    window._lmAdminLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.admin = LM.admin || {};

    /** @param {string} key */
    function xE(key: string) { return typeof window._lmxE === 'function' ? window._lmxE(key) : String(key); }
    /** @param {string} key @param {LmShopI18nVars} [args] _lmxT variables */
    function xT(key: string, args?: LmShopI18nVars) { return typeof window._lmxT === 'function' ? window._lmxT(key, args) : String(key); }

    /** The panel's key status line (text only). */
    function keyStatus(key: string) {
        var line = document.getElementById('AdminKeyStatus');
        if (line) line.textContent = key ? xT(key) : '';
    }

    /* The admin window first, then only the menu panels that were shown when it opened (team-panels.js
     * lmMenuPanelsRestore). It showed all four, also when the window had never opened (a key accepted at
     * start) and over another window in the menu's place. */
    function closeAdminWindow() {
        var win = $('#administrationtools');
        var wasOpen = win.length > 0 && win.css('display') !== 'none';
        win.hide();
        if (!wasOpen) return;
        if (typeof lmMenuPanelsRestore === 'function') lmMenuPanelsRestore();
        else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').show();
    }
    /* The server accepted the key: the admin HUD (once) and the rights for the admin commands. */
    var verifiedAdminKey = '';
    var pendingTypedKey: string | null = null;
    function unlockAdmin(confirmedKey?: string) {
        if (confirmedKey) verifiedAdminKey = confirmedKey;
        window.AdminRights = 1;
        keyStatus('lmx.ex.adminKeyAccepted');
        var nickEl = document.getElementById('nick') as HTMLInputElement | null;
        var nickVal = nickEl ? String(nickEl.value || '') : '';
        if (window.toastr && typeof window.toastr.warning === 'function') {
            toastr.warning('<b>' + xT('lmx.ex.adminWelcome', ['<font color="yellow">' + $('<div>').text(nickVal).html() + '</font>']) + '</b>', '', { lmPrivate: 'account' });
        }
        closeAdminWindow();
        var existingHud = document.getElementById('administrationtool-hud');
        if (existingHud) existingHud.style.display = 'block';
        else $('#minimap-hud').prepend(
            '<div id="administrationtool-hud" class="hud" style="width: 55.5%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -120px; display: block;">' +
            '<button id="administrationtool0" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="banlistLM();"><i id="administrationtool01" class="fa fa-address-book" style="padding-left: 0px;"></i></button>' +
            '<button id="administrationtool1" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="disconnect2min();"><i id="administrationtool11" class="fa fa-bomb" style="padding-left: 0px;"></i></button>' +
            '<button id="administrationtool2" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="disconnectnow();"><i id="administrationtoo21" class="fa fa-ban" style="padding-left: 0px;"></i></button>' +
            '<button id="administrationtool4" class="btn-link" style="padding: 0px; color: #d6d3d3; width: 20%; height: 100%;" onclick="showstatsphp2();"><i id="administrationtoo41" class="fa fa-wpexplorer" style="padding-left: 0px;"></i></button>' +
            '</div>'
        );
    }

    /* Check a key with the server ('' = the stored one; nothing stored: nothing happens). One check at a time. */
    var keyChecking = false;
    function checkAdminKey(typed: string) {
        var verify = LM.admin && LM.admin.verifyBanAdminKey;
        if (typeof verify !== 'function') return;
        var clean = String(typed || '').trim();
        if (keyChecking) {
            if (clean) pendingTypedKey = clean;
            return;
        }
        keyChecking = true;
        if (clean) keyStatus('lmx.ex.adminKeyChecking');
        verify(clean, function (state) {
            keyChecking = false;
            if (state === 'ok') {
                unlockAdmin(clean);
            } else if (state === 'rejected') {
                verifiedAdminKey = '';
                window.AdminRights = 0;
                keyStatus('lmx.ex.adminKeyRejected');
                if (window.toastr && typeof window.toastr.info === 'function') toastr.info(xT('lmx.ex.accessDenied'));
            } else if (state === 'unavailable') {
                keyStatus('lmx.ex.adminKeyUnavailable');
            }
            if (pendingTypedKey !== null) {
                var nextKey = pendingTypedKey;
                pendingTypedKey = null;
                checkAdminKey(nextKey);
            }
        });
    }

    function adminstuff() {
        if (document.getElementById('administrationtools')) return;
        /* once, through the one feature loader (feature-loaders.js) */
        var L = window._lmLoader;
        if (L && L.load) L.load('bannedUid', 'https://www.legendmod.ml/LMexpress/bannedUID.js?v=' + (window.OgVer || ''));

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
            '<p align="middle">' + xE('lmx.ex.adminKeyEnter') + '</p>' +
            '<input id="AdminClanSymbol" class="form-control" placeholder="' + xE('lmx.ex.clanSymbol') + '" value="" style="margin-top: 2px; margin-right: 2px; width: 40%; display: inline;" data-toggle="tooltip" data-placement="top" data-original-title="' + xE('lmx.ex.clanSymbolTip') + '" >' +
            '<input id="AdminKey" type="password" autocomplete="off" class="form-control" placeholder="' + xE('lmx.ex.adminKeyPlaceholder') + '" value="" style="margin-top: 2px; margin-left: 2px; width: 40%; display: inline;" data-toggle="tooltip" data-placement="top" data-original-title="' + (typeof window._lmxE === 'function' ? window._lmxE('lmx.ex.banKeyPrompt', ['/etc/lm-settings/admin.key']) : '') + '" >' +
            '<p id="AdminKeyStatus" align="middle" aria-live="polite"></p>' +
            /* no standing "admins only" notice: the key check answers a refused key (#229 N02) */
            '</div>' +
            '</div></div>'
        );
        $('#administrationtoolshud').after('<button id="AdminBacktomenu" onclick="administrationtools(); return false" class="btn btn-danger" style="margin-left: 10px;" data-original-title="" title="">' + xE('pack.close') + '</button>');

        $('#AdminClanSymbol').val('℄');
        /* lmUtil.lsGet: null when the storage is blocked (a throw here failed startLM) */
        var savedSymbol = window.lmUtil.lsGet('AdminClanSymbol');
        if (savedSymbol && savedSymbol !== '') {
            $('#AdminClanSymbol').val(savedSymbol);
        }
        /* the old plaintext password of this panel is not used any more */
        try { localStorage.removeItem('AdminPassword'); } catch (e) { }

        $('#AdminClanSymbol').blur(function () {
            window.AdminClanSymbol = $('#AdminClanSymbol').val();
            window.lmUtil.lsSet('AdminClanSymbol', window.AdminClanSymbol); /* false when full or blocked */
        });

        $('#AdminKey').blur(function () {
            var typed = String($('#AdminKey').val() || '').trim();
            if (!typed) return;
            if ($('#AdminClanSymbol').val() === '') {
                if (window.toastr && typeof window.toastr.info === 'function') toastr.info(xT('lmx.ex.registerClanFirst'));
                return;
            }
            $('#AdminKey').val('');
            checkAdminKey(typed);
        });

        $('#nick').blur(function () {
            if ($('#administrationtool-hud').is(':hidden') || $('#administrationtool-hud').length === 0) {
                if ($('#nick').val() === '℄🌀Jimboy3100' || $('#nick').val() === '℄🌀JustWatchPro') {
                    if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
                    else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').hide();
                    $('#administrationtools').show();
                }
            }
        });

        /* the key this browser already keeps (ban-system.js): the server checks it again */
        checkAdminKey('');
    }

    function banlistLM() {
        if (typeof window.BannedUIDS === 'function') window.BannedUIDS();
    }

    function disconnect2min() {
        if (window.AdminRights == 1) {
            window.commandMsg = 'EU-London';
            window.otherMsg = '';
            if (dosendadmincommand() && window.toastr) toastr.info(xT('lmx.ex.adminRejoinAsk'));
        } else if (window.toastr) {
            toastr.info(xT('lmx.ex.somethingWrong'));
        }
    }

    function disconnectnow() {
        if (window.AdminRights == 1) {
            window.commandMsg = 'RU-Russia';
            window.otherMsg = '';
            if (dosendadmincommand() && window.toastr) toastr.info(xT('lmx.ex.adminRejoinNow'));
        } else if (window.toastr) {
            toastr.info(xT('lmx.ex.somethingWrong'));
        }
    }

    function showstatsphp2() {
        var themeUrl = (LM.theme && LM.theme.themeUrl) || window.lmThemeUrl;
        window.open(typeof themeUrl === 'function' ? themeUrl('https://www.legendmod.ml/monitor/') : 'https://www.legendmod.ml/monitor/', '_blank');
    }

    function dosendadmincommand(): boolean {
        if (window.AdminRights == 1) {
            var cmdType = window.commandMsg === 'RU-Russia' ? 7 : 6;
            var admKey = verifiedAdminKey || (LM.admin && typeof LM.admin.banAdminKey === 'function' ? String(LM.admin.banAdminKey(false) || '') : '');
            var wirePayload = String(window.commandMsg || '') + (admKey ? '\t' + admKey : '');
            var sent = window.application && typeof window.application.sendAgileCommand === 'function'
                ? window.application.sendAgileCommand(cmdType, wirePayload)
                : false;
            if (!sent && window.toastr) {
                toastr.warning(xT('game1.chat.notConnected'));
            }
            return sent;
        } else if (window.toastr) {
            toastr.info(xT('lmx.ex.somethingWrong'));
        }
        return false;
    }

    function administrationtools() {
        closeAdminWindow();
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
