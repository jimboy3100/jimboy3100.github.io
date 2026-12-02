// @ts-check
/* hud-fixes.js — Early DOM CSS / visibility fixes extracted from LMexpress.sniff2.js.
 *
 * - Clears inline vertical-align on .agario-profile-name when mounted.
 * - Hides unused command rows #comm15..#comm30 when #comm15 is set to "undefined".
 * - Ensures window.bannedUserUIDs array exists.
 */
(function () {
    'use strict';
    if (window._lmHudFixesLoaded) return;
    window._lmHudFixesLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    window.bannedUserUIDs = window.bannedUserUIDs || [];

    function fixProfileNameAlignment() {
        var el = /** @type {HTMLElement | null} */ ((document.querySelector('.agario-profile-name')) as HTMLElement | null);
        if (el) {
            if (window.$) $(el).css('vertical-align', '');
            else el.style.verticalAlign = '';
            return true;
        }
        return false;
    }

    function hideUndefinedCommands() {
        var comm15 = document.getElementById('comm15');
        if (!comm15) return false;
        if (window.$ && $('#comm15').val() === 'undefined') {
            for (var i = 15; i <= 30; i++) {
                $('#comm' + i).parent().parent().hide();
            }
        }
        return true;
    }

    /** @param {() => boolean} checkFn */
    function observeUntil(checkFn: () => boolean) {
        if (checkFn()) return;
        if (!document.body || typeof MutationObserver === 'undefined') {
            document.addEventListener('DOMContentLoaded', function () {
                observeUntil(checkFn);
            }, { once: true });
            return;
        }
        var obs = new MutationObserver(function () {
            if (checkFn()) {
                obs.disconnect();
            }
        });
        obs.observe(document.body, { childList: true, subtree: true });
    }

    observeUntil(fixProfileNameAlignment);
    observeUntil(hideUndefinedCommands);

    LM.ui.fixProfileNameAlignment = fixProfileNameAlignment;
    LM.ui.hideUndefinedCommands = hideUndefinedCommands;
})();
