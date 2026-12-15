// @ts-check
/* Shared boot state, launch link parser, localStorage globals & framework helpers.
 * Extracted from LMexpress.js (L4-305, L464-502, L7652-7659).
 *
 * Depends on: boot/premium.js (must run BEFORE this module increments timesopened).
 */
(function () {
    'use strict';
    if (window._lmBootStateLoaded) return;
    window._lmBootStateLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    window.semimodVersion = '';

    function _lmOnLegendWebsite() {
        return /(^|\.)jimboy3100\.github\.io$|(^|\.)legendmod\.ml$|(^|\.)expanding\.land$/i.test(location.hostname);
    }

    function _lmLaunchLink() {
        var link: string | null = null, origin = 0;
        /* #266 FX-BOOT-11: the link a loader stored only on agar.io's own launch pages (it opens agar.io/legendmod);
         * elsewhere this page's address (launch-params.js no longer stores it first only for this read) */
        var href = location.href;
        if (href === 'https://agar.io/legendmod' || href === 'http://agar.io/legendmod' || href === 'https://agar.io/') {
            try { link = localStorage.getItem('url'); } catch (e) { }
        } else link = href;
        try { origin = performance.timeOrigin || performance.timing.navigationStart; } catch (e) { }
        try {
            var own: { url?: unknown; o?: unknown } | null = JSON.parse(sessionStorage.getItem('lm-launch-url') || 'null');
            if (own && typeof own.url === 'string' && origin && Number(own.o) === origin) link = own.url;
        } catch (e) { }
        return link;
    }

    if (typeof window.getParameterByName !== 'function') {
        window.getParameterByName = function () { return null; };
        console.warn('[LM] getParameterByName not yet loaded — using stub');
    }

    /* Consume stored launch URL once before overwriting with location.href */
    /* the launch state: other parts read it through LM.launch (boot/launch-params.js), whose members
     * read these window aliases */
    var launchUrl = _lmLaunchLink();
    try { localStorage.setItem('url', location.href); } catch (e) { }
    if (!launchUrl) launchUrl = location.href;
    window.url = launchUrl;

    var getParam = window.getParameterByName;
    /* window.region: master-client.js owns it (STATE-8; it loads before the modules) */
    if (window.master) window.master.setRegionCopies(getParam('r', launchUrl), ['launch']);
    window.realmode       = getParam('m', launchUrl);
    window.realmodePS     = window.realmode;
    window.searchStr      = getParam('search', launchUrl);
    window.searchSip      = getParam('sip', launchUrl);
    window.clanpass       = getParam('pass', launchUrl);
    window.searchedplayer = getParam('player', launchUrl);
    window.autoplayplayer = getParam('autoplayer', launchUrl);
    window.replayURL      = getParam('replay', launchUrl);
    window.replayStart    = getParam('replayStart', launchUrl);
    window.replayEnd      = getParam('replayEnd', launchUrl);

    window.currentIP            = '0.0.0.0:0';
    window.currentToken         = '';

    // This owner reads boot metadata, not the authoritative gameplay settings.
    // Distinguish missing values from unavailable storage before writing defaults.
    var failedReads = new Set<string>();
    var storageWarned = false;
    function warnBootStorage() {
        if (storageWarned) return;
        storageWarned = true;
        console.warn('[LM boot] Some startup metadata could not be read or saved.');
    }
    function readBootValue(key: string): string | null {
        try { return (window.lmStore || window.localStorage).getItem(key); }
        catch (e) { failedReads.add(key); warnBootStorage(); return null; }
    }
    function writeBootValue(key: string, value: string) {
        if (failedReads.has(key)) return;
        try { (window.lmStore || window.localStorage).setItem(key, value); }
        catch (e) { warnBootStorage(); }
    }

    window.previousMode         = readBootValue('gamemode');
    window.checkonlyonce        = readBootValue('checkonlyonce');
    window.checkonlyfourtenth   = readBootValue('checkonlyfourtenth');
    window.checkonlytfourtheenth = readBootValue('checkonlytfourtheenth');
    window.stateObj             = { foo: 'bar' };

    window.minimapbckimg = '';
    window.leadbimg      = '';
    window.teambimg      = '';
    window.canvasbimg    = '';

    window.lastIP           = readBootValue('lastIP');
    window.previousnickname = readBootValue('previousnickname');
    window.leadbtext        = readBootValue('leadbtext');
    window.teambtext        = readBootValue('teambtext');
    window.imgUrl           = readBootValue('imgUrl');
    window.imgHref          = readBootValue('imgHref');
    window.showToken        = readBootValue('showTK');
    window.showPlayer       = readBootValue('showPlayer');
    window.SHOSHOBtn        = readBootValue('SHOSHOBtn');

    window.timesopened = readBootValue('timesopened');

    window.realmode2             = '';
    window.mode                  = '';
    window.token                 = '';
    window.messageone            = 1;
    window.seticon               = 'YES';
    window.setmessagecom         = 'YES';
    window.setyt                 = 'YES';
    window.setscriptingcom       = 'YES';
    window.MSGCOMMANDS           = '';
    window.playerMsg             = '';
    window.commandMsg            = '';
    window.otherMsg              = '';
    window.rotateminimap         = 0;
    window.rotateminimapfirst    = 0;
    window.openthecommunication  = 'NO';
    window.clickedname           = 'NO';
    window.checkedGameNames      = 0;
    window.timesdisconnected     = 0;
    window.AdminRights           = 0;
    window.LegendClanSymbol      = '0';
    /* dyinglight1load: read once by launch-params.js (#266 FX-BOOT-11) */
    window.usedonceSkin          = 0;
    window.detailed              = '';

    /* JSON.parse(null) is null (no stored data): the || {} covers it */
    try { window.userData = JSON.parse(/** @type {string} */ ((readBootValue('userData')) as string)) || {}; }
    catch (e) { window.userData = {}; }

    window.userip        = '0.0.0.0:0';
    window.usercity      = 'NotFound';
    window.usercountry   = 'NotFound';
    window.userfirstname = readBootValue('userfirstname');
    window.userlastname  = readBootValue('userlastname');
    window.usergender    = readBootValue('usergender');
    window.userid        = readBootValue('userid');
    window.fbresponse    = {};
    window.languagemod   = readBootValue('languagemod');
    window.Express       = 'True';
    window.LegendSettings             = 'true';
    window.LegendSettingsfirstclicked = 'false';
    window.showonceusers3             = 0;
    window.animatedserverchanged      = false;

    // Failed read is not evidence that this browser has never opened the mod.
    if (!failedReads.has('timesopened')) {
        if (window.timesopened != null) {
            window.timesopened++;
            writeBootValue('timesopened', String(window.timesopened));
        } else {
            writeBootValue('timesopened', '0');
        }
    }

    function loadericon() { }

    function loadersettings() {
        var shortcutToast = function () {
            /* the shortcut row off: Settings > HUD Show Shortcuts (#203; it is on by default) */
            var rowOff = window.defaultmapsettings ? window.defaultmapsettings.showShortcuts === false : window.SHOSHOBtn != 'true';
            /* phones never show the row (owner decision 2026-12-12), so they get no reminder */
            if (!failedReads.has('SHOSHOBtn') && !failedReads.has('checkonlyonce') && rowOff && window.isMobile !== true && window.toastr) {
                /* a plain note of the player's own choice, not an error (#229 N01) */
                toastr.info(
                    window.Premadeletter18 +'</br> <button id=enableshortcuts1 class="btn btn-sm btn-primary btn-play btn-enable-shortcuts" onclick="enableshortcuts();" style="margin-top: 10px;border-color: darkblue;">' +
                    window.Premadeletter19 + '</button><br><button class="btn btn-sm btn-warning btn-spectate btn-play btn-enable-shortcuts" style="width: 100%;margin-top: 10px;">' +
                    window.Premadeletter20 + '</button>', '', { timeOut: 15000, extendedTimeOut: 15000 }
                ).css('width', '300px');
                window.checkonlyonce = 'true';
                writeBootValue('checkonlyonce', 'true');
            }
        };
        if (window.timesopened >= 3 && window.checkonlyonce != 'true') {
            shortcutToast();
        }
        if (!failedReads.has('checkonlytfourtheenth') && window.checkonlytfourtheenth != 'true') {
            /* the promo owner (ui/promo.js, LM.ui.ffaPromo; window.LMLegendFFAPromo stays for scripts) */
            if (LM.ui && typeof LM.ui.ffaPromo === 'function') LM.ui.ffaPromo();
            window.checkonlytfourtheenth = 'true';
            writeBootValue('checkonlytfourtheenth', 'true');
        }
        if (window.timesopened == 10 || window.timesopened == 100 || window.timesopened == 1000) {
            shortcutToast();
        }
    }

    /* both set unlockedFPS off, a setting nothing read (it is gone); kept for scripts that call them */
    function changeFrameWork() {
        if (window.application && typeof window.application.saveSettings === 'function') {
            window.application.saveSettings(window.defaultmapsettings, 'ogarioSettings');
        }
    }

    function changeFrameWorkStart() { }

    LM.boot.onLegendWebsite      = _lmOnLegendWebsite;
    LM.boot.launchLink           = _lmLaunchLink;
    LM.boot.loadericon           = loadericon;
    LM.boot.loadersettings       = loadersettings;
    LM.boot.changeFrameWork      = changeFrameWork;
    LM.boot.changeFrameWorkStart = changeFrameWorkStart;

    if (typeof window._lmOnLegendWebsite !== 'function')  window._lmOnLegendWebsite  = _lmOnLegendWebsite;
    if (typeof window._lmLaunchLink !== 'function')       window._lmLaunchLink       = _lmLaunchLink;
    if (typeof window.loadericon !== 'function')          window.loadericon          = loadericon;
    if (typeof window.loadersettings !== 'function')      window.loadersettings      = loadersettings;
    if (typeof window.changeFrameWork !== 'function')     window.changeFrameWork     = changeFrameWork;
    if (typeof window.changeFrameWorkStart !== 'function') window.changeFrameWorkStart = changeFrameWorkStart;
})();
