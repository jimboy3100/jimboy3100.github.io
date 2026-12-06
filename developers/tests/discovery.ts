/* Discover features checks: runs ogario/modules/discovery.js in a vm without a document (only the
 * pure parts are defined) and checks the cards and the stored state.
 * node developers/tests/discovery.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');
import path = require('path');
import i18n = require('./lib/i18n-env');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath, readEveryModule } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const src = _lmReadSource(_lmResolvePath('ogario/modules/' + 'discovery.js'));

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface CardDef {
  id: string;
  cv?: number;
  opts: string[];
  show?: Record<string, unknown>;
  win?: { path: string; avail(): boolean; run(): void };
}
interface StoreState {
  v?: string;
  seen: string[];
  had?: boolean;
}
interface DiscoveryCore {
  SERVER_TYPES?: unknown;
  CAPS?: unknown;
  capsFor?: unknown;
  serverTypeOf?: unknown;
  MAX_SEEN: number;
  CARDS: CardDef[];
  shouldAutoOpen?: unknown;
  firstState?: unknown;
  parseStore(s: string | null): StoreState;
  serializeStore(s: { v?: string; seen: string[]; off?: boolean }): string;
  unseenIds(s: StoreState, ids: string[]): string[];
  seenKey(c: { id: string; cv?: number }): string;
  markSeen(s: StoreState, cards: Array<{ id: string; cv?: number }>): StoreState;
  t(k: string): string;
  toggleBox?: (el: { id: string; checked: boolean; disabled: boolean; getAttribute(): null; closest(): null }) => boolean | null;
}
interface DiscCtx {
  JSON: JSON;
  Math: Math;
  String: StringConstructor;
  Array: ArrayConstructor;
  Object: ObjectConstructor;
  Number: NumberConstructor;
  window?: DiscCtx;
  LMi18n?: { setLang(code: string | number): void; has?(k: string, lang?: string): boolean };
  LMDiscovery?: { core: DiscoveryCore; open?: () => void };
  LMDirector?: { open(): void };
  lmReplayStudio?: (a: string, b?: string) => void;
  application?: { setSettings(k: string, v: boolean): void };
  lmPractice?: (a: string) => void;
  LMThemeWorkshop?: { open(): void };
  LMPlugins?: { open(a: string): void };
}

const ctx: DiscCtx = { JSON, Math, String, Array, Object, Number };
ctx.window = ctx;
vm.createContext(ctx);
testHelpers.loadNamespace(ctx);
i18n(ctx);
vm.runInContext(src, ctx);
const api = ctx.LMDiscovery!;
/* a text of the packs in English and in Greek (both present, not the key) */
const P = 'modules.discovery.';
const inPacks = (k: string): boolean => !!ctx.LMi18n!.has!(P + k, 'en') && i18n.t(P + k, null, 'el') !== P + k;
check('LMDiscovery defined without a document', !!(api && api.core));
check('no window functions without a document', typeof api.open === 'undefined');
const C = api.core;

/* loading twice keeps the first object */
vm.runInContext(src, ctx);
check('guarded against loading twice', ctx.LMDiscovery === api);

/* the "What works on this server" table window is removed with its server types and rows */
check('no server table', C.SERVER_TYPES === undefined && C.CAPS === undefined && C.capsFor === undefined && C.serverTypeOf === undefined);
check('no server table texts', !ctx.LMi18n!.has!(P + 'cap.replays', 'en') && !ctx.LMi18n!.has!(P + 'tabServer', 'en') && !ctx.LMi18n!.has!('modules.commandcentre.serverCaps', 'en'));
check('no server tab or table code', !/renderServer|lm-dc-caps|lm-dc-type|openServer|data-tab/.test(src));

/* 4. stored state */
{
  const e = C.parseStore(null);
  check('empty store', e.v === '' && e.seen.length === 0 && e.had === false);
  check('broken JSON', C.parseStore('{x').had === false && C.parseStore('[1]').had === false && C.parseStore('null').had === false);
  check('too long', C.parseStore('x'.repeat(30000)).had === false);
  const p = C.parseStore(JSON.stringify({ v: 'x'.repeat(100), seen: ['a', 'a', 'b c', '<b>', 5, 'ok_1'], off: 'yes' }));
  check('validated', !!p.had && p.v!.length === 40 && JSON.stringify(p.seen) === '["a","ok_1"]');
  const big = C.parseStore(JSON.stringify({ v: '1', seen: Array.from({ length: 300 }, (_, i) => 'c' + i), off: true }));
  check('seen capped', big.seen.length === C.MAX_SEEN);
  const round = C.parseStore(C.serializeStore({ v: '3.574', seen: ['analytics'], off: true }));
  check('round trip', round.v === '3.574' && round.seen[0] === 'analytics' && !!round.had);
  /* the old "Show after updates" switch is dropped from the store: the window never opens by itself */
  check('old auto-open switch dropped', !('off' in round) && JSON.parse(C.serializeStore({ v: '1', seen: [], off: true })).off === undefined);
}

/* 5. NEW cards (the window no longer opens by itself after an update) */
{
  const ids = C.CARDS.map(c => c.id);
  check('unseen ids', JSON.stringify(C.unseenIds({ v: '3.570', seen: ids.slice(1), had: true }, ids)) === JSON.stringify([ids[0]]));
  check('no auto-open logic left', C.shouldAutoOpen === undefined && C.firstState === undefined);
}

/* 6. cards */
{
  const v4 = _lmReadSource('ogario/ogario.v4.js');
  const i = v4.indexOf('var defaultmapsettings = {');
  const dms = v4.slice(i, i + 200000);
  check('card ids unique and valid', new Set(C.CARDS.map(c => c.id)).size === C.CARDS.length && C.CARDS.every(c => /^[A-Za-z0-9_-]{1,40}$/.test(c.id)));
  check('every card has a name and text in the packs (en + el)', C.CARDS.every(c => inPacks('card.' + c.id) && inPacks('card.' + c.id + '.desc')));
  check('core text helper', C.t('title') === i18n.t(P + 'title') && C.t('title') === 'Discover features');
  const missing: string[] = [];
  C.CARDS.forEach(c => c.opts.forEach(k => { if (!new RegExp('\\n\\s+' + k + ': (true|false),').test(dms)) missing.push(k); }));
  check('every card option is a boolean in defaultmapsettings' + (missing.length ? ' (missing ' + missing.join(', ') + ')' : ''), missing.length === 0);
  check('show keys are card options', C.CARDS.every(c => !c.show || Object.keys(c.show).every(k => c.opts.includes(k))));
  check('every card can do something', C.CARDS.every(c => c.opts.length || c.win));
  ['hudHelpers', 'replayStudio', 'analytics', 'deathRecap', 'gamepad', 'notifications', 'hudEditor', 'director', 'touchEditor']
    .forEach(id => check('card ' + id, C.CARDS.some(c => c.id === id)));
  /* features removed since have no card (Performance mode, settings profiles, stream companion, custom macros) */
  check('no card of a removed feature', !['adaptivePerf', 'profiles', 'companion', 'macroEditor'].some(id => C.CARDS.some(c => c.id === id)));
  /* openers follow the window objects */
  const card = (id: string) => C.CARDS.find(c => c.id === id)!;
  check('opener unavailable without its module', !card('director').win!.avail());
  let opened = 0;
  ctx.LMDirector = { open: () => { opened++; } };
  check('opener available with it', card('director').win!.avail());
  card('director').win!.run();
  check('opener runs it', opened === 1);
  let rsArg: string | null = null;
  ctx.lmReplayStudio = (a, b) => { rsArg = b ? a + ':' + b : a; };
  card('replayStudio').win!.run();
  check('Replay Studio opened through lmReplayStudio("open")', rsArg === 'open');
  card('analytics').win!.run();
  check('game stats: the Replays window at its Dashboard (lmReplayStudio("view", "dash"))', rsArg === 'view:dash');
}

/* 7. wiring: loader; no card or entry of the deleted Command Centre */
{
  const v4 = _lmReadSource('ogario/ogario.v4.js');
  check('loaded from ogario.v4.js (feature loader, current version)', /L\.load\('discovery', '[^']*modules\/discovery\.js\?v=' \+ v\(\)\)/.test(v4));
  check('no Command Centre card', !C.CARDS.some(c => c.id === 'commandCentre'));
  check('the Command Centre module is gone', !fs.existsSync(_lmResolvePath('ogario/modules/' + 'commandcentre.js')));
  /* every module, the feature-loaded ones (smalltools.js, ...) too */
  const lx = readEveryModule();
  check("What's new toast: no Discover link", !/lm-dc-toast-link|lmx\.ex\.discoverFeatures/.test(lx) && !/lm-dc-toast-link/.test(src));
}

/* a switch that cannot be changed (disabled / read-only) is refused when toggled (audit A9) */
{
  check('toggleBox exported', typeof C.toggleBox === 'function');
  if (typeof C.toggleBox === 'function') {
    const calls: Array<[string, boolean]> = [];
    ctx.application = { setSettings(k, v) { calls.push([k, v]); } };
    const dis = { id: 'universalChat', checked: false, disabled: true, getAttribute: () => null, closest: () => null };
    check('disabled switch refused', C.toggleBox(dis) === null && dis.checked === false && calls.length === 0);
    const ok = { id: 'showGrid', checked: false, disabled: false, getAttribute: () => null, closest: () => null };
    check('enabled switch toggles', C.toggleBox(ok) === true && ok.checked && calls.length === 1);
  }
}

/* new cards and versioned "seen" */
{
  const card = (id: string) => C.CARDS.find(c => c.id === id);
  ['practice', 'themeWorkshop', 'accessibility', 'plugins'].forEach(id => check('new card ' + id, !!card(id)));
  /* the Lab experiments are in the User Scripts window: one card for both */
  check('no Lab card of its own', !card('lab'));
  let arg: string | null = null;
  ctx.lmPractice = a => { arg = a; };
  card('practice')!.win!.run();
  check('Practice opened through lmPractice("open")', arg === 'open');
  let tw = 0;
  ctx.LMThemeWorkshop = { open: () => { tw++; } };
  card('themeWorkshop')!.win!.run();
  check('Theme workshop opened', tw === 1);
  arg = null;
  ctx.LMPlugins = { open: a => { arg = a; } };
  card('plugins')!.win!.run();
  check('User Scripts opened on the plugins view', arg === 'plugins');
  check('Accessibility switches', card('accessibility')!.opts.join() === 'reducedMotion');

  /* seen keys: unchanged cards keep their id (old stores still count), a changed card is NEW again */
  check('seenKey: plain id without cv', C.seenKey({ id: 'analytics' }) === 'analytics' && C.seenKey({ id: 'analytics', cv: 1 }) === 'analytics');
  check('seenKey: version suffix, valid stored id', C.seenKey({ id: 'analytics', cv: 2 }) === 'analytics-v2' && C.parseStore(JSON.stringify({ seen: ['analytics-v2'] })).seen[0] === 'analytics-v2');
  const old = C.parseStore(JSON.stringify({ v: '3.580', seen: ['gamepad', 'analytics', 'companion'] }));
  const cards = [{ id: 'gamepad' }, { id: 'analytics', cv: 2 }, { id: 'companion' }, { id: 'practice' }];
  const unseen = C.unseenIds(old, cards.map(C.seenKey));
  check('changed and new cards only are NEW', unseen.join() === 'analytics-v2,practice');
  C.markSeen(old, cards);
  check('markSeen: old version replaced, nothing else lost', old.seen.indexOf('analytics') < 0 && ['gamepad', 'analytics-v2', 'companion', 'practice'].every(k => old.seen.includes(k)) && old.seen.length === 4);
  check('after marking: nothing NEW', C.unseenIds(old, cards.map(C.seenKey)).length === 0);
  check('markSeen keeps ids of other cards with a common prefix', C.markSeen({ seen: ['labX', 'lab'] }, [{ id: 'lab', cv: 2 }]).seen.join() === 'labX,lab-v2');
  const rt = C.parseStore(C.serializeStore(old));
  check('versioned keys survive a round trip', rt.seen.includes('analytics-v2'));
}

/* its one entry: the "Discover features" button in the footer of the Mod Info window (the real
 * extras/legendhelper.js, the 'i' of the menu's quick bar); no HUD button, no panel of its own */
{
  const helper = _lmReadSource(_lmResolvePath('extras/' + 'legendhelper.js'));
  const v4 = _lmReadSource('ogario/ogario.v4.js');
  check("the menu's 'i' opens the Mod Info window", /id="ModInfoQuick"[^>]*onclick="openhelper\(\);return false;"/.test(v4) && /utils\/legendhelper\.js/.test(v4));
  check('Mod Info footer has the entry, with the guide\'s own title text and the footer\'s button style',
    /id="DiscoverFeaturesBtn" onclick="return openDiscoverFromHelper\(event\);" class="btn btn-primary" style="margin-left:10px;">' \+ _lmHTx\('modules\.discovery\.title'\)/.test(helper));
  /* every place that opens it: only that entry (scripts call LMDiscovery.open themselves); the
   * feature loader names it too: its stand-in LMDiscovery downloads the file on the first open */
  const openers = ['LMexpress/engine/core/loader/feature-loaders.js'];
  const walk = (d: string): void => fs.readdirSync(path.join(root, d), { withFileTypes: true }).forEach(e => {
    const p = d + '/' + e.name;
    if (e.isDirectory()) { if (!/^(node_modules|\.git)$/.test(e.name)) walk(p); }
    else if (/\.(js|html)$/.test(e.name) && openers.indexOf(p) < 0 && /LMDiscovery\.open\b/.test(fs.readFileSync(path.join(root, p), 'utf8'))) openers.push(p);
  });
  ['LMexpress/engine', 'LMexpress/modules', 'LMexpress/utils', 'LMmobile', 'languages'].forEach(walk);
  check('one entry only (no HUD button, no other menu entry)' + (openers.length !== 3 ? ' (' + openers.join(', ') + ')' : ''),
    openers.sort().join() === 'LMexpress/engine/core/loader/feature-loaders.js,LMexpress/modules/discovery.js,LMexpress/utils/legendhelper.js');
  /* loaded the first time it is opened: the loader's stand-in until then */
  {
    const fl = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8');
    check('not downloaded at boot: the feature loader\'s LMDiscovery stand-in loads it on the first open',
      !/\n {4}L\.load\('discovery'/.test(fl) && /window\.LMDiscovery = \{ open: function \(\) \{ _lmDcRun\('open'\); \} \}/.test(fl));
  }

  /* the real file in a vm with a small jQuery stand-in */
  interface HelperCtx {
    $: (sel: string) => unknown;
    JSON: JSON;
    String: StringConstructor;
    lmT: (k: string) => string;
    lmMenuPanelsHide: () => void;
    lmMenuPanelsRestore: () => void;
    window?: HelperCtx;
    LMDiscovery?: { open(): void };
    LMLegendHelper?: { open(): void; close(): void };
  }
  const run = (withDiscovery: boolean, existingModal?: boolean) => {
    const log = { html: '', created: 0, shown: 0, removed: [] as string[], restored: 0, hidden: 0, opened: 0, order: [] as string[] };
    let modalPresent = !!existingModal;
    const $ = (sel: string) => {
      const o = {
        get length() { return sel === '#legendhelper' ? (modalPresent ? 1 : 0) : 1; },
        append: (h: string) => { if (sel === 'body') { log.html += h; modalPresent = true; log.created++; } return o; },
        remove: () => { if (sel === '#legendhelper') modalPresent = false; log.removed.push(sel); log.order.push('close'); return o; },
        stop: () => o, show: () => { if (sel === '#legendhelper') log.shown++; return o; }, hide: () => o, html: () => o, attr: () => o, click: () => o
      };
      return o;
    };
    const hc: HelperCtx = { $, JSON, String, lmT: k => k === 'modules.discovery.title' ? 'Discover features' : k,
      lmMenuPanelsHide: () => { log.hidden++; }, lmMenuPanelsRestore: () => { log.restored++; } };
    hc.window = hc;
    if (withDiscovery) hc.LMDiscovery = { open: () => { log.opened++; log.order.push('open'); } };
    vm.createContext(hc);
    vm.runInContext(helper, hc);
    if (hc.LMLegendHelper && typeof hc.LMLegendHelper.open === 'function') hc.LMLegendHelper.open();
    return { hc, log, hasModal: () => modalPresent };
  };
  const a = run(true);
  check('the window shows the entry when the guide is loaded', /<button type="button" id="DiscoverFeaturesBtn"[^>]*><span data-i18n="modules\.discovery\.title">Discover features<\/span><\/button>/.test(a.log.html) && a.log.hidden === 1 && a.log.created === 1);
  let prevented = 0;
  const ev = { preventDefault: () => { prevented++; }, stopPropagation: () => { }, stopImmediatePropagation: () => { } };
  const r = (vm.runInContext('openDiscoverFromHelper', a.hc) as (e: unknown) => boolean)(ev);
  check('the entry opens the guide once', a.log.opened === 1 && r === false && prevented === 1);
  check('the Mod Info window closes first and the menu comes back under the guide',
    a.log.order.join() === 'close,open' && a.log.removed[0] === '#legendhelper' && a.log.restored === 1 && !a.hasModal());
  /* #90 reopen lifecycle: repeated open/close/reopen + idempotent repeated calls + panels restore safety */
  for (let i = 0; i < 10; i++) {
    a.hc.LMLegendHelper!.open();
    a.hc.LMLegendHelper!.open();
    a.hc.LMLegendHelper!.close();
    a.hc.LMLegendHelper!.close();
  }
  check('Mod Info reopens cleanly 10x without stale DOM or unmatched restore calls',
    a.log.created === 11 && a.log.shown === 10 && a.log.restored === 11 && !a.hasModal());
  const b = run(false);
  check('no entry without the guide (no button that does nothing)', b.log.html.indexOf('DiscoverFeaturesBtn') < 0 && b.log.html.indexOf('TemplatesBtn') > 0);
}

(async () => {
  /* team-panels.js openhelper + lmMenuPanelsRestore never forces hidden panels back on unmatched restore */
  {
    const tp = fs.readFileSync(path.join(root, 'LMexpress/engine/core/ui/team-panels.js'), 'utf8').replace(/\r\n/g, '\n');
    const ti = tp.indexOf('var LM_MENU_PANELS ='), tj = tp.indexOf('function opennamechars()', ti);
    const shownCalls: string[][] = [];
    const vis: Record<string, boolean> = { '#main-menu': true, '#skins-panel': false, '#quick-menu': false, '#exp-bar': true };
    interface FakeSet {
      filter(fn: (this: { _k: string }) => boolean): FakeSet;
      hide(): void;
      show(): void;
      css(this: { _k: string }): string;
    }
    const mkSet = (keys: string[]): FakeSet => ({
      filter: fn => mkSet(keys.filter(k => fn.call({ _k: k }))),
      hide: () => { keys.forEach(k => (vis[k] = false)); },
      show: () => { shownCalls.push([...keys]); keys.forEach(k => (vis[k] = true)); },
      css: function () { return vis[this._k] ? 'block' : 'none'; }
    });
    let resolveLoad: (() => void) | null = null, loadCalls = 0, toastErr = 0, opened = 0;
    const tc: {
      lmT: (k: string) => string;
      toastr: { error: () => void };
      OgVer: string;
      $: (sel: string | { _k: string }) => unknown;
      _lmLoader: { load: () => Promise<void> };
      window?: unknown;
      LMLegendHelper?: { open(): void };
      openhelper?: () => void;
      lmMenuPanelsHide?: () => void;
      lmMenuPanelsRestore?: () => void;
    } = {
      lmT: k => k, toastr: { error: () => { toastErr++; } }, OgVer: '3.709',
      $: sel => typeof sel === 'string'
        ? (sel === '#legendhelper' ? { length: 0, show() { } } : mkSet(sel.split(',').map(s => s.trim())))
        : { css: () => vis[sel._k] ? 'block' : 'none' },
      _lmLoader: { load: () => { loadCalls++; return new Promise<void>(res => { resolveLoad = res; }); } }
    };
    tc.window = tc;
    vm.createContext(tc);
    vm.runInContext(tp.slice(ti, tj), tc);
    tc.openhelper!(); tc.openhelper!();
    resolveLoad!();
    await new Promise(rr => setTimeout(rr, 10));
    check('openhelper reports initialization failure when script does not expose LMLegendHelper', loadCalls === 1 && toastErr === 1);
    tc._lmLoader.load = () => { loadCalls++; return Promise.resolve(); };
    tc.LMLegendHelper = { open: () => { tc.lmMenuPanelsHide!(); opened++; } };
    tc.openhelper!(); tc.lmMenuPanelsRestore!(); tc.lmMenuPanelsRestore!();
    check('openhelper reuses loaded LMLegendHelper and unmatched restore leaves hidden skins/quick panels hidden',
      loadCalls === 1 && opened === 1 && vis['#main-menu'] === true && vis['#exp-bar'] === true && vis['#skins-panel'] === false && vis['#quick-menu'] === false && shownCalls.length === 1);
  }

  /* no card points at a missing feature: each card's window function is defined in the mod's code,
   * each switch is a menu option (addOptions), and the English texts name no removed feature */
  {
    const files: string[] = [];
    const walk = (d: string): void => fs.readdirSync(path.join(root, d), { withFileTypes: true }).forEach(e => {
      const p = d + '/' + e.name;
      if (e.isDirectory()) walk(p);
      else if (/\.js$/.test(e.name) && p !== 'LMexpress/modules/discovery.js') files.push(fs.readFileSync(path.join(root, p), 'utf8'));
    });
    ['LMexpress/engine', 'LMexpress/modules', 'LMexpress/utils', 'LMmobile'].forEach(walk);
    const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const defined = (p: string): boolean => {
      const parts = p.split('.'), top = parts[0], name = parts[parts.length - 1];
      const def = new RegExp('(window|W|root)\\.' + esc(top) + '\\s*=');
      return files.some(s => def.test(s) && (parts.length === 1 || new RegExp('(\\b' + esc(name) + '\\s*:|\\.' + esc(name) + '\\s*=)').test(s)));
    };
    const wins = C.CARDS.filter(c => c.win);
    const bad = wins.filter(c => typeof c.win!.path !== 'string' || !defined(c.win!.path)).map(c => c.id);
    check('every card window is defined in the code' + (bad.length ? ' (missing ' + bad.join(', ') + ')' : ''), wins.length >= 10 && bad.length === 0);
    const v4 = _lmReadSource('ogario/ogario.v4.js');
    const menuOpts = new Set<string>();
    (v4.match(/this\.addOptions\(\[[^\]]*\]/g) || []).forEach(m => (m.match(/"([A-Za-z0-9_]+)"/g) || []).forEach(k => menuOpts.add(k.slice(1, -1))));
    const noBox: string[] = [];
    C.CARDS.forEach(c => c.opts.forEach(k => { if (!menuOpts.has(k)) noBox.push(k); }));
    check('every card switch is a settings menu checkbox' + (noBox.length ? ' (missing ' + noBox.join(', ') + ')' : ''), noBox.length === 0);
    const removed = /command cent|catalog|profile|performance mode|stream companion|macro|merge countdown|cell (mass )?panel|share/i;
    const named = C.CARDS.filter(c => removed.test(i18n.t(P + 'card.' + c.id + '.desc')) || removed.test(i18n.t(P + 'card.' + c.id))).map(c => c.id);
    check('no card text names a removed feature' + (named.length ? ' (' + named.join(', ') + ')' : ''), named.length === 0);
    check('no card of the removed Command Centre, profile search, settings profiles or Performance mode',
      !C.CARDS.some(c => /command|centre|profile|search|perf/i.test(c.id + ' ' + (c.win && c.win.path || ''))));
  }

  console.log(fail ? fail + ' FAILED' : 'all ok');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
