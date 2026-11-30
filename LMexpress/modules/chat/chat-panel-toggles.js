// @ts-check
/* Chat Panel Toggles — data-driven replacement for 4 identical toggle
 * functions + 8 show/hide helpers + changePhotoFun in LMexpress.js (L2945–3135).
 *
 * The frozen file has: seticonfunction(), setmessagecomfunction(),
 * setytfunction(), setscriptingfunction() — each closes the other 3 panels,
 * then toggles its own. Plus NoseticonReturn/YesseticonReturn × 4 pairs,
 * and changePhotoFun() which hides all 12 inputs then shows the selected one.
 *
 * This module collapses ~190 lines into ~90 with a data-driven approach.
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmChatPanelTogglesLoaded) return;
    window._lmChatPanelTogglesLoaded = true;

    /** @type {LmModules} */
    var LM = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    /* ---- Panel definitions ---- */
    var PANELS = [
        { key: 'icon',       stateVar: 'seticon',         selector: '#images-hud' },
        { key: 'messagecom', stateVar: 'setmessagecom',   selector: '#msgcommands-hud' },
        { key: 'yt',         stateVar: 'setyt',           selector: '#yt-hud' },
        { key: 'scripting',  stateVar: 'setscriptingcom', selector: '#scripting-hud' }
    ];

    /**
     * Show a panel (set state to "NO" = visible).
     */
    /** @param {{ key: string, stateVar: string, selector: string }} panel */
    function showPanel(panel) {
        $(panel.selector).show();
        window[panel.stateVar] = 'NO';
    }

    /**
     * Hide a panel (set state to "YES" = hidden).
     */
    /** @param {{ key: string, stateVar: string, selector: string }} panel */
    function hidePanel(panel) {
        $(panel.selector).hide();
        window[panel.stateVar] = 'YES';
    }

    /**
     * Toggle panel by key: close all OTHER panels, then toggle this one.
     * @param {string} key  One of 'icon', 'messagecom', 'yt', 'scripting'
     */
    function togglePanel(key) {
        for (var i = 0; i < PANELS.length; i++) {
            var p = PANELS[i];
            if (p.key === key) continue;
            if (window[p.stateVar] === 'NO') {
                hidePanel(p);
            }
        }
        var target = null;
        for (var j = 0; j < PANELS.length; j++) {
            if (PANELS[j].key === key) { target = PANELS[j]; break; }
        }
        if (!target) return;
        if (window[target.stateVar] === 'YES') {
            showPanel(target);
        } else if (window[target.stateVar] === 'NO') {
            hidePanel(target);
        }
    }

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

    /* ---- Register named globals (overwritten later by frozen LMexpress.js) ---- */
    /** @type {Record<string, string>} */
    var TOGGLE_MAP = {
        'seticonfunction':       'icon',
        'setmessagecomfunction': 'messagecom',
        'setytfunction':         'yt',
        'setscriptingfunction':  'scripting'
    };
    for (var fnName in TOGGLE_MAP) {
        (function (name, key) {
            if (typeof window[name] === 'undefined') {
                window[name] = function () { togglePanel(key); };
            }
        })(fnName, TOGGLE_MAP[fnName]);
    }

    /* Show/hide helpers (8 functions) */
    /** @type {Record<string, () => unknown>} */
    var HELPER_MAP = {
        'NoseticonReturn':          function () { showPanel(PANELS[0]); return window.seticon; },
        'YesseticonReturn':         function () { hidePanel(PANELS[0]); return window.seticon; },
        'NosetMsgComReturn':        function () { showPanel(PANELS[1]); return window.setmessagecom; },
        'YessetMsgComReturn':       function () { hidePanel(PANELS[1]); return window.setmessagecom; },
        'NosetytReturn':            function () { showPanel(PANELS[2]); return window.setyt; },
        'YessetytReturn':           function () { hidePanel(PANELS[2]); return window.setyt; },
        'NosetScriptingComReturn':  function () { showPanel(PANELS[3]); return window.setscriptingcom; },
        'YessetScriptingComReturn': function () { hidePanel(PANELS[3]); return window.setscriptingcom; }
    };
    for (var hName in HELPER_MAP) {
        if (typeof window[hName] === 'undefined') {
            window[hName] = HELPER_MAP[hName];
        }
    }

    if (typeof window.changePhotoFun === 'undefined') {
        window.changePhotoFun = changePhotoFun;
    }

    /* ---- Public API ---- */
    LM.chat.togglePanel   = togglePanel;
    LM.chat.changePhotoFun = changePhotoFun;
})();
