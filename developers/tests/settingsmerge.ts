/* Settings that became one choice, with the real code of ogario/ogario.v4.js:
 *   Mass format: "Short mass" + "Mass format" (0 = as Short mass) are massFormat 1 / 2 / 3; the old
 *   key stays a copy (lmFoldLegacySettings on load, import, profiles; setSettings for scripts).
 *   Game stats position and Theme > Chat "Chat Position" are gone (the HUD editor places the boxes):
 *   a saved place other than the default goes once into the HUD layout (lmHudAdoptOld, lmHudAdopt).
 *   Cursor tracking: the bubble tracker is its bubble look; an old set with the bubble alone gets
 *   Cursor tracking on, and setSettings keeps the pair so (Cursor tracking off takes the look off).
 * node developers/tests/settingsmerge.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource } = sourcePaths;

const main = _lmReadSource('ogario/ogario.v4.js');
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const J = (v: unknown): string => JSON.stringify(v);

function makeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } };
}
interface MergeCtx {
  console: Console; JSON: JSON; Math: Math; Date: DateConstructor; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite;
  setTimeout(): void; clearTimeout(): void;
  window?: MergeCtx;
  localStorage: ReturnType<typeof makeStorage>;
  LMEvents: { _has(): boolean; emit(): void };
  LM_SETTINGS_DEFAULTS?: Record<string, unknown>;
  LM_THEME_DEFAULTS?: Record<string, unknown>;
  LM_PRESET_BATTERY?: Record<string, unknown>;
  lmSettingValue?: (k: string, v: unknown) => unknown;
  lmThemeValue?: (k: string, v: unknown) => unknown;
  chatPositions?: unknown;
  defaultmapsettings?: Record<string, unknown>;
  defaultSettings?: Record<string, unknown>;
  ogario?: Record<string, unknown>;
  hotkeys?: Record<string, unknown>;
  $?: (q: unknown) => Record<string, unknown>;
  toastr?: { info(): void; warning(): void; success(): void };
  legendmod?: Record<string, unknown>;
  lmT?: (k: string) => string;
  _lmG1tag?: () => string;
  document?: { getElementById(id: string): { tagName: string; value: string } | null; createElement(): Record<string, unknown>; head: { appendChild(): void } };
  LMHudEditor?: { adoptPending(): void };
  matchMedia?: (q: string) => { matches: boolean };
  _f?: Record<string, unknown>;
}
const ctx: MergeCtx = {
  console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { },
  localStorage: makeStorage(),
  LMEvents: { _has() { return false; }, emit() { } }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(cut('function readLocalStorageJSON(', '/* ─── Persistent Skin & Audio Storage'), ctx);
vm.runInContext(cut('var themePresets = {', 'var defaultSettings = {'), ctx);
vm.runInContext(cut('var defaultSettings = {', 'cimg2 = new Image;'), ctx);
vm.runInContext(cut('var defaultmapsettings = {', '/* ─── §3.3 profiles'), ctx);
/* render-backend-pref.js (loaded just after map-settings.js): the renderer setting's fold, page choice and Settings change */
vm.runInContext(cut('var _lmRenderBackend = ', 'window._lmCore_render_backend_pref'), ctx);
vm.runInContext('var profiles = [];', ctx);
const D = ctx.LM_SETTINGS_DEFAULTS!, V = ctx.lmSettingValue!;
const fold = (o: Record<string, unknown>): [Record<string, unknown>, boolean | null] => {
  ctx._f = o;
  const r = vm.runInContext('typeof lmFoldLegacySettings === "function" ? lmFoldLegacySettings(_f) : null', ctx) as boolean | null;
  return [ctx._f, r];
};
const pick = (o: Record<string, unknown>, keys: string[]): Record<string, unknown> => {
  const r: Record<string, unknown> = {};
  keys.forEach(k => { r[k] = o[k]; });
  return r;
};
const M = ['massFormat', 'shortMass'];

// ── 1. Mass format
check('mass: the fold exists', typeof vm.runInContext('typeof lmFoldLegacySettings', ctx) === 'string' && vm.runInContext('typeof lmFoldLegacySettings', ctx) === 'function');
check('mass: the default is 12.3k (2) with its Short mass copy on, as before (Short mass on, format 0)', D.massFormat === 2 && D.shortMass === true);
check('mass: 0 is no mode any more (1 exact, 2 12.3k, 3 auto)', V('massFormat', 0) === 1 && V('massFormat', 3) === 3 && V('massFormat', 2) === 2);
check('mass: old Short mass on + format 0 -> 12.3k', J(pick(fold({ shortMass: true, massFormat: 0 })[0], M)) === J({ massFormat: 2, shortMass: true }));
check('mass: old Short mass off + format 0 -> exact', J(pick(fold({ shortMass: false, massFormat: 0 })[0], M)) === J({ massFormat: 1, shortMass: false }));
check('mass: old "false" string + format "0" -> exact', J(pick(fold({ shortMass: 'false', massFormat: '0' })[0], M)) === J({ massFormat: 1, shortMass: false }));
check('mass: a chosen mode wins over the switch (it did before): 3 auto, 1 exact', J(pick(fold({ shortMass: true, massFormat: 3 })[0], M)) === J({ massFormat: 3, shortMass: false }) && J(pick(fold({ shortMass: true, massFormat: 1 })[0], M)) === J({ massFormat: 1, shortMass: false }));
check('mass: a save from before Mass format existed (only the switch)', J(pick(fold({ shortMass: false })[0], M)) === J({ massFormat: 1, shortMass: false }) && J(pick(fold({ shortMass: true })[0], M)) === J({ massFormat: 2, shortMass: true }));
check('mass: format 0 without the switch = the switch default (on)', J(pick(fold({ massFormat: 0 })[0], M)) === J({ massFormat: 2, shortMass: true }));
check('mass: an unusable format falls back to the switch, as it did', J(pick(fold({ massFormat: 'x', shortMass: false })[0], M)) === J({ massFormat: 1, shortMass: false }));
const again = fold({ massFormat: 2, shortMass: true });
check('mass: a new save is left as it is (folded once)', again[1] === false && J(pick(again[0], M)) === J({ massFormat: 2, shortMass: true }));
check('mass: other settings are not touched', J(fold({ showMass: false })[0]) === J({ showMass: false }) && fold({ showMass: false })[1] === false);

// the import path (the real loop of importSettings)
const impLoop = cut("                    var _impS = importValue.ogarioSettings;", "                if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioThemeSettings')");
const runImport = (s: Record<string, unknown>): Record<string, unknown> => {
  const v = { ogarioSettings: s };
  (vm.runInContext('(function (importValue) {\n' + impLoop.replace(/\}\s*$/, '') + '\n})', ctx) as (x: { ogarioSettings: Record<string, unknown> }) => void)(v);
  return v.ogarioSettings;
};
check('mass: an old export with Short mass off keeps exact mass', J(pick(runImport({ shortMass: false, massFormat: 0 }), M)) === J({ massFormat: 1, shortMass: false }));

// the real loadSettings: an old save is folded and rewritten
const app = vm.runInContext('({\n' + cut('        loadSettings() {', '        exportSettings() {') + '\n})', ctx) as { loadSettings(): void };
ctx.ogario = {};
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, D, { shortMass: false, massFormat: 0 })));
app.loadSettings();
const S = ctx.defaultmapsettings!, reSaved = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
check('mass: load of an old save with Short mass off -> exact, save rewritten', S.massFormat === 1 && S.shortMass === false && reSaved.massFormat === 1);

// the removed Performance mode (lmEndPerfMode in the real loadSettings): a save with the mode on gets
// the effects it turned off back once from its copy; the copy, the diagnostics window place and the
// old network history go; the keys leave the save
{
  const loadWith = (saved: Record<string, unknown>, perfCopy?: Record<string, unknown>): Record<string, unknown> => {
    ctx.localStorage.setItem('ogarioSettings', JSON.stringify(saved));
    if (perfCopy !== undefined) ctx.localStorage.setItem('lmPerfBackup', JSON.stringify(perfCopy));
    ctx.localStorage.setItem('lmPerfDiagPos', '{"x":1,"y":2}');
    ctx.localStorage.setItem('lmNetHistory', '[]');
    app.loadSettings();
    return JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
  };
  let sv = loadWith(Object.assign({}, D, { performanceMode: true, adaptivePerf: true, jellyPhisycs: false, videoSkins: false, highDPI: false }), { jellyPhisycs: true, videoSkins: true, highDPI: false, showMass: false, glAntialias: 'yes' });
  check('performance mode on in the save: its effects come back from the copy (its keys only, booleans only)', S.jellyPhisycs === true && S.videoSkins === true && S.highDPI === false &&
    S.showMass === D.showMass && S.glAntialias === D.glAntialias && sv.jellyPhisycs === true && sv.videoSkins === true);
  check('performance mode: its keys leave the save and the settings', !('performanceMode' in sv) && !('adaptivePerf' in sv) && !('performanceMode' in S) && !('adaptivePerf' in S));
  check('performance mode: the copy, the window place and the network history are removed', ['lmPerfBackup', 'lmPerfDiagPos', 'lmNetHistory'].every(k => ctx.localStorage.getItem(k) === null));
  sv = loadWith(Object.assign({}, D, { performanceMode: false, jellyPhisycs: false }), { jellyPhisycs: true });
  check('performance mode off in the save: a left-over copy changes nothing', S.jellyPhisycs === false && sv.jellyPhisycs === false && ctx.localStorage.getItem('lmPerfBackup') === null);
  sv = loadWith(Object.assign({}, D, { performanceMode: true, jellyPhisycs: false }));
  check('performance mode on without a copy (storage was full): the values stay as saved', S.jellyPhisycs === false && !('performanceMode' in sv));
  sv = loadWith(Object.assign({}, D, { performanceMode: 'true', jellyPhisycs: false, videoSkins: true }), { jellyPhisycs: 'true', videoSkins: 'false' });
  check('performance mode "true" (an older save keeps a string) with a copy of strings: the effects come back too', S.jellyPhisycs === true && S.videoSkins === false && sv.jellyPhisycs === true && !('performanceMode' in sv));
  /* High DPI on by default: a save of this version (it has the mark _hiDpiOn) keeps a saved off;
   * a save without the key gets the default */
  S.highDPI = D.highDPI;
  sv = loadWith(Object.assign({}, D, { highDPI: false }));
  const dpiKeptOff = S.highDPI === false && sv.highDPI === false;
  const dpiNoKey = Object.assign({}, D);
  delete dpiNoKey.highDPI;
  S.highDPI = D.highDPI;
  loadWith(dpiNoKey);
  check('High DPI: on by default; a saved off is kept, a save without it gets on', D.highDPI === true && D._hiDpiOn === true && dpiKeptOff && S.highDPI === true);
  /* the one-time High DPI step (lmFoldHiDpiOn in lmFoldLegacySettings): a save from before the
   * mark has High DPI off mostly as the old default; it is turned on once, unless the save is the
   * Battery saver's, Performance mode's or a preset Undo copy holds High DPI */
  const OLD = Object.assign({}, D);
  delete OLD._hiDpiOn;
  const dpiLoad = (extra: Record<string, unknown>, perfCopy?: Record<string, unknown>, undo?: Record<string, unknown>): Record<string, unknown> => {
    if (undo) ctx.localStorage.setItem('lmPresetUndo', JSON.stringify(undo)); else ctx.localStorage.removeItem('lmPresetUndo');
    S.highDPI = D.highDPI; S._hiDpiOn = D._hiDpiOn;
    const r = loadWith(Object.assign({}, OLD, extra), perfCopy);
    ctx.localStorage.removeItem('lmPresetUndo');
    return r;
  };
  sv = dpiLoad({ highDPI: false });
  check('High DPI once: an old save with it off gets it on, the save rewritten with the mark', S.highDPI === true && sv.highDPI === true && sv._hiDpiOn === true && S._hiDpiOn === true);
  /* the player turns it off again: the save (every setting, the mark too) keeps it off for good */
  S.highDPI = false;
  ctx.localStorage.setItem('ogarioSettings', JSON.stringify(S));
  app.loadSettings();
  app.loadSettings();
  sv = JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
  check('High DPI once: turned off after the step, it stays off at the next loads', S.highDPI === false && sv.highDPI === false && sv._hiDpiOn === true);
  sv = dpiLoad({ highDPI: 'false' });
  check('High DPI once: an older save with the string "false" gets it on too', S.highDPI === true && sv.highDPI === true && sv._hiDpiOn === true);
  const BAT = ctx.LM_PRESET_BATTERY!;
  sv = dpiLoad(Object.assign({}, BAT));
  const batKept = S.highDPI === false && sv.highDPI === false && sv._hiDpiOn === true;
  /* the keys the preset turns away from the default: fpsLimit 60, jelly physics, video skins and the
   * suck animation off; three of the four are the preset, two are a player's own choice */
  sv = dpiLoad({ highDPI: false, fpsLimit: 60, jellyPhisycs: false, videoSkins: false, suckAnimation: true });
  const bat3 = S.highDPI === false && sv._hiDpiOn === true;
  sv = dpiLoad({ highDPI: false, jellyPhisycs: false, videoSkins: false });
  check('High DPI once: a Battery saver save stays off (more than half of its keys that differ from the defaults), two of four is not that',
    !!BAT && BAT.highDPI === false && batKept && bat3 && S.highDPI === true && sv.highDPI === true);
  sv = dpiLoad({ highDPI: false }, undefined, { highDPI: false, fpsLimit: 0 });
  const undoOff = S.highDPI === false && sv.highDPI === false && sv._hiDpiOn === true;
  sv = dpiLoad({ highDPI: false }, undefined, { showMass: true });
  check('High DPI once: a preset Undo copy with High DPI keeps it off; an Undo copy without it does not', undoOff && S.highDPI === true && sv.highDPI === true);
  sv = dpiLoad({ performanceMode: true, highDPI: false, jellyPhisycs: false }, { highDPI: false, jellyPhisycs: true });
  const perfOff = S.highDPI === false && sv.highDPI === false && sv._hiDpiOn === true && S.jellyPhisycs === true && !('performanceMode' in sv);
  sv = dpiLoad({ performanceMode: 'true', highDPI: false }, { highDPI: true });
  const perfOn = S.highDPI === true && sv.highDPI === true;
  sv = dpiLoad({ performanceMode: true, highDPI: false });
  check('High DPI once: a Performance mode save gets the High DPI of its copy (off stays off), without a copy the one it saved',
    perfOff && perfOn && S.highDPI === false && sv.highDPI === false && sv._hiDpiOn === true);
  const noKey = Object.assign({}, OLD);
  delete noKey.highDPI;
  /* a fresh page: the settings start from the defaults */
  S.highDPI = D.highDPI; S._hiDpiOn = D._hiDpiOn;
  ctx.localStorage.setItem('ogarioSettings', JSON.stringify(noKey));
  app.loadSettings();
  check('High DPI once: an old save without the key gets on (the default) and the mark', S.highDPI === true && S._hiDpiOn === true);
  const [onSet, onR] = fold({ highDPI: true, showMass: false });
  const [noSet, noR] = fold({ showMass: false });
  const [offSet, offR] = fold({ highDPI: false, showMass: false });
  check('High DPI once (the fold): a set with it off gets it on and the mark; one with it on or without it is left as it is',
    offR === true && J(offSet) === J({ highDPI: true, showMass: false, _hiDpiOn: true }) && onR === false && noR === false && J(onSet) === J({ highDPI: true, showMass: false }) && J(noSet) === J({ showMass: false }));
  ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, D, { shortMass: false, massFormat: 0 })));
  app.loadSettings();
}

// the real setSettings: scripts and older addons still set the old key or 0
const app2 = vm.runInContext('({\n' + cut('        setSettings(id, checked) {', '        profiling() {') + cut('        _lmChoiceSync(name) {', '        addSliderBox(id, name') + '\n})', ctx) as {
  saveSettings(): void; _lmLoadOptSounds(): void; _lmOptionUi?: (k: string) => void;
  setSettings(id: string, checked: unknown): void;
};
app2.saveSettings = function () { };
app2._lmLoadOptSounds = function () { };
ctx.hotkeys = {};
ctx.$ = () => ({ length: 0, prop() { }, val() { }, text() { }, css() { }, show() { }, hide() { }, toggle() { }, toggleClass() { }, addClass() { }, removeClass() { }, attr() { }, on() { }, off() { }, find() { return this; }, closest() { return this; }, each() { } });
ctx.toastr = { info() { }, warning() { }, success() { } };
ctx.legendmod = {};
ctx.lmT = k => k;
ctx._lmG1tag = () => '';
const sel = { tagName: 'SELECT', value: '' };
ctx.document = { getElementById: id => (id === 'massFormat' ? sel : null), createElement: () => ({}), head: { appendChild() { } } };
app2.setSettings('massFormat', 2);
check('mass: choosing 12.3k turns the Short mass copy on and shows it in the dropdown', S.massFormat === 2 && S.shortMass === true && sel.value === '2');
app2.setSettings('shortMass', false);
check('mass: a script turning Short mass off picks exact', S.massFormat === 1 && S.shortMass === false && sel.value === '1');
app2.setSettings('massFormat', 3);
app2.setSettings('shortMass', true);
check('mass: Short mass in auto changes nothing (as before)', S.massFormat === 3 && S.shortMass === false);
app2.setSettings('massFormat', 2);
app2.setSettings('massFormat', 0);
check('mass: a script setting format 0 ("as Short mass") keeps 12.3k', S.massFormat === 2 && S.shortMass === true);

// -- 2. Game stats position and Chat Position are the HUD editor's now (one place for HUD positions)
const adoptQ = (): Record<string, unknown> | null => JSON.parse(ctx.localStorage.getItem('lmHudAdopt') || 'null') as Record<string, unknown> | null;
const E_BL = { h: 'l', x: 10, v: 'b', y: 10, s: 1 }, E_BC = { h: 'c', x: 0, v: 'b', y: 10, s: 1 };
check('stats: no Game stats position setting any more, nor its two old switches', !('statsPosition' in D) && !('fpsAtTop' in D) && !('statsAtCenter' in D) && V('statsPosition', 'center') === undefined && V('fpsAtTop', true) === undefined);
check('popups: no toast position setting (positionClass) either', !('positionClass' in D) && V('positionClass', 'toast-top-right') === undefined);
const loadOld = (extra: Record<string, unknown>): Record<string, unknown> => {
  ctx.localStorage.removeItem('lmHudAdopt');
  ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, D, extra)));
  app.loadSettings();
  return JSON.parse(ctx.localStorage.getItem('ogarioSettings')!) as Record<string, unknown>;
};
let sv = loadOld({ statsPosition: 'center', fpsAtTop: true, statsAtCenter: true });
check('stats: a saved bottom centre goes once into the HUD layout (centred, 10 px up); the old keys leave the save', J(adoptQ()) === J({ stats: E_BC }) && !('statsPosition' in sv) && !('fpsAtTop' in sv) && !('statsAtCenter' in sv) && !('statsPosition' in S));
ctx.localStorage.removeItem('lmHudAdopt');
app.loadSettings();
check('stats: once: the next load leaves nothing for the layout', adoptQ() === null);
loadOld({ statsPosition: 'bottom' });
check('stats: bottom left -> 10 px from the left and the bottom', J(adoptQ()) === J({ stats: E_BL }));
loadOld({ fpsAtTop: false, statsAtCenter: false });
check('stats: an older save with the two switches (top off) -> bottom left', J(adoptQ()) === J({ stats: E_BL }));
loadOld({ fpsAtTop: 'false', statsAtCenter: 'true' });
check('stats: an older save with the centre on (it won over the top) -> bottom centre', J(adoptQ()) === J({ stats: E_BC }));
sv = loadOld({ statsPosition: 'top', fpsAtTop: true, statsAtCenter: false });
check('stats: at the top (the default place) nothing goes to the layout; the keys still leave the save', adoptQ() === null && !('statsPosition' in sv) && !('fpsAtTop' in sv));
/* the HUD editor already loaded (an import loads the settings again): it takes the place at once */
let taken = 0;
ctx.LMHudEditor = { adoptPending() { taken++; } };
loadOld({ statsPosition: 'bottom' });
check('stats: a loaded HUD editor is asked to take it', taken === 1);
delete ctx.LMHudEditor;
/* a touch-only phone draws the stats line 4 px from the left at 0.75 (LMmobile.js): the layout keeps that */
ctx.matchMedia = q => ({ matches: q === '(pointer: coarse)' });
loadOld({ statsPosition: 'bottom' });
const phBL = adoptQ();
loadOld({ statsPosition: 'center' });
check('stats: on a phone bottom left is 4 px from the left at 0.75, the centre at 0.75', J(phBL) === J({ stats: { h: 'l', x: 4, v: 'b', y: 10, s: 0.75 } }) && J(adoptQ()) === J({ stats: { h: 'c', x: 0, v: 'b', y: 10, s: 0.75 } }));
ctx.matchMedia = q => ({ matches: q === '(pointer: coarse)' || q === '(any-pointer: fine)' });
loadOld({ statsPosition: 'bottom' });
check('stats: a touch laptop (it has a mouse too) keeps the desktop place', J(adoptQ()) === J({ stats: E_BL }));
delete ctx.matchMedia;
/* Theme > Chat "Chat Position": the corner of the chat popups (the real loadThemeSettings) */
const ST = vm.runInContext('({' + String.fromCharCode(10) + cut('        loadThemeSettings() {', '        saveThemeSettings() {') + '        saveThemeSettings() { }' + String.fromCharCode(10) + '})', ctx) as { loadThemeSettings(): void };
const TDf = ctx.LM_THEME_DEFAULTS!;
const loadTheme = (extra: Record<string, unknown>, keepQ?: boolean): Record<string, unknown> => {
  if (!keepQ) ctx.localStorage.removeItem('lmHudAdopt');
  ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(Object.assign({}, TDf, extra)));
  ST.loadThemeSettings();
  return JSON.parse(ctx.localStorage.getItem('ogarioThemeSettings')!) as Record<string, unknown>;
};
check('popups: no Chat Position theme setting any more', !('chatPos' in TDf) && ctx.lmThemeValue!('chatPos', 'topright') === undefined && typeof ctx.chatPositions === 'undefined');
let tv = loadTheme({ chatPos: 'topright' });
check('popups: a saved top right corner goes once into the HUD layout (12 px from both edges); the key leaves the save', J(adoptQ()) === J({ popups: { h: 'r', x: 12, v: 't', y: 12, s: 1 } }) && !('chatPos' in tv) && !('chatPos' in ctx.defaultSettings!));
ctx.localStorage.removeItem('lmHudAdopt');
ST.loadThemeSettings();
check('popups: once: the next load leaves nothing for the layout', adoptQ() === null);
loadTheme({ chatPos: 'topleft' });
check('popups: top left', J(adoptQ()) === J({ popups: { h: 'l', x: 12, v: 't', y: 12, s: 1 } }));
loadTheme({ chatPos: 'bottomright' });
check('popups: bottom right', J(adoptQ()) === J({ popups: { h: 'r', x: 12, v: 'b', y: 12, s: 1 } }));
tv = loadTheme({ chatPos: 'bottomleft' });
check('popups: bottom left (the default) and unknown corners: nothing for the layout, the key leaves the save', adoptQ() === null && !('chatPos' in tv) && (loadTheme({ chatPos: '__proto__' }), adoptQ() === null));
loadOld({ statsPosition: 'center' });
loadTheme({ chatPos: 'topright' }, true);
check('stats and popups together: both wait for the layout', J(adoptQ()) === J({ stats: E_BC, popups: { h: 'r', x: 12, v: 't', y: 12, s: 1 } }));
ctx.localStorage.removeItem('lmHudAdopt');

// ── 3. Cursor tracking looks: the bubble tracker is the bubble look of Cursor tracking
const CT = ['cursorTracking', 'bubbleCursorTracker'];
check('cursor: an old set with the bubble alone gets Cursor tracking on (the same bubble is drawn)', J(pick(fold({ cursorTracking: false, bubbleCursorTracker: true })[0], CT)) === J({ cursorTracking: true, bubbleCursorTracker: true }) && fold({ cursorTracking: false, bubbleCursorTracker: true })[1] === true);
check('cursor: ... also without a cursorTracking key, and with a stored "true"', fold({ bubbleCursorTracker: true })[0].cursorTracking === true && fold({ bubbleCursorTracker: 'true', cursorTracking: 'false' })[0].cursorTracking === true);
check('cursor: the line look, both on, both off and no keys are left as they are', [{ cursorTracking: true, bubbleCursorTracker: false }, { cursorTracking: true, bubbleCursorTracker: true }, { cursorTracking: false, bubbleCursorTracker: false }, { cursorTracking: false }]
  .every(o => { const c = Object.assign({}, o); const r = fold(c); return r[1] === false && J(r[0]) === J(o); }));
check('cursor: an old export with the bubble alone (import path)', runImport({ cursorTracking: false, bubbleCursorTracker: true }).cursorTracking === true);
ctx.localStorage.setItem('ogarioSettings', JSON.stringify(Object.assign({}, D, { cursorTracking: false, bubbleCursorTracker: true })));
app.loadSettings();
check('cursor: load of an old save with the bubble alone -> Cursor tracking on, save rewritten', S.cursorTracking === true && S.bubbleCursorTracker === true && JSON.parse(ctx.localStorage.getItem('ogarioSettings')!).cursorTracking === true);
const synced: string[] = [];
app2._lmOptionUi = (k) => synced.push(k);
app2.setSettings('cursorTracking', false);
check('cursor: Cursor tracking off takes the bubble look off too (no save holds the bubble alone)', S.cursorTracking === false && S.bubbleCursorTracker === false && synced.join() === 'cursorTracking,bubbleCursorTracker');
synced.length = 0;
app2.setSettings('bubbleCursorTracker', true);
check('cursor: choosing the bubble look turns Cursor tracking on', S.cursorTracking === true && S.bubbleCursorTracker === true && synced.join() === 'bubbleCursorTracker,cursorTracking');
synced.length = 0;
app2.setSettings('bubbleCursorTracker', false);
check('cursor: back to the line look: Cursor tracking stays on', S.cursorTracking === true && S.bubbleCursorTracker === false && synced.join() === 'bubbleCursorTracker');
synced.length = 0;
app2.setSettings('cursorTracking', false);
check('cursor: Cursor tracking off with the line look changes nothing else', S.bubbleCursorTracker === false && synced.join() === 'cursorTracking');

if (fail) { console.log(fail + ' check(s) FAILED'); process.exit(1); }
console.log('all settings merge checks passed');
