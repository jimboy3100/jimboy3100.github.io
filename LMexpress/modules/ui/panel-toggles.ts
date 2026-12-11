// @ts-check
/* Legend Mod — Panel toggle system (extracted from LMexpress.js L2944-3051).
 *
 * Replaces 12 duplicated functions (4 toggle functions × 3 patterns each)
 * with a single data-driven toggle system.
 *
 * The original had:
 *   seticonfunction, setmessagecomfunction, setytfunction, setscriptingfunction
 *   NoseticonReturn, YesseticonReturn, NosetMsgComReturn, YessetMsgComReturn,
 *   NosetytReturn, YessetytReturn, NosetScriptingComReturn, YessetScriptingComReturn
 *
 * Pattern: each panel has a global flag ("YES"/"NO"), a HUD selector, and
 * toggling one panel resets all others to "YES" (hidden).
 *
 * Exposes on LM.ui:  togglePanel(name), showPanel(name), hidePanel(name)
 * Depends on: jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmPanelTogglesLoaded) return;
    window._lmPanelTogglesLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- panel definitions --------------------------------------------- */

    /**
     * Each panel: { flag: global variable name, sel: HUD jQuery selector }
     * "YES" = hidden, "NO" = visible (legacy convention from the original code)
     */
    /** @type {Record<string, { flag: 'seticon' | 'setmessagecom' | 'setyt' | 'setscriptingcom', sel: string, btn: string }>} */
    var PANELS: Record<string, { flag: 'seticon' | 'setmessagecom' | 'setyt' | 'setscriptingcom', sel: string, btn: string }> = {
        icon:      { flag: 'seticon',        sel: '#images-hud',      btn: '#Images' },
        msgcom:    { flag: 'setmessagecom',  sel: '#msgcommands-hud', btn: '#SendCommands' },
        yt:        { flag: 'setyt',          sel: '#yt-hud',          btn: '#yout' },
        scripting: { flag: 'setscriptingcom', sel: '#scripting-hud',   btn: '#MiniScripts' }
    };

    var PANEL_NAMES = Object.keys(PANELS);

    /** Show a panel (set flag = "NO", show element, sync trigger state). */
    /** @param {string} name */
    function showPanel(name: string) {
        var p = PANELS[name];
        if (!p) return;
        $(p.sel).show();
        $(p.btn).addClass('active').attr('aria-expanded', 'true');
        window[p.flag] = 'NO';
    }

    /** Hide a panel (set flag = "YES", hide element, sync trigger state). */
    /** @param {string} name */
    function hidePanel(name: string) {
        var p = PANELS[name];
        if (!p) return;
        $(p.sel).hide();
        $(p.btn).removeClass('active').attr('aria-expanded', 'false');
        window[p.flag] = 'YES';
        /* the Mini Scripts panel (#195) closes with its row; a recording in it goes on */
        if (name === 'scripting' && LM.ui && LM.ui.miniScripts) LM.ui.miniScripts.closeView();
    }

    /**
     * Toggle a panel: hide all OTHER panels first, then toggle this one.
     * This matches the original behaviour where clicking one panel's button
     * closes all other panels before toggling the selected one.
     */
    /** @param {string} name */
    function togglePanel(name: string) {
        var p = PANELS[name];
        if (!p) return;

        /* Close all other panels */
        PANEL_NAMES.forEach(function (n) {
            if (n !== name && window[PANELS[n].flag] === 'NO') {
                hidePanel(n);
            }
        });

        /* Toggle this panel */
        if (window[p.flag] === 'YES') {
            showPanel(name);
        } else if (window[p.flag] === 'NO') {
            hidePanel(name);
        }
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.togglePanel = togglePanel;
    LM.ui.showPanel   = showPanel;
    LM.ui.hidePanel   = hidePanel;
    LM.ui.PANELS      = PANELS;

    /* ---- backward-compat window globals -------------------------------- */

    /* The 4 toggle functions */
    if (typeof window.seticonfunction      !== 'function') window.seticonfunction      = function () { togglePanel('icon'); };
    if (typeof window.setmessagecomfunction !== 'function') window.setmessagecomfunction = function () { togglePanel('msgcom'); };
    if (typeof window.setytfunction        !== 'function') window.setytfunction        = function () { togglePanel('yt'); };
    if (typeof window.setscriptingfunction !== 'function') window.setscriptingfunction = function () { togglePanel('scripting'); };

    /* The 8 show/hide returns */
    if (typeof window.NoseticonReturn        !== 'function') window.NoseticonReturn        = function () { showPanel('icon');      return window.seticon = 'NO'; };
    if (typeof window.YesseticonReturn       !== 'function') window.YesseticonReturn       = function () { hidePanel('icon');      return window.seticon = 'YES'; };
    if (typeof window.NosetMsgComReturn      !== 'function') window.NosetMsgComReturn      = function () { showPanel('msgcom');    return window.setmessagecom = 'NO'; };
    if (typeof window.YessetMsgComReturn     !== 'function') window.YessetMsgComReturn     = function () { hidePanel('msgcom');    return window.setmessagecom = 'YES'; };
    if (typeof window.NosetytReturn          !== 'function') window.NosetytReturn          = function () { showPanel('yt');        return window.setyt = 'NO'; };
    if (typeof window.YessetytReturn         !== 'function') window.YessetytReturn         = function () { hidePanel('yt');        return window.setyt = 'YES'; };
    if (typeof window.NosetScriptingComReturn !== 'function') window.NosetScriptingComReturn = function () { showPanel('scripting'); return window.setscriptingcom = 'NO'; };
    if (typeof window.YessetScriptingComReturn !== 'function') window.YessetScriptingComReturn = function () { hidePanel('scripting'); return window.setscriptingcom = 'YES'; };
})();
