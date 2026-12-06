/* Hotkeys brought back as they were: Multibox middle view (hk-middleMultiView) without a default key.
 * hk-bigMinimap and hk-precisionZoom were removed (the functions stay in LMexpress/engine/core/).
 * The next / previous / Undo settings profile hotkeys stay gone with the settings profiles, the
 * conflict list of the Hotkeys window stays removed (owner 2026-11-28). The real
 * LMexpress/engine/hotkeysCommand.js, Settings (LMexpress/engine/core/settings/settings-theme.js with
 * its page appliers LMexpress/engine/core/app/app-theme-apply.js) and lmRenameOldHotkeys
 * (LMexpress/engine/core/settings/map-settings.js) run in a vm.
 * node developers/tests/hotkeysrestore.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
import ast = require('./lib/source-ast');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const read = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const ts = ast.loadCompiler();
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface HotkeyCmd {
    defaultKey: string;
    label: string;
    keyDown(): void;
}
interface SettingsLike {
    lmToggleBigMinimap(): void;
    saveThemeSettings(): void;
    setMiniMapWidth(): void;
    _lmMiniBigOrig?: number;
    _lmThemeLoadPending?: boolean;
    _lmThemeSaveCancel?: () => void;
    restoreThemeSettings(): void;
}

const hkSrc = _lmReadSource('LMexpress/engine/hotkeysCommand.js');
const themeSrc = _lmReadSource('LMexpress/engine/core/settings/settings-theme.js');
const themeApplySrc = _lmReadSource('LMexpress/engine/core/app/app-theme-apply.js');
const mapSettingsSrc = _lmReadSource('LMexpress/engine/core/settings/map-settings.js');
const mapSettingsSf = ast.sourceAst(ts, mapSettingsSrc, 'map-settings.js');
const hkSf = ast.sourceAst(ts, hkSrc, 'hotkeysCommand.js');

/* the commands, run in a vm */
{
    const calls: Array<[string, string]> = [];
    const ctx: {
        console: Console; Object: ObjectConstructor; String: StringConstructor; Array: ArrayConstructor; JSON: JSON; Math: Math;
        lmT(k: string): string; textLanguage: Record<string, unknown>; chatCommand: Record<string, unknown>; toastr: { info(): void };
        window?: unknown; $?: () => { toggle(): void; trigger(): void; val(): string };
        defaultmapsettings?: { middleMultiView: boolean };
        application?: { syncHotkeyOption(k: string): void };
        hotkeysCommand?: Record<string, HotkeyCmd>;
    } = { console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, toastr: { info() { } } };
    ctx.window = ctx;
    ctx.$ = () => ({ toggle() { }, trigger() { }, val() { return ''; } });
    ctx.defaultmapsettings = { middleMultiView: false };
    ctx.application = { syncHotkeyOption(k) { calls.push(['sync', k]); } };
    vm.createContext(ctx);
    vm.runInContext(hkSrc, ctx);
    const hc = ctx.hotkeysCommand!;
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
    const store: Record<string, string> = {};
    const css: unknown[] = [];
    const ctx: {
        JSON: JSON; Math: Math;
        defaultSettings: { miniMapWidth: number; miniMapTop: number };
        ogario: { miniMapWidth: number };
        defaultmapsettings: Record<string, unknown>;
        application: { miniMap: boolean; resetMiniMapSectors(): void };
        document: { getElementById(): null };
        innerWidth: number; innerHeight: number;
        localStorage: { setItem(k: string, v: string): void };
        $: unknown;
        window?: { innerWidth: number; innerHeight: number };
        _lmMergeDescriptors?: (t: Record<string, unknown>, s: Record<string, unknown>) => unknown;
        Settings?: SettingsLike;
    } = {
        JSON, Math, defaultSettings: { miniMapWidth: 200, miniMapTop: 20 }, ogario: { miniMapWidth: 200 },
        defaultmapsettings: {},
        application: { miniMap: true, resetMiniMapSectors() { } },
        document: { getElementById: () => null },
        innerWidth: 1920, innerHeight: 1080,
        localStorage: { setItem(k, v) { store[k] = v; } },
        $: Object.assign(() => ({ css(o: { width?: unknown }) { css.push(o.width); } }), { extend: (a: Record<string, unknown>, b: Record<string, unknown>) => Object.assign(a, b) })
    };
    ctx.window = ctx as unknown as { innerWidth: number; innerHeight: number };
    ctx._lmMergeDescriptors = (t, s) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s));
    /* the Settings object lib-guard.js creates before the engine files (#80 A10: settings-theme.js takes it, not creates it) */
    ctx.Settings = {} as SettingsLike;
    vm.createContext(ctx);
    vm.runInContext(themeSrc, ctx);
    vm.runInContext(themeApplySrc, ctx);
    const St = ctx.Settings!;
    check('lmToggleBigMinimap, saveThemeSettings and setMiniMapWidth found',
        typeof St.lmToggleBigMinimap === 'function' && typeof St.saveThemeSettings === 'function' && typeof St.setMiniMapWidth === 'function');
    {
        /* #80 BI7.2: before the stored theme is read, a save would write the default theme over it */
        let refused = false;
        try { St.saveThemeSettings(); } catch { refused = true; }
        check('before the stored theme is read: a theme save is refused, nothing written', St._lmThemeLoadPending === true && refused && !('ogarioThemeSettings' in store));
        /* the stored theme read (Settings.init -> loadThemeSettings) */
        St._lmThemeLoadPending = false;
        /* a direct theme reset (a script, not the Theme tab's link) drops the waiting auto-save */
        const order: string[] = [], app = ctx.application as unknown as Record<string, unknown>;
        St._lmThemeSaveCancel = () => { order.push('cancel'); };
        app._lmResetStoredSettings = (keys: string[]) => { order.push('reset ' + keys.join()); return false; };
        St.restoreThemeSettings();
        delete St._lmThemeSaveCancel; delete app._lmResetStoredSettings;
        check('direct theme reset: a waiting Theme tab auto-save is dropped before the reset', order.join('|') === 'cancel|reset ogarioThemeSettings,MAINBTBtn');
    }
    St.lmToggleBigMinimap();
    check('enlarge: 200 -> 360 px, the game and the HUD follow', ctx.defaultSettings.miniMapWidth === 360 && ctx.ogario.miniMapWidth === 360 && css[css.length - 1] === 360 && St._lmMiniBigOrig === 200);
    St.saveThemeSettings();
    check('enlarge: the theme save keeps the normal width', (JSON.parse(store.ogarioThemeSettings) as { miniMapWidth: number; miniMapTop: number }).miniMapWidth === 200 && (JSON.parse(store.ogarioThemeSettings) as { miniMapWidth: number; miniMapTop: number }).miniMapTop === 20 && ctx.defaultSettings.miniMapWidth === 360);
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
    const renameSrc = ast.functionSource(ts, mapSettingsSf, 'lmRenameOldHotkeys');
    const hk: Record<string, string> = { M: 'hk-middleMultiView', N: 'hk-bigMinimap', Z: 'hk-precisionZoom', F7: 'hk-lmProfileNext', F8: 'hk-lmProfilePrev', F9: 'hk-lmProfileUndo', W: 'hk-feed', K: 'hk-commandCentre', 'CTRL+K': 'hk-commandCentre' };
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
    const exportKeysSrc = ast.variableSource(ts, mapSettingsSf, 'LM_EXPORT_KEYS');
    check('retired Command Centre data not exported',
        vm.runInNewContext(exportKeysSrc + '\nLM_EXPORT_KEYS.length > 5 && LM_EXPORT_KEYS.every(e => e.key !== "lmCommandCentre");') as boolean);
    const loader = read('LMexpress/engine/core/loader/feature-loaders.js');
    const loaderSf = ast.sourceAst(ts, loader, 'feature-loaders.js');
    const cleanup = ast.unique(ast.all(ts, loaderSf, n => ts.isTryStatement(n) &&
        ast.all(ts, n.tryBlock, c => ts.isCallExpression(c) &&
            ast.prop(ts, c.expression, 'localStorage', 'removeItem') &&
            c.arguments.length === 1 && ast.str(ts, c.arguments[0], 'lmCommandCentre')).length === 1
    ), 'retired Command Centre cleanup');
    const cleanupCode = ast.slice(loaderSf, cleanup);
    check('startup removes retired Command Centre data', !!cleanupCode);
    const store: Record<string, string> = { lmCommandCentre: '{}', ogarioSettings: '{}' };
    vm.runInNewContext(cleanupCode, { localStorage: { removeItem(k: string) { delete store[k]; } } });
    check('old stars removed, other saved settings kept', !('lmCommandCentre' in store) && store.ogarioSettings === '{}');
    let err: unknown;
    try { vm.runInNewContext(cleanupCode, { get localStorage() { throw Error('blocked'); } }); } catch (e: unknown) { err = e; }
    check('blocked storage: old cleanup is safe', !err);
    const translations = read('developers/i18n/src/modules.json') + read('developers/i18n/src/settings.json') + read('languages/lm-en.js');
    const optHit = ast.all(ts, mapSettingsSf, n => ts.isPropertyAssignment(n) &&
        (ast.ident(ts, n.name, 'commandCentreBar') || ast.str(ts, n.name, 'commandCentreBar')));
    check('retired Command Centre option and translations absent', !optHit.length && !/modules\.commandcentre\.|settings\.(hk-)?commandCentre/.test(translations));
    const toggleCalls = ast.all(ts, hkSf, n => ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) && ast.ident(ts, n.expression.name, 'toggle') &&
        (ast.ident(ts, n.expression.expression, 'LMSmallTools') || ast.prop(ts, n.expression.expression, 'window', 'LMSmallTools')) &&
        n.arguments.length >= 1 && ast.str(ts, n.arguments[0], 'screenshot'));
    const radialCalls: string[] = [];
    const hkCtx: {
        console: Console; Object: ObjectConstructor; String: StringConstructor; Array: ArrayConstructor; JSON: JSON; Math: Math;
        lmT(k: string): string; textLanguage: Record<string, unknown>; chatCommand: Record<string, unknown>; toastr: { info(): void };
        defaultmapsettings: Record<string, unknown>; application: { syncHotkeyOption(): void };
        $: () => { toggle(): void; trigger(): void; val(): string };
        LMSmallTools: { toggle(x: string): void };
        window?: unknown;
        hotkeysCommand?: Record<string, HotkeyCmd>;
    } = {
        console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, toastr: { info() { } },
        defaultmapsettings: {}, application: { syncHotkeyOption() { } }, $: () => ({ toggle() { }, trigger() { }, val() { return ''; } }),
        LMSmallTools: { toggle(x) { radialCalls.push(x); } }
    };
    hkCtx.window = hkCtx;
    vm.createContext(hkCtx);
    vm.runInContext(hkSrc, hkCtx);
    const radialCmd = hkCtx.hotkeysCommand!['hk-radialEditor'];
    if (radialCmd && typeof radialCmd.keyDown === 'function') radialCmd.keyDown();
    check('Radial editor retains hotkey; removed screenshot window hotkey stays absent',
        radialCalls.length === 1 && radialCalls[0] === 'radial' && !toggleCalls.length);
}

console.log(fail ? fail + ' FAILED' : 'all hotkey restore checks passed');
process.exit(fail ? 1 : 0);
