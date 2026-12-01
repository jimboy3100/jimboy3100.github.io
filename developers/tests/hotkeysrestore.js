/* Hotkeys brought back as they were: Multibox middle view (hk-middleMultiView) without a default key.
 * hk-bigMinimap and hk-precisionZoom were removed (the functions stay in LMexpress/engine/core/).
 * The next / previous / Undo settings profile hotkeys stay gone with the settings profiles, the
 * conflict list of the Hotkeys window stays removed (owner 2026-11-28). The real
 * LMexpress/engine/hotkeysCommand.js, Settings (LMexpress/engine/core/settings/settings-theme.js)
 * and lmRenameOldHotkeys (LMexpress/engine/core/settings/map-settings.js) run in a vm.
 * node developers/tests/hotkeysrestore.js */
const { readSource: _lmReadSource } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..', '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

function extractFn(src, name) {
    const i = src.indexOf('\nfunction ' + name + '(');
    if (i < 0) throw new Error('function not found: ' + name);
    let d = 0, k = src.indexOf('{', i);
    for (; k < src.length; k++) {
        const ch = src[k], nx = src[k + 1];
        if (ch === '/' && nx === '/') { k = src.indexOf('\n', k); if (k < 0) break; continue; }
        if (ch === '/' && nx === '*') { k = src.indexOf('*/', k + 2) + 1; continue; }
        if (ch === "'" || ch === '"' || ch === '`') { for (k++; k < src.length && src[k] !== ch; k++) if (src[k] === '\\') k++; continue; }
        if (ch === '{') d++;
        else if (ch === '}' && !--d) return src.slice(i + 1, k + 1);
    }
    throw new Error('unbalanced function: ' + name);
}

const hkSrc = _lmReadSource('LMexpress/engine/hotkeysCommand.js');
const themeSrc = _lmReadSource('LMexpress/engine/core/settings/settings-theme.js');
const mapSettingsSrc = _lmReadSource('LMexpress/engine/core/settings/map-settings.js');

/* the commands, run in a vm */
{
    const calls = [];
    const ctx = { console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, toastr: { info() { } } };
    ctx.window = ctx;
    ctx.$ = () => ({ toggle() { }, trigger() { }, val() { return ''; } });
    ctx.defaultmapsettings = { middleMultiView: false };
    ctx.application = { syncHotkeyOption(k) { calls.push(['sync', k]); } };
    vm.createContext(ctx);
    vm.runInContext(hkSrc, ctx);
    const hc = ctx.hotkeysCommand;
    ['hk-middleMultiView'].forEach(id =>
        check(id + ': a command without a default key, with its label', !!hc[id] && hc[id].defaultKey === '' && hc[id].label === 'settings.' + id && typeof hc[id].keyDown === 'function'));
    hc['hk-middleMultiView'].keyDown();
    check('middle view: the key turns Multibox middle view on and syncs its switch', ctx.defaultmapsettings.middleMultiView === true && JSON.stringify(calls) === JSON.stringify([['sync', 'middleMultiView']]));
    hc['hk-middleMultiView'].keyDown();
    check('middle view: again turns it off', ctx.defaultmapsettings.middleMultiView === false);
    check('deleted hotkeys are gone', !hc['hk-bigMinimap'] && !hc['hk-precisionZoom'] && !hc['hk-screenshotCapture'] && !hc['hk-screenshotTool'] && !hc['hk-pingHelp'] && !hc['hk-director'] && !hc['hk-comm31'] && !hc['hk-comm50'] && !hc['hk-commandCentre']);
    check('the settings profile next / previous / Undo hotkeys stay gone', !hc['hk-lmProfileNext'] && !hc['hk-lmProfilePrev'] && !hc['hk-lmProfileUndo']);
}

/* the enlarged minimap: ~1.8x, press again to restore; the save keeps the normal width; the slider ends it */
{
    const store = {};
    const css = [];
    const ctx = {
        JSON, Math, defaultSettings: { miniMapWidth: 200, miniMapTop: 20 }, ogario: { miniMapWidth: 200 },
        defaultmapsettings: {},
        application: { miniMap: true, resetMiniMapSectors() { } },
        document: { getElementById: () => null },
        innerWidth: 1920, innerHeight: 1080,
        localStorage: { setItem(k, v) { store[k] = v; } },
        $: Object.assign(() => ({ css(o) { css.push(o.width); } }), { extend: (a, b) => Object.assign(a, b) })
    };
    ctx.window = ctx;
    ctx._lmMergeDescriptors = (t, s) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s));
    vm.createContext(ctx);
    vm.runInContext(themeSrc, ctx);
    const St = ctx.Settings;
    check('lmToggleBigMinimap, saveThemeSettings and setMiniMapWidth found',
        typeof St.lmToggleBigMinimap === 'function' && typeof St.saveThemeSettings === 'function' && typeof St.setMiniMapWidth === 'function');
    St.lmToggleBigMinimap();
    check('enlarge: 200 -> 360 px, the game and the HUD follow', ctx.defaultSettings.miniMapWidth === 360 && ctx.ogario.miniMapWidth === 360 && css[css.length - 1] === 360 && St._lmMiniBigOrig === 200);
    St.saveThemeSettings();
    check('enlarge: the theme save keeps the normal width', JSON.parse(store.ogarioThemeSettings).miniMapWidth === 200 && JSON.parse(store.ogarioThemeSettings).miniMapTop === 20 && ctx.defaultSettings.miniMapWidth === 360);
    St.lmToggleBigMinimap();
    check('enlarge: pressed again restores 200 px', ctx.defaultSettings.miniMapWidth === 200 && !St._lmMiniBigOrig);
    St.lmToggleBigMinimap();
    ctx.defaultSettings.miniMapWidth = 250;
    St.setMiniMapWidth();
    check('enlarge: a slider change replaces the enlarged width', !St._lmMiniBigOrig && ctx.defaultSettings.miniMapWidth === 250);
    ctx.window.innerWidth = 300; ctx.window.innerHeight = 300;
    St.lmToggleBigMinimap();
    check('enlarge: a screen too small for a bigger minimap leaves it', ctx.defaultSettings.miniMapWidth === 250 && !St._lmMiniBigOrig);
}

/* a key saved on the restored hotkey stays; one on the settings profile hotkeys or on the removed
 * enlarge minimap / precision zoom is free */
{
    const renameSrc = extractFn(mapSettingsSrc, 'lmRenameOldHotkeys');
    const hk = { M: 'hk-middleMultiView', N: 'hk-bigMinimap', Z: 'hk-precisionZoom', F7: 'hk-lmProfileNext', F8: 'hk-lmProfilePrev', F9: 'hk-lmProfileUndo', W: 'hk-feed', K: 'hk-commandCentre', 'CTRL+K': 'hk-commandCentre' };
    vm.runInNewContext(renameSrc + '\nlmRenameOldHotkeys(hk);', { hk });
    check('stored keys: restored hotkey kept, removed profile, minimap, precision zoom and Command Centre keys dropped', JSON.stringify(hk) === JSON.stringify({ M: 'hk-middleMultiView', W: 'hk-feed' }));
}

/* the texts of the restored hotkeys are shipped (English; other languages keep their old
 * translations); the conflict list's are not */
{
    const en = read('languages/lm-en.js'), el = read('languages/lm-el.js');
    ['settings.hk-middleMultiView']
        .forEach(k => check(k + ': text shipped', en.indexOf('"' + k + '"') >= 0 && el.indexOf('"' + k + '"') >= 0));
    ['settings.hk-lmProfileNext', 'settings.hk-hotkeyConflicts', 'pkg.pt.hkCheck', 'pkg.pt.hkLoading', 'modules.smalltools.noConflicts', 'modules.smalltools.cDup', 'pkg.mb.cMoved', 'pkg.mb.migratedNotes']
        .forEach(k => check(k + ': no text', en.indexOf('"' + k + '"') < 0 && el.indexOf('"' + k + '"') < 0));
}

/* Retired Command Centre: preserve saved-data migration without a separate repository-wide suite. */
{
    const a = mapSettingsSrc.indexOf('var LM_EXPORT_KEYS = ['), b = mapSettingsSrc.indexOf('\n];', a);
    check('retired Command Centre data not exported', a >= 0 && b > a &&
        vm.runInNewContext(mapSettingsSrc.slice(a, b + 3) + '\nLM_EXPORT_KEYS.length > 5 && LM_EXPORT_KEYS.every(e => e.key !== "lmCommandCentre");'));
    const loader = read('LMexpress/engine/core/loader/feature-loaders.js');
    const m = /try \{ localStorage\.removeItem\('lmCommandCentre'\); \} catch \(e\) \{ \}/.exec(loader);
    check('startup removes retired Command Centre data', !!m);
    if (m) {
        const store = { lmCommandCentre: '{}', ogarioSettings: '{}' };
        vm.runInNewContext(m[0], { localStorage: { removeItem(k) { delete store[k]; } } });
        check('old stars removed, other saved settings kept', !('lmCommandCentre' in store) && store.ogarioSettings === '{}');
        let err;
        try { vm.runInNewContext(m[0], { get localStorage() { throw Error('blocked'); } }); } catch (e) { err = e; }
        check('blocked storage: old cleanup is safe', !err);
    }
    const translations = read('developers/i18n/src/modules.json') + read('developers/i18n/src/settings.json') + read('languages/lm-en.js');
    check('retired Command Centre option and translations absent', !/\n\s+commandCentreBar:/.test(mapSettingsSrc) && !/modules\.commandcentre\.|settings\.(hk-)?commandCentre/.test(translations));
    check('Radial editor retains hotkey; removed screenshot window hotkey stays absent',
        /'hk-radialEditor': \{[\s\S]{0,300}LMSmallTools\.toggle\('radial'\)/.test(hkSrc) && !/LMSmallTools\.toggle\('screenshot'\)/.test(hkSrc));
}

console.log(fail ? fail + ' FAILED' : 'all hotkey restore checks passed');
process.exit(fail ? 1 : 0);
