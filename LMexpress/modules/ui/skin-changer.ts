// @ts-check
/* Report as fake: the former Report as Fake (change Skin) window (#SkinChanger) is part of the
 * Fake / Nick-Switch Detector window (ui/hud-logs.js: the detected players, the leaderboard's nicks
 * and a typed nick, each reported by LM.ui.fakeSkinReport of ui/leaderboard-skins.js); its menu
 * button #openskinchanger (engine/core/app/app-menu-build.js) opens that window. Its public names
 * stay for old scripts and hotkeys: they open or close that window.
 *
 * Depends on: ui/hud-logs.js (LM.ui.openFakeDetectorModal, looked up when called)
 */
(function () {
    'use strict';
    if (window._lmSkinChangerLoaded) return;
    window._lmSkinChangerLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    /* ReportFakesSkin, BeforeReportFakesSkin, OpenSkinChanger: the detector window */
    function ReportFakesSkin() {
        var open = LM.ui && LM.ui.openFakeDetectorModal;
        if (typeof open === 'function') open();
    }

    function BeforeReportFakesSkin() {
        ReportFakesSkin();
    }

    /* the window fills its own leaderboard nicks when it opens */
    function OthersSkinChanger() { }

    function exitSkinChanger() {
        var ov = document.getElementById('lm-fake-modal');
        if (ov) ov.remove();
    }

    function OpenSkinChanger() {
        ReportFakesSkin();
    }

    function prevnamereturner() {
        return (window.previousnickname = $('#nick').val());
    }

    function ogarioplayfalse() {
        if (window.ogario) window.ogario.play = false;
        /* #266 FX-BOOT-10: P1's life ends without a death (its clock with it), as flushData */
        var app = window.application;
        if (window.ogario && app && typeof app._lmP1LifeTo === 'function') app._lmP1LifeTo('lobby', 'end');
        return false;
    }

    LM.ui.skinChanger = {
        BeforeReportFakesSkin: BeforeReportFakesSkin,
        ReportFakesSkin: ReportFakesSkin,
        OthersSkinChanger: OthersSkinChanger,
        exitSkinChanger: exitSkinChanger,
        OpenSkinChanger: OpenSkinChanger,
        prevnamereturner: prevnamereturner,
        ogarioplayfalse: ogarioplayfalse
    };

    if (typeof window.BeforeReportFakesSkin !== 'function') window.BeforeReportFakesSkin = BeforeReportFakesSkin;
    if (typeof window.ReportFakesSkin !== 'function')       window.ReportFakesSkin       = ReportFakesSkin;
    if (typeof window.OthersSkinChanger !== 'function')     window.OthersSkinChanger     = OthersSkinChanger;
    if (typeof window.exitSkinChanger !== 'function')       window.exitSkinChanger       = exitSkinChanger;
    if (typeof window.OpenSkinChanger !== 'function')       window.OpenSkinChanger       = OpenSkinChanger;
    if (typeof window.prevnamereturner !== 'function')      window.prevnamereturner      = prevnamereturner;
    if (typeof window.ogarioplayfalse !== 'function')       window.ogarioplayfalse       = ogarioplayfalse;
})();
