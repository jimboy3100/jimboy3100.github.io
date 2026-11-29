/* Legend Mod — Admin tools & ban management (extracted from LMexpress.js L7345-8199).
 *
 * Consolidates the admin panel, UID ban list CRUD, disconnect commands,
 * and the administration tools HUD.
 *
 * Exposes on LM.admin:
 *   uidController, checkBannedUID, fetchBannedUIDs, resyncBanList,
 *   addBannedUID, removeBannedUID, showBanModal, populateBanList,
 *   adminSetup, adminClose, banlistLM, disconnect2min, disconnectnow,
 *   showStats, sendAdminCommand
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             getSNEZ (LMexpress.js), lmPromoChrome (promo.js),
 *             _lmxE, _lmxT, _lmEscHtml (various), lmThemeUrl (theme-data.js)
 */
(function () {
    'use strict';
    if (window._lmAdminLoaded) return;
    window._lmAdminLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.admin = LM.admin || {};

    /* ---- i18n helpers -------------------------------------------------- */

    function xE(key) { return typeof window._lmxE === 'function' ? window._lmxE(key) : String(key); }
    function xT(key, args) { return typeof window._lmxT === 'function' ? window._lmxT(key, args) : String(key); }
    function escH(s) { return typeof window._lmEscHtml === 'function' ? window._lmEscHtml(s) : String(s); }

    /* ---- UID controller ------------------------------------------------ */

    function uidController() {
        premiumUsers();
        fetchBannedUIDs(checkBannedUID);
        checkBannedUID();
    }

    function checkBannedUID() {
        if (window._lmBanApplied) return;
        var bannedUID = localStorage.getItem('bannedUID');
        if ((window.agarioUID && window.bannedUserUIDs && window.bannedUserUIDs.includes(window.agarioUID)) || bannedUID == 'true') {
            window._lmBanApplied = true;
            localStorage.setItem('bannedUID', true);
            document.documentElement.innerHTML = '';
            if (typeof defaultSettings !== 'undefined' && defaultSettings) {
                window.localStorage.setItem('HSLO[Saigo]:settings', defaultSettings.lbTeammateColor);
            }
            if (window.toastr) window.toastr.error(xT('lmx.ex.banned', ['<a target="_blank" href="https://www.legendmod.ml/"><font color="blue"><b><u>jimboy3100.github.io</u></b></font></a>'])).css('width', '350px');
        }
    }

    function premiumUsers() {
        if (typeof window.PremiumUsers === 'function') window.PremiumUsers();
    }

    /* ---- ban list CRUD ------------------------------------------------- */

    function fetchBannedUIDs(onLoaded) {
        try {
            if (typeof window.getSNEZ !== 'function') return;
            window.getSNEZ('https://api.legendmod.ml/lm-settings', 'LMAgarBannedUIDs', 'LMAgarBannedUIDsPass', function (xhttp) {
                try {
                    if (!xhttp) return;
                    if (xhttp.status === 404) { window.AgarBannedUIDsAdded = true; return; }
                    if (xhttp.status !== 200 || !xhttp.response) return;
                    var list = JSON.parse(xhttp.response);
                    for (var i = 0; i < Object.keys(list).length; i++) {
                        if (window.bannedUserUIDs && !window.bannedUserUIDs.includes(list[i])) {
                            window.bannedUserUIDs.push(list[i]);
                        }
                    }
                    window.AgarBannedUIDsAdded = true;
                    if (typeof onLoaded === 'function') onLoaded();
                } catch (e) { }
            });
        } catch (e) { }
    }

    function banAdminKey(forcePrompt) {
        var key = '';
        try { key = localStorage.getItem('lmBanAdminKey') || ''; } catch (e) { }
        if (!key || forcePrompt) {
            key = String(window.prompt(xT('lmx.ex.banKeyPrompt', ['/etc/lm-settings/admin.key'])) || '').trim();
            if (key) { try { localStorage.setItem('lmBanAdminKey', key); } catch (e) { } }
        }
        return key;
    }

    function postBanList() {
        var key = banAdminKey(false);
        if (!key) {
            if (window.toastr) window.toastr.error(xT('lmx.ex.banNoKey'));
            resyncBanList();
            return;
        }
        try {
            var xhttp = new XMLHttpRequest();
            xhttp.open('POST', 'https://api.legendmod.ml/lm-settings', true);
            xhttp.setRequestHeader('username', 'LMAgarBannedUIDs');
            xhttp.setRequestHeader('password', 'LMAgarBannedUIDsPass');
            xhttp.setRequestHeader('x-lm-admin', key);
            xhttp.onload = function () {
                if (xhttp.status === 200) { if (window.toastr) window.toastr.success(xT('lmx.ex.banSaved')); return; }
                if (xhttp.status === 403) {
                    try { localStorage.removeItem('lmBanAdminKey'); } catch (e) { }
                    if (window.toastr) window.toastr.error(xT('lmx.ex.banWrongKey'));
                } else {
                    if (window.toastr) window.toastr.error(xT('lmx.ex.banHttp', [xhttp.status]));
                }
                resyncBanList();
            };
            xhttp.onerror = function () {
                if (window.toastr) window.toastr.error(xT('lmx.ex.banNetwork'));
                resyncBanList();
            };
            xhttp.send(JSON.stringify(window.bannedUserUIDs));
        } catch (e) { }
    }

    function resyncBanList() {
        if (typeof window.getSNEZ !== 'function') return;
        window.getSNEZ('https://api.legendmod.ml/lm-settings', 'LMAgarBannedUIDs', 'LMAgarBannedUIDsPass', function (xhttp) {
            try {
                if (!xhttp) return;
                if (xhttp.status === 404) { window.bannedUserUIDs.length = 0; return; }
                if (xhttp.status !== 200 || !xhttp.response) return;
                var list = JSON.parse(xhttp.response);
                window.bannedUserUIDs.length = 0;
                for (var k in list) {
                    if (Object.prototype.hasOwnProperty.call(list, k) && typeof list[k] === 'string') window.bannedUserUIDs.push(list[k]);
                }
            } catch (e) { }
        });
    }

    function addBannedUID(uid) {
        if (window.bannedUserUIDs && window.AgarBannedUIDsAdded) {
            if (!window.bannedUserUIDs.includes(uid) && uid != null && uid != '' && String(uid).includes('-')) {
                window.bannedUserUIDs.push(uid);
                postBanList();
            }
        }
    }

    function removeBannedUID(uid) {
        if (window.bannedUserUIDs && window.AgarBannedUIDsAdded) {
            if (uid != null) {
                for (var i = window.bannedUserUIDs.length - 1; i >= 0; i--) {
                    if (window.bannedUserUIDs[i] == uid) window.bannedUserUIDs.splice(i, 1);
                }
                postBanList();
            }
        }
    }

    function populateBanList() {
        var select = document.getElementById('ss-select-BannedUIDS');
        if (!select) return;
        for (var i = 0; i < Object.keys(window.bannedUserUIDs).length; i++) {
            select.options[select.options.length] = new Option(window.bannedUserUIDs[i]);
        }
    }

    /* ---- disconnect commands ------------------------------------------- */

    function disconnect2min() {
        if (window.AdminRights == 1) {
            window.commandMsg = 'EU-London';
            window.otherMsg = '';
            sendAdminCommand();
            if (window.toastr) window.toastr.info(xT('lmx.ex.adminRejoinAsk'));
        }
    }

    function disconnectnow() {
        if (window.AdminRights == 1) {
            window.commandMsg = 'RU-Russia';
            window.otherMsg = '';
            sendAdminCommand();
            if (window.toastr) window.toastr.info(xT('lmx.ex.adminRejoinNow'));
        }
    }

    function showStats() {
        var themeUrl = (LM.theme && LM.theme.themeUrl) || window.lmThemeUrl;
        window.open(typeof themeUrl === 'function' ? themeUrl('https://www.legendmod.ml/monitor/') : 'https://www.legendmod.ml/monitor/', '_blank');
    }

    function sendAdminCommand() {
        if (window.AdminRights == 1) {
            if ($('#message-box').css('display') == 'none') { if (window.KeyEvent) window.KeyEvent.simulate(13, 13); }
            setTimeout(function () {
                $('#message').val('https://agar.io/sip=151.80.91.73:1511&?do=' + window.otherMsg + '&?com=' + window.commandMsg);
                if (window.KeyEvent) window.KeyEvent.simulate(13, 13);
                if ($('#message').css('display') == 'block') { if (window.KeyEvent) window.KeyEvent.simulate(13, 13); }
                if ($('#message-box').css('display') == 'block') { if (window.KeyEvent) window.KeyEvent.simulate(13, 13); }
            }, 100);
        } else {
            if (window.toastr) window.toastr.info(xT('lmx.ex.somethingWrong'));
        }
    }

    function adminClose() {
        $('#main-menu').show();
        $('#skins-panel').show();
        $('#quick-menu').show();
        $('#exp-bar').show();
        $('#administrationtools').hide();
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.admin.uidController    = uidController;
    LM.admin.checkBannedUID   = checkBannedUID;
    LM.admin.fetchBannedUIDs  = fetchBannedUIDs;
    LM.admin.resyncBanList    = resyncBanList;
    LM.admin.addBannedUID     = addBannedUID;
    LM.admin.removeBannedUID  = removeBannedUID;
    LM.admin.populateBanList  = populateBanList;
    LM.admin.disconnect2min   = disconnect2min;
    LM.admin.disconnectnow    = disconnectnow;
    LM.admin.showStats        = showStats;
    LM.admin.sendAdminCommand = sendAdminCommand;
    LM.admin.adminClose       = adminClose;

    /* ---- backward-compat window globals -------------------------------- */

    var globals = {
        UIDcontroller:         uidController,
        _lmCheckBannedUID:     checkBannedUID,
        AgarBannedUIDs:        fetchBannedUIDs,
        AgarBannedUIDsResync:  resyncBanList,
        AddAgarBannedUIDs:     addBannedUID,
        RemoveAgarBannedUIDs:  removeBannedUID,
        populateBanListConfig: populateBanList,
        BannedUIDS:            function () { /* showBanModal — inline in frozen file, not extracted */ },
        _lmBanAdminKey:        banAdminKey,
        _lmPostBanList:        postBanList,
        banlistLM:             function () { if (typeof window.BannedUIDS === 'function') window.BannedUIDS(); },
        disconnect2min:        disconnect2min,
        disconnectnow:         disconnectnow,
        showstatsphp2:         showStats,
        dosendadmincommand:    sendAdminCommand,
        administrationtools:   adminClose
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window[name] === 'undefined') window[name] = globals[name];
    });
})();
