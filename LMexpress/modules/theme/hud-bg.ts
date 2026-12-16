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
        /* #276 THEME-R01: the picture only; the panel's opacity is the HUD Transparency setting's */
        $(sel).css('background-image', css !== 'none' ? css : '');
    }

    /**
     * Retrieve a saved HUD background from localStorage.
     * Returns '' for missing, null, or the literal string "null" or "undefined" (the settings import of
     * before 2026 wrote it for a field the imported file did not have).
     * @param {string} key
     * @returns {string}
     */
    function hudBgSaved(key: string): string {
        var v = window.lmUtil.lsGet(key);
        return v && v !== 'null' && v !== 'undefined' ? v : '';
    }

    /**
     * Store a field's value (#212). The fields are written on blur: a field marked data-lm-unread holds
     * nothing read from storage (boot/init.js marks it when that read was refused), so its value applies
     * for this session and the key is written only once it reads as not there (lmUtil.lsWritable).
     * A full or blocked storage throws: the value still applies for this session.
     * @param {LmJQuery} $in @param {string} key @param {string} val
     */
    /** @returns {boolean} false: not written (the storage refused it) */
    function saveField($in: LmJQuery, key: string, val: string): boolean {
        if ($in.attr('data-lm-unread')) { if (!window.lmUtil.lsWritable(key)) return false; $in.removeAttr('data-lm-unread'); }
        return window.lmUtil.lsSet(key, val);
    }

    /* ---- the fields ----------------------------------------------------- */

    /* by storage key (also the name of the legacy global): the <input>, the HUD element and the kind
     * ('bg' a background picture, 'canvas' the screen background: cover, screenImage, 'text' an <h5> title) */
    var FIELDS: Record<string, [string, string, string]> = {
        minimapbckimg: ['#minimapPicture', '#minimap-hud', 'bg'],
        leadbimg: ['#leadbPicture', '#leaderboard-hud', 'bg'],
        teambimg: ['#teambPicture', '#top5-hud', 'bg'],
        canvasbimg: ['#canvasPicture', '#legendmod-render-background', 'canvas'],
        leadbtext: ['#leadbtext', '#leaderboard-hud > h5', 'text'],
        teambtext: ['#teambtext', '#top5-hud > h5', 'text']
    };
    /**
     * #276 A2-GFX-01: the Screen Image is the CSS picture of the background canvas (render-scene-gate.js
     * initOverlayCanvas, #legendmod-render-background: the custom background's layer, under the game drawing),
     * which every renderer shows. It was on #canvas, which PixiJS hides (filter opacity(0)) and whose background
     * initOverlayCanvas resets. A rule of its own stylesheet, not an inline style: it holds whenever that canvas
     * is made, and wins over the canvas's inline background:transparent. 'none' removes it.
     * @param {string} sel @param {string} css a CSS url() or 'none'
     */
    function screenImage(sel: string, css: string) {
        var st = document.getElementById('lm-screen-image-css');
        if (!st) {
            if (css === 'none') return;
            st = document.createElement('style');
            st.id = 'lm-screen-image-css';
            (document.head || document.documentElement).appendChild(st);
        }
        var rule = css === 'none' ? '' : sel + '{background-image:' + css + ' !important;background-size:cover !important;background-position:center !important}';
        if (st.textContent !== rule) st.textContent = rule;
    }
    /**
     * Shows a value: the legacy global, then the picture or the title. An empty title puts back the heading's
     * own text (kept the first time a title replaced it): from a theme (#212, setHudPictures) and from its field
     * (#264 DCE-10b: a cleared field left an empty heading until the reload, which showed the heading's own text).
     * @param {string} storageKey @param {string} val
     */
    function showField(storageKey: string, val: string) {
        var f = FIELDS[storageKey];
        window.lmWinSet(storageKey, val);
        if (f[2] === 'canvas') {
            screenImage(f[1], typeof _lmCssUrl === 'function' ? _lmCssUrl(val) : 'none');
        } else if (f[2] === 'text') {
            var $h = $(f[1]);
            if ($h.attr('data-lm-title') == null) $h.attr('data-lm-title', String($h.text()));
            $h.text(val === '' ? String($h.attr('data-lm-title') || '') : val);
        } else {
            hudBgImage(f[1], val);
        }
    }
    /**
     * The setter of a field (its blur, the boot): shows its value, stores it in its own key and in the theme
     * (#212: Settings._lmHudSet, settings-theme.js).
     * @param {string} storageKey
     */
    function makeHudSetter(storageKey: string) {
        return function () {
            var $in = $(FIELDS[storageKey][0]);
            if (!$in.length) return;
            var raw = $in.val();
            var val = raw != null ? String(raw) : '';
            showField(storageKey, val);
            var saved = saveField($in, storageKey, val);
            var St = window.Settings;
            if (St && typeof St._lmHudSet === 'function' && St._lmHudSet(storageKey, val) === false) saved = false;
            /* #212: a refused write is told (shown now, the next load would show the old value) */
            if (!saved) { try { if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull')); } catch (eW) { } }
        };
    }
    /**
     * #212: a theme value put into its field and shown (a preset, an import, the Theme Workshop, its preview:
     * Settings.setHudPictures); nothing is stored (the theme save writes the own key).
     * @param {string} storageKey @param {string} val
     */
    function hudApply(storageKey: string, val: string) {
        if (!Object.prototype.hasOwnProperty.call(FIELDS, storageKey)) return;
        $(FIELDS[storageKey][0]).val(val);
        showField(storageKey, val);
    }

    /* ---- concrete setters (backward-compat globals) -------------------- */

    var setminbgname    = makeHudSetter('minimapbckimg');
    var setleadbgname   = makeHudSetter('leadbimg');
    var setteambgname   = makeHudSetter('teambimg');
    var setcanvasbgname = makeHudSetter('canvasbimg');
    var setleadbtext    = makeHudSetter('leadbtext');
    var setteambtext    = makeHudSetter('teambtext');

    /* ---- namespace registration ---------------------------------------- */

    LM.theme.hudBgImage = hudBgImage;
    LM.theme.hudBgSaved = hudBgSaved;
    LM.theme.hudApply = hudApply;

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
