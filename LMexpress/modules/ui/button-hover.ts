// @ts-check
/* Legend Mod — Button hover effects (extracted from LMexpress.js L4013-4233).
 *
 * Replaces ~220 lines of copy-pasted mouseenter/mouseleave jQuery blocks
 * with a single loop over a button ID array.
 *
 * The pattern is always the same:
 *   $(selector).mouseenter(function() { $(selector).css('background-color', color); })
 *              .mouseleave(function() { $(selector).css('background-color', 'transparent'); });
 *
 * Exposes on LM.ui:  bluebtns()
 * Depends on: jQuery ($), LM namespace (_namespace.js)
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
        '#VoiceBtn',
        '#MiniScripts',
        '#SendCommands',
        '#shortcuts-hud>#Images',
        '#yout',
        '#fullscreenBtn',
        '#Cutnames',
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
     * Apply hover colour effect to all HUD shortcut buttons.
     * Uses the top5MassColor setting as the highlight colour (read on each hover: it can change after boot).
     */
    function bluebtns() {
        BUTTON_SELECTORS.forEach(function (sel) {
            $(sel)
                .mouseenter(function () { $(sel).css('background-color', $('#top5MassColor').val()); })
                .mouseleave(function () { $(sel).css('background-color', 'transparent'); });
        });
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.bluebtns = bluebtns;
    LM.ui.BUTTON_SELECTORS = BUTTON_SELECTORS;

    /* ---- backward-compat window global --------------------------------- */

    if (typeof window.bluebtns !== 'function') window.bluebtns = bluebtns;
})();
