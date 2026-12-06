// @ts-check
/* Leaderboard / Teamboard fake-skin report dispatchers.
 * Replaces 20 copy-pasted Leader11-20 & Teamer11-20 functions and the 20-line SkinBtnsPut()
 * from LMexpress.js (L1327-1546). Fixes the historical Leader10 typo for slot 10 -> Leader20.
 *
 * Depends on: _namespace.js
 */
(function () {
    'use strict';
    if (window._lmLeaderboardLoaded) return;
    window._lmLeaderboardLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var SLOT_COUNT = 10;

    /**
     * Temporarily spoof nick/skinURL to register a blank/fake skin icon for a target player.
     * @param {string} nick
     */
    function fakeSkinReport(nick: string) {
        if (!nick) return;
        /* the profile object, with the *Before fields this function keeps on it */
        var oc = /** @type {LmProfileBefore} */ ((window.ogarcopythelb) as LmProfileBefore);
        var og = window.ogario;
        if (!oc || !og || !window.application) return;

        oc.skinURLBefore     = oc.skinURL;
        oc.nickBefore        = oc.nick;
        oc.playerColorBefore = og.playerColor;
        oc.playBefore        = og.play;

        oc.nick        = nick;
        oc.skinURL     = 'https://www.legendmod.ml/LMexpress/assets/icons/iconfake1.png';
        og.play        = true;
        /* a colour for the report (sendPlayerUpdate sends String(playerColor): 'true') */
        og.playerColor = 'true';

        window.application.sendServerJoin();
        window.application.sendPlayerUpdate();
        window.application.sendPlayerJoin();

        oc.skinURL     = oc.skinURLBefore;
        oc.nick        = oc.nickBefore;
        og.playerColor = oc.playerColorBefore;
        og.play        = oc.playBefore;

        oc.skinURLBefore     = null;
        oc.nickBefore        = null;
        oc.playerColorBefore = null;
        oc.playBefore        = null;
    }

    /** @param {string} prefix @param {number} slot */
    function leaderSkinReport(prefix: string, slot: number) {
        var val = $('#' + prefix + 'Input' + slot).val();
        fakeSkinReport(val);
    }

    /** Inject skin-report explorer buttons next to LeaderboardInput1-10 and TeamboardInput1-10. */
    function SkinBtnsPut() {
        for (var i = 1; i <= SLOT_COUNT; i++) {
            var fnNum = i + 10; // 11..20 (slot 10 -> Leader20 / Teamer20)
            $('#LeaderboardInput' + i).after(
                '<button id="LeaderboardIconFake' + i + '" class="btn btn-info" style="background-color: transparent;" ' +
                'onclick="Leader' + fnNum + '();return false;"><i class="fa fa-wpexplorer"></i></button>'
            );
            $('#TeamboardInput' + i).before(
                '<button id="TeamboardIconFake' + i + '" class="btn btn-info" style="background-color: transparent;" ' +
                'onclick="Teamer' + fnNum + '();return false;"><i class="fa fa-wpexplorer"></i></button>'
            );
        }
    }

    for (var n = 1; n <= SLOT_COUNT; n++) {
        (function (slot) {
            var leaderName = 'Leader' + (slot + 10);
            var teamerName = 'Teamer' + (slot + 10);
            if (typeof window.lmWinGet(leaderName) !== 'function') {
                window.lmWinSet(leaderName, function () { leaderSkinReport('Leaderboard', slot); });
            }
            if (typeof window.lmWinGet(teamerName) !== 'function') {
                window.lmWinSet(teamerName, function () { leaderSkinReport('Teamboard', slot); });
            }
        })(n);
    }

    LM.ui.SLOT_COUNT       = SLOT_COUNT;
    LM.ui.fakeSkinReport   = fakeSkinReport;
    LM.ui.leaderSkinReport = leaderSkinReport;
    LM.ui.skinBtnsPut      = SkinBtnsPut;

    if (typeof window.fakeSkinReport !== 'function') window.fakeSkinReport = fakeSkinReport;
    if (typeof window.SkinBtnsPut !== 'function')    window.SkinBtnsPut    = SkinBtnsPut;
})();
