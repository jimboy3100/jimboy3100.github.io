// @ts-check
/* hud-fixes.js — Clears the inline vertical-align the game puts on .agario-profile-name once it is mounted.
 * (#266 FX-UI-03: the hiding of command rows 15-30 for a command stored as "undefined" is gone: such a command keeps its
 *  default where the commands are read, hotkeys-setup.js _lmCommandsMerge. The window.bannedUserUIDs array is created by
 *  its only owner, admin/ban-system.js.)
 */
(function () {
    'use strict';
    if (window._lmHudFixesLoaded) return;
    window._lmHudFixesLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    function fixProfileNameAlignment() {
        var el = /** @type {HTMLElement | null} */ ((document.querySelector('.agario-profile-name')) as HTMLElement | null);
        if (el) {
            if (window.$) $(el).css('vertical-align', '');
            else el.style.verticalAlign = '';
            return true;
        }
        return false;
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

    LM.ui.fixProfileNameAlignment = fixProfileNameAlignment;
})();
