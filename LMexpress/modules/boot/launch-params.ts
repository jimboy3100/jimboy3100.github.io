// @ts-check
/* launch-params.js — Early launch URL persistence and URL query parameter parser.
 *
 * Extracted from LMexpress.sniff.js.
 *
 * Exposes on LM.boot and window:
 *   getParameterByName2(name)
 * Exposes LM.launch: the launch state (url, searchSip, searchedplayer, replayURL ...), frozen and
 * read-only, for the modules that act on the launch link.
 */
(function () {
    'use strict';
    if (window._lmLaunchParamsLoaded) return;
    window._lmLaunchParamsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    /** @param {string | null | undefined} name @returns {string} */
    function getParameterByName2(name: string | null | undefined): string {
        if (name !== '' && name !== null && name !== undefined) {
            name = name.replace(/[\[]/, '\\[').replace(/[\]]/, '\\]');
            var regex = new RegExp('[\\?&]' + name + '=([^&#]*)');
            var results = regex.exec(location.search);
            if (results === null) return '';
            try {
                return decodeURIComponent(results[1].replace(/\+/g, ' '));
            } catch (e) {
                return results[1].replace(/\+/g, ' ');
            }
        }
        var arr = location.href.split('/');
        return arr[arr.length - 1];
    }

    if (window.location.href !== 'https://agar.io/legendmod' &&
        window.location.href !== 'http://agar.io/legendmod' &&
        window.location.href !== 'https://agar.io/') {
        /* #266 FX-BOOT-11: the stored launch link ('url') is boot-state.js's (_lmLaunchLink reads this page's address
         * there itself, and stores it once); only the alias is set this early */
        window.url = window.location.href;
    }

    try {
        window.dyinglight1load = localStorage.getItem('dyinglight1load');
    } catch (e) {}
    window.privateSrv = getParameterByName2('ip');

    /* The launch state, read-only and owned here: this file loads before every module list, so the
     * other parts (modules/server) read the launch link through LM.launch, not through the globals.
     * Each member reads the window alias of the same name (boot/boot-state.js sets them from the launch
     * link, boot/init.js sets LMVersion); the aliases stay for scripts. */
    /** @type {LmLaunch} */
    var launch: LmLaunch = Object.freeze({
        get url() { return window.url; },
        get realmodePS() { return window.realmodePS; },
        get searchStr() { return window.searchStr; },
        get searchSip() { return window.searchSip; },
        get clanpass() { return window.clanpass; },
        get searchedplayer() { return window.searchedplayer; },
        get autoplayplayer() { return window.autoplayplayer; },
        get replayURL() { return window.replayURL; },
        get replayStart() { return window.replayStart; },
        get replayEnd() { return window.replayEnd; },
        get stateObj() { return window.stateObj; },
        get LMVersion() { return window.LMVersion; }
    });
    LM.launch = launch;

    LM.boot.getParameterByName2 = getParameterByName2;
    if (typeof window.getParameterByName2 === 'undefined') {
        window.getParameterByName2 = getParameterByName2;
    }
})();
