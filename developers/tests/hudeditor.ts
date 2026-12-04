/* HUD editor checks: runs ogario/modules/hudeditor.js in a vm with a stub localStorage and a tiny
 * fake document (a few boxes with fixed sizes), so layout validation, clamping, snapping, the
 * stylesheet and the layouts API can be tested without a browser.
 * node developers/tests/hudeditor.js [hudeditor.js] [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
import vm = require('vm');
import i18n = require('./lib/i18n-env');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('hudeditor.js')));

let fail = 0;
const check = (n: string, c: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface StorageLike {
  data?: Record<string, string>;
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}
interface HudBoxSpec {
  w: number;
  h: number;
  s?: number;
}
interface HudInlineProp {
  v: string;
  pr: string;
}
interface FakeHudEl {
  offsetWidth: number;
  offsetHeight: number;
  dataset: Record<string, string>;
  style: {
    getPropertyPriority(p: string): string;
    getPropertyValue(p: string): string;
    setProperty(p: string, v: string, pr?: string): void;
    removeProperty(p: string): void;
  };
  _inline: Record<string, HudInlineProp>;
  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number };
}
interface FakeStyleNode {
  id?: string;
  textContent: string;
  parentNode: unknown;
  style: Record<string, unknown>;
}
interface HudEntry {
  h?: string;
  x?: number;
  v?: string;
  y?: number;
  s?: number;
  lock?: boolean;
  hide?: boolean;
}
interface HudLayout {
  name: string;
  c: Record<string, HudEntry>;
}
interface HudStore {
  active: string;
  list: HudLayout[];
  prefs: { snap: boolean; grid: number };
}
interface HudRect {
  left: number;
  top: number;
  width: number;
  height: number;
  gx?: number | null;
  gy?: number | null;
}
interface HudComponent {
  id: string;
  sel: string;
  shownOnTap?: boolean;
}
interface HudCoreApi {
  S_MAX: number;
  MAX_LAYOUTS: number;
  NAME_MAX: number;
  COMPONENTS: HudComponent[];
  cleanStore(raw: unknown): HudStore;
  cleanName(s: string): string;
  cleanEntry(e: unknown): HudEntry;
  entryFromRect(r: HudRect, v: { w: number; h: number }, s: number): HudEntry;
  visualPos(e: HudEntry, w: number, h: number, v: { w: number; h: number }): { left: number; top: number };
  clampEntry(e: HudEntry, box: { w: number; h: number; el?: number }, v: { w: number; h: number }): HudEntry;
  rectIn(r: HudRect, v: { w: number; h: number }, slack?: number): boolean;
  snapRect(r: HudRect, others: HudRect[], v: { w: number; h: number }, opts: { th?: number; grid?: number; snap?: boolean }): HudRect;
  cssFor(sel: string, e: HudEntry, editing: boolean): string;
  frameLayers?: (boxes: ({ width: number; height: number } | null)[]) => number[];
  labelSpots?: (items: ({ f: HudRect; w: number; h: number } | null)[], handles: HudRect[], v: { w: number; h: number }) => (HudRect | null)[];
  clone?: <T>(o: T) => T;
}
interface HudEditorApi {
  core: HudCoreApi;
  components: HudComponent[];
  active(): string;
  owns(id: string): boolean;
  refresh(): void;
  refreshNow(): void;
  boost(id: string, m: number): void;
  applyLayout(name: string, save?: boolean): boolean;
  saveLayout(name: string, c: Record<string, unknown>): string;
  get(name: string): HudLayout;
  list(): string[];
  setPreview(p: unknown): void;
  deleteLayout(name: string): boolean;
  setPrefs(p: { grid?: number; snap?: boolean }): boolean;
  prefs(): { grid: number; snap: boolean };
  compLabel(c: HudComponent): string;
  place?: (id: string, pos: HudEntry | null) => boolean;
  entry?: (id: string) => HudEntry | null;
  adoptPending?: () => boolean;
  _internal: { reset(): void };
}
interface HudEditorCtx extends vm.Context {
  localStorage: StorageLike;
  innerWidth: number;
  innerHeight: number;
  document: unknown;
  setTimeout: () => number;
  clearTimeout(): void;
  setInterval: (f: () => void) => number;
  clearInterval(): void;
  requestAnimationFrame: (f: () => void) => number;
  addEventListener(): void;
  console: Console;
  Date: DateConstructor;
  Math: Math;
  Number: NumberConstructor;
  JSON: JSON;
  String: StringConstructor;
  Array: ArrayConstructor;
  Object: ObjectConstructor;
  window?: HudEditorCtx;
  LMHudEditor?: HudEditorApi;
  LMi18n?: { setLang(lang: string): void };
  _lmMobileHost?: { reposition(): void };
}

function makeStorage(limit?: number): StorageLike {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k: string): string | null => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k: string, v: string): void => {
      v = String(v);
      if (limit && v.length > limit) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      data[k] = v;
    },
    removeItem: (k: string): void => { delete data[k]; }
  };
}

/* fake elements: fixed unscaled size, the rect follows the scale of the drawn layout */
function makeDoc(boxes: Record<string, HudBoxSpec>) {
  const head = {
    children: [] as FakeStyleNode[],
    appendChild(e: FakeStyleNode): FakeStyleNode { e.parentNode = head; this.children.push(e); return e; },
    removeChild(e: FakeStyleNode): void { this.children = this.children.filter(x => x !== e); e.parentNode = null; }
  };
  const els: Record<string, FakeHudEl> = {};
  Object.keys(boxes).forEach(sel => {
    const b = boxes[sel];
    const inline: Record<string, HudInlineProp> = {};
    els[sel] = {
      offsetWidth: b.w, offsetHeight: b.h, dataset: {},
      style: {
        getPropertyPriority: (p: string) => (inline[p] ? inline[p].pr : ''),
        getPropertyValue: (p: string) => (inline[p] ? inline[p].v : ''),
        setProperty: (p: string, v: string, pr?: string) => { inline[p] = { v, pr: pr || '' }; },
        removeProperty: (p: string) => { delete inline[p]; }
      },
      _inline: inline,
      getBoundingClientRect() { const s = b.s || 1; return { left: 0, top: 0, right: b.w * s, bottom: b.h * s, width: b.w * s, height: b.h * s }; }
    };
  });
  const doc = {
    head, documentElement: { clientWidth: 0, clientHeight: 0 }, hidden: false,
    createElement: (): FakeStyleNode => ({ textContent: '', parentNode: null, style: {} }),
    getElementById: (id: string) => (id === 'lm-hud-layout' ? head.children.find(e => e.id === id) || null : null),
    querySelector: (sel: string) => els[sel] || null,
    querySelectorAll: () => [],
    addEventListener() {}
  };
  return { doc, els, head };
}

interface BootOpts {
  storage?: StorageLike;
  stored?: unknown;
  boxes?: Record<string, HudBoxSpec>;
  w?: number;
  h?: number;
  noDom?: boolean;
}

function boot(opts?: BootOpts) {
  const o = opts || {};
  const storage = o.storage || makeStorage();
  if (o.stored) storage.setItem('lmHudLayouts', typeof o.stored === 'string' ? o.stored : JSON.stringify(o.stored));
  const fake = makeDoc(o.boxes || {});
  const intervals: (() => void)[] = [];
  const ctx: HudEditorCtx = {
    localStorage: storage,
    innerWidth: o.w || 1280, innerHeight: o.h || 720,
    document: o.noDom ? undefined : fake.doc,
    setTimeout: () => 0, clearTimeout() {},
    setInterval: (f: () => void) => { intervals.push(f); return intervals.length; }, clearInterval() {},
    requestAnimationFrame: (f: () => void) => { f(); return 1; },
    addEventListener() {},
    console, Date, Math, Number, JSON, String, Array, Object
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  i18n(ctx);
  vm.runInContext(src, ctx);
  const css = (): string | null => { const s = fake.head.children.find(e => e.id === 'lm-hud-layout'); return s ? s.textContent : null; };
  const api = ctx.LMHudEditor!;
  return { ctx, api, core: api.core, storage, css, els: fake.els, intervals };
}
const J = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/* ── validation ── */
{
  const { core } = boot({ noDom: true });
  const empty = J(core.cleanStore(null));
  check('missing store: defaults', empty.active === '' && empty.list.length === 0 && empty.prefs.snap === true && empty.prefs.grid === 0);
  check('broken JSON: defaults', J(core.cleanStore('{nope')).list.length === 0);
  check('array: defaults', J(core.cleanStore([1, 2])).list.length === 0);

  const st = J(core.cleanStore({
    active: 'competitive',
    list: [
      { name: '  Competitive  ', c: { leaderboard: { h: 'r', x: 10, v: 't', y: 12.6, s: 0.8 }, bogus: { h: 'l', x: 1, v: 't', y: 1 } } },
      { name: 'COMPETITIVE', c: {} },
      { name: '', c: {} },
      { name: 7, c: {} },
      { name: '<b>Stream</b>', c: { minimap: { h: 'x', x: 1, v: 't', y: 1 }, chatBox: { h: 'l', x: 'a', v: 't', y: 3 }, time: { h: 'l', x: 1e9, v: 'b', y: -1e9, s: 99 } } },
      null,
      { name: 'Flags', c: { stats: { lock: true }, team: { hide: true, lock: 'yes' }, target: { lock: 1 } } }
    ],
    prefs: { snap: false, grid: 13 },
    links: { p1: 'bstream/b', 'bad id!': 'Flags', p2: 'missing', p3: 'flags' }
  }));
  check('names trimmed, duplicates (any case) and empty names dropped', st.list.map(l => l.name).join('|') === 'Competitive|bStream/b|Flags');
  check('active matched without case', st.active === 'Competitive');
  check('unknown component dropped', !('bogus' in st.list[0].c));
  check('offsets rounded, scale kept', JSON.stringify(st.list[0].c.leaderboard) === JSON.stringify({ h: 'r', x: 10, v: 't', y: 13, s: 0.8 }));
  check('bad anchor dropped', !('minimap' in st.list[1].c));
  check('non-number offset dropped', !('chatBox' in st.list[1].c));
  const tm = st.list[1].c.time;
  check('offsets and scale clamped to their ranges', tm.x === 10000 && tm.y === -10000 && tm.s === core.S_MAX);
  check('lock / hide only entries kept, only true counts', JSON.stringify(st.list[2].c) === JSON.stringify({ stats: { lock: true }, team: { hide: true } }));
  check('bad grid falls back to off, snap off kept', st.prefs.grid === 0 && st.prefs.snap === false);
  check('links to the removed settings profiles dropped', !('links' in st));

  const many: { list: { name: string; c: Record<string, unknown> }[] } = { list: [] };
  for (let i = 0; i < 30; i++) many.list.push({ name: 'L' + i, c: {} });
  check('at most 20 layouts', core.cleanStore(many).list.length === core.MAX_LAYOUTS);
  check('active pointing to a missing layout is cleared', core.cleanStore({ active: 'Nope', list: [{ name: 'A', c: {} }] }).active === '');
  check('long names cut', core.cleanName('x'.repeat(80)).length === core.NAME_MAX);
  check('scale missing: 1', core.cleanEntry({ h: 'l', x: 0, v: 't', y: 0 }).s === 1);
}

/* ── anchoring, clamping ── */
{
  const { core } = boot({ noDom: true });
  const v = { w: 1000, h: 600 };
  let e = J(core.entryFromRect({ left: 20, top: 30, width: 100, height: 50 }, v, 1));
  check('top left third: left / top anchors', e.h === 'l' && e.x === 20 && e.v === 't' && e.y === 30);
  e = J(core.entryFromRect({ left: 870, top: 520, width: 100, height: 50 }, v, 0.5));
  check('bottom right third: right / bottom anchors', e.h === 'r' && e.x === 30 && e.v === 'b' && e.y === 30 && e.s === 0.5);
  e = J(core.entryFromRect({ left: 450, top: 275, width: 100, height: 50 }, v, 1));
  check('middle: centre anchors', e.h === 'c' && e.x === 0 && e.v === 'c' && e.y === 0);
  const p = core.visualPos(core.entryFromRect({ left: 870, top: 300, width: 100, height: 50 }, v, 1), 100, 50, v);
  check('visualPos round trip', p.left === 870 && p.top === 300);

  let c = core.clampEntry({ h: 'l', x: 5000, v: 't', y: 5000, s: 1 }, { w: 200, h: 100 }, v);
  check('off screen right / bottom: pulled in', c.x === 800 && c.y === 500);
  c = core.clampEntry({ h: 'r', x: -50, v: 'b', y: -20, s: 1 }, { w: 200, h: 100 }, v);
  check('negative edge offsets: back on screen', c.x === 0 && c.y === 0);
  c = core.clampEntry({ h: 'c', x: 900, v: 'c', y: -900, s: 1 }, { w: 200, h: 100 }, v);
  check('centre anchor clamped', c.x === 400 && c.y === -250);
  const orig = { h: 'l', x: 5000, v: 't', y: 0, s: 1, lock: true };
  c = core.clampEntry(orig, { w: 200, h: 100 }, v);
  check('clamping returns a copy, saved value kept, flags kept', orig.x === 5000 && c.lock === true);
  c = core.clampEntry({ h: 'l', x: 0, v: 't', y: 0, s: 1 }, { w: 200, h: 100, el: 60 }, v);
  check('part outside the box (mass column) stays on screen', c.x === 60);
  c = core.clampEntry({ h: 'l', x: 0, v: 't', y: 0, s: 2 }, { w: 800, h: 100 }, v);
  check('too wide: scaled down to fit', Math.abs((c.s || 0) - 1.25) < 0.001 && c.x === 0);
  c = core.clampEntry({ h: 'l', x: 10, v: 't', y: 10, s: 1 }, { w: 200, h: 100 }, v);
  check('inside: unchanged', c.x === 10 && c.y === 10 && c.s === 1);
  c = core.clampEntry({ h: 'r', x: 10, v: 'b', y: 10, s: 0.5 }, { w: 200, h: 100 }, { w: 915, h: 412 });
  check('phone size: inside', c.x === 10 && c.y === 10);
  c = core.clampEntry({ h: 'l', x: 700, v: 't', y: 0, s: 1 }, { w: 200, h: 100 }, { w: 1000, h: 600 });
  const c2 = core.clampEntry({ h: 'l', x: 700, v: 't', y: 0, s: 1 }, { w: 200, h: 100 }, { w: 800, h: 600 });
  check('rotation / smaller screen: clamped, bigger screen: as saved', c.x === 700 && c2.x === 600);
  check('rectIn', core.rectIn({ left: 0, top: 0, width: 10, height: 10 }, v) && !core.rectIn({ left: -2, top: 0, width: 10, height: 10 }, v) && core.rectIn({ left: -0.5, top: 0, width: 10, height: 10 }, v, 1));
}

/* ── snapping ── */
{
  const { core } = boot({ noDom: true });
  const v = { w: 1000, h: 600 };
  let s = core.snapRect({ left: 5, top: 300, width: 100, height: 50 }, [], v, { th: 8 });
  check('snaps to the left edge', s.left === 0 && s.gx === 0);
  s = core.snapRect({ left: 893, top: 100, width: 100, height: 50 }, [], v, { th: 8 });
  check('snaps to the right edge', s.left === 900 && s.gx === 1000);
  s = core.snapRect({ left: 445, top: 100, width: 100, height: 50 }, [], v, { th: 8 });
  check('snaps its centre to the screen centre', s.left === 450 && s.gx === 500);
  s = core.snapRect({ left: 30, top: 100, width: 100, height: 50 }, [], v, { th: 8 });
  check('no snap beyond the threshold', s.left === 30 && s.gx === null);
  s = core.snapRect({ left: 300, top: 213, width: 100, height: 50 }, [{ left: 300, top: 100, width: 120, height: 110 }], v, { th: 8 });
  check('snaps under another box', s.top === 210 && s.gy === 210);
  s = core.snapRect({ left: 423, top: 300, width: 100, height: 50 }, [{ left: 300, top: 100, width: 120, height: 110 }], v, { th: 8 });
  check('snaps next to another box', s.left === 420);
  s = core.snapRect({ left: 37, top: 101, width: 100, height: 50 }, [], v, { th: 8, grid: 16 });
  check('grid when nothing is near', s.left === 32 && s.top === 96);
  s = core.snapRect({ left: 5, top: 101, width: 100, height: 50 }, [], v, { th: 8, grid: 16, snap: false });
  check('snap off: grid only', s.left === 0 && s.top === 96 && s.gx === null);
  s = core.snapRect({ left: 5, top: 101, width: 100, height: 50 }, [], v, { snap: false });
  check('snap and grid off: free', s.left === 5 && s.top === 101);
}

/* ── stylesheet ── */
{
  const { core } = boot({ noDom: true });
  const css = core.cssFor('#leaderboard-hud', { h: 'r', x: 10, v: 't', y: 5, s: 0.75 }, false);
  check('right / top anchored rule', /^html body #leaderboard-hud\{/.test(css) && css.includes('right:10px!important') && css.includes('left:auto!important') &&
    css.includes('top:5px!important') && css.includes('bottom:auto!important') && css.includes('transform:scale(0.75)!important') && css.includes('transform-origin:right top!important'));
  const cc = core.cssFor('#x', { h: 'c', x: -20, v: 'c', y: 4, s: 1 }, false);
  check('centre anchored rule', cc.includes('left:calc(50% + -20px)') && cc.includes('top:calc(50% + 4px)') && cc.includes('translate(-50%,-50%) scale(1)') && cc.includes('transform-origin:center center'));
  check('hidden: display none', core.cssFor('#x', { hide: true }, false) === 'html body #x{display:none!important;}');
  check('hidden while editing: faded, still there', !core.cssFor('#x', { hide: true }, true).includes('display') && core.cssFor('#x', { hide: true }, true).includes('opacity:.35'));
  check('lock only: no position', !core.cssFor('#x', { lock: true }, false).includes('left'));
}

/* ── no active layout: nothing applied ── */
{
  const b = boot({ boxes: { '#leaderboard-hud': { w: 200, h: 300 } } });
  check('no layout: no stylesheet, no timer', b.css() === null && b.intervals.length === 0 && b.api.active() === '');
  check('no layout: owns nothing', !b.api.owns('leaderboard'));
  b.api.refresh();
  check('refresh without a layout does nothing', b.css() === null);
}

/* ── active layout from storage: applied and clamped on load ── */
{
  const b = boot({
    w: 915, h: 412,
    boxes: { '#leaderboard-hud': { w: 200, h: 300 }, '#minimap-hud': { w: 240, h: 264, s: 0.5 } },
    stored: { active: 'Mobile', list: [{ name: 'Mobile', c: { leaderboard: { h: 'l', x: 4000, v: 't', y: 0, s: 1 }, minimap: { h: 'l', x: 4, v: 'b', y: 4, s: 0.5 } } }] }
  });
  const css = b.css() || '';
  check('active layout applied at start', css.includes('#leaderboard-hud') && css.includes('#minimap-hud') && b.intervals.length === 1);
  check('clamped on load (915 wide)', css.includes('html body #leaderboard-hud{') && css.includes('left:715px!important'));
  check('saved value not changed by the clamp', (JSON.parse(b.storage.getItem('lmHudLayouts')!) as HudStore).list[0].c.leaderboard.x === 4000);
  check('owns moved boxes only', b.api.owns('leaderboard') && b.api.owns('minimap') && !b.api.owns('stats'));
  /* phone code put an !important inline transform: set aside while moved, back afterwards */
  b.els['#minimap-hud'].style.setProperty('transform', 'scale(0.65)', 'important');
  b.intervals[0]();
  check('inline !important transform set aside', !b.els['#minimap-hud']._inline.transform && b.els['#minimap-hud'].dataset.lmHeT === 'scale(0.65)');
  /* the phone fit (leaderboard rows, buttons around the minimap) is redone when a box is given back */
  const refits: { owns: boolean; t: string | undefined; css: string | null }[] = [];
  b.ctx._lmMobileHost = { reposition() { const t = b.els['#minimap-hud']._inline.transform; refits.push({ owns: b.api.owns('minimap'), t: t && t.v, css: b.css() }); } };
  b.api.boost('minimap', 2);
  check('boost doubles the layout scale', (b.css() || '').includes('scale(1)'));
  b.api.boost('minimap', 0);
  check('boost off', (b.css() || '').includes('scale(0.5)'));
  b.api.applyLayout('', true);
  check('default HUD: stylesheet removed', b.css() === null);
  check('inline transform restored', b.els['#minimap-hud']._inline.transform && b.els['#minimap-hud']._inline.transform.v === 'scale(0.65)' && b.els['#minimap-hud']._inline.transform.pr === 'important');
  check('phone fit redone once, after the box is given back and its rule is gone', refits.length === 1 && !refits[0].owns && refits[0].t === 'scale(0.65)' && refits[0].css === null);
  b.api.applyLayout('', true);
  check('no refit when nothing is given back', refits.length === 1);
  check('active cleared in storage', (JSON.parse(b.storage.getItem('lmHudLayouts')!) as HudStore).active === '');
}

/* ── layouts API ── */
{
  const b = boot({ boxes: { '#leaderboard-hud': { w: 200, h: 300 } } });
  const api = b.api;
  check('save a layout', api.saveLayout('Competitive', { leaderboard: { h: 'l', x: 10, v: 't', y: 10, s: 1 }, nope: { h: 'l' } }) === 'Competitive');
  check('saved validated', JSON.stringify(api.get('competitive').c) === JSON.stringify({ leaderboard: { h: 'l', x: 10, v: 't', y: 10, s: 1 } }));
  check('saving does not activate', api.active() === '' && b.css() === null);
  check('apply by name (any case)', api.applyLayout('COMPETITIVE', true) && api.active() === 'Competitive' && (b.css() || '').includes('left:10px'));
  check('apply a missing name: refused, nothing changes', api.applyLayout('Nope', true) === false && api.active() === 'Competitive');
  check('replace keeps the first spelling', api.saveLayout('competitive', { leaderboard: { h: 'l', x: 50, v: 't', y: 10, s: 1 } }) === 'Competitive' && api.list().length === 1);
  api.refreshNow();
  check('re-applied after replace', (b.css() || '').includes('left:50px'));
  check('bad name refused', api.saveLayout('  ', {}) === '');
  check('preview wins while editing', (api.setPreview({ c: { leaderboard: { h: 'r', x: 0, v: 'b', y: 0, s: 1, hide: true } }, editing: true }), (b.css() || '').includes('right:0px') && (b.css() || '').includes('opacity:.35')));
  api.setPreview(null);
  check('preview ended: active layout back', (b.css() || '').includes('left:50px'));
  check('settings profiles are removed: no profile links', ['linkProfile', 'links', 'profileLayout', 'onProfileApplied', 'storeText'].every(k => !(k in api)));
  check('delete', api.deleteLayout('Competitive') && api.list().length === 0 && api.active() === '' && b.css() === null);
  for (let i = 0; i < 20; i++) api.saveLayout('L' + i, {});
  check('21st layout refused', api.saveLayout('One more', {}) === '' && api.list().length === 20);
  check('prefs saved', api.setPrefs({ grid: 16, snap: false }) && api.prefs().grid === 16 && api.prefs().snap === false && api.setPrefs({ grid: 5 }) && api.prefs().grid === 16);
}

/* ── storage full ── */
{
  const storage = makeStorage(60);
  const b = boot({ storage, boxes: {} });
  check('storage full: save refused, nothing kept', b.api.saveLayout('Streaming', { leaderboard: { h: 'l', x: 1, v: 't', y: 1, s: 1 } }) === '' && b.api.list().length === 0);
  check('blocked storage: no throw', (() => {
    const bad: StorageLike = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { } };
    const bb = boot({ storage: bad, noDom: true });
    return bb.api.list().length === 0 && bb.api.saveLayout('X', {}) === '';
  })());
}

/* ── storage blocked after layouts were saved: nothing changes unless it is saved ── */
{
  const storage = makeStorage();
  const b = boot({ storage, boxes: { '#leaderboard-hud': { w: 200, h: 300 } } });
  const api = b.api;
  api.saveLayout('A', { leaderboard: { h: 'l', x: 11, v: 't', y: 10, s: 1 } });
  api.saveLayout('B', { leaderboard: { h: 'l', x: 22, v: 't', y: 10, s: 1 } });
  api.applyLayout('A', true);
  const disk = storage.getItem('lmHudLayouts');
  const setItem = storage.setItem;
  storage.setItem = () => { const e = new Error('blocked'); e.name = 'SecurityError'; throw e; };
  check('blocked: apply refused, the active layout stays', api.applyLayout('B', true) === false && api.active() === 'A' && (b.css() || '').includes('left:11px'));
  check('blocked: delete refused, list and active unchanged', api.deleteLayout('A') === false && api.list().join('|') === 'A|B' && api.active() === 'A');
  check('blocked: the saved layouts are as before', storage.getItem('lmHudLayouts') === disk);
  storage.setItem = setItem;
  check('storage back: apply works again', api.applyLayout('B', true) === true && api.active() === 'B');
}

/* ── frame stacking: a smaller box above a bigger one, so a box inside another can be grabbed ── */
{
  const { core } = boot();
  const f = core.frameLayers;
  check('frameLayers exists', typeof f === 'function');
  if (typeof f === 'function') {
    /* the phone case: the stats line (346x22) lies on the chat box (400x200), which comes later in the list */
    const z = f([{ width: 346, height: 22 }, null, { width: 400, height: 200 }, { width: 16, height: 16 }]);
    check('smaller box above the bigger one it lies on', z[0] > z[2] && z[3] > z[0]);
    check('no frame: no layer', z[1] === 0 && z.filter(Boolean).length === 3 && Math.min.apply(null, z.filter(Boolean)) === 1);
    const e = f([{ width: 10, height: 10 }, { width: 10, height: 10 }]);
    check('equal sizes: the later one on top (as before)', e[1] > e[0]);
  }
  /* #80 A9: one deep-copy helper for the HUD editor and its window (hudeditor-ui.js takes core.clone) */
  {
    const orig = { a: { b: [1, 2] }, s: 'x' }, copy = typeof core.clone === 'function' ? core.clone(orig) : null;
    const ui = _lmReadSource(_lmResolvePath('ogario/modules/' + ('hudeditor-ui.js')));
    check('core.clone: a deep copy; hudeditor-ui.js takes it and has no copy of its own', !!copy && copy !== orig && copy.a !== orig.a && JSON.stringify(copy) === JSON.stringify(orig) &&
      /var clone = core\.clone;/.test(ui) && !/function clone\(/.test(ui));
  }
  /* frame names: boxes that share the top left corner (phone) no longer draw their labels at one spot */
  const ls = core.labelSpots;
  check('labelSpots exists', typeof ls === 'function');
  if (typeof ls === 'function') {
    const view = { w: 915, h: 412 };
    const R = (l: number, t: number, w: number, h: number): HudRect => ({ left: l, top: t, width: w, height: h });
    const frames = [R(4, 17, 353, 22), R(4, 4, 16, 16), R(4, 30, 165, 56), R(4, 14, 280, 306), null, R(600, 200, 100, 50)];
    const sizes: [number, number][] = [[165, 15], [72, 15], [57, 15], [57, 15], [10, 15], [60, 15]];
    const items = frames.map((fr, i) => (fr ? { f: fr, w: sizes[i][0], h: sizes[i][1] } : null));
    const handles = [R(4, 4, 28, 28), R(341, 23, 28, 28)];
    const s = ls(items, handles, view);
    const box = (i: number): HudRect => R(s[i]!.left, s[i]!.top, items[i]!.w, items[i]!.h);
    const hit = (a: HudRect, b: HudRect): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
    let clash = 0, off = 0;
    s.forEach((p, i) => {
      if (!p) return;
      const a = box(i);
      if (a.left < 0 || a.top < 0 || a.left + a.width > view.w || a.top + a.height > view.h) off++;
      handles.forEach(h => { if (hit(a, h)) clash++; });
      s.forEach((q, j) => { if (q && j > i && hit(a, box(j))) clash++; });
    });
    check('labels of boxes sharing a corner: none on another label or a handle', clash === 0);
    check('labels stay on screen, no frame: no label', off === 0 && s[4] === null);
    check('a lone box keeps the usual spot (above it at its left edge)', s[5]!.left === 600 && s[5]!.top === 200 + 2 - 15);
    const top = ls([{ f: R(50, 0, 200, 40), w: 60, h: 15 }], [], view)[0]!;
    check('a box at the top edge: label inside its top', top.left === 50 && top.top === 2);
  }
  const st = core.COMPONENTS.filter(c => c.id === 'stats')[0];
  check('stats line can be placed while the phone keeps it folded', !!(st && st.shownOnTap) && core.COMPONENTS.filter(c => c.shownOnTap).length === 1);
}

/* ── texts: the box names come from the language packs and follow a language change ── */
{
  const b = boot();
  const lb = b.core.COMPONENTS.filter(c => c.id === 'leaderboard')[0];
  check('box names from the packs, every box has one', b.api.compLabel(lb) === i18n.t('modules.hudeditor.comp.leaderboard') && b.core.COMPONENTS.every(c => b.api.compLabel(c) !== 'modules.hudeditor.comp.' + c.id));
  b.ctx.LMi18n!.setLang('el');
  check('box names in Greek after a language change', b.api.compLabel(lb) === i18n.t('modules.hudeditor.comp.leaderboard', null, 'el') && b.api.compLabel(lb) !== i18n.t('modules.hudeditor.comp.leaderboard'));
}

/* ── the minimap canvases have the minimap's size before the first game frame (the real
 * setMiniMapWidth of ogario/ogario.v4.js): they kept the browser's 300 x 150 default until the game
 * connected, reached past the right screen edge from a smaller minimap, and the editor counted that
 * as part of the box (a moved minimap was clamped 69 px away from the edge, the frame went off screen) ── */
{
  const main = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
  const a = '        setMiniMapWidth() {', b = '        setMiniMapSectorsColor() {';
  const i = main.indexOf(a), j = main.indexOf(b, i);
  check('setMiniMapWidth found in ogario.v4.js', i >= 0 && j > i);
  const canvas = (): { width: number; height: number } => ({ width: 300, height: 150 });
  const run = (width: number, drawn: boolean) => {
    const els: Record<string, { width: number; height: number }> = { minimap: canvas(), 'minimap-sectors': canvas() }, css: Record<string, { width: number; height: number }> = {};
    const ctx: {
      window: Record<string, unknown>;
      Math: Math;
      defaultSettings: { miniMapWidth: number };
      resets: number;
      document?: { getElementById(id: string): { width: number; height: number } | null };
      $?: (sel: string) => { css(o: { width: number; height: number }): unknown };
      application?: { miniMap: { width: number; height: number } | null; resetMiniMapSectors(): void };
    } = { window: {}, Math, defaultSettings: { miniMapWidth: width }, resets: 0 };
    ctx.document = { getElementById: (id: string) => els[id] || null };
    ctx.$ = (sel: string) => ({ css(o: { width: number; height: number }) { css[sel] = o; return this; } });
    ctx.application = { miniMap: drawn ? els.minimap : null, resetMiniMapSectors() { ctx.resets++; } };
    vm.createContext(ctx);
    const S = vm.runInContext('({\n' + main.slice(i, j) + '})', ctx) as { setMiniMapWidth(): void };
    S.setMiniMapWidth();
    return { els, css: css['#minimap-hud'], ctx };
  };
  let r = run(240, false);
  check('minimap box 240 x 264', r.css && r.css.width === 240 && r.css.height === 264);
  check('before the first frame: minimap canvas 240 x 264, sectors 222 x 264 (as drawMiniMap sizes them)',
    r.els.minimap.width === 240 && r.els.minimap.height === 264 && r.els['minimap-sectors'].width === 222 && r.els['minimap-sectors'].height === 264);
  r = run(400, false);
  check('a bigger minimap: canvases 400 x 440 and 382 x 440', r.els.minimap.width === 400 && r.els.minimap.height === 440 && r.els['minimap-sectors'].width === 382);
  r = run(240, true);
  check('once the game draws the minimap, it sizes the canvases itself (nothing drawn is cleared here)',
    r.els.minimap.width === 300 && r.els['minimap-sectors'].width === 300 && r.ctx.resets === 1);
}


/* ── the button rows above the minimap (shortcuts, images...: LMexpress puts them inside
 * #minimap-hud above its top edge), with the real drawMiniMap and _lmLbFitWatch of ogario/ogario.v4.js:
 * the round Expanding Land minimap clipped the whole box (overflow hidden) and so cut the rows away;
 * a row added later and shown or hidden never refitted the leaderboard ── */
{
  const main = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
  const chk = (n: string, c: unknown, info?: unknown): void => check(n + (c || info === undefined ? '' : '  [' + String(info) + ']'), c);
  function method(name: string): string {
      const i = main.indexOf('\n        ' + name + '(');
      if (i < 0) throw Error(name + ' not found');
      let d = 0, k = main.indexOf('{', i);
      for (; k < main.length; k++) { if (main[k] === '{') d++; else if (main[k] === '}' && !--d) break; }
      return name + ': function ' + main.slice(main.indexOf('(', i + 9), k + 1);
  }
  interface StyleStub {
    overflow?: string;
    borderRadius?: string;
    clipPath?: string;
    setProperty(k: string, v: string, p?: string): void;
    getPropertyValue(k: string): string;
    getPropertyPriority(k: string): string;
    removeProperty(k: string): void;
  }
  const style = (): StyleStub => {
      const st: Record<string, [string, string]> = {};
      const s: StyleStub = {
        setProperty: (k: string, v: string, p?: string) => { st[k] = [String(v), p || '']; },
        getPropertyValue: (k: string) => (st[k] || [''])[0],
        getPropertyPriority: (k: string) => (st[k] || ['', ''])[1],
        removeProperty: (k: string) => { delete st[k]; }
      };
      return s;
  };

  /* 1. round minimap: what is clipped */
  {
      const els: Record<string, { style: StyleStub }> = { 'minimap-hud': { style: style() }, minimap: { style: style() }, 'minimap-sectors': { style: style() } };
      const ctx: {
        document: { getElementById(id: string): { style: StyleStub } | null };
        LM: { isLegendWorld: boolean };
        ogario: { mapOffsetFixed: boolean };
        defaultmapsettings: Record<string, unknown>;
        defaultSettings: Record<string, unknown>;
        window?: Record<string, unknown>;
      } = { document: { getElementById: (id: string) => els[id] || null }, LM: { isLegendWorld: true }, ogario: { mapOffsetFixed: false },
          defaultmapsettings: {}, defaultSettings: {} };
      ctx.window = ctx;
      vm.createContext(ctx);
      const app = vm.runInContext('({' + method('_lmMmSpecPE') + ',' + method('drawMiniMap') + '})', ctx) as { drawMiniMap(): void };
      app.drawMiniMap();
      const hud = els['minimap-hud'].style, mc = els.minimap.style, ms = els['minimap-sectors'].style;
      chk('Expanding Land: the minimap box is round (important over the HUD corners)', hud.getPropertyValue('border-radius') === '50%' && hud.getPropertyPriority('border-radius') === 'important');
      chk('Expanding Land: the box does not clip its children, so the rows above it stay visible', hud.overflow !== 'hidden' && hud.overflow !== 'clip', 'overflow ' + hud.overflow);
      chk('Expanding Land: the minimap canvas is drawn round (the box\'s own ellipse)', mc.borderRadius === '50%', mc.borderRadius);
      chk('Expanding Land: the sectors canvas (9 px in on each side) is clipped to the same ellipse', /^ellipse\(calc\(50% \+ 9px\) 50%/.test(ms.clipPath || ''), ms.clipPath);
      ctx.LM.isLegendWorld = false;
      app.drawMiniMap();
      chk('another server: square again, nothing clipped', hud.getPropertyValue('border-radius') === '0' && hud.overflow === 'visible' && !mc.borderRadius && !ms.clipPath,
          [hud.getPropertyValue('border-radius'), hud.overflow, mc.borderRadius, ms.clipPath].join(' / '));
  }

  /* #74: execute the actual minimap sizing prefix; stop before player/sector painting. */
  {
      const start = main.indexOf('        drawMiniMap() {');
      const a = main.indexOf('                const t = defaultSettings.miniMapWidth;', start);
      const b = main.indexOf('                //var n = o / ogario.mapSize;', a);
      chk('minimap sizing prefix found', start >= 0 && a > start && b > a);
      const size = new Function('defaultSettings', 'document', main.slice(a, b)) as (ds: { miniMapWidth: number; miniMapTop: number }, doc: { getElementById(id: string): unknown }) => void;
      const reset = (new Function('return ({' + method('resetMiniMapSectors') + '}).resetMiniMapSectors;') as () => (this: unknown) => void)();
      const ops: unknown[][] = [];
      const drawing: { ogarioCtx?: boolean; clearRect(...args: unknown[]): void } = { clearRect(...args: unknown[]) { ops.push(['clear', ...args]); } };
      let width = 300, height = 150;
      const canvas = { get width() { return width; }, set width(v: number) { width = v; ops.push(['width', v]); }, get height() { return height; }, set height(v: number) { height = v; ops.push(['height', v]); }, getContext() { return drawing; } };
      const doc = { getElementById: (id: string) => id === 'minimap' ? canvas : null };
      const grid = {};
      const app: { miniMap: typeof canvas | null; miniMapCtx?: typeof drawing; miniMapSectors: unknown; resetMiniMapSectors(): void } = {
          miniMap: null,
          miniMapSectors: grid,
          resetMiniMapSectors() { ops.push(['reset']); reset.call(this); }
      };
      const run = (w: number, top: number): string => { ops.length = 0; size.call(app, { miniMapWidth: w, miniMapTop: top }, doc); return JSON.stringify(ops); };
      chk('minimap initial sizing preserves context and initialization', run(200, 20) === JSON.stringify([['width', 200], ['height', 220]]) && app.miniMap === canvas && app.miniMapCtx === drawing && drawing.ogarioCtx && app.miniMapSectors === grid);
      chk('same minimap dimensions clear once without reassigning canvas size', run(200, 20) === JSON.stringify([['clear', 0, 0, 200, 220]]) && app.miniMapSectors === grid);
      chk('height-only change resizes and invalidates sectors without redundant clear', run(200, 30) === JSON.stringify([['height', 230], ['reset']]) && canvas.width === 200 && canvas.height === 230 && app.miniMapSectors === null);
      app.miniMapSectors = grid;
      chk('width-only change leaves matching height alone and invalidates sectors', run(210, 20) === JSON.stringify([['width', 210], ['reset']]) && canvas.height === 230 && app.miniMapSectors === null);
      app.miniMapSectors = grid;
      chk('both minimap dimensions change once and sectors invalidate once', run(240, 24) === JSON.stringify([['width', 240], ['height', 264], ['reset']]) && app.miniMapSectors === null);
  }

  /* 2. leaderboard fit: rows added to the minimap later are watched */
  {
      interface ChildEl { id?: string; nodeType: number; nextElementSibling?: ChildEl | null; firstElementChild?: ChildEl | null }
      type RoCb = (entries: { target: ChildEl }[]) => void;
      type MoCb = (entries: { type: string; addedNodes: ChildEl[]; removedNodes: ChildEl[] }[]) => void;
      const observed = new Set<ChildEl>(), roCbs: RoCb[] = [], moCbs: MoCb[] = [], frames: (() => void)[] = [];
      let fits = 0;
      const mkChild = (id: string): ChildEl => ({ id, nodeType: 1, nextElementSibling: null });
      const canvas = mkChild('minimap');
      const mm: ChildEl = { id: 'minimap-hud', nodeType: 1, firstElementChild: canvas };
      const ctx: {
        ResizeObserver: (this: { observe(el: ChildEl): void }, cb: RoCb) => void;
        MutationObserver: (this: { observe(t: ChildEl, o?: { childList?: boolean }): void }, cb: MoCb) => void;
        requestAnimationFrame: (f: () => void) => number;
        addEventListener(): void;
        window?: Record<string, unknown>;
      } = {
          ResizeObserver: function (cb: RoCb) { roCbs.push(cb); this.observe = (el: ChildEl) => observed.add(el); },
          MutationObserver: function (cb: MoCb) { moCbs.push(cb); this.observe = (t: ChildEl, o?: { childList?: boolean }) => { if (t !== mm || !o || !o.childList) moCbs.pop(); }; },
          requestAnimationFrame: (f: () => void) => { frames.push(f); return frames.length; },
          addEventListener() { }
      };
      ctx.window = ctx;
      vm.createContext(ctx);
      const app = vm.runInContext('({' + method('_lmLbFitWatch') + '})', ctx) as { _lmLbFitWatch(lb: ChildEl, mm: ChildEl): void; _lmLbFit?: () => void };
      app._lmLbFit = () => { fits++; };
      const lb: ChildEl = { id: 'leaderboard-hud', nodeType: 1 };
      app._lmLbFitWatch(lb, mm);
      app._lmLbFitWatch(lb, mm);
      chk('watched once: the leaderboard, the minimap and its children of now', roCbs.length === 1 && observed.has(lb) && observed.has(mm) && observed.has(canvas));
      /* LMexpress prepends the shortcuts row later (the MutationObserver sees it) */
      const row = mkChild('shortcuts-hud');
      mm.firstElementChild = row; row.nextElementSibling = canvas;
      moCbs.forEach(cb => cb([{ type: 'childList', addedNodes: [row, { nodeType: 3 }], removedNodes: [] }]));
      chk('a row added to the minimap later is watched too', observed.has(row) && observed.size === 4, 'observed ' + Array.from(observed).map(e => e.id).join(','));
      /* showing or hiding it changes its size: the ResizeObserver asks for one refit in the next frame */
      frames.splice(0).forEach(f => f());
      fits = 0;
      /* (a ResizeObserver reports only the elements it observes) */
      const resized = (el: ChildEl): void => { if (observed.has(el)) roCbs.forEach(cb => cb([{ target: el }])); };
      resized(row);
      resized(row);
      frames.splice(0).forEach(f => f());
      chk('showing or hiding that row refits the leaderboard once', fits === 1, 'fits ' + fits);
  }
}

/* ── the removed position settings (Game stats position, Chat Position) go once into the layout ── */
{
  const JS = JSON.stringify;
  const BC: HudEntry = { h: 'c', x: 0, v: 'b', y: 10, s: 1 }, TR: HudEntry = { h: 'r', x: 12, v: 't', y: 12, s: 1 };
  const boxes = { '#stats-hud': { w: 300, h: 20 }, '#toast-container': { w: 280, h: 60 } };
  let st = makeStorage();
  st.setItem('lmHudAdopt', JSON.stringify({ stats: BC, popups: TR }));
  let b = boot({ storage: st, boxes });
  let l = b.api.get(b.api.active());
  check('no layout before: a new active layout "Custom" with the stats at the bottom centre and the popups at the top right',
    b.api.active() === 'Custom' && l && JS(l.c.stats) === JS(BC) && JS(l.c.popups) === JS(TR) && st.getItem('lmHudAdopt') === null);
  check('... and it is drawn at once', (b.css() || '').includes('#stats-hud{') && (b.css() || '').includes('#toast-container{'));
  b = boot({ storage: st, boxes });
  check('once: the next start changes nothing', b.api.active() === 'Custom' && b.api.list().length === 1);

  st = makeStorage();
  st.setItem('lmHudLayouts', JSON.stringify({ active: 'Mine', list: [{ name: 'Custom', c: {} }, { name: 'Mine', c: { popups: { h: 'l', x: 5, v: 'b', y: 5, s: 1 }, stats: { hide: true }, team: { h: 'l', x: 1, v: 't', y: 1, s: 1 } } }] }));
  st.setItem('lmHudAdopt', JSON.stringify({ stats: BC, popups: TR }));
  b = boot({ storage: st, boxes });
  l = b.api.get('Mine');
  check('active layout: the stats join it (keeping its hidden flag), the popups it already places stay, the rest untouched',
    b.api.active() === 'Mine' && JS(l.c.stats) === JS(Object.assign({}, BC, { hide: true })) && l.c.popups.x === 5 && l.c.team.x === 1 && b.api.list().length === 2);

  st = makeStorage();
  st.setItem('lmHudLayouts', JSON.stringify({ active: '', list: [{ name: 'Custom', c: { team: { lock: true } } }] }));
  st.setItem('lmHudAdopt', JSON.stringify({ stats: BC }));
  b = boot({ storage: st, boxes });
  check('no active layout and "Custom" taken: a new one beside it, the old one unchanged',
    b.api.active() === 'Custom 2' && JS(b.api.get('Custom').c) === JS({ team: { lock: true } }) && JS(b.api.get('Custom 2').c.stats) === JS(BC));

  st = makeStorage();
  st.setItem('lmHudAdopt', '{broken');
  b = boot({ storage: st, boxes });
  check('a broken queue is dropped, nothing is made', b.api.active() === '' && b.api.list().length === 0 && st.getItem('lmHudAdopt') === null);
}

/* ── #80 BF3-BF5 storage faults: the queue leaves only after its layout is saved, an unreadable layout
 *    store is never overwritten by its fallback, and a new active layout is saved in one write ── */
{
  const JS = JSON.stringify;
  const BC: HudEntry = { h: 'c', x: 0, v: 'b', y: 10, s: 1 };
  const boxes = { '#stats-hud': { w: 300, h: 20 } };
  const queue = JSON.stringify({ stats: BC });
  /* a storage whose layout reads, layout writes or queue removals can be refused; counts layout writes */
  const faulty = () => {
    const st = makeStorage();
    const f = { st, readFail: false, writeFail: false, removeFail: false, writes: 0 };
    const get = st.getItem, set = st.setItem, rm = st.removeItem;
    st.getItem = (k: string) => { if (f.readFail && k === 'lmHudLayouts') throw new Error('blocked'); return get(k); };
    st.setItem = (k: string, v: string) => {
      if (k === 'lmHudLayouts') { if (f.writeFail) { const e = new Error('blocked'); e.name = 'SecurityError'; throw e; } f.writes++; }
      set(k, v);
    };
    st.removeItem = (k: string) => { if (f.removeFail && k === 'lmHudAdopt') throw new Error('blocked'); rm(k); };
    return f;
  };
  const mine = JSON.stringify({ active: 'Mine', list: [{ name: 'Mine', c: { team: { h: 'l', x: 1, v: 't', y: 1, s: 1 } } }], prefs: { snap: true, grid: 0 } });

  let f = faulty();
  f.st.setItem('lmHudAdopt', queue);
  f.writeFail = true;
  let b = boot({ storage: f.st, boxes });
  check('fault: layout write refused, no active layout: nothing saved, the queue stays',
    b.api.active() === '' && b.api.list().length === 0 && f.st.getItem('lmHudLayouts') === null && f.st.getItem('lmHudAdopt') === queue);
  f.writeFail = false;
  check('fault: ... the retry saves exactly one active layout and takes the queue',
    b.api.adoptPending!() === true && b.api.list().length === 1 && b.api.active() === 'Custom' &&
    JS(b.api.get('Custom').c.stats) === JS(BC) && f.st.getItem('lmHudAdopt') === null && f.writes === 1);

  f = faulty();
  f.st.setItem('lmHudLayouts', mine);
  f.st.setItem('lmHudAdopt', queue);
  f.writes = 0;
  f.writeFail = true;
  b = boot({ storage: f.st, boxes });
  check('fault: layout write refused, active layout: the stored layout and the queue stay as they were',
    f.st.getItem('lmHudLayouts') === mine && f.st.getItem('lmHudAdopt') === queue && !('stats' in b.api.get('Mine').c));
  f.writeFail = false;
  check('fault: ... the retry puts the stats into that layout, no second layout',
    b.api.adoptPending!() === true && b.api.list().length === 1 && JS(b.api.get('Mine').c.stats) === JS(BC) &&
    b.api.get('Mine').c.team.x === 1 && f.st.getItem('lmHudAdopt') === null);

  f = faulty();
  f.st.setItem('lmHudLayouts', mine);
  f.st.setItem('lmHudAdopt', queue);
  f.writes = 0;
  f.readFail = true;
  b = boot({ storage: f.st, boxes });
  check('fault: layout store unreadable: no adoption, no fallback save over the stored layouts, the queue stays',
    b.api.adoptPending!() === false && b.api.saveLayout('X', {}) === '' && b.api.setPrefs({ grid: 8 }) === false &&
    f.writes === 0 && f.st.data!.lmHudLayouts === mine && f.st.data!.lmHudAdopt === queue);
  f.readFail = false;
  b.api._internal.reset();
  check('fault: ... an explicit reset reads the store again and takes the queue into the stored layout',
    b.api.adoptPending!() === true && b.api.active() === 'Mine' && b.api.get('Mine').c.team.x === 1 &&
    JS(b.api.get('Mine').c.stats) === JS(BC) && f.st.getItem('lmHudAdopt') === null);

  f = faulty();
  f.st.setItem('lmHudAdopt', queue);
  f.removeFail = true;
  b = boot({ storage: f.st, boxes });
  check('fault: queue removal refused after the save: one active layout saved, the queue stays',
    b.api.active() === 'Custom' && b.api.list().length === 1 && f.st.getItem('lmHudAdopt') === queue);
  f.removeFail = false;
  check('fault: ... the retry finds the stats placed: no duplicate layout, the queue goes',
    b.api.adoptPending!() === false && b.api.list().length === 1 && f.st.getItem('lmHudAdopt') === null && f.writes === 1);

  f = faulty();
  f.st.setItem('lmHudAdopt', queue);
  b = boot({ storage: f.st, boxes });
  check('a new active layout is saved together with its active name in one write',
    f.writes === 1 && (JSON.parse(f.st.data!.lmHudLayouts) as HudStore).active === 'Custom');
}

/* ── MB3: the Multibox players roster (#lm-mb-roster) is a HUD box; its own handle places it through
 *    api.place (app-core.js _lmMbRosterDrop), the same store and stylesheet as the editor ── */
{
  const JS = JSON.stringify;
  const TR: HudEntry = { h: 'r', x: 20, v: 't', y: 30, s: 1 };
  const boxes = { '#lm-mb-roster': { w: 200, h: 24 }, '#stats-hud': { w: 300, h: 20 } };
  const comp = (b: ReturnType<typeof boot>): HudComponent | undefined => b.core.COMPONENTS.filter(c => c.id === 'mbRoster')[0];
  let st = makeStorage();
  let b = boot({ storage: st, boxes });
  const c0 = comp(b);
  check('MB3 roster: a HUD box (#lm-mb-roster) with its name from the packs', !!c0 && c0.sel === '#lm-mb-roster' &&
    b.api.compLabel(c0) === i18n.t('modules.hudeditor.comp.mbRoster') && b.api.compLabel(c0) !== 'modules.hudeditor.comp.mbRoster');
  const placed = typeof b.api.place === 'function' && b.api.place('mbRoster', TR);
  let l = b.api.get(b.api.active());
  check('    ... placed by its handle with no layout active: a new active layout "Custom" holds it, drawn at once, saved',
    placed === true && b.api.active() === 'Custom' && !!l && JS(l.c.mbRoster) === JS(TR) && b.api.owns('mbRoster') && (b.css() || '').includes('#lm-mb-roster{') &&
    (JSON.parse(st.getItem('lmHudLayouts')!) as HudStore).list[0].c.mbRoster.x === 20);
  check('    ... the place is read back (api.entry) and kept on the next start', typeof b.api.entry === 'function' && JS(b.api.entry('mbRoster')) === JS(TR) &&
    boot({ storage: st, boxes }).api.owns('mbRoster'));
  if (typeof b.api.place === 'function') {
    const TL: HudEntry = { h: 'l', x: 5, v: 't', y: 80, s: 1 };
    b.api.place('mbRoster', TL);
    check('    ... moved again: the same layout, the new place (no second layout)', b.api.list().length === 1 && JS(b.api.get('Custom').c.mbRoster) === JS(TL));
    const reset = b.api.place('mbRoster', null);
    check('    ... reset (double click on the handle): its normal place again, the stylesheet goes', reset === true && !b.api.owns('mbRoster') &&
      !('mbRoster' in b.api.get('Custom').c) && !(b.css() || '').includes('#lm-mb-roster'));

    st = makeStorage();
    st.setItem('lmHudLayouts', JSON.stringify({ active: 'Mine', list: [{ name: 'Mine', c: { team: { h: 'l', x: 1, v: 't', y: 1, s: 1 }, mbRoster: { hide: true } } }] }));
    b = boot({ storage: st, boxes });
    b.api.place!('mbRoster', TR);
    l = b.api.get('Mine');
    check('    ... into the active layout: the other boxes untouched, its hidden flag kept; reset keeps only the flag',
      b.api.list().length === 1 && JS(l.c.mbRoster) === JS(Object.assign({}, TR, { hide: true })) && l.c.team.x === 1 &&
      b.api.place!('mbRoster', null) === true && JS(b.api.get('Mine').c.mbRoster) === JS({ hide: true }));

    st = makeStorage();
    st.setItem('lmHudLayouts', JSON.stringify({ active: 'Mine', list: [{ name: 'Mine', c: { mbRoster: { h: 'l', x: 9, v: 't', y: 9, s: 1, lock: true } } }] }));
    b = boot({ storage: st, boxes });
    check('    ... locked in the editor: the handle moves nothing; a bad place or another box name is refused',
      b.api.place!('mbRoster', TR) === false && b.api.get('Mine').c.mbRoster.x === 9 && b.api.place!('mbRoster', { h: 'x' }) === false && b.api.place!('nope', TR) === false);
  }
}

/* An import (or cloud download) writes lmHudLayouts while the editor holds its store in memory:
 * app-menu.js _lmImportLive reads it again (_internal.reset) and draws its active layout
 * (applyLayout(active(), true)); the next save (layout picked, roster dragged, prefs) keeps the
 * imported layouts instead of writing the old ones back */
{
  const old = { active: 'Old', list: [{ name: 'Old', c: { leaderboard: { h: 'r', x: 10, v: 't', y: 12 } } }], prefs: { snap: true, grid: 0 } };
  const imp = { active: 'Imported', list: [{ name: 'Imported', c: { minimap: { h: 'l', x: 5, v: 'b', y: 5 } } }], prefs: { snap: true, grid: 0 } };
  const b = boot({ stored: old });
  b.api.list();
  b.storage.setItem('lmHudLayouts', JSON.stringify(imp));
  b.api._internal.reset();
  const drawn = b.api.applyLayout(b.api.active(), true);
  const mm = b.api.components.find(c => c.id === 'minimap')!, lb = b.api.components.find(c => c.id === 'leaderboard')!;
  check('import: the layouts read again, the imported active one drawn', drawn === true && JSON.stringify(b.api.list()) === '["Imported"]' &&
    b.api.active() === 'Imported' && (b.css() || '').includes(mm.sel) && !(b.css() || '').includes(lb.sel));
  b.api.setPrefs({ grid: 8 });
  const after = JSON.parse(b.storage.getItem('lmHudLayouts')!) as HudStore;
  check('import: the next save keeps the imported layouts', after.active === 'Imported' && after.list.length === 1 && after.list[0].name === 'Imported' && after.prefs.grid === 8);
}

console.log(fail ? fail + ' FAILED' : 'all ok');
process.exit(fail ? 1 : 0);
