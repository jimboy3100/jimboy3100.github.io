// @ts-check
/* render-backend-pref.js — the renderer setting renderBackend (#74 WP-S, owner decision D7): the page's
 * own choice (?renderer=, an older localStorage.lmRenderer), the fold of the old switches "Renderer:
 * PixiJS" (pixiRenderer) and WebGL acceleration (webgl2Acceleration) into it, its one-time notice, its
 * Settings select and change (app-menu-build.js setMenu, app-menu.js setSettings) and the state and
 * notice of the GPU context's anti-aliasing (glAntialias). Taken out of map-settings.js,
 * app-menu-build.js and app-menu.js unchanged. Loaded just after map-settings.js; every function here
 * runs later (the load and import of settings, the Settings menu, the first frame), so what it reads
 * of map-settings.js (defaultmapsettings, lmSettingValue) is there by then. */
/* The renderer (renderBackend): the page's own choice and the one-time notice of the fold.
 *   page  ?renderer= of the page, else a choice an older version stored (localStorage.lmRenderer, read
 *         once and removed); '' none (or ended by a change of the setting); undefined: not read yet
 *   note  lmFoldLegacySettings made "Renderer: PixiJS" off Automatic (lmRenderBackendNote) */
var _lmRenderBackend: { page: LmSettingsValues['renderBackend'] | '' | undefined; note: boolean } = { page: undefined, note: false };
/* The renderer this page asks for: ?renderer= of the page (pixi: auto; webgl; canvas or pixi-canvas:
 * canvas; webgpu or pixi-webgpu: webgpu; any other value is ignored), else an older version's
 * localStorage.lmRenderer (the same values; it counts once, for this page, and is removed), else the
 * setting, read live. The page's choice is never stored. changed: the setting was just changed on the
 * page (setSettings, app-menu.js): the page's choice ends, the setting decides from then on. The one
 * reader for the renderer (render-pixi-init.js _lmPixiChain). PixiJS is the only game renderer
 * (#74 R): 'auto' and 'webgl' are PixiJS WebGL2, 'webgpu' PixiJS WebGPU first (opt-in), 'canvas'
 * PixiJS's canvas backend (#74 B6). */
/** @param {boolean} [changed] */
function lmRenderBackendPref(changed?: boolean): LmSettingsValues['renderBackend'] {
    var S = _lmRenderBackend, set = defaultmapsettings.renderBackend;
    if (changed) S.page = '';
    if (S.page === undefined) {
        /** @param {unknown} v */
        var of = function (v: unknown): LmSettingsValues['renderBackend'] | '' {
            var q = typeof v === 'string' ? v.toLowerCase() : '';
            return q === 'pixi' ? 'auto' : q === 'pixi-webgpu' ? 'webgpu' : q === 'pixi-canvas' ? 'canvas' : q === 'webgl' || q === 'canvas' || q === 'webgpu' ? q : '';
        };
        var q: unknown = '', m: unknown = null;
        try { q = typeof window.getParameterByName2 === 'function' ? window.getParameterByName2('renderer') : ''; } catch (e) { }
        try {
            m = window.localStorage.getItem('lmRenderer');
            if (m !== null) window.localStorage.removeItem('lmRenderer');
        } catch (e) { }
        S.page = of(q) || of(m);
    }
    return S.page || (set === 'webgl' || set === 'canvas' || set === 'webgpu' ? set : 'auto');
}
/* true once after lmFoldLegacySettings made a stored or imported "Renderer: PixiJS" off Automatic:
 * the caller (the load, the import) tells the player once (application._lmRenderBackendNotice) */
function lmRenderBackendNote(): boolean {
    var n = _lmRenderBackend.note;
    _lmRenderBackend.note = false;
    return n;
}
/* The renderer part of lmFoldLegacySettings (map-settings.js): "Renderer: PixiJS" (pixiRenderer) and
 * the WebGL acceleration (webgl2Acceleration) are renderBackend: acceleration off is canvas, anything
 * else auto (PixiJS off as well, with a one-time notice: lmRenderBackendNote); the two stay as copies
 * that follow it (pixiRenderer: not webgl, webgl2Acceleration: not canvas). A set with a valid
 * renderBackend keeps it; without any of the three keys nothing is added. Returns true when s changed. */
/** @param {LmStoredSettings} s @returns {boolean} */
function lmFoldRenderBackend(s: LmStoredSettings, quiet?: boolean): boolean {
    /** @param {string} k */
    var has = function (k: string) { return Object.prototype.hasOwnProperty.call(s, k); };
    var was = JSON.stringify([s['renderBackend'], s['pixiRenderer'], s['webgl2Acceleration']]);
    var rb = has('renderBackend') ? lmSettingValue('renderBackend', s['renderBackend']) : undefined;
    if (rb === undefined && (has('pixiRenderer') || has('webgl2Acceleration'))) {
        /* older saves kept "true" / "false" strings */
        var glOff = s['webgl2Acceleration'] === false || s['webgl2Acceleration'] === 'false';
        rb = glOff ? 'canvas' : 'auto';
        if (!quiet && !glOff && (s['pixiRenderer'] === false || s['pixiRenderer'] === 'false')) _lmRenderBackend.note = true;
    }
    if (rb !== undefined) {
        s['renderBackend'] = rb;
        s['pixiRenderer'] = rb !== 'webgl';
        s['webgl2Acceleration'] = rb !== 'canvas';
    }
    return JSON.stringify([s['renderBackend'], s['pixiRenderer'], s['webgl2Acceleration']]) !== was;
}
/* The Renderer select of Settings > Animation (setMenu, app-menu-build.js): one choice (renderBackend;
 * it was the switch "Renderer: PixiJS"). WebGPU is not offered until it measurably wins (#74; the schema's
 * menu of renderBackend leaves it out):
 * ?renderer=webgpu asks for it on one page */
/** @param {LmApplication} app */
function lmRenderBackendMenu(app: LmApplication): void {
    app.addChoiceBox(".animationGroup", "renderBackend");
}
/* renderBackend, pixiRenderer or webgl2Acceleration applied (Settings, a preset, an import, a profile,
 * a script: app-menu.js setSettings sends settingApplied, the same value again too). The renderer
 * from the next frame on (over this page's ?renderer=: lmRenderBackendPref; render-pixi-init.js
 * _lmPixiTick switches, no reload); its copies pixiRenderer and webgl2Acceleration follow it. The old
 * renderer switches are read-only copies of renderBackend (older scripts and versions read them):
 * setting one gets back the value the choice gives it. Only another value of renderBackend itself
 * switches the renderer. */
(function () {
    "use strict";

    /** @param {LmHookMap['settingApplied']} d */
    function renderBackendApplied(d: LmHookMap['settingApplied']) {
        var k = d.key, app = window.application;
        if (k !== 'renderBackend' && k !== 'pixiRenderer' && k !== 'webgl2Acceleration') return;
        if (app) app._lmChoiceSync('renderBackend');
        if (k !== 'renderBackend' || d.same) return;
        lmRenderBackendPref(true);
        /** @type {DrawRender | undefined} */
        var dr: DrawRender | undefined = window.drawRender;
        if (dr && typeof dr._lmPixiSettingChanged === 'function') dr._lmPixiSettingChanged();
    }
    if (window._lmHooks) window._lmHooks.on('settingApplied', renderBackendApplied);
})();
/* Anti-aliasing (glAntialias) is fixed when the GPU context of PixiJS is made: P.aa is what was
 * asked for, P.aaGot what the browser gave (getContextAttributes; a GPU or browser can refuse MSAA;
 * render-pixi-init.js). 'reload': the setting differs from the context (or there is none yet), only
 * a reload applies it; 'refused': on and asked for, but the context has none (a reload does not
 * help); '': applied, or not applicable: the canvas backend has no GPU context (#270 GFX-02: the setting
 * is kept for a GPU backend later, nothing to reload). WebGPU reports no context attributes: what was
 * asked counts. */
function lmGlAAState() {
    /** @type {DrawRender | undefined} */
    var dr: DrawRender | undefined = window.drawRender;
    var P = dr && dr._lmPixi && dr._lmPixi.renderer ? dr._lmPixi : null;
    if (P && P['backend'] === 'canvas') return '';
    var asked = P ? P.aa : undefined;
    if (typeof asked !== 'boolean') return 'reload';
    var want = defaultmapsettings.glAntialias !== false;
    var g = P!.aaGot;
    var got = typeof g === 'boolean' ? g : asked;
    if (want === got) return '';
    return want && asked ? 'refused' : 'reload';
}
function lmGlAAPending() { return lmGlAAState() === 'reload'; }
/* A change of glAntialias (setSettings, app-menu.js): switched back to what the running GPU context has,
 * no reload is needed; an import names it in its own Reload notice. same: the value did not change. */
/** @param {LmApplication} app @param {boolean} same */
function lmGlAASet(app: LmApplication, same: boolean): void {
    if (same || !window.toastr || app._lmImporting) return;
    /** @type {LmToastr} */
    var t: LmToastr = toastr;
    var aa = lmGlAAState();
    if (aa === 'reload') t.info(lmT('game1.perf.aaReload'));
    /* on, but the browser or GPU gave the context none */
    else if (aa === 'refused') t.warning(lmT('pkg.hor9w.aaRefused'));
}
window._lmCore_render_backend_pref = true;
