// @ts-check
/* launch-params.js — Early launch URL persistence and URL query parameter parser.
 *
 * Extracted from LMexpress.sniff.js.
 *
 * Exposes on LM.boot and window:
 *   getParameterByName2(name)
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
        try {
            window.url = window.location.href;
            localStorage.setItem('url', window.url);
        } catch (e) {}
    }

    try {
        window.dyinglight1load = localStorage.getItem('dyinglight1load');
    } catch (e) {}
    window.privateSrv = getParameterByName2('ip');

    LM.boot.getParameterByName2 = getParameterByName2;
    if (typeof window.getParameterByName2 === 'undefined') {
        window.getParameterByName2 = getParameterByName2;
    }
})();
