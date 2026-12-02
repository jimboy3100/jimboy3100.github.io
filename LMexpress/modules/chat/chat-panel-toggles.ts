// @ts-check
/* Chat Panel Toggles — changePhotoFun of LMexpress.js (L2945–3135): hides all 12 pic/yt inputs, then
 * shows the selected pair.
 *
 * The four HUD row toggles (seticonfunction, setmessagecomfunction, setytfunction,
 * setscriptingfunction) and their 8 show/hide helpers (NoseticonReturn ... YessetScriptingComReturn)
 * have one owner, ui/panel-toggles.js, which every loader runs before this file.
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmChatPanelTogglesLoaded) return;
    window._lmChatPanelTogglesLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    /**
     * changePhotoFun — hide all 12 pic/yt url+data inputs, show selected pair.
     * Replaces ~50 lines of individual jQuery .hide()/.show() calls.
     */
    function changePhotoFun() {
        var ids = [];
        for (var n = 1; n <= 6; n++) {
            ids.push('#pic' + n + 'url', '#pic' + n + 'data',
                     '#yt' + n + 'url',  '#yt' + n + 'data');
        }
        for (var i = 0; i < ids.length; i++) {
            $(ids[i]).hide();
        }

        var sel = Number($('#changephotos').val());
        if (sel >= 1 && sel <= 6) {
            $('#pic' + sel + 'url').show();
            $('#pic' + sel + 'data').show();
        }
        if (sel >= 7 && sel <= 12) {
            var ytN = sel - 6;
            $('#yt' + ytN + 'url').show();
            $('#yt' + ytN + 'data').show();
        }
    }

    if (typeof window.changePhotoFun === 'undefined') {
        window.changePhotoFun = changePhotoFun;
    }

    /* ---- Public API ---- */
    LM.chat.changePhotoFun = changePhotoFun;
})();
