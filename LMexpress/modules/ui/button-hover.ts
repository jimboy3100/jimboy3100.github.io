// @ts-check
/* Legend Mod — Button hover effects (extracted from LMexpress.js L4013-4233).
 *
 * One :hover rule for the HUD shortcut buttons (it replaced ~220 lines of copied mouseenter /
 * mouseleave jQuery blocks, then a loop of them).
 *
 * Exposes on LM.ui:  bluebtns()
 * Depends on: LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmBlueBtnsLoaded) return;
    window._lmBlueBtnsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- button selectors ---------------------------------------------- */

    /**
     * All button selectors that get the hover effect.
     * Some use parent>child selectors to disambiguate duplicated IDs.
     */
    var BUTTON_SELECTORS = [
        '#searchShortcut',
        '#dropDown3>#lastIPBtn',
        '#dropDown3>#checkServerBots',
        '#copySIPBtn',
        '#copyLBBtn',
        '#copyLBBtn2',
        '#copySIPandPass',
        '#copySIPPassLB',
        '#reconnectBtn',
        '#VoiceSpeakerBtn',
        '#VoiceBtn',
        '#MiniScripts',
        '#SendCommands',
        '#shortcuts-hud>#Images',
        '#yout',
        '#fullscreenBtn',
        '#lm-mini-diagnostics', '#lm-mini-history', '#lm-mini-streamer',
        '#msgcommand1',
        '#msgcommand2',
        '#msgcommand3',
        '#msgcommand4',
        '#msgcommand6',
        '#sendicon1', '#sendicon2', '#sendicon3',
        '#sendicon4', '#sendicon5', '#sendicon6',
        '#sendyt1', '#sendyt2', '#sendyt3',
        '#sendyt4', '#sendyt5', '#sendyt6',
        '#RotateRight'
    ];

    /* ---- main function ------------------------------------------------- */

    /**
     * The hover colour of the HUD shortcut buttons: the theme's "Team mass" colour (top5MassColor), as the CSS
     * variable --lm-top5-mc the theme owner writes (app-theme-apply.js setHudColors, also after a theme change).
     * #266 FX-UI-26: one stylesheet rule (:hover), no mouseenter / mouseleave writing and putting back an inline
     * background. A second call changes nothing. Kept as LM.ui.bluebtns / window.bluebtns for scripts.
     */
    function bluebtns() {
        if (document.getElementById('lm-blue-btn-css')) return;
        var st = document.createElement('style');
        st.id = 'lm-blue-btn-css';
        st.textContent = BUTTON_SELECTORS.map(function (sel) { return sel + ':hover'; }).join(',') + '{background-color:var(--lm-top5-mc)!important}';
        (document.head || document.documentElement).appendChild(st);
    }
    /* ---- namespace registration ---------------------------------------- */

    LM.ui.bluebtns = bluebtns;
    LM.ui.BUTTON_SELECTORS = BUTTON_SELECTORS;

    /* ---- backward-compat window global --------------------------------- */

    if (typeof window.bluebtns !== 'function') window.bluebtns = bluebtns;
})();
