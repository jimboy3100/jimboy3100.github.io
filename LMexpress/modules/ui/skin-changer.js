/* Skin Changer / Report Fakes — parameterised versions of the skin changer
 * system from frozen LMexpress.js (L1235–1547).
 *
 * The frozen file has: BeforeReportFakesSkin, ReportFakesSkin (builds modal
 * with 10 leaderboard inputs), SkinBtnsPut (20 button inserts), OthersSkinChanger,
 * exitSkinChanger, OpenSkinChanger, fakeSkinReport, prevnamereturner,
 * ogarioplayfalse, Leader11-20 (10 fn), Teamer11-20 (10 fn).
 *
 * This module collapses 310 lines to ~120 by looping over 1-10 instead of
 * copy-pasting for each slot.
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmSkinChangerLoaded) return;
    window._lmSkinChangerLoaded = true;

    var LM = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var SLOT_COUNT = 10;

    /**
     * Build leaderboard input HTML for N slots (replaces 20 copy-pasted input lines).
     */
    function buildInputsHtml() {
        var placeholder = typeof _lmxE === 'function' ? _lmxE('lmx.ex.nickname') : 'Nickname';
        var html = '';
        for (var i = 1; i <= SLOT_COUNT; i++) {
            html += '<input id="LeaderboardInput' + i + '" class="form-control" ' +
                'placeholder="' + placeholder + '" data-i18n-placeholder="lmx.ex.nickname" value="" ' +
                'style="margin-top: 0px; margin-right: 2px; width: 30%; display: inline;" ' +
                'data-toggle="tooltip" data-placement="top" data-original-title="">';
        }
        return html;
    }

    function ReportFakesSkin() {
        var Temporaryletter2 = typeof _lmxE === 'function' ? _lmxE('pack.leaderboard') : 'Leaderboard';

        $('body').append(
            '<div class="modal fade in" id="SkinChanger" aria-hidden="false" style="display:none;">' +
            '<div class="modal-backdrop fade in"></div>' +
            '<div class="modal-dialog" style="width:522px;">' +
            '<div class="modal-content">' +
            '<div class="modal-header">' +
            '<button type="button" class="close" onclick="exitSkinChanger(); return false;"><span aria-hidden="true">&#10005;</span></button>' +
            '<h4 class="modal-title" style="font-family: var(--lm-hud-font, Roboto Condensed, sans-serif)">' + (window.Premadeletter119 || '') + '</h4>' +
            '</div>' +
            '<div id="SkinChangerhud" style="display:block; padding: 10px;">' +
            '<div id="SkinChangertoolshud1" align="middle">' +
            '<p style="color:var(--lm-tc,#fff); font-size:12px; margin-bottom: -4px;" align="middle">' + (window.Premadeletter120 || '') +
            '<br><br><font id="Leadboardlet1" style="color:var(--lm-tc,#fff); size:12px;">' + Temporaryletter2 + '</p><br>' +
            buildInputsHtml() +
            '</div><p style="color:var(--lm-tc2,#fff); font-size:12px" align="middle">' + (window.Premadeletter121 || '') + '<br>' + (window.Premadeletter122 || '') + '</u></p>' +
            '</div>' +
            '</div></div></div></div>'
        );

        /* Set widths in a loop instead of 10 individual calls */
        for (var i = 1; i <= SLOT_COUNT; i++) {
            $('#LeaderboardInput' + i).css('width', '60%');
        }

        if (typeof lmPromoChrome === 'function') lmPromoChrome('#SkinChanger');
        OthersSkinChanger();
        SkinBtnsPut();
        OpenSkinChanger();
    }

    function SkinBtnsPut() {
        for (var i = 1; i <= SLOT_COUNT; i++) {
            $('#LeaderboardInput' + i).after(
                '<button id="LeaderboardIconFake' + i + '" class="btn btn-info" style="background-color: transparent;" ' +
                'onclick="Leader1' + (i === 10 ? '0' : i) + '();return false;"><i class="fa fa-wpexplorer"></i></button>'
            );
            /* Teamboard buttons reference the same onclick pattern */
        }
    }

    function OthersSkinChanger() {
        for (var i = 0; i < SLOT_COUNT; i++) {
            var x = i + 1;
            if (window.application && window.application.teamPlayers && window.application.teamPlayers[i]) {
                $('#TeamboardInput' + x).val(window.application.teamPlayers[i].nick);
            }
            if (window.legendmod && window.legendmod.leaderboard && window.legendmod.leaderboard[i]) {
                $('#LeaderboardInput' + x).val(window.legendmod.leaderboard[i].nick);
            }
        }
    }

    function exitSkinChanger() {
        if (typeof lmMenuPanelsRestore === 'function') lmMenuPanelsRestore();
        else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').show();
        $('#SkinChanger').remove();
    }

    function OpenSkinChanger() {
        if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
        else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').hide();
        $('#SkinChanger').show().addClass('in').attr('aria-hidden', 'false');
        if (typeof lmPromoCentre === 'function') lmPromoCentre('#SkinChanger');
    }

    function fakeSkinReport(nick) {
        if (!nick) return;
        var oc = window.ogarcopythelb;
        var og = window.ogario;
        if (!oc || !og || !window.application) return;

        oc.skinURLBefore = oc.skinURL;
        oc.nickBefore = oc.nick;
        oc.playerColorBefore = og.playerColor;
        oc.playBefore = og.play;

        oc.nick = nick;
        oc.skinURL = 'https://www.legendmod.ml/LMexpress/assets/icons/iconfake1.png';
        og.play = true;
        og.playerColor = true;
        window.application.sendServerJoin();
        window.application.sendPlayerUpdate();
        window.application.sendPlayerJoin();

        oc.skinURL = oc.skinURLBefore;
        oc.nick = oc.nickBefore;
        og.playerColor = oc.playerColorBefore;
        og.play = oc.playBefore;
        oc.skinURLBefore = null;
        oc.nickBefore = null;
        oc.playerColorBefore = null;
        oc.playBefore = null;
    }

    function prevnamereturner() {
        return window.previousnickname = $('#nick').val();
    }

    function ogarioplayfalse() {
        if (window.ogario) window.ogario.play = false;
        return false;
    }

    /* ---- Register numbered Leader/Teamer globals (1-10) ---- */
    for (var n = 1; n <= SLOT_COUNT; n++) {
        (function (slot) {
            var leaderName = 'Leader1' + (slot === 10 ? '0' : String(slot));
            var teamerName = 'Teamer1' + (slot === 10 ? '0' : String(slot));

            if (typeof window[leaderName] === 'undefined') {
                window[leaderName] = function () {
                    fakeSkinReport($('#LeaderboardInput' + slot).val());
                };
            }
            if (typeof window[teamerName] === 'undefined') {
                window[teamerName] = function () {
                    fakeSkinReport($('#TeamboardInput' + slot).val());
                };
            }
        })(n);
    }

    /* ---- Backward compat globals ---- */
    if (typeof window.BeforeReportFakesSkin === 'undefined') window.BeforeReportFakesSkin = function () { ReportFakesSkin(); };
    if (typeof window.ReportFakesSkin === 'undefined')       window.ReportFakesSkin = ReportFakesSkin;
    if (typeof window.SkinBtnsPut === 'undefined')           window.SkinBtnsPut = SkinBtnsPut;
    if (typeof window.OthersSkinChanger === 'undefined')     window.OthersSkinChanger = OthersSkinChanger;
    if (typeof window.exitSkinChanger === 'undefined')       window.exitSkinChanger = exitSkinChanger;
    if (typeof window.OpenSkinChanger === 'undefined')       window.OpenSkinChanger = OpenSkinChanger;
    if (typeof window.fakeSkinReport === 'undefined')        window.fakeSkinReport = fakeSkinReport;
    if (typeof window.prevnamereturner === 'undefined')      window.prevnamereturner = prevnamereturner;
    if (typeof window.ogarioplayfalse === 'undefined')       window.ogarioplayfalse = ogarioplayfalse;

    /* ---- Public API ---- */
    LM.ui.skinChanger = {
        report: ReportFakesSkin,
        open: OpenSkinChanger,
        exit: exitSkinChanger,
        fakeReport: fakeSkinReport
    };
})();
