/* Legend Mod — Leaderboard skin dispatchers (extracted from LMexpress.js L1327-1546).
 *
 * Replaces 20 copy-pasted functions (Leader11-20, Teamer11-20) that each
 * do the same thing: fakeSkinReport($('#XInput{N}').val()).
 *
 * Also provides a deduplicated version of SkinBtnsPut() that generates
 * the 20 buttons with a loop instead of 20 hand-written jQuery calls.
 *
 * The frozen LMexpress.js defines Leader11-20, Teamer11-20 and SkinBtnsPut
 * as inline globals with onclick="Leader11()" etc.  This module registers
 * the same globals as backward-compat so they exist even before the frozen
 * file runs — the frozen file's own definitions will then overwrite them
 * (which is fine, they do the same thing).
 *
 * Exposes on LM.ui:
 *   leaderSkinReport(type, n)  — parameterised dispatcher
 *   skinBtnsPut()              — deduplicated button generator
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             fakeSkinReport (from LMexpress.js or ogario)
 */
(function () {
    'use strict';
    if (window._lmLeaderboardLoaded) return;
    window._lmLeaderboardLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- parameterised dispatcher -------------------------------------- */

    /**
     * Report a fake skin for a leaderboard or teamboard entry.
     * @param {'Leaderboard'|'Teamboard'} type — input id prefix
     * @param {number} n — slot number (1-10)
     */
    function leaderSkinReport(type, n) {
        var val = $('#' + type + 'Input' + n).val();
        if (typeof window.fakeSkinReport === 'function') {
            window.fakeSkinReport(val);
        }
    }

    /* ---- deduplicated button generator --------------------------------- */

    /**
     * Generate the 10 Leaderboard + 10 Teamboard fake-skin report buttons.
     * Equivalent to the original SkinBtnsPut() but uses a loop.
     */
    function skinBtnsPut() {
        var i, btn;
        for (i = 1; i <= 10; i++) {
            btn = '<button id="LeaderboardIconFake' + i + '" class="btn btn-info" ' +
                  'style="background-color: transparent;" ' +
                  'onclick="Leader1' + (i === 10 ? '0' : i) + '();return false;">' +
                  '<i class="fa fa-wpexplorer"></i></button>';
            $('#LeaderboardInput' + i).after(btn);
        }
        for (i = 1; i <= 10; i++) {
            btn = '<button id="TeamboardIconFake' + i + '" class="btn btn-info" ' +
                  'style="background-color: transparent;" ' +
                  'onclick="Teamer1' + (i === 10 ? '0' : i) + '();return false;">' +
                  '<i class="fa fa-wpexplorer"></i></button>';
            $('#TeamboardInput' + i).before(btn);
        }
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.leaderSkinReport = leaderSkinReport;
    LM.ui.skinBtnsPut      = skinBtnsPut;

    /* ---- backward-compat window globals -------------------------------- */

    /* The 20 dispatcher functions: Leader11-Leader20, Teamer11-Teamer20
     * Leader11 uses input 1, Leader12 uses input 2, ... Leader20 uses input 10 */
    var i;
    for (i = 1; i <= 10; i++) {
        (function (n) {
            var leaderName = 'Leader1' + (n === 10 ? '0' : n);
            var teamerName = 'Teamer1' + (n === 10 ? '0' : n);
            if (typeof window[leaderName] !== 'function') {
                window[leaderName] = function () { leaderSkinReport('Leaderboard', n); };
            }
            if (typeof window[teamerName] !== 'function') {
                window[teamerName] = function () { leaderSkinReport('Teamboard', n); };
            }
        })(i);
    }

    /* SkinBtnsPut (the frozen file will overwrite this, which is fine) */
    if (typeof window.SkinBtnsPut !== 'function') {
        window.SkinBtnsPut = skinBtnsPut;
    }
})();
