// @ts-check
/* Legend Mod — Dying Light theme controller (extracted from LMexpress.js L3859-4011).
 *
 * Manages the Dying Light optional theme: lazy-loads the DyingLight script,
 * handles enable/disable toggle, persists the setting, renders the Tools-tab
 * banner, and wires the intensity/volume/cycle/scares controls.
 *
 * Exposes on LM.dl:
 *   loadScript, save, open, stop, ownState, toggle, banner, opts, opt, startup
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             _lmxE (LMexpress.js or html-escape.js)
 */
(function () {
    'use strict';
    if (window._lmDyingLightModuleLoaded) return;
    window._lmDyingLightModuleLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.dl = LM.dl || {};

    /* ---- state --------------------------------------------------------- */

    /** window.LMDyingLight (LMexpress/utils/dyinglight.js), the parts used here
     * @typedef {{ _lm: 1, state: string, enable(o: { confirm: boolean }): Promise<boolean>, disable(): Promise<boolean>,
     *   replayScoped?: () => boolean, setIntensity(name: unknown): boolean }} LmDyingLightApi */
    /** @typedef {'dyingLightIntensity' | 'dyingLightVolume' | 'dyingLightCycle' | 'dyingLightScares'} LmDlOptKey */

    type LmDyingLightApi = { _lm: 1, state: string, enable(o: { confirm: boolean }): Promise<boolean>, disable(): Promise<boolean>,
  replayScoped?: () => boolean, setIntensity(name: unknown): boolean };
    type LmDlOptKey = 'dyingLightIntensity' | 'dyingLightVolume' | 'dyingLightCycle' | 'dyingLightScares';
    var /** @type {Promise<LmDyingLightApi> | null} */ dlScript: Promise<LmDyingLightApi> | null = null, dlWant = 0, dlFetching = false, dlBound = false;

    /* helper: escaped i18n string */
    var xE = window._lmxE || String;

    /* ---- script loader ------------------------------------------------- */

    /** @returns {Promise<LmDyingLightApi>} */
    function loadScript(): Promise<LmDyingLightApi> {
        if (window.LMDyingLight && window.LMDyingLight._lm === 1) return Promise.resolve(window.LMDyingLight);
        if (dlScript) return dlScript;
        dlFetching = true;
        /* the one feature loader (engine/core/loader/feature-loaders.js): one <script>, a failed one is
         * loaded again on the next call */
        var L = window._lmLoader;
        dlScript = (L && L.load ? L.load('dyingLight', 'https://www.legendmod.ml/LMexpress/utils/dyinglight.js?v=' + (window.OgVer || '')) :
            Promise.reject(new Error('LMexpress/utils/dyinglight.js: no feature loader'))).then(function () {
            if (window.LMDyingLight && window.LMDyingLight._lm === 1) return /** @type {LmDyingLightApi} */ ((window.LMDyingLight) as LmDyingLightApi);
            throw new Error('LMexpress/utils/dyinglight.js did not start');
        });
        dlScript.then(function () {
            dlFetching = false;
            if (!dlBound && window.LMEvents && typeof window.LMEvents.on === 'function') {
                dlBound = true;
                window.LMEvents.on('dyingLightChange', banner);
            }
        }, function () {
            dlFetching = false;
            dlScript = null;
        });
        return dlScript;
    }

    /* ---- save ---------------------------------------------------------- */

    /** @param {boolean} on */
    function save(on: boolean) {
        var ok = typeof defaultmapsettings === 'object' && !!defaultmapsettings && !window._lmSettingsReload;
        if (ok && defaultmapsettings.dyingLight !== on) {
            defaultmapsettings.dyingLight = on;
            try { if (application.saveSettings(defaultmapsettings, 'ogarioSettings') === false) ok = false; } catch (e) { ok = false; }
        }
        if (ok && application._lmSettingsReadBlocked) ok = false;
        if (ok) { try { localStorage.removeItem('dyinglight1load'); } catch (e) { } }
        return ok;
    }

    /* ---- open / stop --------------------------------------------------- */

    /** @param {boolean} [startup] */
    function open(startup?: boolean) {
        var want = ++dlWant;
        var p = loadScript();
        banner();
        return p.then(function (api) {
            if (want !== dlWant) { banner(); return false; }
            return api.enable({ confirm: startup !== true }).then(function (on) { banner(); return on; });
        }, function (e) {
            try { console.warn('[Dying Light]', e); } catch (e2) { }
            if (want === dlWant && startup !== true && window.toastr) window.toastr.warning(xE('pkg.dlv3life.failed'));
            banner();
            return false;
        });
    }

    function stop() {
        ++dlWant;
        var api = window.LMDyingLight;
        if (!(api && api._lm === 1)) window.dyinglight1load = null;
        var p = api && api._lm === 1 ? api.disable() : (save(false), Promise.resolve(true));
        banner();
        return p;
    }

    /* ---- state queries ------------------------------------------------- */

    /** @param {LmDyingLightApi | undefined} api */
    function ownState(api: LmDyingLightApi | undefined) {
        if (!(api && api._lm === 1)) return dlFetching ? 'loading' : 'off';
        return typeof api.replayScoped === 'function' && api.replayScoped() ? 'off' : api.state;
    }

    function toggle() {
        var api = window.LMDyingLight;
        var st = ownState(api);
        return st === 'on' || st === 'loading' ? stop() : open();
    }

    /* ---- banner -------------------------------------------------------- */

    function banner() {
        var box = document.getElementById('LEGENDAds2');
        if (!box) return;
        var api = window.LMDyingLight;
        var st = ownState(api);
        var on = st === 'on', busy = st === 'loading';
        var tip = xE(on ? 'pkg.dlv3life.turnOff' : busy ? 'pkg.dlv3life.loading' : 'pkg.dlv3life.turnOn');
        box.innerHTML = '<a class="lm-dl-banner" href="#" role="button" data-lm-dl="toggle" title="' + tip + '" aria-label="' + tip + '"' +
            (busy ? ' aria-busy="true" style="opacity:.6"' : '') + '><img src="https://www.legendmod.ml/LMexpress/assets/dyinglight/interface/' +
            (on ? 'banner3-950.webp' : 'banner2-950.webp') + '" alt="Dying Light" height="70" style="width:100%"></a>' +
            (on ? opts() : '');
    }

    /* ---- controls ------------------------------------------------------ */

    /** @type {LmDlOptKey[]} */
    var OPT_KEYS: LmDlOptKey[] = ['dyingLightIntensity', 'dyingLightVolume', 'dyingLightCycle', 'dyingLightScares'];

    function opts() {
        /** @type {Partial<LmSettingsValues>} */
        var s: Partial<LmSettingsValues> = typeof defaultmapsettings === 'object' && defaultmapsettings ? defaultmapsettings : {};
        var it = s.dyingLightIntensity || 'immersive', v = Number(s.dyingLightVolume);
        var vol = Math.round((Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1) * 100);
        var optEl = /** @param {string} k @param {string} t */ function (k: string, t: string) { return '<option value="' + k + '"' + (it === k ? ' selected' : '') + '>' + xE(t) + '</option>'; };
        var chk = /** @param {LmDlOptKey} k @param {string} t */ function (k: LmDlOptKey, t: string) {
            return '<label style="margin:0;font-weight:400;cursor:pointer"><input type="checkbox" data-lm-dl-opt="' + k + '"' + (s[k] !== false ? ' checked' : '') +
                ' style="vertical-align:middle;margin:0 4px 0 0"> ' + xE(t) + '</label>';
        };
        // i18n-ok: proper title (Dying Light)
        return '<div class="lm-dl-opts" role="group" aria-label="Dying Light" style="display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;margin:6px 0;font-size:12px;color:var(--lm-tc,#fff)">' +
            '<label style="margin:0;font-weight:400">' + xE('pkg.dlv3dir.intensity') + ' <select data-lm-dl-opt="dyingLightIntensity" class="form-control" style="display:inline-block;width:auto;height:24px;padding:0 4px;font-size:12px">' +
            optEl('competitive', 'pkg.dlv3dir.competitive') + optEl('immersive', 'pkg.dlv3dir.immersive') + optEl('nightmare', 'pkg.dlv3dir.nightmare') + '</select></label>' +
            '<label style="margin:0;font-weight:400">' + xE('pkg.dlv3dir.volume') + ' <input type="range" min="0" max="100" step="5" value="' + vol +
            '" data-lm-dl-opt="dyingLightVolume" style="display:inline-block;width:90px;vertical-align:middle"></label>' +
            chk('dyingLightCycle', 'pkg.dlv3dir.cycle') + chk('dyingLightScares', 'pkg.dlv3dir.scares') +
            '<div style="flex-basis:100%;opacity:.8">' + xE('pkg.dlv3dir.themeNote') + '</div></div>';
    }

    /** @param {HTMLInputElement} el the changed control (an input, or the intensity select: read the same way) */
    function opt(el: HTMLInputElement) {
        var key = el && el.getAttribute && el.getAttribute('data-lm-dl-opt');
        if (/** @type {unknown[]} */ ((OPT_KEYS) as unknown[]).indexOf(key) < 0 || typeof defaultmapsettings !== 'object' || !defaultmapsettings || window._lmSettingsReload) return false;
        /* key: one of OPT_KEYS from here on (checked above) */
        /** @type {boolean | number | string | undefined} */
        var v: boolean | number | string | undefined = el.type === 'checkbox' ? !!el.checked : el.type === 'range' ? Number(el.value) / 100 : String(el.value);
        if (typeof window.lmSettingValue === 'function') v = window.lmSettingValue(/** @type {LmDlOptKey} */ ((key) as LmDlOptKey), v);
        if (v === undefined) return false;
        /** @type {Record<LmDlOptKey, unknown>} */ ((defaultmapsettings) as Record<LmDlOptKey, unknown>)[/** @type {LmDlOptKey} */ ((key) as LmDlOptKey)] = v;
        try { application.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { }
        var api = window.LMDyingLight;
        if (key === 'dyingLightIntensity' && api && api._lm === 1) api.setIntensity(v);
        return true;
    }

    /* ---- startup ------------------------------------------------------- */

    function startup() {
        var legacy = null;
        try { legacy = localStorage.getItem('dyinglight1load'); } catch (e) { }
        if (legacy !== null) save(legacy === 'yes');
        window.dyinglight1load = null;
        $(document).off('click.lmDl').on('click.lmDl', '[data-lm-dl]', /** @this {HTMLElement} @param {{ preventDefault(): void }} e jQuery click event */ function (this: HTMLElement, e: { preventDefault(): void }) {
            e.preventDefault();
            if (this.getAttribute('data-lm-dl') === 'on') open();
            else toggle();
        });
        $(document).off('change.lmDl').on('change.lmDl', '[data-lm-dl-opt]', /** @this {HTMLInputElement} */ function (this: HTMLInputElement) { opt(this); });
        banner();
        if (typeof defaultmapsettings === 'object' && defaultmapsettings && defaultmapsettings.dyingLight === true) open(true);
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.dl.loadScript = loadScript;
    LM.dl.save       = save;
    LM.dl.open       = open;
    LM.dl.stop       = stop;
    LM.dl.ownState   = ownState;
    LM.dl.toggle     = toggle;
    LM.dl.banner     = banner;
    LM.dl.opts       = opts;
    LM.dl.opt        = opt;
    LM.dl.startup    = startup;
    LM.dl.OPT_KEYS   = OPT_KEYS;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, unknown>} */
    var globals: Record<string, unknown> = {
        lmDyingLightScript:  loadScript,
        lmDyingLightSave:    save,
        opendyinglight:      open,
        stopdyinglight:      stop,
        lmDyingLightOwnState: ownState,
        lmDyingLightToggle:  toggle,
        lmDyingLightBanner:  banner,
        lmDyingLightOpts:    opts,
        lmDyingLightOpt:     opt,
        lmDyingLightStartup: startup,
        LM_DL_OPTS:          OPT_KEYS
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window[name] === 'undefined') window[name] = globals[name];
    });
})();
