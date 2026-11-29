/* Skin Changer modal (Report Fakes / Leaderboard Skin Changer).
 * Extracted from LMexpress.js (L1235-1465); relies on leaderboard-skins.js for
 * fakeSkinReport, SkinBtnsPut, Leader11-20, Teamer11-20.
 *
 * Depends on: ui/leaderboard-skins.js, ui/promo.js, i18n/i18n-bridge.js
 */
(function () {
    'use strict';
    if (window._lmSkinChangerLoaded) return;
    window._lmSkinChangerLoaded = true;

    var LM = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var SLOT_COUNT = 10;

    function xE(key) {
        return typeof window._lmxE === 'function' ? window._lmxE(key) : String(key);
    }

    function buildInputsHtml() {
        var html = '';
        for (var i = 1; i <= SLOT_COUNT; i++) {
            html +=
                '<input id="LeaderboardInput' + i + '" class="form-control" placeholder="' + xE('lmx.ex.nickname') + '" data-i18n-placeholder="lmx.ex.nickname" ' +
                'value="" style="margin-top: 0px; margin-right: 2px; width: 30%; display: inline;" data-toggle="tooltip" data-placement="top" data-original-title="" >';
        }
        return html;
    }

    function ReportFakesSkin() {
        var Temporaryletter2 = xE('pack.leaderboard');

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

        for (var i = 1; i <= SLOT_COUNT; i++) {
            $('#LeaderboardInput' + i).css('width', '60%');
        }

        if (typeof window.lmPromoChrome === 'function') window.lmPromoChrome('#SkinChanger');
        OthersSkinChanger();
        if (typeof window.SkinBtnsPut === 'function') window.SkinBtnsPut();
        OpenSkinChanger();
    }

    function BeforeReportFakesSkin() {
        ReportFakesSkin();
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
        if (typeof window.lmMenuPanelsRestore === 'function') window.lmMenuPanelsRestore();
        else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').show();
        $('#SkinChanger').remove();
    }

    function OpenSkinChanger() {
        if (typeof window.lmMenuPanelsHide === 'function') window.lmMenuPanelsHide();
        else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').hide();
        $('#SkinChanger').show().addClass('in').attr('aria-hidden', 'false');
        if (typeof window.lmPromoCentre === 'function') window.lmPromoCentre('#SkinChanger');
    }

    function prevnamereturner() {
        return (window.previousnickname = $('#nick').val());
    }

    function ogarioplayfalse() {
        if (window.ogario) window.ogario.play = false;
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
