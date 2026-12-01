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
/* the import toasts escape with the engine's _lmG1e (stats/history-badges.js; here without its owner module, with the same output) */
const g1e = (/^function _lmG1e\(s\) \{.*$/m.exec(og) || [''])[0];
check('_lmG1e found', g1e.length > 0);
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
check('import: anti-aliasing, gamepad, voice and the director offer Reload when they changed', imp.includes("need.push('glAntialias')") &&
    imp.includes("['lmGamepad', 'prefix', 'lang', 'lm-director', 'lm-director-bookmarks'].forEach(function (k) { if (changed(k)) need.push(k); });"));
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
 * (lmMbInactiveMoves, lmMbInactiveMode); the old keys never reach the game */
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
            'var LM_SETTINGS_SCHEMA = { massFormat: { range: [1, 3, 1] }, mbInactive: { choices: ["target", "move", "stay"] } };\n' + helpers.join('\n') + '\n' +
            'this.imp = function (importValue) {\n' + impLoop.replace(/\}\s*$/, '') + '\n};\n' +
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
/* S3: an export from a device that never chose a language or played on a server carried
 * languagemod '' and lastIP '0.0.0.0:0': the import kept this device's */
store.lastIP = '1.2.3.4:443';
lc._lmImportSet('languagemod', '');
lc._lmImportSet('lastIP', '0.0.0.0:0');
lc._lmImportSet('lastIP', '');
check('Legend: an empty language and the last-server placeholder do not overwrite the device value', store.languagemod === '5' && store.lastIP === '1.2.3.4:443' && JSON.stringify(langs) === '["5"]', { store, langs });
w.LMi18n.code = (x) => (/^(?:[1-9]|1[0-6])$/.test(String(x)) ? 'xx' : null);
lc._lmImportSet('languagemod', '99');
lc._lmImportSet('languagemod', '7');
check('Legend: the language is checked with the i18n code check', store.languagemod === '7' && JSON.stringify(langs) === '["5","7"]', { store, langs });
delete w.LMi18n.code;
{
    const io = cut(lmx, '    var SIMPLE_KEYS = [', '    /* ---- helpers') + cut(lmx, '    /* ---- export (parseLegendJSONAPI)', '    /* ---- import helpers');
    const st = { languagemod: 'null', gamemode: ':ffa', note2: '' };
    const ec = { localStorage: { getItem: k => (k in st ? st[k] : null) } };
    vm.createContext(ec);
    vm.runInContext(io + '\nthis.exp = parseLegendJSON;', ec);
    const out = ec.exp({}).legendSettings;
    check('Legend export: keys never stored are left out (no empty language, no 0.0.0.0:0), stored ones kept, an empty stored one too', io.length > 0 &&
        JSON.stringify(out) === JSON.stringify({ previousMode: ':ffa', note2: '' }), out);
}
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
check('Legend: new user scripts offer Reload',/txSet\('UserscriptEnabled' \+ slot, [^;]*\);\s*\}\);[^]{0,400}?if \(!changed\.length\) return;\s*\/\* a user script runs when the page loads: the import offers a Reload \*\/\s*if \(Array\.isArray\(window\._lmImportReload\)\) window\._lmImportReload\.push\('userscripts'\);/.test(impUsSrc));
check('Legend: the list starts with each Legend Mod import, none without it', /window\._lmImportReload = \[\];[\s\S]{0,200}?if \(typeof window\.saveLegendJSONAPI === 'function' && window\.saveLegendJSONAPI\(\) === false\) \{ window\._lmImportReload = null; return; \}/.test(lmx) && /window\._lmImportReload = null;\s*\$\('#import-settings-btn'\)\.click\(\);/.test(lmx));
/* S4: the Legend Mod part is written in the import's transaction. A full storage rolls it back with
 * the storage-full error (and the main import does not run); once written, the main import takes
 * its backup, so a failure of the main import rolls back the Legend Mod keys too (user scripts
 * switched on included) and "all changes rolled back" is true. The real saveLegendJSON and the real
 * importSettings run here. */
{
    const io = cut(lmx, '    var SIMPLE_KEYS = [', '    /* ---- helpers') + cut(lmx, '    var IMPORT_LIVE_KEYS = ', '    /* ---- namespace registration');
    const mk = (init, full) => {
        const st = Object.assign({}, init);
        const quota = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; return e; };
        return { st, getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { if (k === full) throw quota(); st[k] = String(v); }, removeItem: k => { delete st[k]; } };
    };
    const boot = (ls, legend) => {
        const shown = [], langs = [];
        const c = { localStorage: ls, String, Object, Array, confirm: () => true, $: () => ({ length: 0 }) };
        c.window = { LegendJSON: { legendSettings: legend }, _lmImportReload: [], toastr: { error: (m) => shown.push(m) }, _lmG1tag: (t, k, v) => k + ':' + v.join(), LMi18n: { setLang: n => langs.push(n) } };
        vm.createContext(c);
        vm.runInContext(io + '\nthis._save = saveLegendJSON; this._takeTx = importTx; this._switchOff = importSwitchOff;', c);
        return { c, shown, langs };
    };
    const legend = { languagemod: '3', note1: 'new', note3: 'big', Userscript1: 'alert(1)' };
    let ls = mk({ languagemod: '1', note1: 'old' }, 'note3');
    let b = boot(ls, legend);
    const r = b.c._save();
    check('S4: storage full in the Legend Mod part: rolled back, the storage-full error shown, the language kept', io.length > 0 && r === false &&
        JSON.stringify(ls.st) === JSON.stringify({ languagemod: '1', note1: 'old' }) && b.shown.join() === 'game1.import.fullRolledBack:note3' && !b.langs.length && b.c._takeTx() === null, { r, st: ls.st, shown: b.shown, langs: b.langs });
    ls = mk({ languagemod: '1', note1: 'old' });
    b = boot(ls, legend);
    const ok = b.c._save(), t = b.c._takeTx();
    check('S4: written: the language is not switched yet, the main import gets it and the backup (user script and its switch included), once', ok === true && !b.langs.length && t && t.lang === '3' &&
        !!t && t.backup.note1 === 'old' && t.backup.languagemod === '1' && t.backup.Userscript1 === null && t.backup.UserscriptEnabled1 === null && t.touched.indexOf('UserscriptEnabled1') !== -1 &&
        b.c._takeTx() === null, t);
    /* MS-2: a user script's switch and name travel with the export: a script turned off on one
     * device stays off on the other, names kept; an older export (no switch) still turns it on */
    {
        const exSrc = cut(lmx, '    /* ---- export (parseLegendJSONAPI)', '    /* ---- import helpers');
        const ec = { localStorage: mk({ Userscript1: '', Userscripttexture1: 'one()', UserscriptEnabled1: '1', Userscripttext11: 'My HUD',
            Userscript2: '', Userscripttexture2: 'two()', UserscriptEnabled2: '0', Userscripttext12: 'Old bot' }) };
        vm.createContext(ec);
        vm.runInContext(cut(lmx, '    var SIMPLE_KEYS = [', '    /* ---- helpers') + exSrc + '\nthis.exp = parseLegendJSON;', ec);
        const file = ec.exp({}).legendSettings;
        const lsU = mk({});
        boot(lsU, file).c._save();
        check('MS-2: export and import keep a script off, the other on, and both names', exSrc.length > 0 && file.UserscriptEnabled2 === '0' &&
            lsU.st.UserscriptEnabled1 === '1' && lsU.st.UserscriptEnabled2 === '0' && lsU.st.Userscripttexture2 === 'two()' &&
            lsU.st.Userscripttext11 === 'My HUD' && lsU.st.Userscripttext12 === 'Old bot', lsU.st);
        const lsO = mk({});
        boot(lsO, { Userscripttexture3: 'three()' }).c._save();
        check('MS-2: an older export without the switch still turns the imported script on', lsO.st.UserscriptEnabled3 === '1', lsO.st);
    }
    /* R8-4: a switch the file has off turns off a slot whose code is unchanged too (a running plugin
     * stops as in the Plugins view; no Reload for it), a switch on there does not turn one on; a
     * declined import of the scripts leaves the names of the slots as they were */
    {
        const lsK = mk({ Userscripttexture1: 'one()', UserscriptEnabled1: '1', Userscripttexture2: 'two()', UserscriptEnabled2: '0', Userscripttext11: 'Mine' });
        const bK = boot(lsK, { Userscripttexture1: 'one()', UserscriptEnabled1: '0', Userscripttexture2: 'two()', UserscriptEnabled2: '1', Userscripttext11: 'Theirs' });
        const stopped = [];
        bK.c.window.LMPlugins = { setEnabled: (n, on) => { stopped.push(n + ':' + on); } };
        const okK = bK.c._save();
        /* R9-2: the plugin stops once the main import is written (importTx hands the slot over), not
         * while the part is written: a rolled-back import left the switch on and the plugin stopped */
        const stoppedEarly = stopped.join(), tK = bK.c._takeTx();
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
    /* an error that is not a full storage rolls the part back with its own message, not "storage full" */
    {
        const lsB = mk({ languagemod: '1', note1: 'old' });
        lsB.setItem = ((set) => (k, v) => { if (k === 'note3') throw new TypeError('not a storage error'); set(k, v); })(lsB.setItem);
        const bb = boot(lsB, legend);
        const err = console.error; console.error = () => { };
        const rB = bb.c._save();
        console.error = err;
        check('S4: another error in the Legend Mod part: rolled back, "import failed" (not "storage full"), language kept', rB === false &&
            JSON.stringify(lsB.st) === JSON.stringify({ languagemod: '1', note1: 'old' }) && bb.shown.join() === 'game1.import.failedRolledBack:' && !bb.langs.length, { st: lsB.st, shown: bb.shown });
    }
    /* the main import fails (storage full at ogarioCommands): the Legend Mod keys go back too */
    const impM = cut(og, '        importSettings() {', '        /* Import without a reload');
    const shown = [];
    const c = { JSON, Object, Array, clearTimeout() { }, toastr: { error: (m) => shown.push(m) }, _lmG1tag: (t, k, v) => k + ':' + (v || []).join(),
        lmFoldLegacySettings() { }, lmSettingValue: (k, v) => v, lmThemeValue: (k, v) => v, lmImportExtras() { } };
    c.$ = (sel) => ({ blur() { }, val: () => '{"ogarioCommands":{"a":"b"}}', prop: () => sel === '#import-ogarioCommands', text(t) { return { html: () => t }; } });
    const switched = [], offs = [];
    t.off = [4];
    c.window = { localStorage: ls, LM: { settings: { importTx: () => t, importLanguage: (n) => switched.push(n), importSwitchOff: (o) => offs.push(o.join()) } } };
    const full = ls.setItem; ls.setItem = (k, v) => { if (k === 'ogarioCommands') throw new Error('QuotaExceededError'); full(k, v); };
    vm.createContext(c);
    vm.runInContext(g1e + '\nthis.app = { ' + impM.slice(0, impM.lastIndexOf('},') + 1) + ' };', c);
    c.app.importSettings();
    check('S4: the main import fails: the Legend Mod part is rolled back too ("all changes rolled back" is true)', impM.length > 0 &&
        JSON.stringify(ls.st) === JSON.stringify({ languagemod: '1', note1: 'old' }) && shown.join() === 'game1.import.fullRolledBack:ogarioCommands', { st: ls.st, shown });
    check('S4: the main import fails: the UI language stays (not switched to the rolled-back one)', switched.length === 0, switched);
    check('R9-2: the main import fails: the plugin of a slot it switched off keeps running (its switch is back on)', offs.length === 0, offs);
    /* the main import succeeds: the language of the Legend Mod part is switched once */
    ls.setItem = full;
    c.app._lmImportLive = () => []; c.app._lmImportDone = () => { };
    c.window._lmImportReload = null;
    c.app.importSettings();
    check('S4: the main import is written: the language switches once', switched.join() === '3' && ls.st.ogarioCommands === '{"a":"b"}', { switched, st: ls.st });
    check('R9-2: the main import is written: the plugin of a slot it switched off stops, once', offs.join('|') === '4', offs);
}

/* a double click on Import (settings-ui.js LegendSettingsImport twice within its 100 ms timer): the
 * Legend Mod part was written twice, the second transaction replaced the first (its backup held the
 * values just imported), so the language did not switch, the plugins were not stopped, no Reload
 * was offered and the main import ran twice. The real settings-io.js and settings-ui.js run here. */
{
    const ioSrc = cut(lmx, '    if (window._lmSettingsIOLoaded) return;', '    /* ---- backward-compat window globals');
    const uiSrc = cut(lmx, '    if (window._lmSettingsUILoaded) return;', '    LM.settings.initUI');
    const st = { languagemod: '1', note1: 'old', Userscripttexture2: 'two()', UserscriptEnabled2: '1' };
    const timers = [], langs = [], stopped = [], runs = [];
    let file = { legendSettings: { languagemod: '7', note1: 'new', Userscripttexture2: 'two()', UserscriptEnabled2: '0' } };
    let handler = true;
    const c = { String, Object, Array, JSON, console, confirm: () => true };
    c.window = c;
    c.localStorage = { getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); }, removeItem: k => { delete st[k]; } };
    c.setTimeout = (f) => { timers.push(f); return timers.length; };
    c.document = { getElementById: () => ({ value: JSON.stringify(file) }) };
    c.LMi18n = { setLang: n => langs.push(n), code: v => /^\d+$/.test(v) };
    c.LMPlugins = { setEnabled: (k, on) => stopped.push(k + ':' + on) };
    /* the main import (app-menu.js importSettings) takes the part's transaction first thing */
    c.$ = (sel) => ({ length: 0, click() {
        if (sel !== '#import-settings-btn' || !handler) return;
        const t = c.LM.settings.importTx();
        runs.push(t);
        if (t && typeof t.lang === 'string') c.LM.settings.importLanguage(t.lang);
        if (t && t.off.length) c.LM.settings.importSwitchOff(t.off);
    } });
    vm.createContext(c);
    vm.runInContext('(function () {\n' + ioSrc + '\nwindow.saveLegendJSONAPI = saveLegendJSON;\n})();\n(function () {\n' + uiSrc + '\nwindow._imp = LegendSettingsImport;\n})();', c);
    const sw = { isChecked: () => true };
    c._imp(sw); c._imp(sw);
    const timersAfterClicks = timers.length;
    timers.splice(0).forEach(f => f());
    check('double click on Import: one import, the language switched, the plugin stopped, Reload offered, the old values backed up',
        ioSrc.length > 0 && uiSrc.length > 0 && timersAfterClicks === 1 && runs.length === 1 && JSON.stringify(langs) === '["7"]' && JSON.stringify(stopped) === '["2:false"]' &&
        Array.isArray(c._lmImportReload) && c._lmImportReload.indexOf('note1') !== -1 && !!runs[0] && runs[0].backup.languagemod === '1' && runs[0].backup.note1 === 'old',
        { timersAfterClicks, runs, langs, stopped, reload: c._lmImportReload });
    /* the part written again while its transaction waits: nothing written over it */
    c.LegendJSON = { legendSettings: { languagemod: '9' } };
    const w1 = c.LM.settings.saveLegendJSON();
    c.LegendJSON = { legendSettings: { languagemod: '3' } };
    const w2 = c.LM.settings.saveLegendJSON(), t2 = c.LM.settings.importTx();
    check('saveLegendJSON while a transaction waits: not written again (the first one\'s backup and language kept)', w1 === true && w2 === true && st.languagemod === '9' &&
        !!t2 && t2.lang === '9' && t2.backup.languagemod === '7', { st, t2 });
    /* an import whose main import did not take the transaction (no import ran): the timer drops it,
     * so the next import is written */
    handler = false;
    file = { legendSettings: { languagemod: '4' } };
    c._imp(sw);
    timers.splice(0).forEach(f => f());
    handler = true;
    file = { legendSettings: { languagemod: '5' } };
    c._imp(sw);
    timers.splice(0).forEach(f => f());
    check('an import no main import took does not block the next one', st.languagemod === '5' && langs[langs.length - 1] === '5', { st, langs });
    /* R11-1: a userscript calls the public saveLegendJSONAPI() and no main import follows: the next
     * Import button import writes its file and its main import takes the new transaction */
    c.LegendJSON = { legendSettings: { note1: 'script' } };
    const ws = c.saveLegendJSONAPI();
    file = { legendSettings: { languagemod: '6', note1: 'file' } };
    runs.length = 0;
    c._imp(sw);
    timers.splice(0).forEach(f => f());
    check('R11-1: a direct saveLegendJSONAPI() no main import took does not keep the next import from being written',
        ws === true && st.note1 === 'file' && st.languagemod === '6' && runs.length === 1 && !!runs[0] && runs[0].lang === '6' &&
        runs[0].backup.note1 === 'script' && langs[langs.length - 1] === '6', { st, runs, langs });
    /* R12-2: the same with the Legend Mod switch off: the main import alone runs and takes no stale
     * transaction (no rollback of the script's write, no language switch or plugin stop of its own) */
    c.LegendJSON = { legendSettings: { languagemod: '8', note1: 'script2' } };
    const ws2 = c.saveLegendJSONAPI();
    runs.length = 0;
    const langsBefore = langs.length;
    c._imp({ isChecked: () => false });
    timers.splice(0).forEach(f => f());
    check('R12-2: with the Legend Mod switch off, an import after a direct saveLegendJSONAPI() gets no stale transaction',
        ws2 === true && runs.length === 1 && runs[0] === null && langs.length === langsBefore && st.note1 === 'script2', { runs, langs, st });
}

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

/* A5: an import that changes the profile count or "Maximum Multibox players" keeps the imported
 * player profiles and Multibox players' profiles: setProfileCount / the multiboxAmount case of
 * setSettings saved this device's over them before _lmImportProfilesLive and the slots block read
 * them. The real setSettings, _lmImportLive, setProfile, _lmMbSlotsLoad, ensureMbSlots,
 * _lmFitProfiles and setProfileCount run here; _lmImportProfilesLive records what it would load. */
{
    const J = JSON.stringify;
    const blk = (start) => { const i = og.indexOf(start); if (i < 0) return ''; for (let k = og.indexOf('{', i), d = 0; k < og.length; k++) { if (og[k] === '{') d++; else if (og[k] === '}' && !--d) return og.slice(i, k + 1); } return ''; };
    const mcut = (a, b) => { const t = cut(og, a, b); return t.slice(0, t.lastIndexOf('},') + 1); };
    const evA = og.indexOf('/* LMEvents: hooks'), ev = og.slice(evA, og.indexOf('window.OgVer', evA));
    const rls = cut(og, 'function readLocalStorageJSON(key, fallbackValue) {', '/* ─── Persistent Skin & Audio Storage');
    const meth = [mcut('        setSettings(id, checked) {', "        /* A setting's switch (and its Switchery"), mcut('        _lmImportLive(v, sel, backup, touched, failed) {', '        _lmImportCommandsLive() {')]
        .concat(['        setProfile() {', '        _lmMbSlotsLoad(adopt) {', '        ensureMbSlots() {', '        syncFromMbSlots() {', '        eraseProfileboxShadow() {',
            '        setProfileboxShadow() {', '        _lmFitProfiles(n) {', '        setProfileCount() {'].map(blk)).join(',\n');
    const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
    /* this device: 15 profiles "device<i>" (one hidden), 2 players max, P1 0 / P2 1; the import
     * writes its keys (as importSettings does), then _lmImportLive applies them */
    const runImp = (settings, impProfiles, impSlots) => {
        const ls = mem();
        const c = { console: { log() { }, warn() { }, error: console.error }, Math, Date, JSON, Object, Array, Number, Map, Set, parseInt, isFinite, localStorage: ls, setTimeout() { }, clearTimeout() { } };
        c.window = c; vm.createContext(c);
        vm.runInContext(cut(og, 'var themePresets = {', 'var defaultSettings = {'), c);
        vm.runInContext(cut(og, 'var defaultSettings = {', 'cimg2 = new Image;'), c);
        vm.runInContext(cut(og, 'var defaultmapsettings = {', '/* ─── §3.3 profiles'), c);
        vm.runInContext(ev, c);
        vm.runInContext(rls + '\nvar ogario = {}; var LM = {}; window.legendmod = LM; defaultmapsettings.profileNumber = 15; defaultmapsettings.multiboxAmount = 2;\n' +
            'var profiles = []; for (var i = 0; i < 15; i++) profiles.push({ nick: "device" + i, clanTag: "", skinURL: "", color: "#111" });\n' +
            'function $(sel) { var o = { length: 0, val: function () { return o; }, text: function () { return o; }, colorpicker: function () { return o; }, removeClass: function () { return o; }, addClass: function () { return o; }, css: function () { return o; }, closest: function () { return o; }, remove: function () { return o; }, append: function () { return o; } }; return o; }\n' +
            'var application = window.application = { selectedProfile: 0, selectedOldProfile: 1, mbSlots: [], _lmSliderCb: { profileNumber: "setProfileCount", multiboxAmount: null }, _lmOptionUi() { }, _lmSliderKnob() { }, setSkinPreview() { }, profiling() { },\n' +
            ' _lmImportProfilesLive() { window._seen = localStorage.getItem("ogarioPlayerProfiles"); window._seenExtra = localStorage.getItem("ogarioPlayerProfilesExtra"); },\n' +
            ' saveSettings(v, k) { localStorage.setItem(k, JSON.stringify(v)); },\n' + meth + ' };', c);
        const a = c.application;
        ls.setItem('ogarioPlayerProfiles', J(c.profiles));
        ls.setItem('ogarioPlayerProfilesExtra', J([{ nick: 'deviceHidden' }]));
        ls.setItem('ogarioSelectedProfile', '0'); ls.setItem('ogarioSelectedOldProfile', '1');
        a.setProfile();
        const imp = { ogarioSettings: settings }, touched = [], backup = {};
        const put = (k, t) => { if (!(k in backup)) { backup[k] = ls.getItem(k); touched.push(k); } if (t === null) ls.removeItem(k); else ls.setItem(k, t); };
        put('ogarioSettings', J(settings));
        if (impProfiles) { imp.ogarioPlayerProfiles = impProfiles; put('ogarioPlayerProfiles', J(impProfiles)); put('ogarioPlayerProfilesExtra', null); }
        if (impSlots) { imp.lmMbProfileSlots = impSlots; put('lmMbProfileSlots', J(impSlots)); }
        const failed = [];
        a._lmImportLive(imp, k => k === 'ogarioSettings' || (k === 'ogarioPlayerProfiles' && !!impProfiles), backup, touched, failed);
        return { seen: c._seen ? JSON.parse(c._seen) : null, extra: c._seenExtra, slots: ls.getItem('lmMbProfileSlots'), sel: [a.selectedProfile, a.selectedOldProfile], failed };
    };
    const impP = (n) => { const o = []; for (let i = 0; i < n; i++) o.push({ nick: 'imported' + i, clanTag: '', skinURL: 'https://x/' + i + '.png', color: '#222' }); return o; };
    const r1 = runImp({ profileNumber: 30 }, impP(30));
    check('live import, profile count 15 -> 30 with the profiles: the imported 30 are loaded, not this device\'s', meth.indexOf('setProfileCount() {') > 0 && !!r1.seen && r1.seen.length === 30 &&
        r1.seen[0].nick === 'imported0' && r1.seen[29].nick === 'imported29' && r1.extra === null && !r1.failed.length, r1.seen && r1.seen.slice(0, 2).map(p => p.nick).concat([r1.extra]));
    const r2 = runImp({ profileNumber: 10 }, impP(10));
    check('    ... profile count 15 -> 10: the imported 10 loaded, this device\'s cut ones not kept as hidden profiles', !!r2.seen && r2.seen.length === 10 && r2.seen[0].nick === 'imported0' && r2.extra === null,
        r2.seen && [r2.seen.length, r2.seen[0].nick, r2.extra]);
    const r3 = runImp({ multiboxAmount: 4 }, null, { v: 1, slots: [5, 6, 7, 8] });
    check('live import, "Maximum Multibox players" 2 -> 4 with the players\' profiles: P1..P4 as imported, the pair follows', r3.slots === '{"v":1,"slots":[5,6,7,8]}' && J(r3.sel) === '[5,6]', r3);
    const r4 = runImp({ multiboxAmount: 4, profileNumber: 30 }, impP(30), { v: 1, slots: [20, 21, 22, 23] });
    check('    ... with the profile count 15 -> 30 too: slots on the new profiles (20..23) kept, the imported profiles loaded', r4.slots === '{"v":1,"slots":[20,21,22,23]}' && J(r4.sel) === '[20,21]' &&
        !!r4.seen && r4.seen[0].nick === 'imported0', r4);
}

/* M9: an import with other sound URLs (messageSound, commandSound, virusSoundurl) loads them and
 * shows them in their boxes. The real setSettings and _lmOptionUi run here. */
{
    const mcut = (a, b) => { const t = cut(og, a, b); return t.slice(0, t.lastIndexOf('},') + 1); };
    const meth = [mcut('        setSettings(id, checked) {', "        /* A setting's switch (and its Switchery"), mcut("        _lmOptionUi(key) {", '        profiling() {')].join(',\n');
    const c = { console: { log() { }, warn() { }, error: console.error }, Math, Date, JSON, Object, Array, Number, parseInt, isFinite, setTimeout() { }, clearTimeout() { } };
    c.window = c; vm.createContext(c);
    vm.runInContext(cut(og, 'var defaultmapsettings = {', '/* ─── §3.3 profiles'), c);
    const box = (id) => ({ id, tagName: 'INPUT', type: 'text', value: '' });
    const els = { messageSound: box('messageSound'), commandSound: box('commandSound'), virusSoundurl: box('virusSoundurl') };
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

/* S5: an older export's places of the stats line (statsPosition / fpsAtTop / statsAtCenter) and the
 * chat notices (theme chatPos) go into the HUD layout (lmHudAdoptOld, as the load does), after the
 * import's HUD layouts were read again (_lmImportLive), and only for the parts imported; its old
 * Rounded / Square HUD button (MAINBTBtn) becomes the theme's Rounded corners when the theme has none.
 * The real importSettings runs here. */
{
    const impM = cut(og, '        importSettings() {', '        /* Import without a reload');
    const run = (text, checked) => {
        const order = [], st = {};
        const c = { order, JSON, Object, Array, clearTimeout() { }, toastr: { error() { } }, _lmG1tag: (t, k) => k,
            lmFoldLegacySettings() { }, lmSettingValue: (k, v) => (k === 'showMass' ? v : undefined), lmThemeValue: (k, v) => (k === 'chatPos' ? undefined : v), lmImportExtras() { },
            lmHudAdoptOld: (s, theme) => { order.push('adopt ' + (theme ? 'theme ' + s.chatPos : 'settings ' + s.statsPosition)); return true; } };
        c.$ = (sel) => ({ blur() { }, val: () => text, prop: () => checked.indexOf(sel.replace('#import-', '')) !== -1 });
        c.window = { localStorage: { getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); }, removeItem: k => { delete st[k]; } } };
        vm.createContext(c);
        vm.runInContext(g1e + '\nthis.app = { ' + impM.slice(0, impM.lastIndexOf('},') + 1) + ',\n' +
            ' _lmImportLive(v) { order.push("live " + JSON.stringify(v.ogarioThemeSettings || null)); return []; }, _lmImportDone() { } };', c);
        c.app.importSettings();
        return { order, st };
    };
    const old = JSON.stringify({ ogarioSettings: { showMass: true, statsPosition: 'bottom' }, ogarioThemeSettings: { chatPos: 'topright', hudRadius: 4 }, legendSettings: { MAINBTBtn: 'false' } });
    let r = run(old, ['ogarioSettings', 'ogarioThemeSettings']);
    check('S5: old stats and chat places adopted into the HUD layout after the live import; the old square HUD button becomes Rounded corners off', impM.length > 0 &&
        r.order.join('|') === 'live {"hudRadius":4,"hudRoundedCorners":false}|adopt settings bottom|adopt theme topright' && JSON.parse(r.st.ogarioThemeSettings).hudRoundedCorners === false, r);
    r = run(old, ['ogarioThemeSettings']);
    check('S5: a part not imported adopts nothing of it', r.order.join('|') === 'live {"hudRadius":4,"hudRoundedCorners":false}|adopt theme topright', r);
    r = run(JSON.stringify({ ogarioThemeSettings: { hudRoundedCorners: true }, legendSettings: { MAINBTBtn: 'false' } }), ['ogarioThemeSettings']);
    check('S5: a theme with Rounded corners keeps it (the old button is not folded over it)', JSON.parse(r.st.ogarioThemeSettings).hudRoundedCorners === true, r);
}

/* Modules that keep their stored data in memory read what the import wrote again (the real
 * _lmImportLive): their next save wrote the old values back (S1 notification prefs, S2 HUD layouts) */
{
    const liveCut = cut(og, '        _lmImportLive(v, sel, backup, touched, failed) {', '        _lmImportCommandsLive() {');
    const liveSrc = liveCut.slice(0, liveCut.lastIndexOf('return need;')) + 'return need; }';
    const calls = [];
    const store = { lmNotificationPrefs: '{"muted":{"chat":true}}' };
    const c = { clearTimeout: () => { }, defaultmapsettings: {}, JSON, Object, Array };
    c.window = {
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
        LMNotifications: { reloadPrefs: () => calls.push('nf') },
        LMPractice: { reloadCfg: () => calls.push('pr') },
        LMHudEditor: { _internal: { reset: () => calls.push('he.reset') }, active: () => 'Imported', applyLayout: (n, q) => { calls.push('he.apply ' + n + ' ' + q); return true; } }
    };
    vm.createContext(c);
    vm.runInContext('this.app = { ' + liveSrc + ', saveSettings() { } };', c);
    const run = (touched, backup) => { calls.length = 0; return c.app._lmImportLive({ ogarioSettings: {} }, k => k === 'ogarioSettings', backup, touched, []); };
    let need = run(['lmNotificationPrefs'], { lmNotificationPrefs: '{"muted":{"party":true}}' });
    check('live import: changed muted notification categories are read again by the centre, no Reload', calls.join() === 'nf' && need.indexOf('lmNotificationPrefs') === -1, { calls, need });
    need = run(['lmNotificationPrefs'], { lmNotificationPrefs: store.lmNotificationPrefs });
    check('live import: unchanged notification prefs are left alone', calls.length === 0 && need.length === 0, { calls, need });
    /* S2: the HUD layouts read again and the imported active one drawn, no Reload; the director
     * (it reads its options once) offers one */
    store.lmHudLayouts = '{"active":"Imported"}';
    need = run(['lmHudLayouts'], { lmHudLayouts: '{"active":"Old"}' });
    check('live import: changed HUD layouts are read again and drawn (no Reload)', calls.join() === 'he.reset,he.apply Imported true' && need.indexOf('lmHudLayouts') === -1, { calls, need });
    store['lm-director'] = '{"a":1}';
    need = run(['lm-director'], { 'lm-director': null });
    check('live import: changed director options offer Reload', calls.length === 0 && need.join() === 'lm-director', { calls, need });
    /* the Practice arena's settings read again (its next Start wrote the old ones back) */
    store.lmPracticeCfg = '{"exercise":"split"}';
    need = run(['lmPracticeCfg'], { lmPracticeCfg: '{"exercise":"free"}' });
    check('live import: changed Practice settings are read again by the arena, no Reload', calls.join() === 'pr' && need.length === 0, { calls, need });
}

console.log(fail ? fail + ' failed' : 'all import checks passed');
process.exit(fail ? 1 : 0);
