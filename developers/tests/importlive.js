/* Import settings / cloud Download without reloading the page (owner, 2026-11-28), with the real
 * functions cut out of ogario.v4.js and LMexpress.js:
 * - the import writes as before (all or nothing), then puts the values into the running game
 *   (_lmImportLive: settings, theme, hotkeys, commands, player profiles, phone controls); it never
 *   reloads by itself, only the Reload now button of a part read at the next load does
 * - lmImportExtras writes every registered key
 * - Legend Mod settings: memory keys (last mode, nick, address, open count) need no reload, the
 *   language switches at once, an unchanged value is nothing, any other changed key and new user
 *   scripts offer a Reload
 * node developers/tests/importlive.js */
'use strict';
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.resolve(__dirname, '..', '..');
const og = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const lmx = _lmReadSource('LMexpress/LMexpress.js').replace(/\r\n/g, '\n');
let fail = 0;
function check(name, ok, info) {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : ' -> ' + JSON.stringify(info)));
    if (!ok) fail++;
}
const cut = (src, start, end) => { const a = src.indexOf(start); const b = src.indexOf(end, a); return a < 0 || b < 0 ? '' : src.slice(a, b); };

/* the core import */
const imp = cut(og, '        importSettings() {', '        restoreSettings() {');
check('importSettings found', imp.length > 0);
check('import: writes everything first, then applies it live', imp.includes("var importKeys = ['ogarioCommands', 'ogarioHotkeys', 'ogarioPlayerProfiles', 'ogarioSettings', 'ogarioThemeSettings'];") &&
    imp.indexOf('var _impNeed = this._lmImportLive(importValue, _impSelected, _impBackup, _impTouched, _impFailed);') > imp.indexOf('fullRolledBack'));
check('import: no reload by itself, only from the Reload now button', (imp.match(/location\.reload\(\)/g) || []).length === 1 &&
    /'\.lm-import-reload', function \(\) \{\s*window\._lmSettingsReload = true;\s*window\.location\.reload\(\);/.test(imp));
check('import: settings through setSettings, theme, hotkeys with new defaults, commands, player profiles', imp.includes('        _lmImportLive(v, sel, backup, touched, failed) {') &&
    imp.includes('app.setSettings(k, sv[k]);') && !imp.includes('performanceMode') && !imp.includes('lmPerfBackup') && imp.includes('Settings.setTheme(); Settings.saveThemeSettings();') &&
    imp.includes("if (typeof dk === 'string' && dk && !own(h, dk)) h[dk] = c;") && imp.includes('this._lmImportCommandsLive()') && imp.includes('this._lmImportProfilesLive()'));
check('import: anti-aliasing, gamepad, voice and HUD layouts offer Reload when they changed', imp.includes("need.push('glAntialias')") &&
    imp.includes("['lmGamepad', 'prefix', 'lang', 'lmHudLayouts'].forEach(function (k) { if (changed(k)) need.push(k); });"));
check('import: a part read at the next load offers Reload (button), else a done notice', imp.includes('        _lmImportDone(need, failed) {') && imp.includes("'game1.import.needsReload'") && imp.includes("'game1.import.done'"));
check('no settings profiles module to depend on', !og.includes('LMProfiles') && !fs.existsSync(_lmResolvePath('ogario/modules/' + 'profiles.js')));

/* lmImportExtras */
const extrasSrc = cut(og, 'var LM_EXPORT_KEYS = [', '/* the registered keys found in storage ls') + cut(og, 'function lmImportExtras(', '\n}\n') + '\n}\n';
check('lmImportExtras found', extrasSrc.length > 0);
const ctx = {};
vm.createContext(ctx);
vm.runInContext(extrasSrc + '\nthis.lmImportExtras = lmImportExtras;', ctx);
const wrote = {}, removed = [];
/* lmPerfBackup: the copy of the removed Performance mode, not imported any more */
const src = { 'lm-mobile-prefs': { a: 1 }, lmGamepad: { b: 1 }, prefix: '!', lmPerfBackup: { c: 1 } };
ctx.lmImportExtras(src, (k, v) => { wrote[k] = v; }, k => removed.push(k), null, () => null);
check('extras: the registered keys of the export are written, a cleared one without a value removed', wrote['lm-mobile-prefs'] === '{"a":1}' && wrote.lmGamepad === '{"b":1}' &&
    wrote.prefix === '!' && removed.indexOf('lmPresetUndo') !== -1, { wrote: Object.keys(wrote), removed });
check('extras: a Performance mode copy in an export is ignored (neither written nor removed)', !('lmPerfBackup' in wrote) && removed.indexOf('lmPerfBackup') === -1);
/* the Multibox players' profiles: written when the export has them (profile numbers only), an older
 * export without them leaves this device's (neither written nor removed) */
check('extras: an older export without the Multibox players\' profiles leaves them', !('lmMbProfileSlots' in wrote) && removed.indexOf('lmMbProfileSlots') === -1);
{
    const w2 = {};
    ctx.lmImportExtras({ lmMbProfileSlots: { v: 1, slots: [4, 2, 7], token: 'secret' } }, (k, v) => { w2[k] = v; }, () => { }, null, () => null);
    check('extras: the Multibox players\' profiles of an export are written, without any other field', w2.lmMbProfileSlots === '{"v":1,"slots":[4,2,7]}', w2);
}
/* applied at once: the import's P1..P6 into the running game (the pair follows), nothing opened */
{
    const live = cut(og, '        _lmImportLive(v, sel, backup, touched, failed) {', '        _lmImportCommandsLive() {');
    const prof = cut(og, '        _lmImportProfilesLive() {', '        _lmImportDone(need, failed) {');
    check('live import: changed Multibox players\' profiles are applied (_lmMbSlotsLoad(true) + setProfile); a profiles import reads them again in loadProfiles',
        /if \(changed\('lmMbProfileSlots'\)\) \{\s*try \{\s*var keepSlots = app\.mbSlots;\s*if \(app\._lmMbSlotsLoad\(true\)\) \{\s*app\.setProfile\(\);/.test(live) &&
        prof.includes('this.loadProfiles();') && !prof.includes('this.mbSlots = [];') && !/addBox|mbAddPlayer|mbEnable/.test(live + prof));
}

/* an old export with the two inactive-player switches ("Inactive unit keeps moving", "Freeze inactive
 * multibox unit"): the real import loop folds them into "Inactive players" (mbInactive), the real
 * _lmImportLive puts it into the running game, and the inactive players follow it at once
 * (lmMbInactiveMoves); the old keys never reach the game */
{
    const fn = (name, next) => cut(og, 'function ' + name, next);
    const helpers = [fn('lmSchemaDecimals(x) {', '/* A number put on its range'), fn('lmSchemaFit(r, n) {', '/* A stored/imported value'),
        fn('lmSettingValue(key, value) {', '/* "Video skins volume"'), fn('lmFoldVideoVolume(s) {', '/* Anti-aliasing (glAntialias)'),
        fn('lmFoldLegacySettings(s) {', '/* "Inactive unit keeps moving"'), fn('lmFoldMbInactive(s) {', '/* Whether a multibox player'),
        fn('lmMbInactiveMoves() {', '/* The HUD editor'), fn('lmFoldClickFollow(s) {', '/* Performance mode, its automatic')];
    const impLoop = cut(og, '                    var _impS = importValue.ogarioSettings;', "                if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioThemeSettings')");
    const liveCut = cut(og, '        _lmImportLive(v, sel, backup, touched, failed) {', '        _lmImportCommandsLive() {');
    const liveSrc = liveCut.slice(0, liveCut.lastIndexOf('return need;')) + 'return need; }';
    check('inactive players import: the real fold, import loop and live import found', helpers.every((h) => h.length > 0) && impLoop.length > 0 && liveSrc.length > 100);
    const run = (old) => {
        const c = { window: {}, clearTimeout: () => { }, JSON, Object, Number, String, Math, Array };
        c.window.localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
        vm.createContext(c);
        vm.runInContext('var defaultmapsettings = { mbInactive: "move", showMass: true, massFormat: 2, shortMass: true };\n' +
            'var LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
            'var LM_SETTINGS_SCHEMA = { massFormat: { range: [1, 3, 1] }, mbInactive: { choices: ["move", "stay"] } };\n' + helpers.join('\n') + '\n' +
            'this.imp = function (importValue) {\n' + impLoop.replace(/\}\s*$/, '') + '\n};\n' +
            'this.app = { ' + liveSrc + ', saveSettings() { },\n' +
            ' setSettings(id, checked) { checked = lmSettingValue(id, checked); if (checked === undefined || !defaultmapsettings.hasOwnProperty(id)) return; defaultmapsettings[id] = checked; } };', c);
        const v = { ogarioSettings: Object.assign({ showMass: false }, old) };
        c.imp(v);
        c.app._lmImportLive(v, (k) => k === 'ogarioSettings', {}, []);
        const d = c.defaultmapsettings;
        return [d.mbInactive, c.lmMbInactiveMoves(), 'multiKeepMoving' in d || 'mbFreeze' in d, d.showMass].join();
    };
    check('live import of an old export, both switches on: Stay still at once, the old keys not in the game', run({ multiKeepMoving: true, mbFreeze: true }) === 'stay,false,false,false', run({ multiKeepMoving: true, mbFreeze: true }));
    check('live import of an old export, Keep moving off: Stay still at once', run({ multiKeepMoving: false, mbFreeze: false }) === 'stay,false,false,false', run({ multiKeepMoving: false }));
    check('live import of an old export, the shipped pair: Keep moving', run({ multiKeepMoving: true, mbFreeze: false }) === 'move,true,false,false', run({ multiKeepMoving: true, mbFreeze: false }));
    check('live import of a new export (Stay still): applied at once', run({ mbInactive: 'stay' }) === 'stay,false,false,false', run({ mbInactive: 'stay' }));
}

/* Legend Mod settings */
const setSrc = cut(lmx, '    var IMPORT_LIVE_KEYS = ', '    /* ---- import (saveLegendJSONAPI)');
const impUsSrc = cut(lmx, '    function importUserscripts(ls) {', '    /* ---- import (saveLegendJSONAPI)');
check('LMexpress: _lmImportSet found', setSrc.length > 0);
const store = { gamemode: ':ffa', note1: 'old', languagemod: '1' }, langs = [];
const w = { _lmImportReload: [] };
const lc = {
    window: w, String, Array,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    $: () => ({ length: 0 }),
    changeModLanguage() { }
};
w.LMi18n = { setLang: n => langs.push(n) };
vm.createContext(lc);
vm.runInContext(setSrc + '\nthis._lmImportSet = importSet;', lc);
lc._lmImportSet('gamemode', ':experimental');
lc._lmImportSet('previousnickname', 'Me');
check('Legend: memory keys need no reload', w._lmImportReload.length === 0 && store.gamemode === ':experimental');
lc._lmImportSet('note1', 'old');
check('Legend: an unchanged value is nothing', w._lmImportReload.length === 0);
lc._lmImportSet('note1', 'new');
lc._lmImportSet('minimapbckimg', '');
check('Legend: a changed key read at load offers Reload; empty over nothing is no change', JSON.stringify(w._lmImportReload) === '["note1"]', w._lmImportReload);
lc._lmImportSet('languagemod', '5');
check('Legend: the language switches at once, no Reload for it', JSON.stringify(langs) === '["5"]' && w._lmImportReload.indexOf('languagemod') === -1);
{
    const asked = [];
    let answer = false;
    lc.Object = Object;
    lc.confirm = (m) => { asked.push(m); return answer; };
    vm.runInContext('this._lmImportWebhooks = importWebhooks;', lc);
    store.discwebhook1 = 'https://discord.com/api/webhooks/1/mine';
    lc._lmImportWebhooks({ discwebhook1: 'https://discord.com/api/webhooks/2/other' });
    check('Legend: an imported Discord webhook is asked about, Cancel keeps mine', asked.length === 1 && store.discwebhook1 === 'https://discord.com/api/webhooks/1/mine', asked);
    answer = true;
    lc._lmImportWebhooks({ discwebhook1: 'https://discord.com/api/webhooks/2/other', discwebhook2: '' });
    check('Legend: OK imports the webhook', asked.length === 2 && store.discwebhook1 === 'https://discord.com/api/webhooks/2/other');
    lc._lmImportWebhooks({ discwebhook1: 'https://discord.com/api/webhooks/2/other' });
    check('Legend: an unchanged webhook is not asked about', asked.length === 2);
}
check('Legend: new user scripts offer Reload',/localStorage\.setItem\('UserscriptEnabled' \+ slot, '1'\);\s*\}\);\s*\/\* a user script runs when the page loads: the import offers a Reload \*\/\s*if \(Array\.isArray\(window\._lmImportReload\)\) window\._lmImportReload\.push\('userscripts'\);/.test(impUsSrc));
check('Legend: the list starts with each Legend Mod import, none without it', /window\._lmImportReload = \[\];\s*if \(typeof window\.saveLegendJSONAPI === 'function'\) window\.saveLegendJSONAPI\(\);/.test(lmx) && /window\._lmImportReload = null;\s*\$\('#import-settings-btn'\)\.click\(\);/.test(lmx));

/* an import that changes anti-aliasing gives one message: the import's Reload notice names it
 * (need), setSettings's own "reload for anti-aliasing" toast is not shown during the import.
 * The real _lmImportLive and the real glAntialias case of setSettings run here. */
{
    const liveCut = cut(og, '        _lmImportLive(v, sel, backup, touched, failed) {', '        _lmImportCommandsLive() {');
    const liveSrc = liveCut.slice(0, liveCut.lastIndexOf('return need;')) + 'return need; }';
    const caseSrc = cut(og, "                    case 'glAntialias':", '                        break;').replace("case 'glAntialias':", '');
    const toasts = [];
    const c2 = {
        window: {}, toasts, clearTimeout: () => { },
        toastr: { info: (t) => toasts.push(t) },
        lmT: (k) => k, lmGlAAPending: () => true, lmGlAAState: () => 'reload',
        defaultmapsettings: { glAntialias: true, jellyPhisycs: true }
    };
    c2.window.toastr = c2.toastr; c2.window.lmGlAAPending = c2.lmGlAAPending;
    c2.window.localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
    vm.createContext(c2);
    vm.runInContext('this.app = { ' + liveSrc + ', saveSettings() { },' +
        ' setSettings(id, checked) { var _lmSame = defaultmapsettings[id] === checked; defaultmapsettings[id] = checked; if (id === "glAntialias") {' + caseSrc + '} } };', c2);
    check('live import: the real methods found', liveSrc.length > 100 && caseSrc.indexOf('aaReload') > 0);
    const need = c2.app._lmImportLive({ ogarioSettings: { glAntialias: false, jellyPhisycs: false } }, k => k === 'ogarioSettings', {}, []);
    check('live import: anti-aliasing changed gives the Reload notice only, no second toast', need.indexOf('glAntialias') !== -1 && toasts.length === 0 &&
        c2.defaultmapsettings.glAntialias === false && c2.defaultmapsettings.jellyPhisycs === false && !c2.app._lmImporting, { need, toasts });
    c2.app.setSettings('glAntialias', true);
    check('switch after an import: the anti-aliasing toast is shown again', toasts.length === 1 && toasts[0] === 'game1.perf.aaReload', toasts);
    /* a setting whose setSettings throws, an eye button callback that throws, an anti-aliasing the
     * GPU refused: named as not applied (they were swallowed and the import said "done") */
    c2.defaultmapsettings.streamMode = false; c2.defaultmapsettings.glAntialias = false;
    c2.window.lmGlAAState = () => 'refused';
    vm.runInContext('var _realSet = app.setSettings; app.setSettings = function (id, v) { if (id === "jellyPhisycs") throw new Error("x"); return _realSet.call(this, id, v); };' +
        ' app.setStreamMode = function () { throw new Error("y"); };', c2);
    const failed = [];
    const need2 = c2.app._lmImportLive({ ogarioSettings: { glAntialias: true, jellyPhisycs: true, streamMode: true } }, k => k === 'ogarioSettings', {}, [], failed);
    check('live import: a setting that throws and a callback that throws are named (and offered a Reload), a refused anti-aliasing named without Reload',
        failed.slice().sort().join() === 'glAntialias,jellyPhisycs,streamMode' && need2.indexOf('jellyPhisycs') !== -1 && need2.indexOf('streamMode') !== -1 && need2.indexOf('glAntialias') === -1 &&
        c2.defaultmapsettings.jellyPhisycs === true && c2.defaultmapsettings.streamMode === true, { failed, need2 });
    /* the real _lmImportDone: a warning naming them, never "done" */
    const doneSrc = cut(og, '        _lmImportDone(need, failed) {', '        restoreSettings() {');
    const shown = [];
    const c3 = {
        toastr: { warning: (t) => shown.push(['warning', t]), info: (t) => shown.push(['info', t]), success: (t) => shown.push(['success', t]) },
        _lmG1tag: (tag, k, v) => k + (v ? ':' + v.join() : ''), _lmTH: (k) => k, lmSettingNames: (a) => a.join('+'),
        $: () => ({ off() { return this; }, on() { return this; } }), window: {}, document: {}
    };
    vm.createContext(c3);
    vm.runInContext('this.app = { ' + doneSrc + ' };', c3);
    c3.app._lmImportDone(['jellyPhisycs'], ['jellyPhisycs']);
    c3.app._lmImportDone([], ['glAntialias']);
    c3.app._lmImportDone([], []);
    check('import done: failures warned by name (with the Reload notice when a reload helps), "done" only without them',
        doneSrc.length > 0 && JSON.stringify(shown.map(x => x[0])) === '["warning","info","warning","success"]' && shown[0][1] === 'pkg.hor9w.importNotApplied:jellyPhisycs' && shown[2][1] === 'pkg.hor9w.importNotApplied:glAntialias', shown);
}

console.log(fail ? fail + ' failed' : 'all import checks passed');
process.exit(fail ? 1 : 0);
