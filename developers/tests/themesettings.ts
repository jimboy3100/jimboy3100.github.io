/* Theme settings checks with the real code of ogario/ogario.v4.js and its modules: the theme
 * schema (LM_THEME_SCHEMA + lmThemeValue: type, range, step, choices, colour format) and every
 * path that stores theme values (loadThemeSettings, the settings import, the Theme tab sliders
 * through Settings.addSliderBox and the Theme Workshop, which has the shipped presets). Valid
 * values and the defaults never change.
 * node developers/tests/themesettings.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const mainAst = sourceAst.symbols(main, 'ogario.v4.js');
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const J = (v: unknown): string => JSON.stringify(v);
const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

function makeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, _map: m };
}
interface DomStub {
  sel: string; html: string; v: unknown; t: unknown; handlers: Record<string, Array<() => void>>; length: number;
  append(h: string): DomStub;
  val(x?: unknown): unknown;
  text(x?: unknown): unknown;
  on(n: string, f: () => void): DomStub;
  change(): DomStub;
  colorpicker(a: string, b: unknown): DomStub;
  trigger(n: string): DomStub;
}
const dom: Record<string, DomStub> = {};
function el(sel: string): DomStub;
function el(sel: Record<string, unknown>): Record<string, unknown>;
function el(sel: string | Record<string, unknown>) {
  if (sel && typeof sel === 'object') return sel;
  if (!dom[sel]) {
    const e: DomStub = {
      sel, html: '', v: undefined, t: undefined, handlers: {}, length: 1,
      append(h) { e.html += h; return e; },
      val(x?: unknown) { if (x === undefined) return e.v; e.v = x; return e; },
      text(x?: unknown) { if (x === undefined) return e.t; e.t = x; return e; },
      on(n, f) { (e.handlers[n] = e.handlers[n] || []).push(f); return e; },
      change() { return e; },
      colorpicker(a, b) { if (a === 'setValue') e.v = b; return e; },
      trigger(n) { (e.handlers[n] || []).forEach(f => f.call(e)); return e; }
    };
    dom[sel] = e;
  }
  return dom[sel];
}
type SchemaRule = number[] | { choices?: unknown[]; color?: boolean };
interface ThemeCtx {
  console: Console; JSON: JSON; Math: Math; Date: DateConstructor; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite;
  setTimeout(): void; clearTimeout(): void; lmT: (k: string) => string; _lmG1e?: (s: unknown) => string;
  window?: ThemeCtx;
  localStorage: ReturnType<typeof makeStorage>;
  $: typeof el; jQuery: typeof el;
  textLanguage: Record<string, string>;
  ogario?: Record<string, unknown>;
  LM_THEME_DEFAULTS?: Record<string, unknown>;
  LM_THEME_SCHEMA?: Record<string, SchemaRule>;
  lmThemeValue?: (k: string, v: unknown) => unknown;
  themePresets?: Record<string, Record<string, unknown>>;
  themeMenus?: Record<string, Record<string, unknown>>;
  defaultSettings?: Record<string, unknown>;
  LM_MB_RING_DEFAULT_COLORS?: string[];
  lmMbSlotColor?: (n: number) => string;
  _lmCssUrl?: (u: string) => string;
}
const ctx: ThemeCtx = {
  console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { }, lmT: k => k,
  _lmG1e: (s: unknown) => String(s == null ? '' : s),
  localStorage: makeStorage(),
  $: el, jQuery: el,
  textLanguage: {}
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(mainAst.span('readLocalStorageJSON'), ctx);
vm.runInContext(mainAst.span('themePresets', 'defaultSettings'), ctx);
vm.runInContext(mainAst.span('defaultSettings', 'cimg2'), ctx);
vm.runInContext(mainAst.span('defaultmapsettings', 'profiles'), ctx);
vm.runInContext('var profiles = [];', ctx);
const TD = ctx.LM_THEME_DEFAULTS!, SCH = ctx.LM_THEME_SCHEMA!, V = ctx.lmThemeValue!;
const Settings = vm.runInContext('({\n' +
  mainAst.span('loadThemeSettings') +
  mainAst.span('Settings/addSliderBox', 'addInputBox') + '\n})', ctx) as {
  loadThemeSettings(): void;
  addSliderBox(id: string, name: string, min: number, max: number, step: number, cb?: string): void;
  cbTest?: () => void;
};
ctx.ogario = {};

// ── the schema
check('every theme default is a valid value, kept exactly', Object.keys(TD).every(k => V(k, TD[k]) === TD[k]) || (console.log('   changed: ' + Object.keys(TD).filter(k => V(k, TD[k]) !== TD[k]).join(', ')), false));
const numKeys = Object.keys(TD).filter(k => typeof TD[k] === 'number');
check('every number theme setting has a range (also those without a slider)', numKeys.every(k => own(SCH, k) && Array.isArray(SCH[k])) || (console.log('   no rule: ' + numKeys.filter(k => !own(SCH, k)).join(', ')), false));
check('the schema names only real theme settings of the right type', Object.keys(SCH).every(k => {
  const r = SCH[k];
  return own(TD, k) && (Array.isArray(r) ? typeof TD[k] === 'number' && r[0] <= r[1] : typeof TD[k] === 'string' && (Array.isArray(r.choices) || r.color === true));
}));
check('the schema is frozen', Object.isFrozen(SCH) && Object.keys(SCH).every(k => Object.isFrozen(SCH[k])));
check('a saved theme picture at its old address (moved into LMexpress/ on 2026-11-29) loads from the new folder; other addresses stay', V('customCursor', 'https://www.legendmod.ml/cursors/cursor_05.cur') === 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_05.cur' && V('customCursor', 'http://jimboy3100.github.io/cursors/cursor_31.cur') === 'http://jimboy3100.github.io/LMexpress/assets/cursors/cursor_31.cur' && V('commanderImage', 'https://www.legendmod.ml/banners/drawCommander.png') === 'https://www.legendmod.ml/LMexpress/assets/icons/drawCommander.png' && V('menuBg', 'https://legendmod.ml/banners/static/img/pattern.png') === 'https://legendmod.ml/LMexpress/assets/icons/static/img/pattern.png' && V('customBackground', 'https://www.legendmod.ml/banners/dyinglight/backgrounds/back0-1920.webp') === 'https://www.legendmod.ml/LMexpress/assets/dyinglight/backgrounds/back0-1920.webp' && Object.keys(TD).every(k => typeof TD[k] !== 'string' || V(k, TD[k]) === TD[k]) && V('customCursor', 'https://example.com/cursors/cursor_05.cur') === 'https://example.com/cursors/cursor_05.cur' && V('menuBg', 'https://www.legendmod.ml/LMexpress/banners/x.png') === 'https://www.legendmod.ml/LMexpress/banners/x.png');
{
  /* REPO-O9: the duplicate pictures removed from LMexpress/assets/icons/; a saved / imported theme may hold
   * their address there or their banners/ address of before the 2026-11-29 move */
  const gone = ['iconJustWatchPro.png', 'iconexpanding-land.png', 'expanding-land-50bots.png', 'Lcclan33.jpg'];
  const sites = ['https://www.legendmod.ml', 'https://legendmod.ml', 'http://jimboy3100.github.io'];
  const off: string[] = [];
  for (const n of gone) for (const site of sites) for (const dir of ['LMexpress/assets/icons/', 'banners/']) for (const k of ['commanderImage6', 'customBackground']) {
    const u = site + '/' + dir + n, v = V(k, u);
    const rel = typeof v === 'string' && v.startsWith(site + '/') ? v.slice(site.length + 1) : '';
    if (!rel || rel === 'LMexpress/assets/icons/' + n || !fs.existsSync(path.join(root, rel))) off.push(k + ' ' + u + ' -> ' + J(v));
  }
  check('a saved theme picture at the address of a removed duplicate (iconJustWatchPro, iconexpanding-land, expanding-land-50bots, Lcclan33) loads its copy that stays, on the same site', off.length === 0 ||(console.log('   ' + off.join('; ')), false));
}
{
  const helper = fs.readFileSync(path.join(root, 'LMexpress/utils/legendhelper.js'), 'utf8');
  const local = [...helper.matchAll(/https:\/\/www\.legendmod\.ml\/(LMexpress\/assets\/[\w/.]+\.(?:cur|png))/g)].map(m => m[1]);
  check('the Mod Info theme templates name no cdn.ogario.ovh address; the local cursors / pattern they name exist', !/ogario\.ovh/.test(helper) && local.length >= 9 && local.every(f => fs.existsSync(path.join(root, f))));
  check('a saved / imported cdn.ogario.ovh cursor or menu pattern loads from the local copy; other ogario addresses stay', V('customCursor', 'http://cdn.ogario.ovh/static/img/cursors/cursor_14.cur') === 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_14.cur' && V('menuBg', 'http://cdn.ogario.ovh/static/img/pattern.png') === 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png' && V('customCursor', 'http://cdn.ogario.ovh/static/img/cursors/cursor_99.cur') === 'http://cdn.ogario.ovh/static/img/cursors/cursor_99.cur' && V('menuBg', 'http://cdn.ogario.ovh/static/img/other.png') === 'http://cdn.ogario.ovh/static/img/other.png');
}
const menu = mainAst.symbol('setThemeMenu');
const calls = [...menu.matchAll(/this\.addSliderBox\s*\('[^']+', '(\w+)', ([-\d.]+), ([-\w.]+), ([\d.]+)/g)].map(m => [m[1], +m[2], m[3], +m[4]] as [string, number, string, number]);
check('the Theme tab has its sliders (' + calls.length + ')', calls.length >= 34);
check('every stepped range of the schema is a Theme tab slider', Object.keys(SCH).every(k => {
  const r = SCH[k];
  return !Array.isArray(r) || !(r[2] > 0) || /FontWeight$/.test(k) || calls.some(c => c[0] === k);
}));
const sliderRange = (c: [string, number, string, number]): [number, number, number] => [c[1], c[2] === 'hudScaleLimit' ? 1.5 : +c[2], c[3]];
const callOff = calls.filter(c => {
  const r = own(SCH, c[0]) ? SCH[c[0]] : undefined, s = sliderRange(c);
  if (!Array.isArray(r)) return true;
  return r[2] > 0 ? r[0] !== s[0] || r[1] !== s[1] || r[2] !== s[2] : r[0] > s[0] || r[1] < s[1];
});
check('every Theme tab slider has the range and step of the schema', callOff.length === 0 || (console.log('   ' + callOff.map(c => c.join(' ')).join('; ')), false));
const offStep: string[] = [];
calls.forEach(c => {
  const k = c[0], r = sliderRange(c);
  const n = Math.floor((r[1] - r[0]) / r[2] + 1e-9);
  for (let i = 0; i <= n; i++) { const v = Number((r[0] + i * r[2]).toFixed(6)); if (V(k, v) !== v) offStep.push(k + '=' + v + '->' + V(k, v)); }
});
check('the screen limits of the hudScale slider (0.9, 1, 1.1) are kept', [0.9, 1, 1.1].every(v => V('hudScale', v) === v));
check('every value a theme slider can show is kept exactly (no float drift: 0.46, 7.5, 0.15)', offStep.length === 0 || (console.log('   ' + offStep.slice(0, 8).join(', ')), false));
check('out of range: put on the range', V('bordersWidth', 5000) === 200 && V('namesScale', 99) === 2 && V('cellsAlpha', 0) === 0.01 && V('miniMapWidth', -5) === 120 && V('sectorsX', 1e9) === 10);
check('between steps: the nearest step from min (as the slider shows it)', V('bordersWidth', 13) === 14 && V('sectorsFontSize', 1234) === 1230 && V('namesScale', 1.04) === 1 && V('miniMapMyCellSize', 7.3) === 7.5 && V('gameBrightness', 98) === 100);
check('hudScale above a small screen\'s slider top (0.9) is kept: it is valid on another device', V('hudScale', 1.2) === 1.2 && V('hudScale', 1.5) === 1.5 && V('hudScale', 3) === 1.5);
check('hudScale from the phone\'s HUD zoom (any value from 0.3) is kept exactly', V('hudScale', 0.3) === 0.3 && V('hudScale', 0.4123) === 0.4123 && V('hudScale', 0.7345) === 0.7345 && V('hudScale', 0.1) === 0.3);
check('settings without a slider have a range (cell shadow, minimap top), any value inside it', V('cellShadowBlur', 0) === 0 && V('cellShadowBlur', 33.3) === 33.3 && V('cellShadowBlur', 1e6) === 100 && V('cellShadowOffsetX', -80) === -50 && V('miniMapTop', 24) === 24);
check('font weights 400/700 kept, others put on 100..900', V('hudFontWeight', 400) === 400 && V('namesFontWeight', 700) === 700 && V('massFontWeight', 5000) === 900 && V('massFontWeight', 0) === 100);
check('NaN, Infinity, -Infinity refused (the default stays)', [NaN, Infinity, -Infinity].every(x => V('foodSize', x) === undefined && V('menuOpacity', x) === undefined));
check('numeric strings from old saves converted and fitted, other strings refused', V('foodSize', '7') === 7 && V('menuOpacity', ' 0.5 ') === 0.5 && V('foodSize', '') === undefined && V('foodSize', '7px') === undefined && V('foodSize', true) === undefined);
check('choices: graphics / indicators take only their lists (Chat Position is gone: the HUD editor places the popups)', V('chatPos', 'topright') === undefined && V('graphics', 'very_low') === 'very_low' && V('indicators', 'heart') === 'heart' && V('indicators', '<b>') === undefined);
check('the removed Theme preset / Menu theme names are no settings any more', !own(TD, 'preset') && !own(TD, 'menuPreset') && V('preset', 'legendv1') === undefined && V('menuPreset', 'agario') === undefined);
check('choices are own keys only (no prototype names)', V('indicators', 'toString') === undefined && V('indicators', '__proto__') === undefined && V('graphics', 'constructor') === undefined);
check('fonts take the font list, families the family list', V('namesFont', 'oswald-bold') === 'oswald-bold' && V('hudFont', 'comic-sans') === undefined && V('miniMapNickFontFamily', 'Allura') === 'Allura' && V('massFontFamily', 'Arial') === undefined);
check('colours: hex, rgb(a) and colour names kept', V('bgColor', '#abc') === '#abc' && V('mainColor', '#01d9ccff') === '#01d9ccff' && V('hudColor', 'rgba(0,0,0,0.4)') === 'rgba(0,0,0,0.4)' && V('namesColor', 'red') === 'red' && V('cellShadowColor', 'rgb(1, 2, 3)') === 'rgb(1, 2, 3)');
check('colours: CSS / HTML injection and non-colours refused', ['red;}body{display:none', '#fff" onload="x', 'url(https://x.com/a.png)', 'expression(alert(1))', '', '#ggg', 5].every(x => V('bgColor', x) === undefined && V('messageColor', x) === undefined));
check('lbTeammateColor (a marker, not drawn) is left as stored', V('lbTeammateColor', 'anything') === 'anything');
check('free text kept (URLs), booleans as before, unknown and removed keys (sector symbol) refused', V('menuBg', 'https://x.com/a.png') === 'https://x.com/a.png' && V('sectorsSymbol', '*') === undefined && V('darkTheme', 'false') === false && V('darkTheme', 1) === undefined && V('noSuchKey', 1) === undefined && V('__proto__', {}) === undefined);

// ── shipped data is kept exactly
const presetOff: string[] = [];
([['themePresets', ctx.themePresets!], ['themeMenus', ctx.themeMenus!]] as const).forEach(([n, m]) => {
  Object.keys(m).forEach(p => Object.keys(m[p]).forEach(k => { if (own(TD, k) && V(k, m[p][k]) !== m[p][k]) presetOff.push(n + '.' + p + '.' + k + '=' + m[p][k]); }));
});
check('every theme preset / menu theme value is kept exactly', presetOff.length === 0 || (console.log('   ' + presetOff.join(', ')), false));
const cat = JSON.parse(_lmReadSource(_lmResolvePath('ogario/themes/' + 'catalogue.json'))) as { themes: Array<{ name: string; theme?: Record<string, unknown> }> };
const catOff: string[] = [];
cat.themes.forEach(t => Object.keys(t.theme || {}).forEach(k => { if (!own(TD, k) || V(k, t.theme![k]) !== t.theme![k]) catOff.push(t.name + '.' + k); }));
check('every gallery theme value (catalogue.json) is a theme setting and kept exactly', catOff.length === 0 || (console.log('   ' + catOff.join(', ')), false));

// ── loading (the real loadThemeSettings)
const DS = ctx.defaultSettings!;
ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(Object.assign({}, TD, {
  bordersWidth: 13, namesScale: 99, hudScale: 1.2, foodSize: '9', virusAlpha: 0.25, bgColor: 'red;}x', mainColor: '#123456',
  lbTeammateColor: 'marker', preset: 'gone', menuPreset: 'legendv1', namesFont: 'comic', namesFontFamily: 'Oswald', cellShadowBlur: 0, sectorsFontSize: null
})));
Settings.loadThemeSettings();
check('load: off-range/off-step numbers fitted, valid values kept exactly', DS.bordersWidth === 14 && DS.namesScale === 2 && DS.hudScale === 1.2 && DS.foodSize === 9 && DS.virusAlpha === 0.25 && DS.cellShadowBlur === 0);
check('load: a bad colour or font keeps the default; old saved preset names ignored; valid ones kept', DS.bgColor === TD.bgColor && DS.mainColor === '#123456' && !own(DS, 'preset') && !own(DS, 'menuPreset') && DS.namesFont === TD.namesFont && DS.namesFontFamily === 'Oswald' && DS.lbTeammateColor === 'marker' && DS.sectorsFontSize === TD.sectorsFontSize);
ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(TD));
Settings.loadThemeSettings();
check('load: the stored defaults come back unchanged', Object.keys(TD).every(k => DS[k] === TD[k]));

// ── the multibox player colours P1..P6
{
  vm.runInContext(mainAst.span('LM_MB_RING_DEFAULT_COLORS', 'LM_MB_RING_SIZE'), ctx);
  const slot = (n: number): string => ctx.lmMbSlotColor!(n), PAL = ctx.LM_MB_RING_DEFAULT_COLORS!, keys = [1, 2, 3, 4, 5, 6].map(n => 'mbRingColorP' + n);
  check('slot colours: six theme colours, their defaults the ring palette (nothing changes for a player who keeps them)',
    keys.every((k, i) => TD[k] === PAL[i + 1] && SCH[k] && !Array.isArray(SCH[k]) && (SCH[k] as { color?: boolean }).color === true) && [1, 2, 3, 4, 5, 6].every(n => slot(n) === PAL[n]) && slot(0) === '' && slot(7) === '');
  check('slot colours: a colour box each in Basic theming (the colour picker writes #rrggbb)',
    /for \(var _lmMbC = 1; _lmMbC <= 6; _lmMbC\+\+\)\s+this\.addColorBox\('#theme-main', 'mbRingColorP' \+ _lmMbC\);/.test(main));
  const lab = JSON.parse(fs.readFileSync(path.join(root, 'developers/i18n/src/settings.json'), 'utf8')) as Record<string, Record<string, string>>;
  check('slot colours: their labels in all 16 languages', keys.every(k => own(lab, 'settings.' + k) && ['en', 'el', 'es', 'bg', 'fr', 'ar', 'zh', 'ru', 'de', 'tr', 'pl', 'nl', 'pt', 'id', 'ja', 'it'].every(l => typeof lab['settings.' + k][l] === 'string' && !!lab['settings.' + k][l])));
  ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(Object.assign({}, TD, { mbRingColorP2: '#123456', mbRingColorP3: 'red;}x', mbRingColorP4: 7 })));
  Settings.loadThemeSettings();
  check('slot colours load: a chosen colour kept and used, an unusable one keeps the default',
    DS.mbRingColorP2 === '#123456' && slot(2) === '#123456' && DS.mbRingColorP3 === TD.mbRingColorP3 && slot(3) === PAL[3] && DS.mbRingColorP4 === TD.mbRingColorP4 && slot(4) === PAL[4]);
  DS.mbRingColorP5 = 'blue';
  DS.mbRingColorP6 = '#abc';
  check('slot colours: a theme colour the ring cannot use (a name) gives the default; #rgb is read as #rrggbb', slot(5) === PAL[5] && slot(6) === '#aabbcc');
  const imp = { ogarioThemeSettings: { mbRingColorP1: '#00ff00', mbRingColorP2: 'url(x)', mbRingColorP9: '#000000' } };
  (vm.runInContext('(function (importValue) {\n' + mainAst.block('_impT') + '\n})', ctx) as (x: typeof imp) => void)(imp);
  check('slot colours import: a colour kept, an unusable one and an unknown slot dropped', J(imp.ogarioThemeSettings) === J({ mbRingColorP1: '#00ff00' }));
  ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(TD));
  Settings.loadThemeSettings();
  const old = Object.assign({}, TD);
  keys.forEach(k => { delete old[k]; });
  keys.forEach(k => { DS[k] = TD[k]; });
  ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(old));
  Settings.loadThemeSettings();
  check('slot colours: a theme saved without them keeps the defaults', keys.every((k, i) => DS[k] === TD[k] && slot(i + 1) === PAL[i + 1]));
  ctx.localStorage.setItem('ogarioThemeSettings', JSON.stringify(TD));
  Settings.loadThemeSettings();
}

// ── the settings import
const impLoop = mainAst.block('_impT');
const imported = { ogarioThemeSettings: { bordersWidth: 13, chatScale: 7, bgColor: 'url(x)', mVirusColor: '#ce6363', graphics: 'ultra', indicators: 'smile', hudFont: 'roboto', nope: 1, menuOpacity: 'NaN' } };
(vm.runInContext('(function (importValue) {\n' + impLoop + '\n})', ctx) as (x: typeof imported) => void)(imported);
check('import: values fitted, unusable ones dropped (their defaults apply)', J(imported.ogarioThemeSettings) === J({ bordersWidth: 14, chatScale: 2, mVirusColor: '#ce6363', indicators: 'smile', hudFont: 'roboto' }));

// ── the Theme tab sliders
let cb = 0;
Settings.cbTest = () => { cb++; };
Settings.addSliderBox('#t', 'bordersWidth', 0, 1000, 7, 'cbTest');
const sl = el('#t').html;
check('slider: range and step come from the schema, not the call', /min="2"/.test(sl) && /max="200"/.test(sl) && /step="2"/.test(sl));
Settings.addSliderBox('#t2', 'hudScale', 0.5, 0.9, 0.01, 'cbTest');
check('slider: hudScale shows 0.5 up to the screen top (0.9) in 0.01 steps', /min="0.5"/.test(el('#t2').html) && /max="0.9"/.test(el('#t2').html) && /step="0.01"/.test(el('#t2').html));
Settings.addSliderBox('#t5', 'hudScale', 0.1, 9, 0.01);
check('slider: a call cannot widen the hudScale range', /min="0.3"/.test(el('#t5').html) && /max="1.5"/.test(el('#t5').html));
{
  const call = /this\.addSliderBox\('#theme-hud', 'hudScale'[^\n]*\);/.exec(main);
  const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
  const a = mob.indexOf('        function hudPinch(delta) {'), b = mob.indexOf('\n        }\n', a);
  if (!call || a < 0 || b < 0) throw new Error('HUD scale slider call or hudPinch not found');
  const pc: {
    Math: Math; String: StringConstructor; clearTimeout(): void; setTimeout: (f: () => void) => void; hudSaveT: number;
    document: { getElementById: (id: string) => { value?: unknown; textContent?: string } | null };
    zP: { textContent?: string }; T: (k: string, a?: unknown) => string;
    defaultSettings: { hudScale: number }; Settings: { setHudScale(): void; saveThemeSettings?: () => void };
    window?: unknown; HTMLInputElement?: unknown; hudPinch?: (delta: number) => void; _lmHudScaleLimit?: () => number; lmHudScale?: () => number;
  } = {
    Math, String, clearTimeout() { }, setTimeout() { }, hudSaveT: 0, document: { getElementById: () => null }, zP: {}, T: k => k,
    defaultSettings: { hudScale: 0.6 }, Settings: { setHudScale() { } }
  };
  pc.window = pc;
  vm.createContext(pc);
  /* hudPinch reads the slider through the phone script's checked DOM cast mmAsType (TYPE-CASTS): run that
   * helper too, with a stand-in HTMLInputElement the fake slider below is an instance of */
  const cast = /\n( *)function mmAsType\(node, type\) \{\n[\s\S]*?\n\1\}\n/.exec(mob);
  if (!cast) throw new Error('mmAsType not found in LMmobile.js');
  class FakeInput { value?: unknown; textContent?: string; }
  pc.HTMLInputElement = FakeInput;
  vm.runInContext(cast[0], pc);
  vm.runInContext(mob.slice(a, b + 10), pc);
  pc.hudPinch!(-1000);
  (vm.runInContext('(function (hudScaleLimit) { ' + call[0] + ' })', ctx) as { call(thisArg: unknown, lim: number): void })
    .call({ addSliderBox: (_sel: string, name: string, min: number, max: number, step: number, cbName?: string) => Settings.addSliderBox('#t7', name, min, max, step, cbName) }, 0.9);
  const min = +/min="([\d.]+)"/.exec(el('#t7').html)![1];
  check('Theme tab HUD scale slider starts at the phone pinch minimum (' + min + ' / ' + pc.defaultSettings.hudScale + '): a pinched value sits on the thumb', min === pc.defaultSettings.hudScale && min === 0.3);
  pc._lmHudScaleLimit = () => 1.1; pc.lmHudScale = () => Math.min(pc.defaultSettings.hudScale, pc._lmHudScaleLimit!());
  pc.defaultSettings.hudScale = 1.1;
  pc.hudPinch!(50);
  const kept = pc.defaultSettings.hudScale;
  pc._lmHudScaleLimit = () => 1.5;
  pc.hudPinch!(100);
  check('phone pinch: spreading keeps the default 1.1 at a 1.1 screen top (' + kept + ') and grows up to a 1.5 top (' + pc.defaultSettings.hudScale + ')',
    kept === 1.1 && Math.abs(pc.defaultSettings.hudScale - 1.4) < 1e-9);
  let saves = 0;
  pc.Settings.saveThemeSettings = () => { saves++; }; pc.setTimeout = f => { f(); };
  pc._lmHudScaleLimit = () => 0.9; pc.defaultSettings.hudScale = 1.1;
  const ui: Record<string, { value?: unknown; textContent?: string }> = { 'hudScale-slider': Object.assign(new FakeInput(), { value: '' }), 'hudScale-value': { textContent: '' } };
  pc.document.getElementById = id => ui[id] || null; pc.T = (k, arg) => k + ':' + arg;
  pc.hudPinch!(30);
  const spread = pc.defaultSettings.hudScale, spreadSaves = saves;
  check('phone pinch: a stored 1.1 at a 0.9 screen top shows 90% in the label and 0.9 on the slider (' + pc.zP.textContent + ', ' + ui['hudScale-slider'].value + ', ' + ui['hudScale-value'].textContent + ')',
    /:90$/.test(pc.zP.textContent || '') && ui['hudScale-slider'].value === 0.9 && ui['hudScale-value'].textContent === '0.9');
  pc.hudPinch!(-30);
  check('phone pinch: a spread at a 0.9 screen top keeps the stored 1.1 (' + spread + ', saves ' + spreadSaves + '); a pinch lowers it (' + pc.defaultSettings.hudScale + ')',
    spread === 1.1 && spreadSaves === 0 && Math.abs(pc.defaultSettings.hudScale - 0.81) < 1e-9 && saves === 1);
}
Settings.addSliderBox('#t3', 'chatScale', 1, 9, 0.01, 'cbTest');
check('slider: a call above the schema top gets the schema top', /max="2"/.test(el('#t3').html));
Settings.addSliderBox('#t4', 'cellShadowBlur', 0, 100, 0);
Settings.addSliderBox('#t6', 'cellShadowOffsetX', -50, 50, 1);
check('slider: a range without a step takes the call\'s step, else any value', /step="any"/.test(el('#t4').html) && /step="1"/.test(el('#t6').html));
const s = el('#bordersWidth-slider');
s.v = '13'; s.trigger('input');
check('slider input: a value from a script off the steps is put on them', DS.bordersWidth === 14 && el('#bordersWidth-value').t === 14 && cb === 1);
s.v = '40'; s.trigger('input');
check('slider input: a value the slider shows is kept exactly', DS.bordersWidth === 40 && cb === 2);
s.v = 'abc'; s.trigger('input');
check('slider input: not a number changes nothing', DS.bordersWidth === 40 && cb === 2);

// ── the Theme Workshop uses the same schema
const pc2: {
  console: Console; JSON: JSON; Math: Math; Date: DateConstructor; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite;
  setTimeout(): void; clearTimeout(): void; lmT: (k: string) => string; _lmG1e?: (s: unknown) => string;
  window?: unknown; localStorage: ReturnType<typeof makeStorage>;
  LMThemeWorkshop?: { core: { themeValue(k: string, v: unknown): unknown } };
} = { console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { }, lmT: k => k, localStorage: makeStorage() };
pc2.window = pc2;
vm.createContext(pc2);
vm.runInContext(mainAst.span('themePresets', 'defaultSettings'), pc2);
vm.runInContext(mainAst.span('defaultSettings', 'cimg2'), pc2);
vm.runInContext(mainAst.span('defaultmapsettings', 'profiles'), pc2);
vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/' + 'themeworkshop.js')), pc2);
const W = pc2.LMThemeWorkshop!.core;
check('workshop: the same schema (fitted, choices, colours)', W.themeValue('bordersWidth', 13) === 14 && W.themeValue('namesScale', 99) === 2 && W.themeValue('namesFont', 'bad') === undefined && W.themeValue('preset', 'legendv1') === undefined && W.themeValue('bgColor', 'url(x)') === undefined && W.themeValue('bgColor', '#010203') === '#010203');
check('workshop: every default it takes is kept exactly', Object.keys(TD).every(k => { const v = W.themeValue(k, TD[k]); return v === undefined || v === TD[k]; }));

/* every game preset / menu theme through the real font setters of setTheme */
{
  const fc: {
    console: Console; JSON: JSON; Math: Math; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite;
    setTimeout(): void; clearTimeout(): void; lmT: (k: string) => string; _lmG1e?: (s: unknown) => string; ogario: Record<string, unknown>; application: { resetMiniMapSectors(): void };
    window?: unknown; $?: unknown; textLanguage: Record<string, string>; _lmCssNum: (v: unknown, a: unknown, b: unknown, d: unknown) => unknown;
    defaultSettings?: Record<string, unknown>; themePresets?: Record<string, Record<string, unknown>>; themeMenus?: Record<string, Record<string, unknown>>;
  } = { console, JSON, Math, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { }, lmT: k => k, ogario: {}, application: { resetMiniMapSectors() { } }, textLanguage: {}, _lmCssNum: (_v, _a, _b, d) => d };
  const fe = (): unknown => new Proxy(function () { }, { get: (_t, p) => p === 'length' ? 0 : fe, apply: () => fe() });
  fc.window = fc; fc.$ = fe;
  vm.createContext(fc);
  vm.runInContext(mainAst.span('themePresets', 'defaultSettings'), fc);
  vm.runInContext(mainAst.span('defaultSettings', 'cimg2'), fc);
  const FS = vm.runInContext('({ addCustomCSS() { },\n' + mainAst.span('setFont') + mainAst.span('setFontFamily', 'setThemeMenu') +
    mainAst.span('setFonts') + mainAst.span('setHudFont') + mainAst.span('setMiniMapFont') + '\n})', fc) as {
    setFonts(): void; setHudFont(): void; setMiniMapFont(): void; setFontFamily(n: unknown): unknown; setFontWeight(n: unknown): unknown;
  };
  const FD = fc.defaultSettings!, base = JSON.parse(JSON.stringify(FD)) as Record<string, unknown>;
  const fontKeys = Object.keys(TD).filter(k => /Font$/.test(k) && own(TD, k + 'Family') && own(TD, k + 'Weight'));
  const fontOff: string[] = [];
  ([['themePresets', fc.themePresets!], ['themeMenus', fc.themeMenus!]] as const).forEach(([n, m]) => Object.keys(m).forEach(p => {
    Object.assign(FD, base);
    fontKeys.forEach(k => { FD[k + 'Family'] = 'Allura'; FD[k + 'Weight'] = 100; });
    Object.keys(m[p]).forEach(k => { if (own(TD, k)) FD[k] = m[p][k]; });
    FS.setFonts(); FS.setHudFont(); FS.setMiniMapFont();
    fontKeys.forEach(k => { if (FD[k + 'Family'] !== FS.setFontFamily(FD[k]) || FD[k + 'Weight'] !== FS.setFontWeight(FD[k])) fontOff.push(n + '.' + p + '.' + k + '=' + FD[k] + ' drawn ' + FD[k + 'Weight'] + ' ' + FD[k + 'Family']); });
  }));
  check('fonts: the setters cover every font setting (' + fontKeys.join(', ') + ')', fontKeys.length === 6);
  check('fonts: after every preset / menu theme each font\'s family and weight are the font\'s', fontOff.length === 0 || (console.log('   ' + fontOff.slice(0, 8).join('; ')), false));
}

/* Game brightness / saturation */
{
  const fsrc = mainAst.span('setGameFilter').replace(/,\s*$/, '');
  interface StyleNode { id: string; textContent: string; parentNode?: { removeChild(x: StyleNode): void } }
  const styles: Record<string, StyleNode> = {};
  const doc = {
    head: { appendChild(e: StyleNode) { styles[e.id] = e; e.parentNode = { removeChild(x) { delete styles[x.id]; } }; } },
    getElementById: (id: string) => styles[id] || null, createElement: (): StyleNode => ({ id: '', textContent: '' })
  };
  const gctx: { document: typeof doc; isFinite: typeof isFinite; defaultSettings: { gameBrightness: number; gameSaturation: number }; f?: () => void } = {
    document: doc, isFinite, defaultSettings: { gameBrightness: 100, gameSaturation: 100 }
  };
  vm.createContext(gctx);
  vm.runInContext('var o = {' + fsrc + '}; var f = function () { o.setGameFilter(); };', gctx);
  gctx.f!();
  check('game filter: none at 100 / 100', !styles['lm-game-filter']);
  gctx.defaultSettings.gameBrightness = 80; gctx.defaultSettings.gameSaturation = 0; gctx.f!();
  check('game filter: brightness 80 and saturation 0 on the game canvases', !!(styles['lm-game-filter'] && styles['lm-game-filter'].textContent === 'body > canvas{filter:brightness(80%) saturate(0%);}'));
  gctx.defaultSettings.gameBrightness = 100; gctx.defaultSettings.gameSaturation = 100; gctx.f!();
  check('game filter: back to 100 / 100 removes the rule', !styles['lm-game-filter']);
}

/* HUD image ownership */
{
    const url = 'https://example.invalid/a (b).png?sig=a%2Bb&size=2';
    check('CSS URL: spaces, parentheses and query parameters are preserved', ctx._lmCssUrl!(url) === 'url("' + url + '")');
    check('CSS URL: explicit unsupported scheme and embedded controls rejected',
        ['javascript:fixture', 'file:///local.png', 'data:text/html,test', 'https://x/\nimage.png'].every(u => ctx._lmCssUrl!(u) === 'none'));
    check('CSS URL: relative, HTTPS and data image links supported',
        ['assets/test.png', '/test.png', 'https://example.invalid/test.png', 'data:image/png;base64,AAAA'].every(u => ctx._lmCssUrl!(u) !== 'none'));
    check('theme schema: rejects unsupported image scheme, preserves valid custom URL and clear',
        V('menuBg', 'javascript:fixture') === undefined && V('customCursor', 'file:///x') === undefined &&
        V('customBackground', url) === url && V('menuBg', '') === '');
    interface BgEl { style: { backgroundImage: string; opacity: string } }
    interface ProbeImg { onerror: (() => void) | null; onload: () => void }
    const elements: Record<string, BgEl> = {}, probes: ProbeImg[] = [], timers = new Map<number, number>(), callbacks = new Map<number, () => void>(), events: Record<string, () => void> = {};
    let id = 0, repaints = 0;
    const make = (): BgEl => ({ style: { backgroundImage: '', opacity: '' } });
    function FakeImage(this: ProbeImg) { probes.push(this); }
    const h: {
        document: { querySelector: (sel: string) => BgEl | null };
        Image: typeof FakeImage;
        setTimeout: (fn: () => void, delay: number) => number;
        clearTimeout: (n: number) => boolean;
        getComputedStyle: (e: BgEl) => BgEl['style'];
        addEventListener: (name: string, fn: () => void) => void;
        localStorage: ReturnType<typeof makeStorage>;
        window?: unknown;
        lmHudBg?: { apply(sel: string, url: string): void };
    } = {
        document: { querySelector: sel => elements[sel] || null },
        Image: FakeImage,
        setTimeout: (fn, delay) => { timers.set(++id, delay); callbacks.set(id, fn); return id; },
        clearTimeout: n => timers.delete(n),
        getComputedStyle: e => { repaints++; return e.style; },
        addEventListener: (name, fn) => { events[name] = fn; },
        localStorage: makeStorage()
    };
    h.window = h;
    vm.createContext(h);
    vm.runInContext(mainAst.span('_lmCssUrl'), h);
    vm.runInContext(mainAst.span('window.lmHudBg'), h);
    const owner = h.lmHudBg!, sel = '#leaderboard-hud';
    elements[sel] = make();
    owner.apply(sel, url);
    owner.apply(sel, url);
    check('HUD background: repeated application deduplicates image probe', probes.length === 1);
    const firstError = probes[0].onerror!;
    firstError(); const first = id;
    check('HUD background: existing first retry delay remains two seconds', timers.get(first) === 2000);
    events.online();
    check('HUD background: online retry cancels previous timer', probes.length === 2 && !timers.has(first));
    callbacks.get(first)!(); firstError();
    check('HUD background: superseded timer and probe cannot modify newer retry', probes.length === 2 && timers.size === 0);
    probes[1].onload();
    check('HUD background: successful retry repaints only once', repaints === 1);
    owner.apply(sel, '/second.png'); const old = probes.at(-1)!, stale = old.onerror!;
    elements[sel] = make();
    owner.apply(sel, '/second.png');
    stale();
    check('HUD background: replacement element owns its own probe, old callback inert',
        probes.at(-1) !== old && old.onerror === null && timers.size === 0);
    probes.at(-1)!.onerror!(); const retry = id;
    elements[sel].style.backgroundImage = 'url("temporary.png")';
    timers.delete(retry); callbacks.get(retry)!();
    check('HUD background: temporary overlay is not overwritten or retried', (elements[sel].style.backgroundImage as string) === 'url("temporary.png")' && timers.size === 0);
    owner.apply(sel, '/second.png'); const last = probes.at(-1)!, late = last.onerror!;
    owner.apply(sel, '');
    late(); events.online();
    check('HUD background: clearing cancels pending probe and leaves no retry or opacity',
        (elements[sel].style.backgroundImage as string) === '' && (elements[sel].style.opacity as string) === '' && timers.size === 0 && last.onerror === null);
    owner.apply(sel, 'javascript:fixture');
    check('HUD background: invalid URL does not allocate an image probe', probes.at(-1) === last);
}

/* Identical stylesheets must not be rewritten */
{
    let writes = 0, notices = 0, creates = 0, value = '';
    const style = { appendTo() { creates++; return this; }, text(v?: string) { if (v === undefined) return value; writes++; value = v; return this; } };
    const x: { $: () => typeof style; lmThemeChanged: () => number; window?: unknown } = { $: () => style, lmThemeChanged: () => notices++ };
    x.window = x;
    vm.createContext(x);
    const settings = vm.runInContext('({' + mainAst.span('addCustomCSS') + '})', x) as { addCustomCSS(n: string, css: string): void };
    settings.addCustomCSS('hudCSS', '.hud{color:red}');
    settings.addCustomCSS('hudCSS', '.hud{color:red}');
    check('theme CSS: equal text skips stylesheet mutation but preserves change notification', writes === 1 && notices === 2 && creates === 1);
    settings.addCustomCSS('hudCSS', '.hud{color:blue}');
    check('theme CSS: changed text is applied to the existing stylesheet', writes === 2 && notices === 3 && creates === 1 && value.includes('blue'));
    value = 'external change';
    settings.addCustomCSS('hudCSS', '.hud{color:blue}');
    check('theme CSS: external modification is repaired rather than trusting a cached value', writes === 3 && value.includes('blue'));
}

/* Temporary visual cleanup */
{
    const elements: Record<string, { style: { backgroundImage: string; opacity: string; [k: string]: string } }> = {};
    const callbacks = new Map<number, () => void>(), pending = new Map<number, number>(), restored: string[] = [];
    let seq = 0;
    for (const sel of ['#canvas', '#leaderboard-hud', '#minimap-hud']) elements[sel] = { style: { backgroundImage: '', opacity: '' } };
    function FakeAudio(this: { play(): Promise<void> }) { this.play = () => Promise.resolve(); }
    const x: {
        document: { querySelector: (sel: string) => { style: Record<string, string> } | null };
        Audio: typeof FakeAudio;
        setTimeout: (fn: () => void, delay: number) => number;
        clearTimeout: (id: number) => boolean;
        canvasbimg: string;
        _lmCssUrl: typeof ctx._lmCssUrl;
        lmHudBgSaved: () => string;
        lmHudBgImage: (sel: string, url: string) => void;
        $: (sel: string) => { css(k: string | Record<string, unknown>, v?: unknown): unknown };
        window?: unknown;
        settrolling?: () => void;
    } = {
        document: { querySelector: sel => elements[sel] || null },
        Audio: FakeAudio,
        setTimeout: (fn, delay) => { pending.set(++seq, delay); callbacks.set(seq, fn); return seq; },
        clearTimeout: id => pending.delete(id),
        canvasbimg: '',
        _lmCssUrl: ctx._lmCssUrl,
        lmHudBgSaved: () => '/saved.png',
        lmHudBgImage: (sel, url) => { restored.push(sel); elements[sel].style.backgroundImage = url; elements[sel].style.opacity = '0.8'; },
        $: sel => ({
            css(k, v) {
                const values = typeof k === 'string' ? { [k]: v } : k;
                for (const name of Object.keys(values)) elements[sel].style[name === 'background-image' ? 'backgroundImage' : name] = String(values[name]);
                return this;
            }
        })
    };
    x.window = x;
    vm.createContext(x);
    vm.runInContext(_lmReadSource('LMexpress/modules/ui/effects.js'), x);
    const fire = (id: number): void => { pending.delete(id); callbacks.get(id)!(); };
    const bgOf = (sel: string): string => elements[sel].style.backgroundImage;
    const opOf = (sel: string): string => elements[sel].style.opacity;
    x.settrolling!();
    const old = [...pending.keys()];
    x.settrolling!();
    const current = [...pending.keys()];
    old.forEach(fire);
    check('visual cleanup: superseded effect callbacks cannot alter or restore current backgrounds',
        current.length === 3 && pending.size === 3 && restored.length === 0);
    elements['#canvas'].style.backgroundImage = 'new-canvas.png';
    elements['#leaderboard-hud'] = { style: { backgroundImage: 'new-element.png', opacity: '1' } };
    elements['#minimap-hud'].style.opacity = '0.4';
    current.forEach(fire);
    check('visual cleanup: newer canvas background and replacement HUD are preserved',
        bgOf('#canvas') === 'new-canvas.png' && bgOf('#leaderboard-hud') === 'new-element.png');
    check('visual cleanup: original minimap image removed but newer opacity preserved',
        restored.join(',') === '#minimap-hud' && bgOf('#minimap-hud') === '/saved.png' && opOf('#minimap-hud') === '0.4');
    x.settrolling!();
    const next = [...pending.keys()];
    next.forEach(fire);
    check('visual cleanup: empty saved canvas background clears image and opacity',
        bgOf('#canvas') === '' && opOf('#canvas') === '' && pending.size === 0);
}

// -- #80 permanent fault: the stored theme cannot be read at all (every read throws): the theme
// saves stay refused, the stored theme is never written over with the defaults
{
  const St = vm.runInContext('({\n' + mainAst.span('loadThemeSettings', 'lmToggleBigMinimap') + '\n})', ctx) as {
    loadThemeSettings(): void; saveThemeSettings(): void; _lmThemeReadBlocked?: boolean;
  };
  const ls = ctx.localStorage, realGet = ls.getItem, warn = console.warn;
  ls.setItem('ogarioThemeSettings', JSON.stringify(Object.assign({}, TD, { mainColor: '#654321' })));
  const before = ls._map.get('ogarioThemeSettings');
  ls.getItem = (k: string) => { if (k === 'ogarioThemeSettings') throw new Error('SecurityError'); return realGet(k); };
  console.warn = () => { };
  let refused = 0;
  try {
    St.loadThemeSettings();
    for (let i = 0; i < 2; i++) { try { St.saveThemeSettings(); } catch { refused++; } }
  } finally { console.warn = warn; ls.getItem = realGet; }
  check('#80 permanent fault: unreadable theme: the read latch holds, every later save is refused, the stored theme is untouched',
    St._lmThemeReadBlocked === true && refused === 2 && ls._map.get('ogarioThemeSettings') === before);
}

console.log(fail ? fail + ' theme settings check(s) FAILED' : 'all theme settings checks passed');
process.exit(fail ? 1 : 0);
