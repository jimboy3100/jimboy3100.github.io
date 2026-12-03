/* HUD scale per screen: the real _lmHudScaleLimit / _lmHudScaleNow, Settings.setHudScale and the
 * theme load and save of ogario/ogario.v4.js (run in a vm). A small screen shows the HUD at most
 * at its limit (0.9 / 1 / 1.1), but the player's own value stays in the settings: a larger value
 * chosen on a big screen came back as the small screen's limit after the next theme save
 * (setHudScale wrote the limit into defaultSettings.hudScale).
 * node developers/tests/hudscale.js */
'use strict';
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource } = sourcePaths;

const main = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
  _map?: Map<string, string>;
}
interface HudCtx {
  console: Console; JSON: JSON; Math: Math; Date: DateConstructor; Object: ObjectConstructor; Array: ArrayConstructor;
  Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite; parseFloat: typeof parseFloat;
  setTimeout(): void; clearTimeout(): void; lmT(k: string): string;
  window?: HudCtx;
  screen?: { height: number };
  localStorage?: StorageLike;
  $?: unknown;
  jQuery?: unknown;
  textLanguage?: Record<string, unknown>;
  ogario?: { hudScale: number };
  _lmMenuFitQueue?: () => void;
  fitQueued?: number;
  defaultSettings?: { hudScale: number };
  _lmHudScaleLimit?: (h: number) => number;
  _lmHudScaleNow?: (v?: unknown, h?: number) => number;
  document?: { getElementById(id: string): unknown };
}
interface HudSettings {
  loadThemeSettings(): void;
  setHudScale(): void;
  saveThemeSettings(): void;
  addCustomCSS(name: string, text: string): void;
  _css: Record<string, string>;
}
interface JqEl {
  length: number;
  css(k: string, v: unknown): JqEl;
  width(v: unknown): JqEl;
  text(v?: unknown): unknown;
  val(v?: unknown): unknown;
  closest(): JqEl;
  find(s: string): JqEl;
}

/* one browser start: a fresh page on a screen of the given height with the given storage */
function start(screenH: number, storage: StorageLike) {
  const styles: Record<string, Record<string, unknown>> = {};
  const el = (sel: string): JqEl => {
    const o = () => (styles[sel] = styles[sel] || {});
    const e: JqEl = { length: 1, css(k, v) { o()[k] = v; return e; }, width(v) { o().width = v; return e; },
      text(v) { if (v === undefined) return o().text; o().text = v; return e; }, val(v) { if (v === undefined) return o().val; o().val = v; return e; },
      /* the Theme tab's slider box: the label's box holds the slider */
      closest() { return e; }, find(s) { return el(s); } };
    return e;
  };
  const ctx: HudCtx = { console, JSON, Math, Date, Object, Array, Number, String, isFinite, parseFloat, setTimeout() { }, clearTimeout() { }, lmT: k => k };
  ctx.window = ctx;
  ctx.screen = { height: screenH };
  ctx.localStorage = storage;
  ctx.$ = ctx.jQuery = el;
  ctx.textLanguage = {};
  vm.createContext(ctx);
  vm.runInContext(cut('function readLocalStorageJSON(', '/* ─── Persistent Skin & Audio Storage'), ctx);
  vm.runInContext(cut('var themePresets = {', 'var defaultSettings = {'), ctx);
  vm.runInContext(cut('var defaultSettings = {', 'cimg2 = new Image;'), ctx);
  vm.runInContext(cut('var defaultmapsettings = {', '/* ─── §3.3 profiles'), ctx);
  vm.runInContext('var profiles = [];', ctx);
  vm.runInContext(cut('function _lmCssNum(', 'function _lmCssUrl('), ctx);
  vm.runInContext(cut('    function _lmHudScaleLimit(', '    function _lmMenuFitQueue()'), ctx);
  ctx.ogario = { hudScale: 1 };
  ctx._lmMenuFitQueue = () => { ctx.fitQueued = (ctx.fitQueued || 0) + 1; };
  const Settings = vm.runInContext('({\n' +
    cut('        loadThemeSettings() {', '        /* Hotkey (no default key): enlarge the minimap') +
    cut('        setHudScale() {', '        setChat() {') +
    '        addCustomCSS(name, text) { this._css[name] = text; }, _css: {}\n})', ctx) as HudSettings;
  Settings.loadThemeSettings();
  Settings.setHudScale();
  return { ctx, Settings, styles, DS: ctx.defaultSettings! };
}
function makeStorage(): StorageLike {
  const m = new Map<string, string>();
  return { getItem: k => (m.has(k) ? m.get(k)! : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, _map: m };
}
const stored = (s: StorageLike): number | undefined => (JSON.parse(s.getItem('ogarioThemeSettings') || '{}') as { hudScale?: number }).hudScale;
const scaleVar = (p: { Settings: HudSettings }): string | undefined => (/--lm-hud-scale:([\d.]+)/.exec(p.Settings._css.hudScaleVarCSS || '') || [])[1];

const st = makeStorage();
/* 1. big screen (1440 px): the player picks 1.21 on the slider and the theme is saved */
let p = start(1440, st);
check('screen limits: 0.9 up to 800 px, 1 up to 992, 1.1 up to 1080, else 1.5',
  [[768, 0.9], [800, 0.9], [900, 1], [992, 1], [1080, 1.1], [1081, 1.5], [1440, 1.5]].every(([h, l]) => p.ctx._lmHudScaleLimit!(h) === l));
p.DS.hudScale = 1.21; p.ctx.ogario!.hudScale = 1.21;
p.Settings.setHudScale();
p.Settings.saveThemeSettings();
check('big screen: the HUD uses 1.21', scaleVar(p) === '1.21' && p.styles['#leaderboard-hud'].transform === 'scale(1.21)');
check('big screen: 1.21 is saved', stored(st) === 1.21);
/* 2. small screen (768 px): the HUD is shown at 0.9, the settings keep 1.21, a theme save keeps 1.21 */
p = start(768, st);
check('small screen: the HUD uses the screen limit 0.9 (font ' + p.styles['#overlays-hud']['font-size'] + ')',
  scaleVar(p) === '0.9' && p.styles['#leaderboard-hud'].transform === 'scale(0.9)' && p.styles['#overlays-hud']['font-size'] === '18px');
check('small screen: the effective scale is 0.9', p.ctx._lmHudScaleNow!() === 0.9);
check('small screen: the player\'s 1.21 stays in the settings (was 0.9)', p.DS.hudScale === 1.21 && p.ctx.ogario!.hudScale === 1.21);
p.Settings.saveThemeSettings();
check('small screen: a theme save keeps 1.21 (was 0.9)', stored(st) === 1.21);
/* a value under the limit is used as it is */
p.DS.hudScale = 0.7; p.Settings.setHudScale();
check('small screen: 0.7 (under the limit) is used as it is', scaleVar(p) === '0.7' && p.ctx._lmHudScaleNow!() === 0.7);
p.DS.hudScale = 1.21; p.Settings.setHudScale();
/* the Theme tab's label and slider show the drawn scale on every path (here the start and a later
 * setHudScale, as a preset or an import ends): a stored 1.1 at a 0.9 top showed "1.1" by a 0.9 thumb */
const st2 = makeStorage();
st2.setItem('ogarioThemeSettings', JSON.stringify({ hudScale: 1.1 }));
const q = start(768, st2);
const lbl = (): unknown => (q.styles['#hudScale-value'] || {}).text, thumb = (): unknown => (q.styles['#hudScale-slider'] || {}).val;
check('small screen: a stored 1.1 shows 0.9 in the Theme tab label and slider (' + lbl() + ', ' + thumb() + ')',
  lbl() === '0.9' && thumb() === 0.9 && q.DS.hudScale === 1.1);
q.styles['#hudScale-value'] = { text: '1.1' }; q.Settings.setHudScale();
q.Settings.saveThemeSettings();
check('small screen: setHudScale after a theme load writes the drawn 0.9 over the stored 1.1 in the label; 1.1 stays stored',
  lbl() === '0.9' && stored(st2) === 1.1);
q.DS.hudScale = 0.7345; q.Settings.setHudScale();
check('a pinched 0.7345 shows 0.73 in the label and stays exact on the slider', lbl() === '0.73' && thumb() === 0.7345);
/* 3. big screen again: 1.21 */
p = start(1440, st);
check('big screen again: 1.21 is back (HUD and settings)', p.DS.hudScale === 1.21 && scaleVar(p) === '1.21');
/* a broken value counts as 1 */
check('a broken hudScale counts as 1', p.ctx._lmHudScaleNow!('x', 1440) === 1 && p.ctx._lmHudScaleNow!(NaN, 768) === 0.9);
/* 4. a phone sizes the leaderboard (its fit) and a tablet the teamboard with an inline !important
 * transform: the theme HUD scale (slider, the phone's menu pinch) leaves those, and still scales a
 * box without one. Up to 3.702 it replaced them, and the phone stylesheet's 0.75 showed instead. */
const inline = (v: string, pr: string) => ({ style: { getPropertyPriority: (k: string) => (k === 'transform' ? pr : ''), v } });
const inlineEls1: Record<string, unknown> = { 'leaderboard-hud': inline('scale(0.5)', 'important'), 'top5-hud': inline('scale(0.9)', 'important') };
p.ctx.document = { getElementById: (id: string) => inlineEls1[id] || null };
delete p.styles['#leaderboard-hud']; delete p.styles['#top5-hud'];
p.DS.hudScale = 0.6; p.Settings.setHudScale();
check('phone: the fitted leaderboard and the tablet teamboard keep their own size',
  !(p.styles['#leaderboard-hud'] || {}).transform && !(p.styles['#top5-hud'] || {}).transform && scaleVar(p) === '0.6');
const inlineEls2: Record<string, unknown> = { 'leaderboard-hud': inline('scale(0.5)', ''), 'top5-hud': inline('', '') };
p.ctx.document = { getElementById: (id: string) => inlineEls2[id] || null };
p.Settings.setHudScale();
check('without an !important transform both follow the HUD scale',
  p.styles['#leaderboard-hud'].transform === 'scale(0.6)' && p.styles['#top5-hud'].transform === 'scale(0.6)');
delete p.ctx.document;

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
