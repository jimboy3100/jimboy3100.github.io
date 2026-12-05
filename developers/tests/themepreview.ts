/* Theme Workshop preview against newer changes: ogario/modules/themeworkshop.js runs in a vm with
 * the real theme schema of ogario/ogario.v4.js, a stub DOM / jQuery / Settings, a fake clock and
 * fake timers. A change made during a preview (a manual theme edit that is saved, a settings
 * preset, import or restore through LMThemeWorkshop.settle) ends the preview first, so
 * its 15 s timer can never roll the newer change back, and the rollback never writes an older
 * stored theme over a newer one. The preview's own auto-save is still blocked.
 * node developers/tests/themepreview.js [themeworkshop.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import i18n = require('./lib/i18n-env');
import ast = require('./lib/source-ast');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const main = _lmReadSource('ogario/ogario.v4.js');
const mod = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'themeworkshop.js'));
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface TimerRec { f: () => void; at: number; every?: number; dead?: boolean }
interface PreviewCtx {
  console: Console; JSON: JSON; Math: Math; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite;
  Date: unknown;
  setTimeout(f: () => void, ms?: number): number;
  clearTimeout(): void;
  setInterval(f: () => void, ms: number): TimerRec;
  clearInterval(t?: TimerRec): void;
  localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
  document: Record<string, unknown>;
  innerWidth: number; innerHeight: number;
  addEventListener(t: string, f: unknown): void; removeEventListener(t: string, f: unknown): void;
  jQuery: unknown; $: unknown;
  toastr: { info(m: string): void; success(m: string): void; warning(m: string): void; error(m: string): void };
  textLanguage: Record<string, string>;
  window?: PreviewCtx;
  defaultSettings?: Record<string, unknown>;
  defaultmapsettings?: Record<string, unknown> | undefined;
  legendmod5?: Record<string, unknown> | undefined;
  Settings?: { setTheme(): void; saveThemeSettings(): void; lmFlushThemeSave?: () => void; _lmThemeQuiet?: boolean };
  application?: { saveSettings(s: unknown, k: string): void; setMessageSound(): void; setCommandSound(): void; setvirusSound(): void };
  LMi18n?: { setLang(lang: string): void };
  LMThemeWorkshop?: {
    preview(pkg: Record<string, unknown>, label: string, ms?: number): boolean;
    previewing(): boolean;
    settle?: () => boolean;
    keep(): void;
    revert(): void;
  };
}

function boot() {
  const m = new Map<string, string>(), toasts: string[] = [];
  const clock = { now: 1e6, timers: [] as TimerRec[] };
  /* a chainable jQuery stand-in: every call gives the same empty selection */
  const el = () => ({ style: {}, appendChild() { }, addEventListener() { }, removeEventListener() { }, setAttribute() { } });
  const $: unknown = new Proxy(function () { }, {
    get: (_t, k) => (k === 'length' ? 0 : k === 'jquery' ? 'stub' : k === 'fn' ? {} : /^\d+$/.test(String(k)) ? el() : () => $),
    apply: () => $
  });
  const ctx: PreviewCtx = {
    console, JSON, Math, Object, Array, Number, String, isFinite,
    Date: Object.assign(function () { }, { now: () => clock.now }),
    setTimeout(f, ms) { clock.timers.push({ f, at: clock.now + (ms || 0) }); return clock.timers.length; },
    clearTimeout() { },
    setInterval(f, ms) { const t: TimerRec = { f, at: clock.now + ms, every: ms }; clock.timers.push(t); return t; },
    clearInterval(t) { if (t) t.dead = true; },
    localStorage: { getItem: k => (m.has(k) ? m.get(k)! : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } },
    document: { createElement: el, getElementById: () => null, querySelector: () => null, head: el(), body: el(), documentElement: { clientWidth: 1200, clientHeight: 800 } },
    innerWidth: 1200, innerHeight: 800, addEventListener() { }, removeEventListener() { },
    jQuery: $, $: $,
    toastr: { info(msg) { toasts.push(msg); }, success(msg) { toasts.push(msg); }, warning(msg) { toasts.push(msg); }, error(msg) { toasts.push(msg); } },
    textLanguage: {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  i18n(ctx as unknown as Parameters<typeof i18n>[0]);
  vm.runInContext(cut('var themePresets = {', 'var defaultSettings = {'), ctx);
  vm.runInContext(cut('var defaultSettings = {', 'cimg2 = new Image;'), ctx);
  vm.runInContext(cut('var defaultmapsettings = {', '/* ─── §3.3 profiles'), ctx);
  ctx.legendmod5 = ctx.defaultmapsettings;
  ctx.Settings = { setTheme() { }, saveThemeSettings() { m.set('ogarioThemeSettings', JSON.stringify(ctx.defaultSettings)); } };
  ctx.application = { saveSettings(s, k) { m.set(k, JSON.stringify(s)); }, setMessageSound() { }, setCommandSound() { }, setvirusSound() { } };
  vm.runInContext(mod, ctx);
  /* runs the timers due up to `to` (intervals again and again) */
  const advance = (to: number): void => {
    for (;;) {
      const due = clock.timers.filter(t => !t.dead && t.at <= to).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      clock.now = due.at;
      if (due.every) due.at += due.every; else due.dead = true;
      due.f();
    }
    clock.now = to;
  };
  return { ctx, m, clock, advance, toasts, TW: ctx.LMThemeWorkshop! };
}

/* 1. the player edits the theme during a preview (the Theme tab saves it) */
{
  const b = boot(), d = b.ctx.defaultSettings!;
  b.ctx.Settings!.saveThemeSettings();
  const base = d.bgColor, baseMain = d.mainColor, stored = b.m.get('ogarioThemeSettings');
  check('preview starts', b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe') === true && d.bgColor === '#010203');
  b.ctx.Settings!.saveThemeSettings();
  check('the preview\'s own auto-save is still not saved', b.m.get('ogarioThemeSettings') === stored && b.TW.previewing());
  b.advance(b.clock.now + 3000);
  d.mainColor = '#abcdef';
  b.ctx.Settings!.saveThemeSettings();
  check('a newer change ends the preview first', !b.TW.previewing());
  const saved = JSON.parse(b.m.get('ogarioThemeSettings') || '{}') as Record<string, unknown>;
  check('saved: the newer change, the preview colour gone', saved.mainColor === '#abcdef' && saved.bgColor === base);
  b.advance(b.clock.now + 20000);
  check('the 15 s timer does not roll the newer change back', d.mainColor === '#abcdef' && d.bgColor === base && JSON.parse(b.m.get('ogarioThemeSettings')!).mainColor === '#abcdef');
  check('(baseline differs from the edit)', baseMain !== '#abcdef');
}

/* 2. a newer stored revision written during the preview is never overwritten by the rollback */
{
  const b = boot();
  b.ctx.Settings!.saveThemeSettings();
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  b.m.set('ogarioThemeSettings', '{"newer":1}');
  b.advance(b.clock.now + 16000);
  check('timeout: preview ended', !b.TW.previewing());
  check('timeout: the newer stored theme stays', b.m.get('ogarioThemeSettings') === '{"newer":1}');
}

/* 3. settle: a preset / import / restore ends the preview before they change anything */
{
  const b = boot(), d = b.ctx.defaultSettings!, base = d.bgColor;
  check('settle exists', typeof b.TW.settle === 'function');
  if (typeof b.TW.settle === 'function') {
    check('settle without a preview does nothing', b.TW.settle() === false);
    b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
    check('settle ends a preview, theme back', b.TW.settle() === true && !b.TW.previewing() && d.bgColor === base);
    /* what a preset does next: set its values and save */
    d.bgColor = '#0a0b0c';
    b.ctx.Settings!.saveThemeSettings();
    b.advance(b.clock.now + 20000);
    check('settle: the newer theme is never rolled back later', d.bgColor === '#0a0b0c' && JSON.parse(b.m.get('ogarioThemeSettings')!).bgColor === '#0a0b0c');
  }
}

/* 4. sounds: a sound changed during the preview stays */
{
  const b = boot(), s = b.ctx.defaultmapsettings!, before = s.messageSound;
  b.TW.preview({ theme: { bgColor: '#010203' }, sounds: { messageSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/a.mp3', commandSound: 'https://www.legendmod.ml/LMexpress/assets/sounds/b.mp3' } }, 'probe');
  s.commandSound = 'https://www.legendmod.ml/LMexpress/assets/sounds/mine.mp3';
  b.advance(b.clock.now + 16000);
  check('sounds: the preview sound goes back', s.messageSound === before);
  check('sounds: a sound changed during the preview stays', s.commandSound === 'https://www.legendmod.ml/LMexpress/assets/sounds/mine.mp3');
}

/* 5. Keep, then the timer: nothing rolled back */
{
  const b = boot(), d = b.ctx.defaultSettings!;
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  b.TW.keep();
  b.advance(b.clock.now + 20000);
  check('Keep: the message from the packs', b.toasts.some(t => t.includes(i18n.t('modules.themeworkshop.kept', 'probe'))));
  b.ctx.LMi18n!.setLang('el');
  b.TW.preview({ theme: { bgColor: '#020304' } }, 'probe2');
  b.TW.keep();
  check('Keep after switching to Greek: the message is Greek', b.toasts.some(t => t.includes(i18n.t('modules.themeworkshop.kept', 'probe2', 'el'))));
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  b.TW.keep();
  b.advance(b.clock.now + 20000);
  check('Keep: kept and saved, the timer does nothing', d.bgColor === '#010203' && JSON.parse(b.m.get('ogarioThemeSettings')!).bgColor === '#010203');
}

/* 6. callers: the import, the restores and the settings presets end a preview first. Found in the
 * syntax tree of ogario.v4.js (lib/source-ast.ts): each method or click handler is found once by its
 * name and must call LMThemeWorkshop.settle() in its own body, wherever it sits in the file. */
{
  type Node = import('typescript').Node;
  const ts = ast.loadCompiler();
  const sf = ast.sourceAst(ts, main, 'ogario.v4.js');
  /* the body calls LMThemeWorkshop.settle() (also as window.LMThemeWorkshop.settle()) */
  const settles = (n: Node): boolean => ast.all(ts, n, (c): boolean => ts.isCallExpression(c) &&
    ts.isPropertyAccessExpression(c.expression) && c.expression.name.text === 'settle' &&
    (ast.ident(ts, c.expression.expression, 'LMThemeWorkshop') ||
      (ts.isPropertyAccessExpression(c.expression.expression) && c.expression.expression.name.text === 'LMThemeWorkshop'))).length > 0;
  /* the one node pick() answers for (null and a message when there is none or more than one) */
  const find = (label: string, pick: (n: Node) => Node | null): Node | null => {
    try { return pick(ast.unique(ast.all(ts, sf, (n): boolean => !!pick(n)), label)); }
    catch (e: unknown) { console.log('       ' + (e instanceof Error ? e.message : String(e))); return null; }
  };
  for (const name of ['importSettings', 'restoreSettings', 'restoreThemeSettings']) {
    const m = find('method ' + name, n => ts.isMethodDeclaration(n) && ast.ident(ts, n.name, name) ? n : null);
    check('core settles a preview in ' + name + '()', !!m && settles(m));
  }
  /* the settings preset buttons and their undo: row.on('click', '.lm-preset-btn', fn), undoBtn.on('click', fn) */
  const handler = (owner: string, args: string[]) => (n: Node): Node | null => {
    if (!ts.isCallExpression(n) || !ast.prop(ts, n.expression, owner, 'on') || n.arguments.length !== args.length + 1) return null;
    if (!args.every((a, i) => ast.str(ts, n.arguments[i], a))) return null;
    const fn = n.arguments[args.length];
    return ts.isFunctionExpression(fn) || ts.isArrowFunction(fn) ? fn : null;
  };
  const preset = find("row.on('click', '.lm-preset-btn')", handler('row', ['click', '.lm-preset-btn']));
  check("core settles a preview in row.on('click', '.lm-preset-btn')", !!preset && settles(preset));
  const undo = find("undoBtn.on('click')", handler('undoBtn', ['click']));
  check("core settles a preview in undoBtn.on('click')", !!undo && settles(undo));
}

/* 7. the Theme tab auto-save (its real handler from ogario.v4.js; the colour pickers the preview
 * sets fire it, here from Settings.setTheme): a preview and its Revert never write the stored
 * theme, a player's change just before the preview is still saved, later input saves again */
{
  const b = boot(), d = b.ctx.defaultSettings!, St = b.ctx.Settings!;
  const core = main.replace(/\r\n/g, '\n');
  const i = core.indexOf('            var _lmThemeSaveT = null;'), j = core.indexOf("$('#theme').append('<div class=\\\"restore-settings", i);
  check('Theme tab auto-save found in ogario.v4.js', i > 0 && j > i);
  let input: (() => void) | null = null;
  const st = (f: () => void, ms: number): TimerRec => { const t: TimerRec = { f, at: b.clock.now + ms }; b.clock.timers.push(t); return t; };
  const ct = (t?: TimerRec) => { if (t && typeof t === 'object') t.dead = true; };
  const install = vm.runInContext('(function ($, document, Settings, setTimeout, clearTimeout) {\n' + core.slice(i, j) + '\n})', b.ctx) as (
    jq: () => { on(ev: string, sel: unknown, f: () => void): void }, doc: unknown, stObj: unknown, stFn: typeof st, ctFn: typeof ct
  ) => void;
  install(() => ({ on(ev, _sel, f) { if (/changeColor/.test(ev)) input = f; } }), {}, St, st, ct);
  check('handler and flush installed', typeof input === 'function' && typeof St.lmFlushThemeSave === 'function');
  const quietSeen: boolean[] = [];
  St.setTheme = function () { quietSeen.push(!!St._lmThemeQuiet); input!(); };
  /* a player who never saved a theme (nothing stored) */
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  b.advance(b.clock.now + 1000);
  check('preview: nothing stored', b.m.get('ogarioThemeSettings') === undefined && b.TW.previewing());
  b.TW.revert();
  b.advance(b.clock.now + 1000);
  check('Revert: still nothing stored (no auto-save of the reverted theme)', b.m.get('ogarioThemeSettings') === undefined && !b.TW.previewing());
  check('the preview and Revert set the controls quietly, the flag is cleared after', quietSeen.length === 2 && quietSeen.every(Boolean) && !St._lmThemeQuiet);
  /* the player changes a colour, then previews within 600 ms */
  d.mainColor = '#abcdef';
  input!();
  b.advance(b.clock.now + 200);
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  check('a pending player change is saved before the preview', JSON.parse(b.m.get('ogarioThemeSettings') || '{}').mainColor === '#abcdef');
  b.TW.revert();
  b.advance(b.clock.now + 1000);
  const kept = JSON.parse(b.m.get('ogarioThemeSettings')!) as Record<string, unknown>;
  check('after Revert the player change is what is stored and shown', kept.mainColor === '#abcdef' && d.mainColor === '#abcdef' && kept.bgColor !== '#010203');
  d.mainColor = '#123123';
  input!();
  b.advance(b.clock.now + 700);
  check('player input after a preview saves again', JSON.parse(b.m.get('ogarioThemeSettings')!).mainColor === '#123123');
}

/* 8. a short preview on a slow device: applying the theme takes longer than the preview time;
 * it is still shown for that time from when it is applied */
{
  const b = boot(), d = b.ctx.defaultSettings!, base = d.bgColor;
  b.ctx.Settings!.setTheme = function () { b.clock.now += 1000; };
  check('slow apply: preview applied', b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe', 400) === true && d.bgColor === '#010203');
  check('slow apply: still previewing right after', b.TW.previewing());
  b.ctx.Settings!.setTheme = function () { };
  b.advance(b.clock.now + 300);
  check('slow apply: still previewing 300 ms later', b.TW.previewing() && d.bgColor === '#010203');
  b.advance(b.clock.now + 400);
  check('slow apply: reverted by itself after its time', !b.TW.previewing() && d.bgColor === base);
}

/* 9. a preview started without the window (a script, Discover): its bar's resize listener goes with it */
{
  const b = boot(), on = new Set<unknown>();
  b.ctx.addEventListener = (t, f) => { if (t === 'resize') on.add(f); };
  b.ctx.removeEventListener = (t, f) => { if (t === 'resize') on.delete(f); };
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  const during = on.size;
  b.advance(b.clock.now + 16000);
  check('preview without the window: resize listened to while the bar shows, removed when it ends', during === 1 && !b.TW.previewing() && on.size === 0);
  b.TW.preview({ theme: { bgColor: '#010203' } }, 'probe');
  b.TW.settle!();
  check('ended by settle: no resize listener left', on.size === 0);
}

console.log(fail ? fail + ' failed' : 'all theme preview checks passed');
process.exit(fail ? 1 : 0);
