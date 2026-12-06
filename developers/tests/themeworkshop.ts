/* Theme workshop checks: package validation (malicious and oversized input), export / import
 * round trip, comparison, version history rotation, storage caps and the shipped gallery of
 * ogario/modules/themeworkshop.js, against the real theme schema of ogario/ogario.v4.js.
 * node developers/tests/themeworkshop.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');
import i18n = require('./lib/i18n-env');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const main = _lmReadSource('ogario/ogario.v4.js');
const mod = _lmReadSource(_lmResolvePath('ogario/modules/' + 'themeworkshop.js'));
const catalogue = _lmReadSource(_lmResolvePath('ogario/themes/' + 'catalogue.json'));
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };

function makeStorage(limit: number) {
  const m = new Map<string, string>();
  const size = (): number => { let n = 0; m.forEach((v, k) => { n += k.length + v.length; }); return n; };
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { v = String(v); const old = m.get(k); m.set(k, v); if (limit && size() > limit) { if (old === undefined) m.delete(k); else m.set(k, old); throw new Error('QuotaExceededError'); } },
    removeItem: (k: string) => { m.delete(k); },
    _map: m
  };
}

interface TwEntry {
  id: string;
  name: string;
  author?: string;
  description?: string;
  created: number;
  updated?: number;
  src?: string;
  body: { theme: Record<string, unknown>; sounds?: Record<string, string>; hudLayout?: string };
  history?: Array<{ t: number; body: { theme: Record<string, unknown> } }>;
}
interface TwParsed {
  ok: boolean;
  error?: string;
  dropped: string[];
  urls: Array<{ key: string }>;
  pkg: TwEntry;
}
interface TwCore {
  MAX_THEMES: number;
  KEY_STORE: string;
  parsePackage(input: unknown): TwParsed;
  cleanUrl(u: string): string;
  toPackage(e: TwEntry): { format: string; version: number; cursor?: string; background?: string; created: string; theme: Record<string, unknown> };
  sparseTheme(t: Record<string, unknown>): Record<string, unknown>;
  effectiveTheme(body: { theme: Record<string, unknown> }, cur: Record<string, unknown>): Record<string, unknown>;
  diffBodies(a: Record<string, unknown>, b: Record<string, unknown>, cur: Record<string, unknown>): Array<{ key: string; a: unknown; b: unknown; part: string; label: string }>;
  pushHistory(e: TwEntry, body: { theme: Record<string, unknown> }, t: number): boolean;
  restoreVersion(e: TwEntry, idx: number, t: number): boolean;
  cleanStore(raw: unknown): { themes: TwEntry[] };
  fitStore(fat: { v: number; themes: TwEntry[] }, max: number): boolean;
  loadStore(): { themes: TwEntry[] };
  saveStore(st: { v: number; themes: TwEntry[] }): string;
  fitRect(vp: { w: number; h: number }, bells: Array<{ left: number; top: number; right: number; bottom: number }>, pad: number, minW: number, minH: number): { top: number; left: number; width: number; height: number; overlap: boolean };
  cleanCatalogue(cat: unknown): Array<{ pkg: TwEntry; gid: string }> | null;
  builtins(): Array<{ kind: string; key: string; name: string; bid: string }>;
  presetMap(b: { kind: string; key: string }): Record<string, unknown> | null;
  themeValue(k: string, v: unknown): unknown;
  builtinBody(b: { kind: string; key: string }, base: { theme: Record<string, unknown> }): { theme: Record<string, unknown> } | null;
}

/* the English texts of the language packs (developers/i18n/src), as lmT gives them */
const i18nLib = require('../i18n/lib') as { readAll(): Record<string, Record<string, { en: string }>> };
const EN: Record<string, string> = {};
Object.values(i18nLib.readAll()).forEach((a) => Object.keys(a).forEach((k) => { EN[k] = a[k].en; }));
const enT = (k: string, v?: unknown): string => {
  const s = EN[k]; if (s === undefined) return k; if (v == null) return s;
  const arr = typeof v !== 'object' ? [v] : (v as Record<string, unknown>);
  return s.replace(/{([A-Za-z0-9_]+)}/g, (m, n: string) => ((arr as Record<string, unknown>)[n] != null ? String((arr as Record<string, unknown>)[n]) : m));
};
const ctx: {
  lmT: typeof enT; console: Console; JSON: JSON; Math: Math; Date: DateConstructor; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite;
  setTimeout(): void; clearTimeout(): void;
  window?: unknown;
  localStorage?: ReturnType<typeof makeStorage> | { getItem(): string | null; setItem(): void; removeItem(): void };
  textLanguage?: Record<string, string>;
  LMThemeWorkshop?: { core?: TwCore };
  LM_THEME_DEFAULTS?: Record<string, unknown>;
  themePresets?: Record<string, Record<string, unknown>>;
  themeMenus?: Record<string, Record<string, unknown>>;
} = { lmT: enT, console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { } };
ctx.window = ctx;
ctx.localStorage = makeStorage(0);
ctx.textLanguage = { bgColor: 'Background', hudScale: '<b>HUD</b> scale', messageSound: 'Message notification sound' };
vm.createContext(ctx);
testHelpers.loadNamespace(ctx);
i18n(ctx as unknown as Parameters<typeof i18n>[0]);
/* the real schema: preset maps, defaultSettings + LM_THEME_DEFAULTS + lmThemeValue, the gameplay settings validator */
vm.runInContext(cut('var themePresets = {', 'var defaultSettings = {'), ctx);
vm.runInContext(cut('var defaultSettings = {', 'cimg2 = new Image;'), ctx);
vm.runInContext(cut('var defaultmapsettings = {', '/* ─── §3.3 profiles'), ctx);
vm.runInContext(mod, ctx);
const C = ctx.LMThemeWorkshop && ctx.LMThemeWorkshop.core;
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
if (!C) { console.log('FAIL LMThemeWorkshop.core missing'); process.exit(1); }
const TD = ctx.LM_THEME_DEFAULTS!;
const J = (v: unknown): string => JSON.stringify(v);
const pkg = (extra?: Record<string, unknown>) => Object.assign({ format: 'lm-theme', version: 1, name: 'Test', theme: { bgColor: '#123456' } }, extra || {});

// ── a normal package
let r = C.parsePackage(JSON.stringify(pkg({
  author: 'Me', description: 'Nice', created: '2025-03-01T10:00:00Z',
  theme: { bgColor: '#101010', hudScale: '1.2', darkTheme: 'false', namesFont: 'roboto-bold', menuPreset: 'legendv2', notATheme: 5, miniMapWidth: 9999 },
  sounds: { messageSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/a.mp3', other: 'https://x.y/z.mp3' },
  cursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_10.cur',
  hudLayout: 'Compact 2',
  extraTop: { a: 1 }
})));
check('valid package accepted', r.ok);
const t = r.ok ? r.pkg.body.theme : {};
check('values converted to the setting types, an old Menu theme name dropped quietly', t.bgColor === '#101010' && t.hudScale === 1.2 && t.darkTheme === false && t.namesFont === 'roboto-bold' && !('menuPreset' in t));
check('numbers clamped to the slider range', t.miniMapWidth === 400);
check('cursor URL becomes the theme cursor', t.customCursor === 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_10.cur');
check('unknown keys dropped (theme, sounds, top level)', !('notATheme' in t) && r.dropped.includes('notATheme') && r.dropped.includes('sounds.other') && r.dropped.includes('extraTop'));
check('sounds and HUD layout kept', r.ok && r.pkg.body.sounds!.messageSound === 'https://www.legendmod.ml/LMexpress/assets/sounds/a.mp3' && r.pkg.body.hudLayout === 'Compact 2');
check('created date read', r.ok && r.pkg.created === Date.parse('2025-03-01T10:00:00Z'));
check('URLs listed for review', r.ok && r.urls.length === 2 && r.urls.some(u => u.key === 'customCursor') && r.urls.some(u => u.key === 'messageSound'));

// ── wrong format, version, JSON
check('not JSON is refused', C.parsePackage('{nope').error === 'notJson');
check('other format is refused', C.parsePackage({ format: 'lm-profile', version: 1, theme: { bgColor: '#000' } }).error === 'notTheme');
check('newer version is refused with its own message', C.parsePackage(pkg({ version: 2 })).error === 'newer');
check('arrays and primitives are refused', C.parsePackage('[1,2]').error === 'notTheme' && C.parsePackage('"x"').error === 'notTheme' && C.parsePackage(null).error === 'notTheme');
check('a theme with nothing usable is refused', C.parsePackage(pkg({ theme: { nothing: 1, bgColor: 'url(x)' } })).error === 'empty');

// ── malicious input
const bad = ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'http://example.com/c.cur', 'data:image/png;base64,AAAA', '//example.com/x.png',
  'https://example.com/x.png)};body{background:red', "https://example.com/x'.png", 'https://example.com/a b.png', 'https://user:pw@example.com/x.png',
  'https://example.com/x.png"onerror="alert(1)', 'https://example.com\\@evil.com/x', 'https://' + 'a'.repeat(500) + '.com/x', ' javascript:alert(1)'];
bad.forEach(u => {
  const p = C.parsePackage(pkg({ cursor: u, background: u, sounds: { messageSound: u }, theme: { bgColor: '#000000', menuBg: u } }));
  check('URL refused everywhere: ' + u.slice(0, 50), p.ok && !('customCursor' in p.pkg.body.theme) && !('customBackground' in p.pkg.body.theme) && !('menuBg' in p.pkg.body.theme) && !p.pkg.body.sounds);
});
check('https URL with query accepted', C.cleanUrl('https://i.imgur.com/abc.png?x=1&y=2#z') === 'https://i.imgur.com/abc.png?x=1&y=2#z' && C.cleanUrl('') === '');
r = C.parsePackage(pkg({ name: '<img src=x onerror=alert(1)>Cool<script>alert(2)</script>', author: 'A\u0000B‮C<b>x</b>', description: 'd'.repeat(5000) }));
check('HTML and control characters removed from texts', r.ok && !/[<>]/.test(r.pkg.name) && r.pkg.name.includes('Cool') && !/[\u0000‮<>]/.test(r.pkg.author || ''));
check('texts capped (name 40, description 200)', r.ok && Array.from(r.pkg.name).length <= 40 && r.pkg.description!.length === 200);
check('empty name becomes "Theme"', C.parsePackage(pkg({ name: '<b></b>' })).pkg.name === i18n.t('modules.themeworkshop.defaultName'));
(ctx as unknown as { LMi18n: { setLang(l: string): void } }).LMi18n.setLang('el');
check('empty name in Greek after a language change', C.parsePackage(pkg({ name: '<b></b>' })).pkg.name === i18n.t('modules.themeworkshop.defaultName', null, 'el') && i18n.t('modules.themeworkshop.defaultName', null, 'el') !== 'Theme');
(ctx as unknown as { LMi18n: { setLang(l: string): void } }).LMi18n.setLang('en');
r = C.parsePackage(pkg({ theme: { bgColor: 'red;background:url(javascript:x)', mainColor: '#12345g', hudColor: 'rgba(0,0,0,0.4)', borderGlowColor: 'expression(alert(1))', virusColor: 'blue' } }));
check('colour check: CSS injection refused, plain colours kept', r.ok && !('bgColor' in r.pkg.body.theme) && !('mainColor' in r.pkg.body.theme) && !('borderGlowColor' in r.pkg.body.theme) && r.pkg.body.theme.hudColor === 'rgba(0,0,0,0.4)' && r.pkg.body.theme.virusColor === 'blue');
r = C.parsePackage(pkg({ theme: { bgColor: '#000', namesFont: 'Comic Sans; }', namesFontFamily: 'x}*{display:none', preset: 'constructor', menuPreset: 'legendv2', graphics: 'high' } }));
check('fonts must be known names; old Theme preset / Menu theme names dropped', r.ok && !('namesFont' in r.pkg.body.theme) && !('namesFontFamily' in r.pkg.body.theme) && !('preset' in r.pkg.body.theme) && !('menuPreset' in r.pkg.body.theme) && r.pkg.body.theme.graphics === 'high');
/* theme options removed since (chat position, sector symbol) and the HUD text size (a gameplay setting,
 * not a theme value) are refused; game brightness / saturation are theme values again */
r = C.parsePackage(pkg({ theme: { bgColor: '#000', chatPos: 'topright', sectorsSymbol: '*', gameBrightness: 90, gameSaturation: 90, a11yHudTextScale: 1.2 } }));
check('removed theme options are refused, brightness / saturation kept', r.ok && J(Object.keys(r.pkg.body.theme).sort()) === J(['bgColor', 'gameBrightness', 'gameSaturation']) && r.pkg.body.theme.gameBrightness === 90);
r = C.parsePackage(pkg({ theme: { bgColor: '#000', hudScale: 'NaN', chatScale: Infinity, namesScale: { valueOf: 1 }, cellsAlpha: [1], darkTheme: 1, checkonetimeLc2: true, lbTeammateColor: '#fff', commanderImage: 'https://x.com/a.png', customCursor: 'https://www.legendmod.ml/c.cur' } }));
check('NaN, Infinity, objects, arrays and wrong types dropped', r.ok && !('hudScale' in r.pkg.body.theme) && !('chatScale' in r.pkg.body.theme) && !('namesScale' in r.pkg.body.theme) && !('cellsAlpha' in r.pkg.body.theme) && !('darkTheme' in r.pkg.body.theme));
check('flag, LMexpress marker and commander images are not theme values', r.ok && !('checkonetimeLc2' in r.pkg.body.theme) && !('lbTeammateColor' in r.pkg.body.theme) && !('commanderImage' in r.pkg.body.theme) && r.pkg.body.theme.customCursor === 'https://www.legendmod.ml/c.cur');
r = C.parsePackage('{"format":"lm-theme","version":1,"name":"P","theme":{"__proto__":{"polluted":1},"constructor":{"x":1},"bgColor":"#000"},"__proto__":{"polluted":2}}');
check('__proto__ / constructor keys do nothing', r.ok && ({} as { polluted?: unknown }).polluted === undefined && (ctx.Object.prototype as { polluted?: unknown }).polluted === undefined && J(Object.keys(r.pkg.body.theme)) === J(['bgColor']));
check('executable values are not kept', (() => { const p = C.parsePackage({ format: 'lm-theme', version: 1, theme: { bgColor: '#000', mainColor: () => 1, menuBg: { toString() { return 'https://x.com/a.png'; } } } }); return p.ok && J(Object.keys(p.pkg.body.theme)) === J(['bgColor']); })());

// ── huge payloads
check('text over 64 KB refused before parsing', C.parsePackage('{"format":"lm-theme","version":1,"theme":{"bgColor":"#000"},"x":"' + 'a'.repeat(70000) + '"}').error === 'tooBig');
const many: Record<string, unknown> = { bgColor: '#000' }; for (let i = 0; i < 5000; i++) many['k' + i] = i;
check('a theme with thousands of keys refused', C.parsePackage(pkg({ theme: many })).error === 'tooBig');
r = C.parsePackage(pkg({ name: 'n'.repeat(1e6), description: 'd'.repeat(1e6), theme: { bgColor: '#000', menuBg: 'https://x.com/' + 's'.repeat(1e6) } }));
check('huge strings in a parsed object are cut or dropped', r.ok && r.pkg.name.length === 40 && r.pkg.description!.length === 200 && !('menuBg' in r.pkg.body.theme));

// ── export / import round trip
const entry: TwEntry = { id: 'a1', name: 'Round', author: 'Au', description: 'De', created: Date.parse('2025-01-02T00:00:00Z'), body: { theme: { bgColor: '#111111', customCursor: 'https://www.legendmod.ml/LMexpress/assets/cursors/cursor_03.cur', customBackground: '' }, sounds: { commandSound: '' }, hudLayout: 'Mine' } };
const out = C.toPackage(entry);
check('export: format, version, cursor / background at the top', out.format === 'lm-theme' && out.version === 1 && out.cursor === entry.body.theme.customCursor && out.background === '' && !('customCursor' in out.theme) && out.created === '2025-01-02T00:00:00.000Z');
r = C.parsePackage(JSON.stringify(out));
check('import of an export gives the same theme', r.ok && J(r.pkg.body) === J(entry.body) && r.pkg.name === 'Round' && r.pkg.author === 'Au');

// ── sparse and effective themes
const sp = C.sparseTheme(Object.assign({}, TD, { bgColor: '#222222' }));
check('a saved theme keeps only its differences (plus cursor / background)', sp.bgColor === '#222222' && !('mainColor' in sp) && 'customCursor' in sp);
const eff = C.effectiveTheme({ theme: { bgColor: '#222222' } }, Object.assign({}, TD, { mainColor: '#abcdef', customCursor: 'https://x.com/mine.cur' }));
check('applied theme: left-out values are the defaults, the cursor stays', eff.bgColor === '#222222' && eff.mainColor === TD.mainColor && eff.customCursor === 'https://x.com/mine.cur' && !('checkonetimeLc2' in eff) && !('lbTeammateColor' in eff));

// ── comparison
const cur = Object.assign({}, TD);
const rows = C.diffBodies({ theme: { bgColor: '#000000', hudScale: 1.2 } }, { theme: { bgColor: '#ffffff', hudScale: 1.2 }, sounds: { messageSound: '' }, hudLayout: 'X' }, cur);
check('diff lists what differs', rows.length === 3 && rows.some(x => x.key === 'bgColor' && x.a === '#000000' && x.b === '#ffffff') && rows.some(x => x.key === 'messageSound' && x.part === 'sound') && rows.some(x => x.key === 'hudLayout'));
check('diff labels translated, without markup', rows.find(x => x.key === 'bgColor')!.label === 'Background' && C.diffBodies({ theme: { hudScale: 1.1 } }, { theme: { hudScale: 1.3 } }, cur)[0].label === 'HUD scale');
check('diff label falls back to a readable key', C.diffBodies({ theme: { miniMapNickSize: 9 } }, { theme: { miniMapNickSize: 12 } }, cur)[0].label === 'Mini map nick size');
check('diff: left-out value counts as the default', C.diffBodies({ theme: { bgColor: TD.bgColor } }, { theme: { mainColor: TD.mainColor } }, cur).length === 0);
check('diff of a theme with itself is empty', C.diffBodies(entry.body, JSON.parse(J(entry.body)) as Record<string, unknown>, cur).length === 0);

// ── history rotation
const e: TwEntry = { id: 'h1', name: 'H', created: 1000, updated: 1000, body: { theme: { bgColor: '#000001' } }, history: [] };
for (let i = 2; i <= 8; i++) C.pushHistory(e, { theme: { bgColor: '#00000' + i } }, 1000 * i);
check('history keeps the last 5 versions, newest first', e.history!.length === 5 && e.body.theme.bgColor === '#000008' && J(e.history!.map(h => h.body.theme.bgColor)) === J(['#000007', '#000006', '#000005', '#000004', '#000003']));
check('history versions carry the time they were saved', e.history![0].t === 7000 && e.history![4].t === 3000);
check('saving the same theme again adds no version', !C.pushHistory(e, { theme: { bgColor: '#000008' } }, 9999) && e.history!.length === 5);
C.restoreVersion(e, 2, 10000);
check('restore: that version is the theme, the replaced one goes to the history', e.body.theme.bgColor === '#000005' && e.history![0].body.theme.bgColor === '#000008' && e.history!.length === 5 && !e.history!.some(h => h.body.theme.bgColor === '#000005'));
check('restore of a missing version does nothing', !C.restoreVersion(e, 9, 1) && e.body.theme.bgColor === '#000005');

// ── stored data
const st = C.cleanStore({ themes: [
  { id: 'a1', name: 'One<script>', body: { theme: { bgColor: '#010101' } }, history: [{ t: 5, body: { theme: { bgColor: '#020202' } } }, { body: { theme: { nope: 1 } } }, 'x'] },
  { id: 'a1', name: 'Dup', body: { theme: { bgColor: '#010101' } } },
  { id: 'BAD ID', name: 'x', body: { theme: { bgColor: '#010101' } } },
  { id: 'b2', name: 'No body' },
  { id: 'c3', name: 'Bad theme', body: { theme: { bgColor: 'javascript:x' } } },
  { id: 'd4', name: 'Ok', src: 'g:neon', body: { theme: { bgColor: '#030303' } }, history: Array.from({ length: 9 }, (_, i) => ({ t: Date.parse('2025-01-01') + i, body: { theme: { bgColor: '#04040' + i } } })) },
  { id: 'e5', name: 'Bad src', src: 'javascript:', body: { theme: { bgColor: '#030303' } } }
] });
check('stored themes: bad ids, duplicates and unusable bodies dropped', J(st.themes.map(x => x.id)) === J(['a1', 'd4', 'e5']) && st.themes[0].name === 'One');
check('stored history: invalid versions dropped, at most 5', st.themes[0].history!.length === 1 && st.themes[1].history!.length === 5);
check('stored source checked', st.themes[1].src === 'g:neon' && !('src' in st.themes[2]));
check('garbage store is empty', C.cleanStore('x').themes.length === 0 && C.cleanStore({ themes: 'x' }).themes.length === 0);
const big = C.cleanStore({ themes: Array.from({ length: 50 }, (_, i) => ({ id: 'x' + i, name: 'T' + i, body: { theme: { bgColor: '#000000' } } })) });
check('at most 30 themes', big.themes.length === C.MAX_THEMES);
// fitting the cap: oldest versions go first
const fat: { v: number; themes: TwEntry[] } = { v: 1, themes: [0, 1].map(i => ({ id: 'f' + i, name: 'F', created: 1, updated: 1, body: { theme: { bgColor: '#000000' } }, history: Array.from({ length: 5 }, (_, j) => ({ t: 1000 + j * 10 + i, body: { theme: { bgColor: '#00000' + j, x: 'y'.repeat(1000) } } })) })) };
const before = JSON.stringify(fat).length;
check('cap: oldest history versions dropped until it fits', C.fitStore(fat, before - 2500) && fat.themes[0].history!.length + fat.themes[1].history!.length === 7);
const left = fat.themes.reduce<number[]>((a, x) => a.concat(x.history!.map(h => h.t)), []);
check('cap: the oldest are the ones removed', ![1000, 1001, 1010].some(x => left.includes(x)) && left.includes(1011));
const fat2 = JSON.parse(J(fat)) as { v: number; themes: TwEntry[] };
check('cap: refused when even without history it is too big', !C.fitStore(fat2, 50) && fat2.themes.every(x => x.history!.length === 0));

// storage full: nothing changes, the old text stays
ctx.localStorage = makeStorage(400);
ctx.localStorage.setItem(C.KEY_STORE, JSON.stringify({ v: 1, themes: [{ id: 'k1', name: 'Kept', body: { theme: { bgColor: '#000000' } } }] }));
const full = C.loadStore();
full.themes.push({ id: 'k2', name: 'New', description: 'x'.repeat(300), created: 1, updated: 1, body: { theme: { bgColor: '#ffffff', menuMainColor: '#ffffff', hudMainColor: '#ffffff' } }, history: [] });
check('storage full: save reports it', C.saveStore({ v: 1, themes: full.themes }) === 'storageFull');
check('storage full: the stored themes are unchanged', C.loadStore().themes.length === 1 && C.loadStore().themes[0].name === 'Kept');
ctx.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
check('blocked storage: loads empty, save fails without throwing', C.loadStore().themes.length === 0 && C.saveStore({ v: 1, themes: [] }) === 'storageFull');
ctx.localStorage = makeStorage(0);
ctx.localStorage.setItem(C.KEY_STORE, '{"v":1,"themes":[{"id":"z1","name":"Z","body":{"theme":{"bgColor":"#000"}}}]');
check('broken stored JSON loads empty', C.loadStore().themes.length === 0);

// ── placement
let p = C.fitRect({ w: 915, h: 412 }, [{ left: 470, top: 6, right: 502, bottom: 38 }], 6, 300, 220);
check('window below a bell at the top: ' + J(p), p.top >= 44 && p.left === 8 && p.width === 899 && p.top + p.height <= 404 && !p.overlap);
p = C.fitRect({ w: 915, h: 412 }, [{ left: 875, top: 190, right: 907, bottom: 222 }], 6, 300, 220);
check('window left of a bell at the right edge: ' + J(p), p.left + p.width <= 869 && p.height === 396);
p = C.fitRect({ w: 915, h: 412 }, [], 6, 300, 220);
check('no bell: the whole screen with a margin', p.left === 8 && p.top === 8 && p.width === 899 && p.height === 396);

// ── the shipped gallery
const cat = JSON.parse(catalogue) as { themes: Array<{ name: string; theme: Record<string, unknown>; cursor?: string; background?: string }> };
const g = C.cleanCatalogue(cat)!;
check('gallery: 4-6 themes, all valid', Array.isArray(g) && g.length >= 4 && g.length <= 6 && g.length === cat.themes.length);
cat.themes.forEach(th => {
  const res = C.parsePackage(th);
  check('gallery theme "' + th.name + '": nothing dropped, has a description', res.ok && res.dropped.length === 0 && res.pkg.description!.length > 10 && Object.keys(res.pkg.body.theme).length === Object.keys(th.theme).length + (th.cursor ? 1 : 0) + (th.background ? 1 : 0));
});
check('gallery: distinct names and ids', new Set(g.map(x => x.pkg.name)).size === g.length && new Set(g.map(x => x.gid)).size === g.length);
check('gallery: fonts consistent with their family / weight', cat.themes.every(th => ['names', 'mass', 'hud', 'sectors', 'miniMap', 'miniMapNick'].every(f => {
  const v = th.theme[f + 'Font'] as string | undefined; if (!v) return true;
  return th.theme[f + 'FontFamily'] === v.split('-')[0].replace(/^./, c => c.toUpperCase()) && th.theme[f + 'FontWeight'] === (/bold/.test(v) ? 700 : 400);
})));
check('gallery: a catalogue of another format is refused', C.cleanCatalogue({ format: 'x', themes: [] }) === null && C.cleanCatalogue({ format: 'lm-theme-catalogue', themes: [{ format: 'lm-theme', version: 1, theme: { bgColor: 'javascript:x' } }] })!.length === 0);
check('catalogue file is small', catalogue.length < 256 * 1024);

// ── built-in presets (the removed Theme preset / Menu theme lists of the Theme tab: the workshop is their one place)
const B = C.builtins();
const nGame = Object.keys(ctx.themePresets!).length, nMenu = Object.keys(ctx.themeMenus!).length;
check('built-in: every game and menu preset listed', B.filter(b => b.kind === 'game').length === nGame && B.filter(b => b.kind === 'menu').length === nMenu && nGame >= 8 && nMenu >= 3);
check('built-in: distinct ids', new Set(B.map(b => b.bid)).size === B.length && B.every(b => /^[a-z0-9-]+$/.test(b.bid)));
B.forEach(b => {
  const srcMap = (b.kind === 'menu' ? ctx.themeMenus! : ctx.themePresets!)[b.key];
  const m = C.presetMap(b) || {};
  /* the old list set every key of the preset that is a setting (the removed Settings.changePreset); except
   * lbTeammateColor: not drawn, only a marker LMexpress reads, never part of a theme body (Apply
   * still sets it with the preset, as the list did: probe themeworkshop) */
  const keys = Object.keys(srcMap).filter(k => k !== 'name' && k !== 'lbTeammateColor' && Object.prototype.hasOwnProperty.call(TD, k));
  const lost = keys.filter(k => !(k in m) || J(m[k]) !== J(C.themeValue(k, srcMap[k])));
  check('built-in "' + b.name + '" (' + b.kind + '): every value kept' + (lost.length ? ' (lost: ' + lost.join(', ') + ')' : ''), lost.length === 0 && !('preset' in m) && !('menuPreset' in m));
});
const base = { theme: { bgColor: '#123456', hudScale: 1.2 } as Record<string, unknown> };
const lv1 = B.filter(b => b.kind === 'menu' && b.key === 'legendv1')[0];
const ob = lv1 && C.builtinBody(lv1, base);
check('built-in over a theme: other settings stay, the preset wins', !!ob && ob.theme.bgColor === '#123456' && ob.theme.hudScale === 1.2 && ob.theme.menuMainColor === ctx.themeMenus!.legendv1.menuMainColor && base.theme.menuMainColor === undefined);
check('built-in: unknown preset gives nothing', C.presetMap({ kind: 'game', key: 'nope' }) === null && C.presetMap({ kind: 'x', key: 'legendv2' }) === null);

// ── themes saved by the removed My themes row (same key lmThemeWorkshop, without author / description)
ctx.localStorage = makeStorage(0);
ctx.localStorage.setItem('lmThemeWorkshop', J({ v: 1, themes: [{ id: 'tmy1', name: 'Mine', created: 1764000000000, updated: 1764000000000, src: 'saved', body: { theme: { bgColor: '#0a0010' }, sounds: { messageSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/a.mp3' } }, history: [{ t: 1764000000000, body: { theme: { bgColor: '#000000' } } }] }, { id: 'tw1', name: 'Neon', author: 'Legend Mod', created: 1764000000000, updated: 1764000000000, src: 'g:neon', body: { theme: { bgColor: '#05010f' } }, history: [] }] }));
const mineOld = C.loadStore().themes;
check('My themes store: every theme, its sound and its version show in the workshop, once', C.KEY_STORE === 'lmThemeWorkshop' && mineOld.length === 2 && mineOld[0].name === 'Mine' && mineOld[0].body.sounds!.messageSound === 'https://www.legendmod.ml/LMexpress/assets/sounds/a.mp3' && mineOld[0].history!.length === 1 && mineOld[0].author === '' && mineOld[1].author === 'Legend Mod');

// ── no hotkey (window-opening hotkeys were pruned): a key a player bound to it stays dropped; My themes is gone
{
  const hkSrc = _lmReadSource(_lmResolvePath('ogario/' + 'hotkeysCommand.js'));
  const hctx: { console: Console; Object: ObjectConstructor; String: StringConstructor; Array: ArrayConstructor; JSON: JSON; Math: Math; lmT: (k: string) => string; textLanguage: Record<string, string>; chatCommand: Record<string, unknown>; application: Record<string, unknown>; toastr: { info(): void }; $: () => { trigger(): void; val(): string }; window?: unknown; hotkeysCommand?: Record<string, unknown> } = { console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, application: {}, toastr: { info() { } }, $: () => ({ trigger() { }, val() { return ''; } }) };
  hctx.window = hctx;
  vm.createContext(hctx);
  vm.runInContext(hkSrc, hctx);
  check('hotkeys: no Theme workshop command', !('hk-lmThemeWorkshop' in hctx.hotkeysCommand!));
  const rs = main.indexOf('function lmRenameOldHotkeys(map) {'), re = main.indexOf('\n}', rs);
  const rctx: { JSON: JSON; Object: ObjectConstructor; String: StringConstructor; lmRenameOldHotkeys?: (m: Record<string, string>) => boolean } = { JSON, Object, String };
  vm.createContext(rctx);
  vm.runInContext(main.slice(rs, re + 2), rctx);
  const map = { F7: 'hk-lmThemeWorkshop', Q: 'hk-feed' };
  check('a saved key on the Theme workshop is dropped quietly, the others stay', rctx.lmRenameOldHotkeys!(map) === true && J(map) === J({ Q: 'hk-feed' }));
  check('the workshop is loaded, My themes is not', main.indexOf('modules/themeworkshop.js') > 0 && main.indexOf('mythemes') < 0 && !fs.existsSync(_lmResolvePath('ogario/modules/' + 'mythemes.js')));
  /* loaded the first time it is opened: the button is made with the Theme tab (app-menu.js), the
   * feature loader's LMThemeWorkshop stand-in loads the file; the file makes no second button */
  check('not downloaded at boot: the button opens the loader\'s stand-in',
    !/\n {4}L\.load\('themeWorkshop'/.test(main) && /window\.LMThemeWorkshop = \{ open: function \(\) \{ _lmTwRun\('open'\); \}/.test(main) &&
    /class="btn btn-block btn-info lm-tw-open" data-i18n="modules\.themeworkshop\.title"><\/button>'\)[\s\S]{0,120}\.prependTo\('#theme-main'\)[\s\S]{0,400}window\.LMThemeWorkshop\.open\(\)/.test(main) &&
    mod.indexOf('lm-tw-open') < 0);
}

// ── #80 BD9.2: the previewed sounds' save is reported (a throw or a refused save is no "kept")
{
  const fs0 = mod.indexOf('    function saveSounds() {'), fe0 = mod.indexOf('\n    }', fs0);
  const sctx: { W: { application?: { saveSettings(v: unknown, k: string): unknown } }; S: () => Record<string, unknown>; saveSounds?: () => boolean } = { W: {}, S: () => ({}) };
  vm.createContext(sctx);
  vm.runInContext(mod.slice(fs0, fe0 + 6) + ';this.saveSounds = saveSounds;', sctx);
  const res = [undefined, false, 'throw'].map((r) => {
    sctx.W.application = { saveSettings() { if (r === 'throw') throw new Error('QuotaExceededError'); return r; } };
    return sctx.saveSounds!();
  });
  delete sctx.W.application;
  res.push(sctx.saveSounds!());
  check('Theme Workshop sounds: saved only when the save neither throws nor returns false; Keep reports it',
    fs0 > 0 && J(res) === J([true, false, false, false]) && /if \(p\.sounds\.length && !saveSounds\(\)\)\s*ok = false;/.test(mod));
}

// ── #80 F4.2: the one theme value equality (theme-presets.js), the workshop and the import use it
{
  const eq = (ctx as unknown as { lmThemeValueEqual?: (a: unknown, b: unknown) => boolean }).lmThemeValueEqual;
  const appMenu = _lmReadSource('LMexpress/engine/core/app/app-menu.js');
  check('theme value equality: one owner, numbers within 1e-9, NaN never, -0 = 0, objects by reference; no local copies',
    !!eq && eq(0.1 + 0.2, 0.3) && !eq(1, 1 + 1e-9) && !eq(NaN, NaN) && eq(-0, 0) && eq(Infinity, Infinity) && !eq('1', 1) && !eq({}, {}) && eq('#fff', '#fff') &&
    /var same = W\.lmThemeValueEqual;/.test(mod) && !/function same\(/.test(mod) && /var same = lmThemeValueEqual;/.test(appMenu));
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
