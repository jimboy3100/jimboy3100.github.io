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
     * Apply hover colour effect to all HUD shortcut buttons.
     * Uses the top5MassColor setting as the highlight colour (read on each hover: it can change after boot).
     */
    /* #146 LM-B80: the handlers are this module's own (namespace .lmBlueBtn), so a second call
     * replaces them instead of adding a second pair; leaving puts back the background the button
     * had before the hover (its own inline value, '' for the stylesheet's) instead of transparent. */
    var HOVER_BG = '_lmHoverBg';
    var HOVER_APPLIED = '_lmHoverApplied';
    function bluebtns() {
        BUTTON_SELECTORS.forEach(function (sel) {
            $(sel)
                .off('mouseenter.lmBlueBtn mouseleave.lmBlueBtn')
                .on('mouseenter.lmBlueBtn', /** @param {Event} [ev] */ function (ev?: Event) {
                    var cur = ev && ev.currentTarget ? $(ev.currentTarget) : $(sel);
                    var color = $('#top5MassColor').val();
                    cur.each(function (this: HTMLElement) {
                        var el = this as HTMLElement & Record<string, unknown>;
                        if (typeof el[HOVER_BG] !== 'string') el[HOVER_BG] = el.style.backgroundColor;
                    }).css('background-color', color);
                    cur.each(function (this: HTMLElement) {
                        var el = this as HTMLElement & Record<string, unknown>;
                        el[HOVER_APPLIED] = el.style.backgroundColor;
                    });
                })
                .on('mouseleave.lmBlueBtn', /** @param {Event} [ev] */ function (ev?: Event) {
                    var cur = ev && ev.currentTarget ? $(ev.currentTarget) : $(sel);
                    cur.each(function (this: HTMLElement) {
                        var el = this as HTMLElement & Record<string, unknown>;
                        var bg = el[HOVER_BG];
                        var applied = el[HOVER_APPLIED];
                        if (el.style.backgroundColor === applied) {
                            el.style.backgroundColor = typeof bg === 'string' ? bg : '';
                        }
                        delete el[HOVER_BG];
                        delete el[HOVER_APPLIED];
                    });
                });
        });
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.bluebtns = bluebtns;
    LM.ui.BUTTON_SELECTORS = BUTTON_SELECTORS;

    /* ---- backward-compat window global --------------------------------- */

    if (typeof window.bluebtns !== 'function') window.bluebtns = bluebtns;
})();
