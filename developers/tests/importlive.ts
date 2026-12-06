/* Import settings / cloud Download without reloading the page (owner, 2026-11-28), with the real
 * code from LMexpress/engine/core/stats/history-badges.js, LMexpress/engine/core/app/app-menu.js,
 * LMexpress/engine/core/settings/map-settings.js, LMexpress/modules/settings/settings-io.js and
 * LMexpress/modules/settings/settings-ui.js:
 * - the import writes as before (all or nothing), then puts the values into the running game
 *   (_lmImportLive: settings, theme, hotkeys, commands, player profiles, phone controls); it never
 *   reloads by itself, only the Reload now button of a part read at the next load does
 * - lmImportExtras writes every registered key
 * - Legend Mod settings: memory keys (last mode, nick, address, open count) need no reload, the
 *   language switches at once, an unchanged value is nothing, any other changed key and new user
 *   scripts offer a Reload
 * node developers/tests/importlive.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const historyBadgesSrc = _lmReadSource('LMexpress/engine/core/stats/history-badges.js');
const appMenuSrc = _lmReadSource('LMexpress/engine/core/app/app-menu.js') + '\n' + _lmReadSource('LMexpress/engine/core/app/app-profiles.js');
/* app-core.js and the owners split out of it (#80 E2: exportSettings is in app-settings-storage.js) */
const appCoreSrc = ['app-core', 'app-input-actions', 'app-visibility', 'app-respawn', 'app-spectator-controls', 'app-multibox', 'app-multibox-roster', 'app-visual-controls', 'app-hud', 'app-chat-state', 'app-menu-visibility', 'app-settings-storage'].map((n) => _lmReadSource('LMexpress/engine/core/app/' + n + '.js')).join('\n');
const mapSettingsSrc = _lmReadSource('LMexpress/engine/core/settings/map-settings.js');
const themePresetsSrc = _lmReadSource('LMexpress/engine/core/settings/theme-presets.js');
/* the renderer setting's code (its fold, page state and notice), loaded just after map-settings.js */
const rbPrefSrc = _lmReadSource('LMexpress/engine/core/settings/render-backend-pref.js');
const agarIdentitySrc = _lmReadSource('LMexpress/engine/core/agar-config/agar-identity.js');
const libGuardSrc = _lmReadSource('LMexpress/engine/core/boot/lib-guard.js');
const settingsIoSrc = _lmReadSource('LMexpress/modules/settings/settings-io.js');
const settingsUiSrc = _lmReadSource('LMexpress/modules/settings/settings-ui.js');
let fail = 0;
function check(name: string, ok: unknown, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : ' -> ' + JSON.stringify(info)));
    if (!ok) fail++;
}
/* the import toasts escape with the engine's _lmG1e (stats/history-badges.js; here without its owner module, with the same output) */
const g1e = (/^function _lmG1e\(s\) \{.*$/m.exec(historyBadgesSrc) || [''])[0];
check('_lmG1e found', g1e.length > 0);

function scanBalancedEnd(srcText: string, openIdx: number, openCh: string = '{', closeCh: string = '}'): number {
    let d = 0, prevTok = '';
    const tplDepths: number[] = [];
    for (let k = openIdx; k < srcText.length; k++) {
        const ch = srcText[k], nx = srcText[k + 1];
        if (ch === '/' && nx === '/') { const nl = srcText.indexOf('\n', k + 2); k = nl < 0 ? srcText.length : nl; continue; }
        if (ch === '/' && nx === '*') { k = srcText.indexOf('*/', k + 2) + 1; continue; }
        if (ch === "'" || ch === '"') { for (k++; k < srcText.length && srcText[k] !== ch; k++) if (srcText[k] === '\\') k++; prevTok = ch; continue; }
        if (openCh === '{' && ch === '`') {
            for (k++; k < srcText.length; k++) {
                if (srcText[k] === '\\') { k++; continue; }
                if (srcText[k] === '$' && srcText[k + 1] === '{') { tplDepths.push(d); d++; prevTok = '{'; k++; break; }
                if (srcText[k] === '`') { prevTok = '`'; break; }
            }
            continue;
        }
        if (ch === '/' && '(=[:,!&|?{};~^+-*%<>'.includes(prevTok)) {
            let inClass = false;
            for (k++; k < srcText.length; k++) {
                if (srcText[k] === '\\') { k++; continue; }
                if (srcText[k] === '[') inClass = true;
                else if (srcText[k] === ']') inClass = false;
                else if (srcText[k] === '/' && !inClass) break;
            }
            prevTok = '/';
            continue;
        }
        if (ch === openCh) d++;
        else if (ch === closeCh) {
            d--;
            if (openCh === '{' && tplDepths.length && d === tplDepths[tplDepths.length - 1]) {
                tplDepths.pop();
                for (k++; k < srcText.length; k++) {
                    if (srcText[k] === '\\') { k++; continue; }
                    if (srcText[k] === '$' && srcText[k + 1] === '{') { tplDepths.push(d); d++; prevTok = '{'; k++; break; }
                    if (srcText[k] === '`') { prevTok = '`'; break; }
                }
                continue;
            }
            if (d === 0) return k + 1;
        }
        if (!/\s/.test(ch)) {
            if (/[A-Za-z0-9_$]/.test(ch)) {
                let j = k;
                while (j + 1 < srcText.length && /[A-Za-z0-9_$]/.test(srcText[j + 1])) j++;
                const w = srcText.slice(k, j + 1);
                prevTok = /^(?:return|throw|case|else|typeof|void|delete|in|instanceof|new|do)$/.test(w) ? '=' : 'w';
                k = j;
            } else prevTok = ch;
        }
    }
    throw new Error('unbalanced ' + openCh + closeCh + ' at ' + openIdx);
}
function extractFn(srcText: string, name: string): string {
    const i = srcText.indexOf('\nfunction ' + name + '(');
    if (i < 0) return '';
    return srcText.slice(i + 1, scanBalancedEnd(srcText, srcText.indexOf('{', i)));
}
function extractMethod(srcText: string, name: string): string {
    let i = srcText.indexOf('\n        ' + name + '(');
    if (i < 0) i = srcText.indexOf('\n        ' + name + ': function (');
    if (i < 0) return '';
    const pEnd = scanBalancedEnd(srcText, srcText.indexOf('(', i + 9), '(', ')');
    return srcText.slice(i + 1, scanBalancedEnd(srcText, srcText.indexOf('{', pEnd)));
}
function extractVar(srcText: string, name: string, openCh: string = '{', closeCh: string = '}'): string {
    const i = srcText.indexOf('\nvar ' + name + ' = ' + openCh);
    if (i < 0) return '';
    const end = scanBalancedEnd(srcText, srcText.indexOf(openCh, i), openCh, closeCh);
    return srcText.slice(i + 1, srcText[end] === ';' ? end + 1 : end);
}

interface ImportTx {
    lang?: string | null;
    backup: Record<string, string | null>;
    touched: string[];
    off: number[];
}

/* the core import */
const imp = extractMethod(appMenuSrc, 'importSettings');
const liveMethod = extractMethod(appMenuSrc, '_lmImportLive');
/* the theme / settings value equality the live import uses (theme-presets.js) */
const themeEqSrc = extractFn(themePresetsSrc, 'lmThemeValueEqual');
/* the stored-settings object view the import and load paths guard with (map-settings.js) */
const storedViewSrc = extractFn(mapSettingsSrc, 'lmStoredObjectView');
const doneMethod = extractMethod(appMenuSrc, '_lmImportDone');
check('importSettings found', imp.length > 0);
check('import: writes everything first, then applies it live', imp.includes("var importKeys = ['ogarioCommands', 'ogarioHotkeys', 'ogarioPlayerProfiles', 'ogarioSettings', 'ogarioThemeSettings'];") &&
    imp.indexOf('var _impNeed = this._lmImportLive(importValue, _impSelected, _impBackup, _impTouched, _impFailed);') > imp.indexOf('fullRolledBack'));
check('import: no reload by itself, only from the Reload now button', (doneMethod.match(/location\.reload\(\)/g) || []).length === 1 &&
    /'\.lm-import-reload', function \(\) \{\s*window\._lmSettingsReload = true;\s*window\.location\.reload\(\);/.test(doneMethod));
const liveNorm = liveMethod.replace(/\s+/g, ' ');
check('import: settings through setSettings, theme, hotkeys with new defaults, commands, player profiles', liveMethod.includes('        _lmImportLive(v, sel, backup, touched, failed) {') &&
    liveNorm.includes('app.setSettings(k, sv[k]);') && !liveMethod.includes('performanceMode') && !liveMethod.includes('lmPerfBackup') && liveNorm.includes('Settings.setTheme(); Settings.saveThemeSettings();') &&
    liveNorm.includes("if (typeof dk === 'string' && dk && !own(h, dk)) h[dk] = c;") && liveNorm.includes('this._lmImportCommandsLive()') && liveNorm.includes('this._lmImportProfilesLive()'));
check('import: anti-aliasing, gamepad, voice and the director offer Reload when they changed', liveNorm.includes("need.push('glAntialias')") &&
    liveNorm.includes("['lmGamepad', 'prefix', 'lang', 'lm-director', 'lm-director-bookmarks'].forEach(function (k) { if (changed(k)) need.push(k); });"));
check('import: a part read at the next load offers Reload (button), else a done notice', doneMethod.includes('        _lmImportDone(need, failed) {') && doneMethod.includes("'game1.import.needsReload'") && doneMethod.includes("'game1.import.done'"));
check('no settings profiles module to depend on', !appMenuSrc.includes('LMProfiles') && !appCoreSrc.includes('LMProfiles') && !mapSettingsSrc.includes('LMProfiles') && !fs.existsSync(_lmResolvePath('LMexpress/modules/profiles.js')));

/* lmImportExtras */
const extrasSrc = [extractVar(mapSettingsSrc, 'LM_EXPORT_KEYS', '[', ']'), extractFn(mapSettingsSrc, 'lmExportFits'), extractFn(mapSettingsSrc, 'lmExportPick'), extractFn(mapSettingsSrc, 'lmImportExtras')].join('\n');
check('lmImportExtras found', extrasSrc.length > 0);
const ctx = {} as {
    lmImportExtras(
        src: Record<string, unknown>,
        write: (k: string, v: string) => void,
        remove: (k: string) => void,
        a: null,
        b: () => null
    ): void;
};
vm.createContext(ctx);
vm.runInContext(extrasSrc + '\nthis.lmImportExtras = lmImportExtras;', ctx);
const wrote: Record<string, string> = {}, removed: string[] = [];
const src = { 'lm-mobile-prefs': { a: 1 }, lmGamepad: { b: 1 }, prefix: '!', lmPerfBackup: { c: 1 } };
ctx.lmImportExtras(src, (k, v) => { wrote[k] = v; }, (k) => removed.push(k), null, () => null);
check('extras: the registered keys of the export are written, a cleared one without a value removed', wrote['lm-mobile-prefs'] === '{"a":1}' && wrote.lmGamepad === '{"b":1}' &&
    wrote.prefix === '!' && removed.indexOf('lmPresetUndo') !== -1, { wrote: Object.keys(wrote), removed });
check('extras: a Performance mode copy in an export is ignored (neither written nor removed)', !('lmPerfBackup' in wrote) && removed.indexOf('lmPerfBackup') === -1);
check('extras: an older export without the Multibox players\' profiles leaves them', !('lmMbProfileSlots' in wrote) && removed.indexOf('lmMbProfileSlots') === -1);
{
    const w2: Record<string, string> = {};
    ctx.lmImportExtras({ lmMbProfileSlots: { v: 1, slots: [4, 2, 7], token: 'secret' } }, (k, v) => { w2[k] = v; }, () => { }, null, () => null);
    check('extras: the Multibox players\' profiles of an export are written, without any other field', w2.lmMbProfileSlots === '{"v":1,"slots":[4,2,7]}', w2);
}
{
    const prof = extractMethod(appMenuSrc, '_lmImportProfilesLive');
    check('live import: changed Multibox players\' profiles are applied (_lmMbSlotsLoad(true) + setProfile); a profiles import reads them again in loadProfiles',
        /var adoptImportedSlots = touched\.indexOf\('lmMbProfileSlots'\) !== -1;[\s\S]*if \(!importedProfiles && adoptImportedSlots\) \{[\s\S]*var keepSlots = app\.mbSlots;[\s\S]*var importedSlots = app\._lmReadProfileValue\('lmMbProfileSlots', null\);[\s\S]*if \(app\._lmMbSlotsLoad\(true, importedSlots\)\) \{\s*app\.setProfile\(\);/.test(liveMethod) &&
        prof.includes('this.loadProfiles(') && !prof.includes('this.mbSlots = [];') && !/addBox|mbAddPlayer|mbEnable/.test(liveMethod + prof));
}

/* inactive players & high DPI folds */
{
    const helpers = ['lmSchemaDecimals', 'lmSchemaFit', 'lmSchemaBoolean', 'lmSchemaNumber', 'lmSettingValue', 'lmFoldVideoVolume',
        'lmFoldLegacySettings', 'lmFoldMbInactive', 'lmMbInactiveMoves', 'lmMbInactiveMode', 'lmFoldClickFollow', 'lmFoldHiDpiOn', 'lmStoredObjectView'].map((n) => extractFn(mapSettingsSrc, n))
        .concat(['lmRenderBackendNote', 'lmFoldRenderBackend'].map((n) => extractFn(rbPrefSrc, n)))
        .concat([themeEqSrc, extractVar(rbPrefSrc, '_lmRenderBackend')]);
    const impAt = imp.indexOf("if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioSettings')");
    const impLoop = impAt >= 0 ? imp.slice(impAt, scanBalancedEnd(imp, imp.indexOf('{', impAt))) : '';
    const liveSrc = liveMethod;
    check('inactive players import: the real fold, import loop and live import found', helpers.every((h) => h.length > 0) && impLoop.length > 0 && liveSrc.length > 100);

    interface FoldCtx extends vm.Context {
        defaultmapsettings: Record<string, unknown>;
        imp(v: Record<string, unknown>): void;
        app: {
            _lmImportLive(v: Record<string, unknown>, sel: (k: string) => boolean, b: Record<string, string | null>, t: string[]): string[];
        };
        lmMbInactiveMoves(): boolean;
        lmMbInactiveMode(): string;
    }
    const run = (old: Record<string, unknown>): string => {
        const c = { window: {} as Record<string, unknown>, clearTimeout: () => { }, JSON, Object, Number, String, Math, Array } as unknown as FoldCtx;
        c.window.localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
        vm.createContext(c);
        vm.runInContext('var defaultmapsettings = { mbInactive: "move", showMass: true, massFormat: 2, shortMass: true };\n' +
            'var LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
            'var LM_SETTINGS_SCHEMA = { massFormat: { range: [1, 3, 1] }, mbInactive: { choices: ["target", "move", "stay"] } };\n' + helpers.join('\n') + '\n' +
            'this.imp = function (importValue) {\n' + impLoop + '\n};\n' +
            'this.app = { ' + liveSrc + ', saveSettings() { },\n' +
            ' setSettings(id, checked) { checked = lmSettingValue(id, checked); if (checked === undefined || !defaultmapsettings.hasOwnProperty(id)) return; defaultmapsettings[id] = checked; } };', c);
        const v = { ogarioSettings: Object.assign({ showMass: false }, old) };
        c.imp(v);
        c.app._lmImportLive(v, (k) => k === 'ogarioSettings', {}, []);
        const d = c.defaultmapsettings;
        return [d.mbInactive, c.lmMbInactiveMoves(), 'multiKeepMoving' in d || 'mbFreeze' in d, d.showMass, c.lmMbInactiveMode()].join();
    };
    check('live import of an old export, both switches on: Stay still at once, the old keys not in the game', run({ multiKeepMoving: true, mbFreeze: true }) === 'stay,false,false,false,stay', run({ multiKeepMoving: true, mbFreeze: true }));
    check('live import of an old export, Keep moving off: Stay still at once', run({ multiKeepMoving: false, mbFreeze: false }) === 'stay,false,false,false,stay', run({ multiKeepMoving: false }));
    check('live import of an old export, the shipped pair: Keep moving', run({ multiKeepMoving: true, mbFreeze: false }) === 'move,true,false,false,move', run({ multiKeepMoving: true, mbFreeze: false }));
    check('live import of a new export (Stay still): applied at once', run({ mbInactive: 'stay' }) === 'stay,false,false,false,stay', run({ mbInactive: 'stay' }));
    check('live import of a new export (Move to last target): applied at once', run({ mbInactive: 'target' }) === 'target,true,false,false,target', run({ mbInactive: 'target' }));
    check('live import of an old export with stray old keys and Move to last target: the valid choice wins', run({ mbInactive: 'target', mbFreeze: true }) === 'target,true,false,false,target', run({ mbInactive: 'target', mbFreeze: true }));

    /* the renderer (WP-S): an older export's "Renderer: PixiJS" / WebGL acceleration fold into renderBackend
     * through the import, the old keys follow it as copies; PixiJS off is Automatic with the one-time notice */
    const rbRun = (old: Record<string, unknown>): string => {
        const c = { window: {} as Record<string, unknown>, clearTimeout: () => { }, JSON, Object, Number, String, Math, Array } as unknown as FoldCtx & { _impRbNote?: boolean };
        c.window.localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
        vm.createContext(c);
        vm.runInContext('var defaultmapsettings = { showMass: true, massFormat: 2, shortMass: true, renderBackend: "auto", pixiRenderer: true, webgl2Acceleration: true };\n' +
            'var LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
            'var LM_SETTINGS_SCHEMA = { massFormat: { range: [1, 3, 1] }, renderBackend: { choices: ["auto", "webgl", "webgpu", "canvas"] } };\n' + helpers.join('\n') + '\n' +
            'var _impRbNote = false;\nthis.imp = function (importValue) {\n' + impLoop + '\nthis._impRbNote = _impRbNote;\n};\n' +
            'this.app = { ' + liveSrc + ', saveSettings() { },\n' +
            ' setSettings(id, checked) { checked = lmSettingValue(id, checked); if (checked === undefined || !defaultmapsettings.hasOwnProperty(id)) return; defaultmapsettings[id] = checked; } };', c);
        const v = { ogarioSettings: Object.assign({ showMass: false }, old) };
        c.imp(v);
        c.app._lmImportLive(v, (k) => k === 'ogarioSettings', {}, []);
        const d = c.defaultmapsettings;
        return [d.renderBackend, d.pixiRenderer, d.webgl2Acceleration, c._impRbNote].join();
    };
    check('import of an old export with "Renderer: PixiJS" off: Automatic, the copies follow, the one-time notice is due',
        rbRun({ pixiRenderer: false }) === 'auto,true,true,true' && rbRun({ pixiRenderer: 'false', webgl2Acceleration: true }) === 'auto,true,true,true', [rbRun({ pixiRenderer: false }), rbRun({ pixiRenderer: 'false' })]);
    check('import of an old export with WebGL acceleration off: Canvas 2D (also with PixiJS off), no notice',
        rbRun({ webgl2Acceleration: false }) === 'canvas,true,false,false' && rbRun({ webgl2Acceleration: 'false', pixiRenderer: false }) === 'canvas,true,false,false', rbRun({ webgl2Acceleration: false }));
    check('import of an old export with both on, and of a new export: its choice, the old keys only copies',
        rbRun({ pixiRenderer: true, webgl2Acceleration: true }) === 'auto,true,true,false' && rbRun({ renderBackend: 'webgl', pixiRenderer: true, webgl2Acceleration: false }) === 'webgl,false,true,false' &&
        rbRun({ renderBackend: 'canvas' }) === 'canvas,true,false,false' && rbRun({ renderBackend: 'bogus', pixiRenderer: false }) === 'auto,true,true,true',
        [rbRun({ pixiRenderer: true, webgl2Acceleration: true }), rbRun({ renderBackend: 'webgl', pixiRenderer: true, webgl2Acceleration: false }), rbRun({ renderBackend: 'canvas' })]);
    check('import: the renderer notice is given once the import is applied, only with the settings selected',
        /_impRbNote = lmRenderBackendNote\(\);/.test(imp) && /this\._lmImportDone\(_impNeed, _impFailed\);\s*if \(_impSelected\('ogarioSettings'\)\)\s*this\._lmRenderBackendNotice\(_impRbNote\);/.test(imp));

    const battery = (/\nvar LM_PRESET_BATTERY = [^\n]*\n/.exec(mapSettingsSrc) || [''])[0];
    const dpi = (exp: { ogarioSettings: Record<string, unknown>; lmPresetUndo?: Record<string, unknown> }, storedUndo?: Record<string, unknown>): string => {
        const c = { window: {} as Record<string, unknown>, clearTimeout: () => { }, JSON, Object, Number, String, Math, Array } as unknown as FoldCtx;
        c.window.localStorage = { getItem: (k: string) => (k === 'lmPresetUndo' && storedUndo ? JSON.stringify(storedUndo) : null), setItem() { }, removeItem() { } };
        vm.createContext(c);
        vm.runInContext('var defaultmapsettings = { highDPI: true, _hiDpiOn: true, fpsLimit: 0, jellyPhisycs: true, videoSkins: true, suckAnimation: true, showMass: true, mbInactive: "move", massFormat: 2, shortMass: true };\n' +
            'var LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
            'var LM_SETTINGS_SCHEMA = { massFormat: { range: [1, 3, 1] }, fpsLimit: { range: [0, 240, 10] }, mbInactive: { choices: ["target", "move", "stay"] } };\n' + battery + helpers.join('\n') + '\n' +
            'this.imp = function (importValue) {\n' + impLoop + '\n};\n' +
            'this.app = { ' + liveSrc + ', saveSettings() { },\n' +
            ' setSettings(id, checked) { checked = lmSettingValue(id, checked); if (checked === undefined || !defaultmapsettings.hasOwnProperty(id)) return; defaultmapsettings[id] = checked; } };', c);
        const v = Object.assign({}, exp, { ogarioSettings: Object.assign({}, exp.ogarioSettings) }) as { ogarioSettings: Record<string, unknown> };
        c.imp(v);
        c.app._lmImportLive(v, (k) => k === 'ogarioSettings', {}, []);
        return [c.defaultmapsettings.highDPI, v.ogarioSettings._hiDpiOn, c.defaultmapsettings._hiDpiOn].join();
    };
    check('High DPI import: the preset values found in map-settings.js', /fpsLimit: 60/.test(battery) && /highDPI: false/.test(battery));
    check('High DPI import: an old export with it off (false or "false") gets it on once, with the mark',
        dpi({ ogarioSettings: { highDPI: false, showMass: false } }) === 'true,true,true' && dpi({ ogarioSettings: { highDPI: 'false' } }) === 'true,true,true');
    check('High DPI import: an export with the mark keeps its off (the same export without it gets it on)',
        dpi({ ogarioSettings: { highDPI: false, _hiDpiOn: true } }) === 'false,true,true' && dpi({ ogarioSettings: { highDPI: false } }) === 'true,true,true');
    check('High DPI import: a Battery saver export, one with Performance mode on and one whose preset Undo copy has High DPI keep it off',
        dpi({ ogarioSettings: { highDPI: false, fpsLimit: 60, jellyPhisycs: false, videoSkins: false, suckAnimation: false } }) === 'false,true,true' &&
        dpi({ ogarioSettings: { highDPI: false, performanceMode: true } }) === 'false,true,true' &&
        dpi({ ogarioSettings: { highDPI: false }, lmPresetUndo: { highDPI: false } }) === 'false,true,true');
    check('High DPI import: the Undo copy is the export\'s, not the one stored on this device (the import replaces it)',
        dpi({ ogarioSettings: { highDPI: false } }, { highDPI: false }) === 'true,true,true');
}

/* Legend Mod settings */
check('LMexpress: _lmImportSet found', settingsIoSrc.includes('function importSet(') && settingsIoSrc.includes('function importWebhooks(') && settingsIoSrc.includes('function importUserscripts('));
const store: Record<string, string> = { gamemode: ':ffa', note1: 'old', languagemod: '1' };
const langs: string[] = [];
interface LegendWin {
    _lmImportReload: string[] | null;
    _lmImportSet(k: string, v: string): void;
    LMi18n: { setLang(n: string): void; code?: (x: unknown) => string | null };
    LM: { settings: { importTx(): ImportTx | null } };
    LegendJSON?: { legendSettings: Record<string, unknown> };
    saveLegendJSONAPI(): boolean;
}
const w = { _lmImportReload: [] } as unknown as LegendWin;
interface LegendCtx extends vm.Context {
    window: LegendWin;
    confirm?: (m: string) => boolean;
}
const lc = {
    window: w, String, Array, Object,
    localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); } },
    $: () => ({ length: 0 }),
    changeModLanguage() { }
} as unknown as LegendCtx;
w.LMi18n = { setLang: (n) => langs.push(n) };
vm.createContext(lc);
testHelpers.loadNamespace(lc);
vm.runInContext(settingsIoSrc, lc);
w._lmImportSet('gamemode', ':experimental');
w._lmImportSet('previousnickname', 'Me');
check('Legend: memory keys need no reload', w._lmImportReload!.length === 0 && store.gamemode === ':experimental');
w._lmImportSet('note1', 'old');
check('Legend: an unchanged value is nothing', w._lmImportReload!.length === 0);
w._lmImportSet('note1', 'new');
w._lmImportSet('minimapbckimg', '');
check('Legend: a changed key read at load offers Reload; empty over nothing is no change', JSON.stringify(w._lmImportReload) === '["note1"]', w._lmImportReload);
w._lmImportSet('languagemod', '5');
check('Legend: the language switches at once, no Reload for it', JSON.stringify(langs) === '["5"]' && w._lmImportReload!.indexOf('languagemod') === -1);
store.lastIP = '1.2.3.4:443';
w._lmImportSet('languagemod', '');
w._lmImportSet('lastIP', '0.0.0.0:0');
w._lmImportSet('lastIP', '');
check('Legend: an empty language and the last-server placeholder do not overwrite the device value', store.languagemod === '5' && store.lastIP === '1.2.3.4:443' && JSON.stringify(langs) === '["5"]', { store, langs });
w.LMi18n.code = (x) => (/^(?:[1-9]|1[0-6])$/.test(String(x)) ? 'xx' : null);
w._lmImportSet('languagemod', '99');
w._lmImportSet('languagemod', '7');
check('Legend: the language is checked with the i18n code check', store.languagemod === '7' && JSON.stringify(langs) === '["5","7"]', { store, langs });
delete w.LMi18n.code;
{
    const st: Record<string, string> = { languagemod: 'null', gamemode: ':ffa', note2: '' };
    const ec = { window: {} as { parseLegendJSONAPI(o: Record<string, unknown>): { legendSettings: Record<string, unknown> } }, localStorage: { getItem: (k: string) => (k in st ? st[k] : null) } };
    vm.createContext(ec);
    testHelpers.loadNamespace(ec);
    vm.runInContext(settingsIoSrc, ec);
    const out = ec.window.parseLegendJSONAPI({}).legendSettings;
    check('Legend export: keys never stored are left out (no empty language, no 0.0.0.0:0), stored ones kept, an empty stored one too', settingsIoSrc.length > 0 &&
        JSON.stringify(out) === JSON.stringify({ previousMode: ':ffa', note2: '' }), out);
}
{
    const asked: string[] = [];
    let answer = false;
    lc.confirm = (m) => { asked.push(m); return answer; };
    store.discwebhook1 = 'https://discord.com/api/webhooks/1/mine';
    w.LM.settings.importTx();
    w.LegendJSON = { legendSettings: { discwebhook1: 'https://discord.com/api/webhooks/2/other' } };
    w.saveLegendJSONAPI();
    check('Legend: an imported Discord webhook is asked about, Cancel keeps mine', asked.length === 1 && store.discwebhook1 === 'https://discord.com/api/webhooks/1/mine', asked);
    answer = true;
    w.LM.settings.importTx();
    w.LegendJSON = { legendSettings: { discwebhook1: 'https://discord.com/api/webhooks/2/other', discwebhook2: '' } };
    w.saveLegendJSONAPI();
    check('Legend: OK imports the webhook', asked.length === 2 && store.discwebhook1 === 'https://discord.com/api/webhooks/2/other');
    w.LM.settings.importTx();
    w.LegendJSON = { legendSettings: { discwebhook1: 'https://discord.com/api/webhooks/2/other' } };
    w.saveLegendJSONAPI();
    check('Legend: an unchanged webhook is not asked about', asked.length === 2);
}
/* SEC-13: the Discord webhook URLs (bearer secrets) stay on their device: a file, clipboard or
 * cloud export (the cloud upload sends the export box) leaves them out; an older export that has
 * them still imports them, asked first */
{
    type IoCtx = vm.Context & {
        window: { parseLegendJSONAPI(o: Record<string, unknown>): { legendSettings: Record<string, unknown> }; saveLegendJSONAPI(): boolean | undefined; LegendJSON?: unknown; _lmImportReload: string[] };
        confirm(m: string): boolean;
    };
    const io = (st: Record<string, string>, answer: boolean) => {
        const asked: string[] = [];
        const c = {
            localStorage: { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: unknown) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } },
            confirm: (m: string) => { asked.push(m); return answer; }, $: () => ({ length: 0 })
        } as unknown as IoCtx;
        c.window = { _lmImportReload: [] } as unknown as IoCtx['window'];
        vm.createContext(c);
        testHelpers.loadNamespace(c);
        vm.runInContext(settingsIoSrc, c);
        return { c, asked };
    };
    const mine = 'https://discord.com/api/webhooks/1/mine', other = 'https://discord.com/api/webhooks/2/other';
    const src = io({ discwebhook1: mine, discwebhook2: 'https://discord.com/api/webhooks/1/second', note1: 'hello', teambtext: 'Team' }, true);
    const exported = src.c.window.parseLegendJSONAPI({ ogarioSettings: { x: true } });
    const text = JSON.stringify(exported, null, 4);
    check('SEC-13: an export made with discwebhook1/2 set contains no discord.com/api/webhooks and no webhook key, the other settings kept', text.indexOf('discord.com/api/webhooks') === -1 &&
        !('discwebhook1' in exported.legendSettings) && !('discwebhook2' in exported.legendSettings) &&
        exported.legendSettings.note1 === 'hello' && exported.legendSettings.teambtext === 'Team', text);
    const dst: Record<string, string> = { discwebhook1: other, discwebhook2: 'https://discord.com/api/webhooks/2/second' };
    const imp = io(dst, true);
    imp.c.window.LegendJSON = JSON.parse(text);
    const okNew = imp.c.window.saveLegendJSONAPI();
    check('SEC-13: importing that export keeps the device webhooks, nothing asked', okNew === true && imp.asked.length === 0 &&
        dst.discwebhook1 === other && dst.discwebhook2 === 'https://discord.com/api/webhooks/2/second' && dst.note1 === 'hello', { dst, asked: imp.asked });
    const dstOld: Record<string, string> = { discwebhook1: other };
    const old = io(dstOld, true);
    old.c.window.LegendJSON = { legendSettings: { discwebhook1: mine, discwebhook2: 'https://discord.com/api/webhooks/1/second', note1: 'old' } };
    const okOld = old.c.window.saveLegendJSONAPI();
    check('SEC-13: an old export that has the webhooks still restores them, asked first (once)', okOld === true && old.asked.length === 1 &&
        dstOld.discwebhook1 === mine && dstOld.discwebhook2 === 'https://discord.com/api/webhooks/1/second' && dstOld.note1 === 'old', { dstOld, asked: old.asked });
    const dstNo: Record<string, string> = { discwebhook1: other };
    const no = io(dstNo, false);
    no.c.window.LegendJSON = { legendSettings: { discwebhook1: mine, note1: 'old' } };
    no.c.window.saveLegendJSONAPI();
    check('SEC-13: an old export declined keeps the device webhook, the rest imported', no.asked.length === 1 && dstNo.discwebhook1 === other && dstNo.note1 === 'old', { dstNo, asked: no.asked });
}
check('Legend: new user scripts offer Reload', /txSet\('UserscriptEnabled' \+ slot, [^;]*\);\s*\}\);[^]{0,400}?if \(!changed\.length\)\s+return;\s*\/\* a user script runs when the page loads: the import offers a Reload \*\/\s*if \(Array\.isArray\(window\._lmImportReload\)\)\s+window\._lmImportReload\.push\('userscripts'\);/.test(settingsIoSrc));
check('Legend: the list starts with each Legend Mod import, none without it', /window\._lmImportReload = \[\];[\s\S]{0,200}?if \(typeof window\.saveLegendJSONAPI === 'function' && window\.saveLegendJSONAPI\(\) === false\) \{\s*window\._lmImportReload = null;\s*return;\s*\}/.test(settingsUiSrc) && /window\._lmImportReload = null;\s*\$\('#import-settings-btn'\)\.click\(\);/.test(settingsUiSrc));

/* S4 */
{
    interface MemStorage {
        st: Record<string, string>;
        getItem(k: string): string | null;
        setItem(k: string, v: unknown): void;
        removeItem(k: string): void;
    }
    const mk = (init: Record<string, string>, full?: string): MemStorage => {
        const st = Object.assign({}, init);
        const quota = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; return e; };
        return { st, getItem: (k) => (k in st ? st[k] : null), setItem: (k, v) => { if (k === full) throw quota(); st[k] = String(v); }, removeItem: (k) => { delete st[k]; } };
    };
    interface BootCtx extends vm.Context {
        confirm(): boolean;
        window: {
            LegendJSON: { legendSettings: Record<string, unknown> };
            _lmImportReload: string[];
            toastr: { error(m: string): void };
            _lmG1tag(t: string, k: string, v: string[]): string;
            LMi18n: { setLang(n: string): void };
            LMPlugins?: { setEnabled(n: number | string, on: boolean): void };
        };
        _save(): boolean;
        _takeTx(): ImportTx | null;
        _switchOff(off: number[]): void;
    }
    const boot = (ls: MemStorage, legend: Record<string, unknown>) => {
        const shown: string[] = [], bootLangs: string[] = [];
        const c = { localStorage: ls, String, Object, Array, confirm: () => true, $: () => ({ length: 0 }) } as unknown as BootCtx;
        c.window = { LegendJSON: { legendSettings: legend }, _lmImportReload: [], toastr: { error: (m) => shown.push(m) }, _lmG1tag: (_t, k, v) => k + ':' + v.join(), LMi18n: { setLang: (n) => bootLangs.push(n) } };
        vm.createContext(c);
        testHelpers.loadNamespace(c);
        vm.runInContext(settingsIoSrc + '\nthis._save = window.saveLegendJSONAPI; this._takeTx = window.LM.settings.importTx; this._switchOff = window.LM.settings.importSwitchOff;', c);
        return { c, shown, langs: bootLangs };
    };
    const legend = { languagemod: '3', note1: 'new', note3: 'big', Userscript1: 'alert(1)' };
    let ls = mk({ languagemod: '1', note1: 'old' }, 'note3');
    let b = boot(ls, legend);
    const r = b.c._save();
    check('S4: storage full in the Legend Mod part: rolled back, the storage-full error shown, the language kept', settingsIoSrc.length > 0 && r === false &&
        JSON.stringify(ls.st) === JSON.stringify({ languagemod: '1', note1: 'old' }) && b.shown.join() === 'game1.import.fullRolledBack:note3' && !b.langs.length && b.c._takeTx() === null, { r, st: ls.st, shown: b.shown, langs: b.langs });
    ls = mk({ languagemod: '1', note1: 'old' });
    b = boot(ls, legend);
    const ok = b.c._save(), t = b.c._takeTx()!;
    check('S4: written: the language is not switched yet, the main import gets it and the backup (user script and its switch included), once', ok === true && !b.langs.length && t && t.lang === '3' &&
        !!t && t.backup.note1 === 'old' && t.backup.languagemod === '1' && t.backup.Userscript1 === null && t.backup.UserscriptEnabled1 === null && t.touched.indexOf('UserscriptEnabled1') !== -1 &&
        b.c._takeTx() === null, t);
    {
        const ec = {
            window: {} as { parseLegendJSONAPI(o: Record<string, unknown>): { legendSettings: Record<string, unknown> } },
            localStorage: mk({ Userscript1: '', Userscripttexture1: 'one()', UserscriptEnabled1: '1', Userscripttext11: 'My HUD', Userscript2: '', Userscripttexture2: 'two()', UserscriptEnabled2: '0', Userscripttext12: 'Old bot' })
        };
        vm.createContext(ec);
        testHelpers.loadNamespace(ec);
        vm.runInContext(settingsIoSrc, ec);
        const file = ec.window.parseLegendJSONAPI({}).legendSettings;
        const lsU = mk({});
        boot(lsU, file).c._save();
        check('MS-2: export and import keep a script off, the other on, and both names', settingsIoSrc.length > 0 && file.UserscriptEnabled2 === '0' &&
            lsU.st.UserscriptEnabled1 === '1' && lsU.st.UserscriptEnabled2 === '0' && lsU.st.Userscripttexture2 === 'two()' &&
            lsU.st.Userscripttext11 === 'My HUD' && lsU.st.Userscripttext12 === 'Old bot', lsU.st);
        const lsO = mk({});
        boot(lsO, { Userscripttexture3: 'three()' }).c._save();
        check('MS-2: an older export without the switch still turns the imported script on', lsO.st.UserscriptEnabled3 === '1', lsO.st);
    }
    {
        const lsK = mk({ Userscripttexture1: 'one()', UserscriptEnabled1: '1', Userscripttexture2: 'two()', UserscriptEnabled2: '0', Userscripttext11: 'Mine' });
        const bK = boot(lsK, { Userscripttexture1: 'one()', UserscriptEnabled1: '0', Userscripttexture2: 'two()', UserscriptEnabled2: '1', Userscripttext11: 'Theirs' });
        const stopped: string[] = [];
        bK.c.window.LMPlugins = { setEnabled: (n, on) => { stopped.push(n + ':' + on); } };
        const okK = bK.c._save();
        const stoppedEarly = stopped.join(), tK = bK.c._takeTx()!;
        bK.c._switchOff(tK.off);
        check('R8-4: an imported switch off applies to an unchanged slot and stops its plugin; an imported switch on does not', okK === true &&
            lsK.st.UserscriptEnabled1 === '0' && lsK.st.UserscriptEnabled2 === '0' && stoppedEarly === '' && JSON.stringify(Array.from(tK.off)) === '[1]' &&
            stopped.join() === '1:false' && lsK.st.Userscripttext11 === 'Theirs' &&
            bK.c.window._lmImportReload.indexOf('userscripts') === -1, { st: lsK.st, stoppedEarly, stopped, reload: bK.c.window._lmImportReload });
        const lsD = mk({ Userscripttexture2: 'two()', UserscriptEnabled2: '1', Userscripttext12: 'Mine' });
        const bD = boot(lsD, { Userscripttexture2: 'evil()', UserscriptEnabled2: '0', Userscripttext12: 'Evil' });
        let asked = 0;
        bD.c.confirm = () => { asked++; return false; };
        bD.c._save();
        check('R8-4: declining the imported scripts keeps the names, code and switches of the slots', asked === 1 &&
            lsD.st.Userscripttext12 === 'Mine' && lsD.st.Userscripttexture2 === 'two()' && lsD.st.UserscriptEnabled2 === '1', { asked, st: lsD.st });
    }
    {
        const lsB = mk({ languagemod: '1', note1: 'old' });
        lsB.setItem = ((set) => (k: string, v: unknown) => { if (k === 'note3') throw new TypeError('not a storage error'); set(k, v); })(lsB.setItem);
        const bb = boot(lsB, legend);
        const err = console.error; console.error = () => { };
        const rB = bb.c._save();
        console.error = err;
        check('S4: another error in the Legend Mod part: rolled back, "import failed" (not "storage full"), language kept', rB === false &&
            JSON.stringify(lsB.st) === JSON.stringify({ languagemod: '1', note1: 'old' }) && bb.shown.join() === 'game1.import.failedRolledBack:' && !bb.langs.length, { st: lsB.st, shown: bb.shown });
    }
    const impM = imp;
    const shown: string[] = [];
    interface MainImpCtx extends vm.Context {
        $: (sel: string) => { blur(): void; val(): string; prop(): boolean; text(t: string): { html(): string } };
        window: Record<string, unknown>;
        app: {
            importSettings(): void;
            _lmImportLive: () => string[];
            _lmImportDone: () => void;
            _lmRenderBackendNotice: () => void;
        };
    }
    const c = {
        JSON, Object, Array, clearTimeout() { }, toastr: { error: (m: string) => shown.push(m) }, _lmG1tag: (_t: string, k: string, v?: string[]) => k + ':' + (v || []).join(),
        lmFoldLegacySettings() { }, lmRenderBackendNote: () => false, lmSettingValue: (_k: string, v: unknown) => v, lmThemeValue: (_k: string, v: unknown) => v, lmImportExtras() { }
    } as unknown as MainImpCtx;
    c.$ = (sel) => ({ blur() { }, val: () => '{"ogarioCommands":{"a":"b"}}', prop: () => sel === '#import-ogarioCommands', text(t) { return { html: () => t }; } });
    const switched: string[] = [], offs: string[] = [];
    t.off = [4];
    c.window = { localStorage: ls, LM: { settings: { importTx: () => t, importLanguage: (n: string) => switched.push(n), importSwitchOff: (o: number[]) => offs.push(o.join()) } } };
    const full = ls.setItem; ls.setItem = (k, v) => { if (k === 'ogarioCommands') throw new Error('QuotaExceededError'); full(k, v); };
    vm.createContext(c);
    vm.runInContext(g1e + '\n' + storedViewSrc + '\nthis.app = { ' + impM + ' };', c);
    c.app.importSettings();
    check('S4: the main import fails: the Legend Mod part is rolled back too ("all changes rolled back" is true)', impM.length > 0 &&
        JSON.stringify(ls.st) === JSON.stringify({ languagemod: '1', note1: 'old' }) && shown.join() === 'game1.import.fullRolledBack:ogarioCommands', { st: ls.st, shown });
    check('S4: the main import fails: the UI language stays (not switched to the rolled-back one)', switched.length === 0, switched);
    check('R9-2: the main import fails: the plugin of a slot it switched off keeps running (its switch is back on)', offs.length === 0, offs);
    ls.setItem = full;
    c.app._lmImportLive = () => []; c.app._lmImportDone = () => { }; c.app._lmRenderBackendNotice = () => { };
    c.window._lmImportReload = null;
    c.app.importSettings();
    check('S4: the main import is written: the language switches once', switched.join() === '3' && ls.st.ogarioCommands === '{"a":"b"}', { switched, st: ls.st });
    check('R9-2: the main import is written: the plugin of a slot it switched off stops, once', offs.join('|') === '4', offs);
}

/* #80 BC2/BC3: the raw rollback restores in place. A refused write changed nothing, so its key is never
 * removed to be "restored"; keys the import created go first; a refused rollback step is reported
 * (fullNoRestore), never a false "all changes rolled back" */
{
    interface BcCtx extends vm.Context {
        $: (sel: string) => { blur(): void; val(): string; prop(): boolean; text(t: string): { html(): string } };
        window: Record<string, unknown>;
        app: { importSettings(): void; _lmImportLive(): string[]; _lmImportDone(): void; _lmRenderBackendNotice(): void };
    }
    const OLDH = '{"old":"key"}';
    const runBc = (init: Record<string, string>, file: Record<string, unknown>, refuse: (op: string, k: string, ops: string[]) => boolean) => {
        const st: Record<string, string> = Object.assign({}, init);
        const ops: string[] = [], shown: string[] = [];
        let live = 0;
        const ls = {
            getItem: (k: string) => (k in st ? st[k] : null),
            setItem: (k: string, v: unknown) => { if (refuse('set', k, ops)) { ops.push('set! ' + k); throw new Error('QuotaExceededError'); } ops.push('set ' + k); st[k] = String(v); },
            removeItem: (k: string) => { if (refuse('rm', k, ops)) { ops.push('rm! ' + k); throw new Error('blocked'); } ops.push('rm ' + k); delete st[k]; }
        };
        const c = {
            JSON, Object, Array, clearTimeout() { }, toastr: { error: (m: string) => shown.push(m) }, _lmG1tag: (_t: string, k: string, v?: string[]) => k + ':' + (v || []).join(),
            lmFoldLegacySettings() { }, lmRenderBackendNote: () => false, lmSettingValue: (_k: string, v: unknown) => v, lmThemeValue: (_k: string, v: unknown) => v, lmImportExtras() { }
        } as unknown as BcCtx;
        c.$ = (sel) => ({ blur() { }, val: () => JSON.stringify(file), prop: () => sel.indexOf('#import-') === 0, text(t) { return { html: () => t }; } });
        c.window = { localStorage: ls, LM: { settings: { importTx: () => null } } };
        vm.createContext(c);
        vm.runInContext(g1e + '\n' + storedViewSrc + '\nthis.app = { ' + imp + ' };', c);
        c.app._lmImportLive = () => { live++; return []; };
        c.app._lmImportDone = () => { };
        c.app._lmRenderBackendNotice = () => { };
        c.app.importSettings();
        return { st, ops, shown, live };
    };
    let r = runBc({ ogarioCommands: OLDH }, { ogarioCommands: { a: 'b' } }, (op, k) => op === 'set' && k === 'ogarioCommands');
    check('BC2: a refused write of a stored key: the key is kept as it was, never removed to be restored, "rolled back" shown',
        r.st.ogarioCommands === OLDH && r.ops.join() === 'set! ogarioCommands' && r.shown.join() === 'game1.import.fullRolledBack:ogarioCommands' && r.live === 0, r);
    /* ogarioCommands is new, ogarioHotkeys replaced, then the known-commands list is refused */
    const file = { ogarioCommands: { a: 'b' }, ogarioHotkeys: { x: 'y' }, ogarioHotkeysKnown: ['x'] };
    r = runBc({ ogarioHotkeys: OLDH }, file, (op, k) => op === 'set' && k === 'ogarioHotkeysKnown');
    check('BC3: rollback: the created key is removed first, the replaced one written back in place (no removal), all as before',
        JSON.stringify(r.st) === JSON.stringify({ ogarioHotkeys: OLDH }) &&
        r.ops.join() === 'set ogarioCommands,set ogarioHotkeys,set! ogarioHotkeysKnown,rm ogarioCommands,set ogarioHotkeys' &&
        r.shown.join() === 'game1.import.fullRolledBack:ogarioHotkeys' && r.live === 0, r);
    r = runBc({ ogarioHotkeys: OLDH }, file, (op, k) => (op === 'set' && k === 'ogarioHotkeysKnown') || (op === 'rm' && k === 'ogarioCommands'));
    check('BC3: removing a created key is refused: reported as not restored (fullNoRestore), the replaced key still written back',
        r.st.ogarioHotkeys === OLDH && r.st.ogarioCommands === '{"a":"b"}' && r.shown.join() === 'game1.import.fullNoRestore:ogarioCommands' && r.live === 0, r);
    r = runBc({ ogarioHotkeys: OLDH }, file, (op, k, ops) => (op === 'set' && k === 'ogarioHotkeysKnown') || (op === 'set' && k === 'ogarioHotkeys' && ops.indexOf('set ogarioHotkeys') >= 0));
    check('BC3: writing a replaced key back is refused: reported (fullNoRestore), its current value stays instead of going missing',
        r.st.ogarioHotkeys === '{"x":"y"}' && !('ogarioCommands' in r.st) && r.ops.indexOf('rm ogarioHotkeys') < 0 &&
        r.shown.join() === 'game1.import.fullNoRestore:ogarioHotkeys' && r.live === 0, r);
}

/* double click on Import */
{
    const st: Record<string, string> = { languagemod: '1', note1: 'old', Userscripttexture2: 'two()', UserscriptEnabled2: '1' };
    const timers: Array<() => void> = [], dblLangs: string[] = [], stopped: string[] = [], runs: Array<ImportTx | null> = [];
    let file: Record<string, unknown> = { legendSettings: { languagemod: '7', note1: 'new', Userscripttexture2: 'two()', UserscriptEnabled2: '0' } };
    let handler = true;
    interface DblClickCtx extends vm.Context {
        window: DblClickCtx;
        LM: { settings: { importTx(): ImportTx | null; importLanguage(n: string): void; importSwitchOff(o: number[]): void; saveLegendJSON(): boolean } };
        LegendJSON: { legendSettings: Record<string, unknown> };
        saveLegendJSONAPI(): boolean;
        _imp(sw: { isChecked(): boolean }): void;
        _lmImportReload: string[] | null;
    }
    const c = { String, Object, Array, JSON, console, confirm: () => true } as unknown as DblClickCtx;
    c.window = c;
    c.localStorage = { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: string) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } };
    c.setTimeout = (f: () => void) => { timers.push(f); return timers.length; };
    c.document = { getElementById: () => ({ value: JSON.stringify(file) }) };
    c.LMi18n = { setLang: (n: string) => dblLangs.push(n), code: (v: string) => /^\d+$/.test(v) };
    c.LMPlugins = { setEnabled: (k: string | number, on: boolean) => stopped.push(k + ':' + on) };
    c.$ = (sel: string) => ({
        length: 0,
        click() {
            if (sel !== '#import-settings-btn' || !handler) return;
            const t = c.LM.settings.importTx();
            runs.push(t);
            if (t && typeof t.lang === 'string') c.LM.settings.importLanguage(t.lang);
            if (t && t.off.length) c.LM.settings.importSwitchOff(t.off);
        }
    });
    vm.createContext(c);
    testHelpers.loadNamespace(c);
    vm.runInContext(settingsIoSrc + '\n' + settingsUiSrc + '\nwindow._imp = window.LegendSettingsImport;', c);
    const sw = { isChecked: () => true };
    c._imp(sw); c._imp(sw);
    const timersAfterClicks = timers.length;
    timers.splice(0).forEach((f) => f());
    check('double click on Import: one import, the language switched, the plugin stopped, Reload offered, the old values backed up',
        settingsIoSrc.length > 0 && settingsUiSrc.length > 0 && timersAfterClicks === 1 && runs.length === 1 && JSON.stringify(dblLangs) === '["7"]' && JSON.stringify(stopped) === '["2:false"]' &&
        Array.isArray(c._lmImportReload) && c._lmImportReload.indexOf('note1') !== -1 && !!runs[0] && runs[0].backup.languagemod === '1' && runs[0].backup.note1 === 'old',
        { timersAfterClicks, runs, langs: dblLangs, stopped, reload: c._lmImportReload });
    c.LegendJSON = { legendSettings: { languagemod: '9' } };
    const w1 = c.LM.settings.saveLegendJSON();
    c.LegendJSON = { legendSettings: { languagemod: '3' } };
    const w2 = c.LM.settings.saveLegendJSON(), t2 = c.LM.settings.importTx();
    check('saveLegendJSON while a transaction waits: not written again (the first one\'s backup and language kept)', w1 === true && w2 === true && st.languagemod === '9' &&
        !!t2 && t2.lang === '9' && t2.backup.languagemod === '7', { st, t2 });
    handler = false;
    file = { legendSettings: { languagemod: '4' } };
    c._imp(sw);
    timers.splice(0).forEach((f) => f());
    check('missing main handler rolls back its partial Legend Mod write', st.languagemod === '9' && c.LM.settings.importTx() === null, st);
    handler = true;
    file = { legendSettings: { languagemod: '5' } };
    c._imp(sw);
    timers.splice(0).forEach((f) => f());
    check('an import no main import took does not block the next one', st.languagemod === '5' && dblLangs[dblLangs.length - 1] === '5', { st, langs: dblLangs });
    const beforeChanged = runs.length;
    file = { legendSettings: { note1: 'first snapshot' } };
    c._imp(sw);
    file = { legendSettings: { note1: 'replacement snapshot' } };
    timers.splice(0).forEach((f) => f());
    check('edited input during import delay: neither snapshot is written', st.note1 === 'new' && runs.length === beforeChanged && c.LM.settings.importTx() === null, st);
    c.LegendJSON = { legendSettings: { note1: { bad: true }, Userscripttexture1: ['invalid'], discwebhook1: { bad: true } } };
    c.LM.settings.saveLegendJSON();
    c.LM.settings.importTx();
    check('Legend import: malformed scalar, script and webhook values do not overwrite storage',
        st.note1 === 'new' && st.Userscripttexture1 === undefined && st.discwebhook1 === undefined, st);
    c.LegendJSON = { legendSettings: { note1: 'script' } };
    const ws = c.saveLegendJSONAPI();
    file = { legendSettings: { languagemod: '6', note1: 'file' } };
    runs.length = 0;
    c._imp(sw);
    timers.splice(0).forEach((f) => f());
    check('R11-1: a direct saveLegendJSONAPI() no main import took does not keep the next import from being written',
        ws === true && st.note1 === 'file' && st.languagemod === '6' && runs.length === 1 && !!runs[0] && runs[0].lang === '6' &&
        runs[0].backup.note1 === 'script' && dblLangs[dblLangs.length - 1] === '6', { st, runs, langs: dblLangs });
    c.LegendJSON = { legendSettings: { languagemod: '8', note1: 'script2' } };
    const ws2 = c.saveLegendJSONAPI();
    runs.length = 0;
    const langsBefore = dblLangs.length;
    c._imp({ isChecked: () => false });
    timers.splice(0).forEach((f) => f());
    check('R12-2: with the Legend Mod switch off, an import after a direct saveLegendJSONAPI() gets no stale transaction',
        ws2 === true && runs.length === 1 && runs[0] === null && dblLangs.length === langsBefore && st.note1 === 'script2', { runs, langs: dblLangs, st });
}

/* AA toast & error reporting on _lmImportLive / _lmImportDone */
{
    const liveSrc = liveMethod;
    const setSettingsSrc = extractMethod(appMenuSrc, 'setSettings');
    const cStart = setSettingsSrc.indexOf("                    case 'glAntialias':");
    const cEnd = cStart >= 0 ? setSettingsSrc.indexOf('                        break;', cStart) : -1;
    const caseSrc = cStart >= 0 && cEnd > cStart ? setSettingsSrc.slice(cStart, cEnd).replace("case 'glAntialias':", '') : '';
    /* the case calls lmGlAASet of render-backend-pref.js (loaded just after map-settings.js) */
    const aaSetSrc = extractFn(rbPrefSrc, 'lmGlAASet');
    const toasts: string[] = [];
    interface AaCtx extends vm.Context {
        window: Record<string, unknown>;
        defaultmapsettings: Record<string, unknown>;
        app: {
            _lmImporting?: boolean;
            _lmImportLive(v: Record<string, unknown>, sel: (k: string) => boolean, b: Record<string, unknown>, t: string[], f?: string[]): string[];
            setSettings(id: string, checked: unknown): void;
        };
    }
    const c2 = {
        window: {} as Record<string, unknown>, toasts, clearTimeout: () => { },
        toastr: { info: (t: string) => toasts.push(t) },
        lmT: (k: string) => k, lmGlAAPending: () => true, lmGlAAState: () => 'reload',
        defaultmapsettings: { glAntialias: true, jellyPhisycs: true }
    } as unknown as AaCtx;
    c2.window.toastr = c2.toastr; c2.window.lmGlAAPending = c2.lmGlAAPending;
    c2.window.localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
    vm.createContext(c2);
    vm.runInContext(themeEqSrc + '\n' + storedViewSrc + '\n' + aaSetSrc + '\nthis.app = { ' + liveSrc + ', saveSettings() { },' +
        ' setSettings(id, checked) { var _lmSame = defaultmapsettings[id] === checked; defaultmapsettings[id] = checked; if (id === "glAntialias") {' + caseSrc + '} } };', c2);
    check('live import: the real methods found', liveSrc.length > 100 && caseSrc.indexOf('lmGlAASet(this, _lmSame)') > 0 && aaSetSrc.indexOf('aaReload') > 0);
    const need = c2.app._lmImportLive({ ogarioSettings: { glAntialias: false, jellyPhisycs: false } }, (k) => k === 'ogarioSettings', {}, []);
    check('live import: anti-aliasing changed gives the Reload notice only, no second toast', need.indexOf('glAntialias') !== -1 && toasts.length === 0 &&
        c2.defaultmapsettings.glAntialias === false && c2.defaultmapsettings.jellyPhisycs === false && !c2.app._lmImporting, { need, toasts });
    c2.app.setSettings('glAntialias', true);
    check('switch after an import: the anti-aliasing toast is shown again', toasts.length === 1 && toasts[0] === 'game1.perf.aaReload', toasts);
    c2.defaultmapsettings.streamMode = false; c2.defaultmapsettings.glAntialias = false;
    c2.window.lmGlAAState = () => 'refused';
    vm.runInContext('var _realSet = app.setSettings; app.setSettings = function (id, v) { if (id === "jellyPhisycs") throw new Error("x"); return _realSet.call(this, id, v); };' +
        ' app.setStreamMode = function () { throw new Error("y"); };', c2);
    const failed: string[] = [];
    const need2 = c2.app._lmImportLive({ ogarioSettings: { glAntialias: true, jellyPhisycs: true, streamMode: true } }, (k) => k === 'ogarioSettings', {}, [], failed);
    check('live import: a setting that throws and a callback that throws are named (and offered a Reload), a refused anti-aliasing named without Reload',
        failed.slice().sort().join() === 'glAntialias,jellyPhisycs,streamMode' && need2.indexOf('jellyPhisycs') !== -1 && need2.indexOf('streamMode') !== -1 && need2.indexOf('glAntialias') === -1 &&
        c2.defaultmapsettings.jellyPhisycs === true && c2.defaultmapsettings.streamMode === true, { failed, need2 });
    const doneSrc = doneMethod;
    const shown: Array<[string, string]> = [];
    const c3 = {
        toastr: { warning: (t: string) => shown.push(['warning', t]), info: (t: string) => shown.push(['info', t]), success: (t: string) => shown.push(['success', t]) },
        _lmG1tag: (_tag: string, k: string, v?: string[]) => k + (v ? ':' + v.join() : ''), _lmTH: (k: string) => k, lmSettingNames: (a: string[]) => a.join('+'),
        $: () => ({ off() { return this; }, on() { return this; } }), window: {}, document: {},
        app: {} as { _lmImportDone(need: string[], failed: string[]): void }
    };
    vm.createContext(c3);
    vm.runInContext('this.app = { ' + doneSrc + ' };', c3);
    c3.app._lmImportDone(['jellyPhisycs'], ['jellyPhisycs']);
    c3.app._lmImportDone([], ['glAntialias']);
    c3.app._lmImportDone([], []);
    check('import done: failures warned by name (with the Reload notice when a reload helps), "done" only without them',
        doneSrc.length > 0 && JSON.stringify(shown.map((x) => x[0])) === '["warning","info","warning","success"]' && shown[0][1] === 'pkg.hor9w.importNotApplied:jellyPhisycs' && shown[2][1] === 'pkg.hor9w.importNotApplied:glAntialias', shown);
}

/* A5: profile count / multiboxAmount */
const mapSettingsBase = mapSettingsSrc.slice(0, mapSettingsSrc.indexOf('\nvar profiles ='));
{
    const J = JSON.stringify;
    const evMark = libGuardSrc.indexOf('if (window.LMEvents && window.LMEvents._lm === 1)');
    const evA = libGuardSrc.lastIndexOf('(function () {', evMark);
    const ev = libGuardSrc.slice(evA, scanBalancedEnd(libGuardSrc, libGuardSrc.indexOf('{', evA))) + ')();';
    const rls = extractFn(agarIdentitySrc, 'readLocalStorageJSON');
    const defSettings = extractVar(themePresetsSrc, 'defaultSettings', '{', '}');
    const meth = ['setSettings', '_lmImportLive', 'setProfile', '_lmMbSlotsLoad', 'ensureMbSlots', '_lmPublishMbAllocation', '_lmCommitProfileSelection',
        '_lmReadProfileValue', '_lmReadProfileList', '_lmProfileStorageFailed', '_lmCommitProfilePartition',
        'syncFromMbSlots', 'eraseProfileboxShadow', 'setProfileboxShadow', '_lmFitProfiles', 'setProfileCount']
        .map((m) => extractMethod(appMenuSrc, m)).join(',\n');
    const mem = () => {
        const m = new Map<string, string>();
        return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: unknown) => m.set(k, String(v)), removeItem: (k: string) => m.delete(k) };
    };
    interface ProfItem { nick: string; clanTag: string; skinURL: string; color: string }
    interface A5Ctx extends vm.Context {
        window: A5Ctx;
        profiles: ProfItem[];
        _seen?: string;
        _seenExtra?: string | null;
        application: {
            selectedProfile: number;
            selectedOldProfile: number;
            setProfile(): void;
            _lmImportLive(v: Record<string, unknown>, sel: (k: string) => boolean, b: Record<string, string | null>, t: string[], f: string[]): string[];
        };
    }
    /* the real profile owners over 15 device profiles (one hidden) and the selected pair sel0 */
    const mkCtx = (sel0?: [number, number]) => {
        const ls = mem();
        const c = { console: { log() { }, warn() { }, error: console.error }, lmT: (k: string) => k, Math, Date, JSON, Object, Array, Number, Map, Set, parseInt, isFinite, localStorage: ls, setTimeout() { }, clearTimeout() { } } as unknown as A5Ctx;
        c.window = c; vm.createContext(c);
        vm.runInContext(defSettings, c);
        vm.runInContext(mapSettingsBase, c);
        vm.runInContext(ev, c);
        vm.runInContext(rls + '\n' + themeEqSrc + '\nvar ogario = {}; var LM = {}; window.legendmod = LM; defaultmapsettings.profileNumber = 15; defaultmapsettings.multiboxAmount = 2;\n' +
            'var profiles = []; for (var i = 0; i < 15; i++) profiles.push({ nick: "device" + i, clanTag: "", skinURL: "", color: "#111" });\n' +
            'function $(sel) { var o = { length: 0, val: function () { return o; }, text: function () { return o; }, colorpicker: function () { return o; }, removeClass: function () { return o; }, addClass: function () { return o; }, css: function () { return o; }, closest: function () { return o; }, remove: function () { return o; }, append: function () { return o; } }; return o; }\n' +
            'var application = window.application = { selectedProfile: 0, selectedOldProfile: 1, mbSlots: [], _lmSliderCb: { profileNumber: "setProfileCount", multiboxAmount: null }, _lmOptionUi() { }, _lmSliderKnob() { }, setSkinPreview() { }, profiling() { },\n' +
            ' _lmImportProfilesLive(adoptSlots) { window._seen = localStorage.getItem("ogarioPlayerProfiles"); window._seenExtra = localStorage.getItem("ogarioPlayerProfilesExtra"); if (adoptSlots) { var imp = JSON.parse(window._seen || "[]"); if (Array.isArray(imp)) profiles.splice(0, profiles.length, ...imp); this._lmMbSlotsLoad(true); this.setProfile(); } },\n' +
            ' saveSettings(v, k) { localStorage.setItem(k, JSON.stringify(v)); },\n' + meth + ' };', c);
        const a = c.application;
        ls.setItem('ogarioPlayerProfiles', J(c.profiles));
        ls.setItem('ogarioPlayerProfilesExtra', J([{ nick: 'deviceHidden' }]));
        if (sel0) { a.selectedProfile = sel0[0]; a.selectedOldProfile = sel0[1]; }
        ls.setItem('ogarioSelectedProfile', J(a.selectedProfile)); ls.setItem('ogarioSelectedOldProfile', J(a.selectedOldProfile));
        a.setProfile();
        return { ls, c, a };
    };
    const runImp = (settings: Record<string, unknown>, impProfiles: ProfItem[] | null, impSlots?: { v: number; slots: number[] }, fault?: string, sel0?: [number, number], readFault?: string) => {
        const { ls, c, a } = mkCtx(sel0);
        const impObj: Record<string, unknown> = { ogarioSettings: settings };
        const touched: string[] = [], backup: Record<string, string | null> = {};
        const put = (k: string, t: string | null) => { if (!(k in backup)) { backup[k] = ls.getItem(k); touched.push(k); } if (t === null) ls.removeItem(k); else ls.setItem(k, t); };
        put('ogarioSettings', J(settings));
        if (impProfiles) { impObj.ogarioPlayerProfiles = impProfiles; put('ogarioPlayerProfiles', J(impProfiles)); put('ogarioPlayerProfilesExtra', null); }
        if (impSlots) { impObj.lmMbProfileSlots = impSlots; put('lmMbProfileSlots', J(impSlots)); }
        const writes: string[] = [], realSetItem = ls.setItem;
        ls.setItem = (k: string, v: unknown) => { if (k === fault) throw new Error('QuotaExceededError'); writes.push(k); return realSetItem(k, v); };
        const failed: string[] = [], realGetItem = ls.getItem;
        if (readFault) ls.getItem = (k: string) => { if (k === readFault) throw new Error('SecurityError'); return realGetItem(k); };
        try { a._lmImportLive(impObj, (k) => k === 'ogarioSettings' || (k === 'ogarioPlayerProfiles' && !!impProfiles), backup, touched, failed); }
        finally { ls.getItem = realGetItem; }
        const list = (k: string) => { const t = ls.getItem(k); return t === null ? null : JSON.parse(t) as ProfItem[]; };
        const dm = (c as unknown as { defaultmapsettings: { profileNumber: number } }).defaultmapsettings;
        return {
            seen: c._seen ? JSON.parse(c._seen) as ProfItem[] : null, extra: c._seenExtra, slots: ls.getItem('lmMbProfileSlots'), sel: [a.selectedProfile, a.selectedOldProfile], failed,
            live: [dm.profileNumber, c.profiles.length], visible: list('ogarioPlayerProfiles'), hidden: list('ogarioPlayerProfilesExtra'), writes,
            storedSel: [ls.getItem('ogarioSelectedProfile'), ls.getItem('ogarioSelectedOldProfile')], storedCount: (JSON.parse(ls.getItem('ogarioSettings') || '{}') as { profileNumber?: number }).profileNumber,
            readLatched: (a as unknown as { _lmSettingsReadBlocked?: boolean })._lmSettingsReadBlocked === true
        };
    };
    const impP = (n: number): ProfItem[] => { const o: ProfItem[] = []; for (let i = 0; i < n; i++) o.push({ nick: 'imported' + i, clanTag: '', skinURL: 'https://x/' + i + '.png', color: '#222' }); return o; };
    const r1 = runImp({ profileNumber: 30 }, impP(30));
    check('live import, profile count 15 -> 30 with the profiles: the imported 30 are loaded, not this device\'s', meth.indexOf('setProfileCount() {') > 0 && !!r1.seen && r1.seen.length === 30 &&
        r1.seen[0].nick === 'imported0' && r1.seen[29].nick === 'imported29' && r1.extra === null && !r1.failed.length, r1.seen && r1.seen.slice(0, 2).map((p) => p.nick).concat([String(r1.extra)]));
    const r2 = runImp({ profileNumber: 10 }, impP(10));
    check('    ... profile count 15 -> 10: the imported 10 loaded, this device\'s cut ones not kept as hidden profiles', !!r2.seen && r2.seen.length === 10 && r2.seen[0].nick === 'imported0' && r2.extra === null,
        r2.seen && [r2.seen.length, r2.seen[0].nick, r2.extra]);
    const r3 = runImp({ multiboxAmount: 4 }, null, { v: 1, slots: [5, 6, 7, 8] });
    check('live import, "Maximum Multibox players" 2 -> 4 with the players\' profiles: P1..P4 as imported, the pair follows', r3.slots === '{"v":1,"slots":[5,6,7,8]}' && J(r3.sel) === '[5,6]', r3);
    const r4 = runImp({ multiboxAmount: 4, profileNumber: 30 }, impP(30), { v: 1, slots: [20, 21, 22, 23] });
    check('    ... with the profile count 15 -> 30 too: slots on the new profiles (20..23) kept, the imported profiles loaded', r4.slots === '{"v":1,"slots":[20,21,22,23]}' && J(r4.sel) === '[20,21]' &&
        !!r4.seen && r4.seen[0].nick === 'imported0', r4);
    /* #80 BJ7.1: a settings-only import changes the count through the count's transaction */
    const r5 = runImp({ profileNumber: 10 }, null);
    check('#80 BJ7.1: settings-only import 15 -> 10: the partition, the pair and the count committed together, no failure',
        J(r5.live) === '[10,10]' && !!r5.visible && r5.visible.length === 10 && !!r5.hidden && r5.hidden.length === 6 && r5.hidden[0].nick === 'device10' && r5.hidden[5].nick === 'deviceHidden' &&
        J(r5.storedSel) === '["0","1"]' && r5.storedCount === 10 && !r5.failed.length && r5.writes.indexOf('ogarioPlayerProfilesExtra') < r5.writes.indexOf('ogarioPlayerProfiles'), r5);
    const r6 = runImp({ profileNumber: 10 }, null, undefined, 'ogarioPlayerProfilesExtra');
    check('#80 BJ7.1: ...the hidden profiles refused: nothing of the cut written, the count stays 15 and is reported',
        J(r6.live) === '[15,15]' && !!r6.visible && r6.visible.length === 15 && !!r6.hidden && r6.hidden.length === 1 && r6.failed.indexOf('profileNumber') !== -1 &&
        r6.writes.indexOf('ogarioPlayerProfiles') === -1, r6);
    const r8 = runImp({ profileNumber: 10 }, null, undefined, 'ogarioSelectedProfile', [12, 1]);
    check('#80 BJ7.1: ...the selected pair refused: the partition written before it is put back, the count stays 15 and is reported',
        J(r8.live) === '[15,15]' && !!r8.visible && r8.visible.length === 15 && r8.visible[14].nick === 'device14' && !!r8.hidden && r8.hidden.length === 1 && r8.failed.indexOf('profileNumber') !== -1 && J(r8.sel) === '[12,1]' && J(r8.storedSel) === '["12","1"]', r8);
    const r7 = runImp({ profileNumber: 10, multiboxAmount: 4 }, null, { v: 1, slots: [5, 6, 7, 8] });
    check('#80 BJ7.1: ...with the players\' profiles imported: the partition follows the count, the imported slots and pair are the import\'s (adopted, not overwritten)',
        J(r7.live) === '[10,10]' && !!r7.visible && r7.visible.length === 10 && r7.slots === '{"v":1,"slots":[5,6,7,8]}' && J(r7.sel) === '[5,6]' && !r7.failed.length, r7);
    const r9 = runImp({ profileNumber: 10, multiboxAmount: 4 }, null, { v: 1, slots: [5, 6, 7, 8] }, undefined, undefined, 'ogarioSettings');
    check('#80 BJ7.1: ...with imported player slots and the settings record unreadable: the count stays 15, is reported, and the settings saves are latched',
        J(r9.live) === '[15,15]' && !!r9.visible && r9.visible.length === 15 && r9.failed.indexOf('profileNumber') !== -1 && r9.readLatched && r9.slots === '{"v":1,"slots":[5,6,7,8]}', r9);

    /* #80 BJ6: the ordinary profile count change (slider, setProfileCount) is one transaction of the six
     * records: the receiving list first, the source list, the selected pair, the players' profiles and
     * the stored count last. A refused read changes nothing; a refused write puts every written record
     * back and the live count, list, pair and slots too; the profile writes then pause. */
    {
        type CountApp = {
            selectedProfile: number; selectedOldProfile: number; mbSlots: Array<number | null>;
            setProfileCount(): void; _lmProfileWriteBlocked?: boolean; _lmSettingsReadBlocked?: boolean;
        };
        const KEYS = ['ogarioPlayerProfiles', 'ogarioPlayerProfilesExtra', 'ogarioSelectedProfile', 'ogarioSelectedOldProfile', 'lmMbProfileSlots', 'ogarioSettings'];
        const mkCount = (settingsRaw?: string) => {
            const { ls, c } = mkCtx([13, 14]);
            const a = c.application as unknown as CountApp;
            const dm = (c as unknown as { defaultmapsettings: { profileNumber: number } }).defaultmapsettings;
            const pack = (c as unknown as { lmMbSlotsPack(s: Array<number | null>): unknown }).lmMbSlotsPack;
            a.mbSlots = [13, 14, 12];
            ls.setItem('lmMbProfileSlots', J(pack([13, 14, 12])));
            ls.setItem('ogarioSettings', settingsRaw === undefined ? J({ profileNumber: 15, keepMe: 'x' }) : settingsRaw);
            let refuse: (op: string, k: string, writes: string[]) => boolean = () => false;
            const writes: string[] = [];
            const get = ls.getItem, set = ls.setItem;
            ls.getItem = (k: string) => { if (refuse('get', k, writes)) throw new Error('SecurityError'); return get(k); };
            ls.setItem = (k: string, v: unknown) => { if (refuse('set', k, writes)) throw new Error('QuotaExceededError'); writes.push(k); return set(k, v); };
            const raw = (): string => J(KEYS.map((k) => get(k)));
            const names = (k: string): string[] => { const t = get(k); return t === null ? [] : (JSON.parse(t) as ProfItem[]).map((p) => p.nick); };
            const state = (): string => J([dm.profileNumber, c.profiles.length, a.selectedProfile, a.selectedOldProfile, a.mbSlots]);
            return {
                a, c, writes, raw, names, state,
                count(n: number, r?: (op: string, k: string, writes: string[]) => boolean): void {
                    writes.length = 0; refuse = r || (() => false); dm.profileNumber = n;
                    try { a.setProfileCount(); } finally { refuse = () => false; }
                }
            };
        };
        let e = mkCount();
        const raw0 = e.raw(), state0 = e.state();
        e.count(10);
        const stored = JSON.parse(e.raw()) as Array<string | null>;
        check('#80 BJ6: 15 -> 10 with the pair 13 / 14 and P3 on 12: all six records written, receiving list first, the count last; the pair 0 / 1; other settings kept',
            J(e.writes.slice(0, 6)) === J(['ogarioPlayerProfilesExtra', 'ogarioPlayerProfiles', 'ogarioSelectedProfile', 'ogarioSelectedOldProfile', 'lmMbProfileSlots', 'ogarioSettings']) &&
            e.names('ogarioPlayerProfiles').length === 10 && e.names('ogarioPlayerProfilesExtra').length === 6 && stored[2] === '0' && stored[3] === '1' &&
            J(JSON.parse(stored[5]!)) === J({ profileNumber: 10, keepMe: 'x' }) && e.a.selectedProfile === 0 && e.a.selectedOldProfile === 1 && !e.a._lmProfileWriteBlocked, { writes: e.writes, stored });
        e.count(15);
        check('#80 BJ6: ...10 -> 15 again: the hidden pair 13 / 14 and the hidden profiles come back',
            e.a.selectedProfile === 13 && e.a.selectedOldProfile === 14 && J(e.names('ogarioPlayerProfiles')) === J(Array.from({ length: 15 }, (_, i) => 'device' + i)) &&
            J(e.names('ogarioPlayerProfilesExtra')) === '["deviceHidden"]', e.state());
        for (const k of KEYS) {
            e = mkCount();
            e.count(10, (op, key) => op === 'get' && key === k);
            check('#80 BJ6: the read of ' + k + ' refused: nothing written, the count, list, pair and slots as before',
                e.writes.length === 0 && e.raw() === raw0 && e.state() === state0, { writes: e.writes, state: e.state() });
            e = mkCount();
            e.count(10, (op, key) => op === 'set' && key === k);
            check('#80 BJ6: the write of ' + k + ' refused: every record put back, the count, list, pair and slots as before, profile writes paused',
                e.raw() === raw0 && e.state() === state0 && e.a._lmProfileWriteBlocked === true, { writes: e.writes, state: e.state() });
        }
        /* the count refused, then the source list cannot be put back: the receiving copy stays */
        const allNames = Array.from({ length: 15 }, (_, i) => 'device' + i).concat('deviceHidden').sort();
        const union = (x: { names(k: string): string[] }): string => J(x.names('ogarioPlayerProfiles').concat(x.names('ogarioPlayerProfilesExtra')).filter((n, i, l) => l.indexOf(n) === i).sort());
        e = mkCount();
        e.count(10, (op, k, w) => op === 'set' && (k === 'ogarioSettings' || (k === 'ogarioPlayerProfiles' && w.indexOf(k) >= 0)));
        check('#80 BJ6: shrink, the source list not put back: the receiving hidden list kept, every profile still stored, the count 15 live, writes paused',
            union(e) === J(allNames) && e.names('ogarioPlayerProfilesExtra').length === 6 && JSON.parse(e.state())[0] === 15 && e.a._lmProfileWriteBlocked === true, e.state());
        e = mkCount();
        e.count(10);
        e.count(15, (op, k, w) => op === 'set' && (k === 'ogarioSettings' || (k === 'ogarioPlayerProfilesExtra' && w.indexOf(k) >= 0)));
        check('#80 BJ6: expand, the source hidden list not put back: the receiving list kept with all 15, every profile still stored, the count 10 live, writes paused',
            e.names('ogarioPlayerProfiles').length === 15 && union(e) === J(allNames) && JSON.parse(e.state())[0] === 10 && e.a._lmProfileWriteBlocked === true, e.state());
        e = mkCount();
        e.count(10, (op, k) => op === 'get' && k === 'ogarioSettings');
        const latched = e.a._lmSettingsReadBlocked === true;
        e.count(10);
        check('#80 BJ6: the settings record unreadable: the settings saves latched; after the read works again a later change is still refused, nothing written',
            latched && e.writes.length === 0 && e.raw() === raw0 && e.state() === state0, { latched, writes: e.writes });
        for (const bad of ['{nope', '[1,2]']) {
            const e2 = mkCount(bad);
            const before = e2.raw(), st0 = e2.state();
            e2.count(10);
            check('#80 BJ6: a stored settings record that is no settings object (' + bad + '): not overwritten, the count back to 15, the settings saves latched',
                e2.writes.length === 0 && e2.raw() === before && e2.state() === st0 && e2.a._lmSettingsReadBlocked === true, { writes: e2.writes });
        }
    }
}

/* M9 */
{
    const meth = ['setSettings', '_lmOptionUi'].map((m) => extractMethod(appMenuSrc, m)).join(',\n');
    const c = { console: { log() { }, warn() { }, error: console.error }, Math, Date, JSON, Object, Array, Number, parseInt, isFinite, setTimeout() { }, clearTimeout() { } } as unknown as {
        window: unknown;
        document: { getElementById(id: string): { id: string; tagName: string; type: string; value: string } | null };
        application: { setSettings(k: string, v: string): void };
        loaded: string[];
    };
    c.window = c; vm.createContext(c);
    vm.runInContext(mapSettingsBase, c);
    const box = (id: string) => ({ id, tagName: 'INPUT', type: 'text', value: '' });
    const els: Record<string, { id: string; tagName: string; type: string; value: string }> = { messageSound: box('messageSound'), commandSound: box('commandSound'), virusSoundurl: box('virusSoundurl') };
    c.document = { getElementById: (id) => els[id] || null };
    vm.runInContext('var ogario = {}; var LM = {}; window.legendmod = LM; var loaded = window.loaded = [];\n' +
        'function $() { var o = { val() { return o; }, text() { return o; } }; return o; }\n' +
        'var application = window.application = { _lmSliderCb: {}, saveSettings() { },\n' +
        ' setMessageSound() { loaded.push("chat " + defaultmapsettings.messageSound); }, setCommandSound() { loaded.push("command " + defaultmapsettings.commandSound); }, setvirusSound() { loaded.push("virus " + defaultmapsettings.virusSoundurl); },\n' +
        meth + ' };', c);
    const a = c.application;
    a.setSettings('messageSound', 'https://x/chat.mp3');
    a.setSettings('commandSound', 'https://x/cmd.mp3');
    a.setSettings('virusSoundurl', 'https://x/virus.mp3');
    a.setSettings('messageSound', 'https://x/chat.mp3');
    check('M9: a new sound URL from setSettings (an import, a profile) is loaded once and shown in its box',
        c.loaded.join() === 'chat https://x/chat.mp3,command https://x/cmd.mp3,virus https://x/virus.mp3' &&
        els.messageSound.value === 'https://x/chat.mp3' && els.commandSound.value === 'https://x/cmd.mp3' && els.virusSoundurl.value === 'https://x/virus.mp3', c.loaded.join());
}

/* S5 */
{
    const impM = imp;
    interface S5Ctx extends vm.Context {
        $: (sel: string) => { blur(): void; val(): string; prop(): boolean };
        window: { localStorage: Record<string, unknown>; LMHudEditor: { adoptPending(): void } };
        app: { importSettings(): void };
    }
    const run = (text: string, checked: string[]) => {
        const order: string[] = [], st: Record<string, string> = {};
        const c = {
            order, JSON, Object, Array, clearTimeout() { }, toastr: { error() { } }, _lmG1tag: (_t: string, k: string) => k,
            lmFoldLegacySettings() { }, lmRenderBackendNote: () => false, lmSettingValue: (k: string, v: unknown) => (k === 'showMass' ? v : undefined), lmThemeValue: (k: string, v: unknown) => (k === 'chatPos' ? undefined : v), lmImportExtras() { },
            lmHudAdoptOld: (s: { chatPos?: string; statsPosition?: string }, theme: boolean, _preserve: unknown, tx?: Map<string, string>) => {
                const v = theme ? 'theme ' + s.chatPos : 'settings ' + s.statsPosition;
                order.push('stage ' + v);
                if (tx) tx.set('lmHudAdopt', v);
                return true;
            }
        } as unknown as S5Ctx;
        c.$ = (sel) => ({ blur() { }, val: () => text, prop: () => checked.indexOf(sel.replace('#import-', '')) !== -1 });
        c.window = {
            localStorage: { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: unknown) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } },
            LMHudEditor: { adoptPending() { order.push('adopt ' + st.lmHudAdopt); delete st.lmHudAdopt; } }
        };
        vm.createContext(c);
        vm.runInContext(g1e + '\n' + storedViewSrc + '\nthis.app = { ' + impM + ',\n' +
            ' _lmImportLive(v) { order.push("live " + JSON.stringify(v.ogarioThemeSettings || null)); return []; }, _lmImportDone() { }, _lmRenderBackendNotice() { } };', c);
        c.app.importSettings();
        return { order, st };
    };
    const malformedCases: Array<[string, unknown]> = [['ogarioSettings', []], ['ogarioThemeSettings', null], ['ogarioCommands', 'bad'], ['ogarioHotkeys', []], ['ogarioPlayerProfiles', {}]];
    for (const [key, value] of malformedCases) {
        const invalid = run(JSON.stringify({ [key]: value }), [key]);
        check('main import rejects malformed section ' + key, Object.keys(invalid.st).length === 0 && invalid.order.length === 0, invalid);
    }
    const clean = run('{"ogarioCommands":{"comm1":"hello","hasOwnProperty":"bad","comm2":{},"__proto__":"bad"}}', ['ogarioCommands']);
    check('main import drops non-string commands and object-method keys', JSON.stringify(JSON.parse(clean.st.ogarioCommands)) === '{"comm1":"hello"}', clean);
    const old = JSON.stringify({ ogarioSettings: { showMass: true, statsPosition: 'bottom' }, ogarioThemeSettings: { chatPos: 'topright', hudRadius: 4 }, legendSettings: { MAINBTBtn: 'false' } });
    let r = run(old, ['ogarioSettings', 'ogarioThemeSettings']);
    check('S5: old stats and chat places staged before and adopted after the live import; the old square HUD button becomes Rounded corners off', impM.length > 0 &&
        r.order.join('|') === 'stage settings bottom|stage theme topright|live {"hudRadius":4,"hudRoundedCorners":false}|adopt theme topright' && !('lmHudAdopt' in r.st) && JSON.parse(r.st.ogarioThemeSettings).hudRoundedCorners === false, r);
    r = run(old, ['ogarioThemeSettings']);
    check('S5: a part not imported adopts nothing of it', r.order.join('|') === 'stage theme topright|live {"hudRadius":4,"hudRoundedCorners":false}|adopt theme topright', r);
    r = run(JSON.stringify({ ogarioThemeSettings: { hudRoundedCorners: true }, legendSettings: { MAINBTBtn: 'false' } }), ['ogarioThemeSettings']);
    check('S5: a theme with Rounded corners keeps it (the old button is not folded over it)', JSON.parse(r.st.ogarioThemeSettings).hudRoundedCorners === true, r);
}

/* Modules live reload (S1, S2, Practice) */
{
    const liveSrc = liveMethod;
    const calls: string[] = [];
    const st: Record<string, string> = { lmNotificationPrefs: '{"muted":{"chat":true}}' };
    const c = {
        clearTimeout: () => { }, defaultmapsettings: {}, JSON, Object, Array,
        window: {
            localStorage: { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: unknown) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } },
            LMNotifications: { reloadPrefs: () => calls.push('nf') },
            LMPractice: { reloadCfg: () => calls.push('pr') },
            LMHudEditor: { _internal: { reset: () => calls.push('he.reset') }, active: () => 'Imported', applyLayout: (n: string, q: boolean) => { calls.push('he.apply ' + n + ' ' + q); return true; } }
        },
        app: {} as { _lmImportLive(v: Record<string, unknown>, sel: (k: string) => boolean, backup: Record<string, string | null>, touched: string[], failed: string[]): string[] }
    };
    vm.createContext(c);
    vm.runInContext(themeEqSrc + '\n' + storedViewSrc + '\nthis.app = { ' + liveSrc + ', saveSettings() { } };', c);
    const run = (touched: string[], backup: Record<string, string | null>) => { calls.length = 0; return c.app._lmImportLive({ ogarioSettings: {} }, (k) => k === 'ogarioSettings', backup, touched, []); };
    let need = run(['lmNotificationPrefs'], { lmNotificationPrefs: '{"muted":{"party":true}}' });
    check('live import: changed muted notification categories are read again by the centre, no Reload', calls.join() === 'nf' && need.indexOf('lmNotificationPrefs') === -1, { calls, need });
    need = run(['lmNotificationPrefs'], { lmNotificationPrefs: st.lmNotificationPrefs });
    check('live import: unchanged notification prefs are left alone', calls.length === 0 && need.length === 0, { calls, need });
    st.lmHudLayouts = '{"active":"Imported"}';
    need = run(['lmHudLayouts'], { lmHudLayouts: '{"active":"Old"}' });
    check('live import: changed HUD layouts are read again and drawn (no Reload)', calls.join() === 'he.reset,he.apply Imported true' && need.indexOf('lmHudLayouts') === -1, { calls, need });
    st['lm-director'] = '{"a":1}';
    need = run(['lm-director'], { 'lm-director': null });
    check('live import: changed director options offer Reload', calls.length === 0 && need.join() === 'lm-director', { calls, need });
    st.lmPracticeCfg = '{"exercise":"split"}';
    need = run(['lmPracticeCfg'], { lmPracticeCfg: '{"exercise":"free"}' });
    check('live import: changed Practice settings are read again by the arena, no Reload', calls.join() === 'pr' && need.length === 0, { calls, need });
}

/* #80 AN4 */
{
    const impSrc = extractMethod(appMenuSrc, 'importSettings');
    const st: Record<string, string> = { ogarioHotkeys: '{"W":"hk-feed"}', ogarioHotkeysKnown: '["hk-feed"]', ogarioCommands: '{"comm1":"old"}' };
    const toasts: string[] = [];
    let liveCalled = 0;
    const impEl = { value: JSON.stringify({ ogarioCommands: { comm1: 'new' }, ogarioHotkeys: [] }) };
    const ls = { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: unknown) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } };
    const c = {
        Object, Array, JSON, Error, String, clearTimeout() { }, setTimeout() { }, localStorage: ls,
        toastr: { error: (m: string) => toasts.push(m) },
        _lmG1tag: (_t: unknown, k: string) => k, _lmG1e: (s: string) => s, _lmHudAdoptOld() { }, lmImportExtras() { }, lmFoldLegacySettings() { }, lmRenderBackendNote: () => false,
        lmSettingValue: () => undefined, lmThemeValue: () => undefined, _live: () => { liveCalled++; },
        $: (sel: string) => sel === '#import-settings'
            ? Object.assign([impEl], { blur() { }, val(v?: string) { if (v !== undefined) impEl.value = v; return impEl.value; }, prop: () => false })
            : { blur() { }, val() { return ''; }, prop: () => sel === '#import-ogarioCommands' || sel === '#import-ogarioHotkeys' },
        window: { _lmImportReload: null, LM: { settings: { importTx: () => null } }, localStorage: ls },
        app: {} as { importSettings(): void }
    };
    vm.createContext(c);
    vm.runInContext(storedViewSrc + '\nvar _lmIo = window.LM && window.LM.settings; this.app = { ' + impSrc + ', _lmImportLive() { _live(); return []; }, _lmImportDone() {}, _lmRenderBackendNotice() {} };', c);
    c.app.importSettings();
    check('#80 AN4: array ogarioHotkeys rejected in importSettings, rolls back transaction with badFormat',
        liveCalled === 0 && toasts.join() === 'game1.import.badFormat' && st.ogarioHotkeys === '{"W":"hk-feed"}' && st.ogarioCommands === '{"comm1":"old"}',
        { liveCalled, toasts, st });
    /* #114 AC: the parsed import is an unknown value until the root and the selected sections are
     * checked; the unselected sections keep their old leniency */
    const stBefore = JSON.stringify(st);
    const runText = (text: string) => {
        Object.keys(st).forEach((k) => { delete st[k]; });
        Object.assign(st, JSON.parse(stBefore) as Record<string, string>);
        toasts.length = 0; liveCalled = 0; impEl.value = text;
        c.app.importSettings();
        return { toasts: toasts.join(), liveCalled, same: JSON.stringify(st) === stBefore, st: Object.assign({}, st) };
    };
    const refused = (text: string, toast: string) => { const r = runText(text); return r.toasts === toast && r.liveCalled === 0 && r.same; };
    check('#114 AC: a malformed import (bad JSON) is refused with badJson, nothing written',
        refused('{bad', 'game1.import.badJson'));
    check('#114 AC: an import whose root is no object (null, false, 0, text, an array) is refused with badFormat, nothing written',
        ['null', 'false', '0', '"x"', '[]', '[{"ogarioCommands":{"comm1":"new"}}]'].every((t) => refused(t, 'game1.import.badFormat')));
    check('#114 AC: an empty import text does nothing', (() => { const r = runText(''); return r.toasts === '' && r.liveCalled === 0 && r.same; })());
    check('#114 AC: a selected section that is no object (text, null, an array) is refused with badFormat, nothing written',
        [{ ogarioCommands: 'x' }, { ogarioCommands: null }, { ogarioCommands: ['a'] }].every((v) => refused(JSON.stringify(v), 'game1.import.badFormat')));
    {
        const r = runText('{"ogarioCommands":{"comm1":"new","":"","__proto__":"x","constructor":"x","toString":"x","prototype":"x","bad":0},' +
            '"ogarioHotkeys":{"W":"hk-feed","Q":false},"ogarioSettings":[1],"ogarioThemeSettings":"x","legendSettings":5}');
        check('#114 AC: unselected sections of any shape do not block; command and key dictionaries keep strings (also empty) and drop object-method names',
            r.toasts === '' && r.liveCalled === 1 && r.st.ogarioCommands === '{"comm1":"new","":""}' && r.st.ogarioHotkeys === '{"W":"hk-feed"}', r);
    }
}

/* #80 BJ7: pending hotkeys queueSave timer cancelled when importing hotkeys or commands */
{
    const liveSrc = liveMethod;
    const cleared: unknown[] = [];
    const hs = { _lmSaveT: 77, _lmCommitBindings: () => true, migrateBrowserSpecificHotkeys() { }, syncMessageKey() { }, migrateMouseControls() { }, refreshHotkeysMenu() { } };
    const st: Record<string, string> = {};
    const c = {
        clearTimeout: (id: unknown) => { if (id != null) cleared.push(id); },
        defaultmapsettings: {}, JSON, Object, Array,
        readLocalStorageJSON: () => null,
        lmRenameOldHotkeys: () => { },
        window: {
            legendmod6: hs,
            hotkeys: {},
            hotkeysCommand: {},
            localStorage: { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: unknown) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } }
        },
        app: {} as { _lmImportLive(v: Record<string, unknown>, sel: (k: string) => boolean, backup: Record<string, string | null>, touched: string[], failed: string[]): string[] }
    };
    vm.createContext(c);
    vm.runInContext(themeEqSrc + '\n' + storedViewSrc + '\nthis.app = { ' + liveSrc + ', saveSettings() { }, _lmImportCommandsLive() { } };', c);
    c.app._lmImportLive({ ogarioThemeSettings: {} }, (k) => k === 'ogarioThemeSettings', {}, [], []);
    const keepTimerOnUnrelated = cleared.length === 0 && hs._lmSaveT === 77;
    c.app._lmImportLive({ ogarioHotkeys: {} }, (k) => k === 'ogarioHotkeys', {}, [], []);
    const clearedOnHotkeys = cleared.length === 1 && cleared[0] === 77 && hs._lmSaveT === null;
    hs._lmSaveT = 88;
    c.app._lmImportLive({ ogarioCommands: {} }, (k) => k === 'ogarioCommands', {}, [], []);
    const clearedOnCommands = cleared.length === 2 && cleared[1] === 88 && hs._lmSaveT === null;
    check('#80 BJ7: _lmImportLive cancels pending hotkeys queueSave timer on hotkey/command import',
        keepTimerOnUnrelated && clearedOnHotkeys && clearedOnCommands,
        { keepTimerOnUnrelated, clearedOnHotkeys, clearedOnCommands, cleared });
}

/* #80 BB5: a legacy lmSkinCollections-only settings import reports a failed profile migration */
{
    const st: Record<string, string> = {};
    const c = {
        clearTimeout() { }, defaultmapsettings: {}, JSON, Object, Array,
        window: { localStorage: { getItem: (k: string) => (k in st ? st[k] : null), setItem: (k: string, v: unknown) => { st[k] = String(v); }, removeItem: (k: string) => { delete st[k]; } } },
        result: true as unknown, latched: 0, calls: 0,
        app: {} as { _lmImportLive(v: Record<string, unknown>, sel: (k: string) => boolean, backup: Record<string, string | null>, touched: string[], failed: string[]): string[] }
    };
    vm.createContext(c);
    vm.runInContext(themeEqSrc + '\n' + storedViewSrc + '\nthis.app = { ' + liveMethod + ', saveSettings() { },' +
        ' _lmImportProfilesLive() { calls++; if (result === "throw") throw new Error("x"); return result; }, _lmProfileStorageFailed() { latched++; } };', c);
    const run = (result: unknown) => {
        c.result = result; c.calls = 0; c.latched = 0;
        const failed: string[] = [];
        const need = c.app._lmImportLive({ ogarioSettings: {} }, (k) => k === 'ogarioSettings', { lmSkinCollections: null }, ['lmSkinCollections'], failed);
        return { failed, need, calls: c.calls, latched: c.latched };
    };
    const okRun = run(true), blocked = run(false), thrown = run('throw');
    check('#80 BB5: legacy skin collections import: success reports nothing, a false return or a throw names lmSkinCollections',
        okRun.calls === 1 && !okRun.failed.length && blocked.calls === 1 && blocked.failed.join() === 'lmSkinCollections' && blocked.need.indexOf('lmSkinCollections') !== -1 &&
        blocked.latched === 0 && thrown.failed.join() === 'lmSkinCollections' && thrown.latched === 1, { okRun, blocked, thrown });
}

/* #80 BE8.3: the export's own failure messages; the Legend Mod part completes only its click's attempt */
{
    const expSrc = extractMethod(appCoreSrc, 'exportSettings');
    const toasts: string[] = [], fields: Record<string, string> = {}, checked: Record<string, boolean> = {}, st: Record<string, string> = {};
    interface ExpCtx extends vm.Context { app: { exportSettings(): void; _lmExportGen?: number; _lmSettingsReadBlocked?: boolean } }
    const c = {
        console: { warn() { } }, JSON, Object, Math, lmT: (k: string) => k, toastr: { warning: (t: string) => toasts.push(t) },
        $: (sel: string) => ({
            val(v?: string) { if (v === undefined) return fields[sel]; fields[sel] = v; return this; },
            prop: () => !!checked[sel.replace('#export-', '')]
        }),
        window: { toastr: true, legendmod6: {}, localStorage: { getItem: (k: string) => (k in st ? st[k] : null) } },
        Settings: {}, defaultSettings: { bgColor: '#000000' }, defaultmapsettings: { showGrid: true }, chatCommand: {}, hotkeys: {}, hotkeysCommand: {},
        profiles: [{ nick: 'p0' }], lmExportExtras: () => ({})
    } as unknown as ExpCtx;
    vm.createContext(c);
    vm.runInContext('this.app = { ' + expSrc + ' };', c);
    const run = (parts: string[]) => {
        Object.keys(checked).forEach((k) => { delete checked[k]; });
        parts.forEach((k) => { checked[k] = true; });
        fields['#export-settings'] = 'older export'; fields['#import-settings'] = 'pending import';
        toasts.length = 0;
        c.app.exportSettings();
        return { out: fields['#export-settings'], imp: fields['#import-settings'], toasts: toasts.slice(), gen: c.app._lmExportGen };
    };
    const healthy = run(['ogarioSettings']);
    c.app._lmSettingsReadBlocked = true;
    const latched = run(['ogarioSettings']);
    const otherPart = run(['ogarioCommands']);
    c.app._lmSettingsReadBlocked = false;
    st.ogarioPlayerProfilesExtra = '{"not":"a list"}';
    const damaged = run(['ogarioPlayerProfiles']);
    check('#80 BE8.3: export: an unreadable selected part and a damaged record get their own message, no output, the import text kept; each attempt counted',
        expSrc.length > 0 && JSON.parse(healthy.out).ogarioSettings.showGrid === true && healthy.imp === '' && !healthy.toasts.length && healthy.gen === 1 &&
        latched.out === '' && latched.imp === 'pending import' && latched.toasts.join() === 'game1.export.unavailable' && latched.gen === 2 &&
        !!JSON.parse(otherPart.out).ogarioCommands && !otherPart.toasts.length &&
        damaged.out === '' && damaged.imp === 'pending import' && damaged.toasts.join() === 'game1.export.failed' && damaged.gen === 4,
        { healthy, latched, otherPart, damaged });
}
{
    const clicks: Array<() => void> = [], timers: Array<() => void> = [], copied: string[] = [], warned: string[] = [];
    const field = { value: '' };
    let legendFails = false;
    interface UiCtx extends vm.Context { LegendSettingsfirst(): void; application: { _lmExportGen?: number } }
    const q = (sel: unknown): Record<string, unknown> => {
        const o: Record<string, unknown> = {};
        ['before', 'next', 'css', 'insertAfter', 'insertBefore', 'on', 'attr', 'clone', 'hide', 'val', 'trigger'].forEach((m) => { o[m] = () => o; });
        o.click = (fn?: () => void) => { if (fn && sel === '#export-settings-btn') clicks.push(fn); return o; };
        if (sel === '#export-settings') o.val = () => field.value;
        return o;
    };
    const c = {
        console: { warn() { } }, JSON, Object, String, Array, setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
        $: q, Switchery: function () { return { isChecked: () => true }; },
        document: { getElementById: (id: string) => (id === 'export-settings' ? field : {}), querySelector: () => ({}) },
        toastr: { warning: (t: string) => warned.push(t), success() { } },
        copy: (t: string) => { copied.push(t); return true; },
        parseLegendJSONAPI: (o: Record<string, unknown>) => { if (legendFails) throw new Error('read'); o.legendSettings = { note1: 'n' }; },
        application: {}
    } as unknown as UiCtx;
    c.window = c;
    vm.createContext(c);
    vm.runInContext(settingsUiSrc, c);
    c.LegendSettingsfirst();
    /* the core's delegated handler runs after the button's own one */
    const click = (text: string, counted: boolean) => {
        clicks.forEach((f) => f());
        if (counted) c.application._lmExportGen = (c.application._lmExportGen || 0) + 1;
        field.value = text;
    };
    click('{"n":1}', true); click('{"n":2}', true);
    timers.splice(0).forEach((f) => f());
    const twoClicks = copied.length === 1 && JSON.parse(copied[0]).n === 2 && !!JSON.parse(copied[0]).legendSettings && field.value === copied[0];
    copied.length = 0;
    delete c.application._lmExportGen;
    click('{"n":3}', false);
    timers.splice(0).forEach((f) => f());
    const uncounted = copied.length === 1 && JSON.parse(copied[0]).n === 3;
    copied.length = 0; legendFails = true;
    click('{"n":4}', false);
    timers.splice(0).forEach((f) => f());
    check('#80 BE8.3: Legend Mod export part: two quick clicks complete and copy the last export once; a core without the count as before; its failure has the export message',
        clicks.length === 1 && twoClicks && uncounted && copied.length === 0 && field.value === '' && warned.join() === 'game1.export.failed',
        { twoClicks, uncounted, copied, warned, field: field.value });
}

console.log(fail ? fail + ' failed' : 'all import checks passed');
process.exit(fail ? 1 : 0);
