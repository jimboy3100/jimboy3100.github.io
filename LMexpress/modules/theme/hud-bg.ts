// @ts-check
/* Legend Mod — HUD background setters (extracted from LMexpress.js L3361-3415).
 *
 * Consolidates the repeated pattern of:
 *   1. Read a jQuery input value
 *   2. Save to localStorage
 *   3. Apply as CSS background-image on a HUD element
 *
 * The frozen LMexpress.js defines these as top-level globals; this module
 * exposes them on LM.theme AND as window globals (backward compat).
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmHudBgLoaded) return;
    window._lmHudBgLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.theme = LM.theme || {};

    /* ---- core helpers -------------------------------------------------- */

    /**
     * Apply or clear a background image on a HUD element.
     * ogario.v4.js may supply its own lmHudBg; defer to it when present.
     * @param {string} sel
     * @param {string} url  the input's value (empty clears it)
     */
    function hudBgImage(sel: string, url: string) {
        if (window.lmHudBg) return window.lmHudBg.apply(sel, url);
        var css = typeof _lmCssUrl === 'function' ? _lmCssUrl(url) : 'none';
        if (css !== 'none') $(sel).css('background-image', css).css({ opacity: 0.8 });
        else $(sel).css({ 'background-image': '', opacity: '' });
    }

    /**
     * Retrieve a saved HUD background from localStorage.
     * Returns '' for missing, null, or the literal string "null".
     * @param {string} key
     * @returns {string}
     */
    function hudBgSaved(key: string): string {
        var v = window.lmUtil.lsGet(key);
        return v && v !== 'null' ? v : '';
    }

    /* ---- parameterised setter ------------------------------------------ */

    /**
     * Generic HUD-background setter.
     * @param {string} inputSel   — jQuery selector for the <input> element
     * @param {string} storageKey — localStorage key
     * @param {string} targetSel  — jQuery selector for the HUD element
     * @param {string} globalVar  — name of the legacy global variable
     * @param {{ isCanvas?: boolean }} [opts]  isCanvas: true for canvas (opacity 1 + cover)
     */
    function makeHudBgSetter(inputSel: string, storageKey: string, targetSel: string, globalVar: string, opts?: { isCanvas?: boolean }) {
        return function () {
            var $in = $(inputSel);
            if (!$in.length) return;
            var raw = $in.val();
            var val = raw != null ? String(raw) : '';
            window.lmWinSet(globalVar, val);
            /* a full or blocked storage throws: the value still applies for this session */
            window.lmUtil.lsSet(storageKey, val);
            if (opts && opts.isCanvas) {
                var css = typeof _lmCssUrl === 'function' ? _lmCssUrl(val) : 'none';
                $(targetSel).css({ 'background-image': css === 'none' ? '' : css, opacity: css === 'none' ? '' : 1,
                    'background-size': css === 'none' ? '' : 'cover' });
            } else {
                hudBgImage(targetSel, val);
            }
        };
    }

    /**
     * Generic HUD-text setter (leaderboard / team title).
     * @param {string} inputSel   — jQuery selector for the <input> element
     * @param {string} storageKey — localStorage key
     * @param {string} targetSel  — jQuery selector for the <h5> element
     * @param {string} globalVar  — name of the legacy global variable
     */
    function makeHudTextSetter(inputSel: string, storageKey: string, targetSel: string, globalVar: string) {
        return function () {
            var $in = $(inputSel);
            if (!$in.length) return;
            var raw = $in.val();
            var val = raw != null ? String(raw) : '';
            window.lmWinSet(globalVar, val);
            /* a full or blocked storage throws: the value still applies for this session */
            window.lmUtil.lsSet(storageKey, val);
            $(targetSel).text(val);
        };
    }

    /* ---- concrete setters (backward-compat globals) -------------------- */

    var setminbgname    = makeHudBgSetter('#minimapPicture', 'minimapbckimg', '#minimap-hud',      'minimapbckimg');
    var setleadbgname   = makeHudBgSetter('#leadbPicture',   'leadbimg',      '#leaderboard-hud',  'leadbimg');
    var setteambgname   = makeHudBgSetter('#teambPicture',   'teambimg',      '#top5-hud',         'teambimg');
    var setcanvasbgname = makeHudBgSetter('#canvasPicture',  'canvasbimg',    '#canvas',           'canvasbimg', { isCanvas: true });
    var setleadbtext    = makeHudTextSetter('#leadbtext',    'leadbtext',     '#leaderboard-hud > h5', 'leadbtext');
    var setteambtext    = makeHudTextSetter('#teambtext',    'teambtext',     '#top5-hud > h5',        'teambtext');

    /* ---- namespace registration ---------------------------------------- */

    LM.theme.hudBgImage = hudBgImage;
    LM.theme.hudBgSaved = hudBgSaved;

    /* ---- backward-compat window globals -------------------------------- */
    /* Only set if the frozen LMexpress.js hasn't defined them yet */

    /** @type {Record<string, unknown>} */
    var globals: Record<string, unknown> = {
        lmHudBgImage:    hudBgImage,
        lmHudBgSaved:    hudBgSaved,
        setminbgname:    setminbgname,
        setleadbgname:   setleadbgname,
        setteambgname:   setteambgname,
        setcanvasbgname: setcanvasbgname,
        setleadbtext:    setleadbtext,
        setteambtext:    setteambtext
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
