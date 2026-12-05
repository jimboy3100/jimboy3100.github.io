/* Window stacking order (ogario/modules/winstack.js), run in a vm with a tiny document stub.
 * node developers/tests/winstack.js [winstack.js] [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('winstack.js')));

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface WinStackApi {
  front(el: unknown): void;
  escFor(el: unknown, ev: unknown): boolean;
  _stack(): unknown[];
  _core: { order(zs: number[], under?: boolean): number[] };
}

class FakeMO {
  observe(_t?: unknown): void {}
  disconnect(): void {}
}

const listeners: Array<[string, unknown]> = [];
const doc = { body: { children: [] as unknown[] }, addEventListener: (t: string, _f: unknown, c?: unknown) => listeners.push([t, c]) };
const winListeners: Array<[string, unknown]> = [];
const ctx: {
  document: typeof doc;
  MutationObserver: typeof FakeMO;
  addEventListener: (t: string, _f: unknown, c?: unknown) => void;
  window?: unknown;
  LMWinStack?: WinStackApi;
  _lmWinStackLoaded?: boolean;
} = { document: doc, MutationObserver: FakeMO, addEventListener: (t, _f, c) => winListeners.push([t, c]) };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(src, ctx);
const WS = ctx.LMWinStack!;
check('LMWinStack loaded once', !!WS && typeof WS.front === 'function' && ctx._lmWinStackLoaded === true);
vm.runInContext(src, ctx);
check('a second load adds no listener', listeners.filter(l => l[0] === 'pointerdown').length === 1 && listeners[0][1] === true &&
  listeners.filter(l => l[0] === 'focusin').length === 1 && winListeners.filter(l => l[0] === 'keydown' && l[1] === true).length === 1);

const order = WS._core.order;
const eq = (a: Iterable<number>, b: number[]): boolean => JSON.stringify(Array.from(a)) === JSON.stringify(b);
/* oldest first */
check('newer window with a lower tier goes on top, the older one just below', eq(order([999992, 999990]), [999991, 999992]));
check('already in order: values unchanged', eq(order([999990, 999992]), [999990, 999992]));
check('menu (100) opened over Custom Macros: the menu keeps its value, macros just under it', eq(order([999992, 100], true), [99, 100]));
check('under the menu: never below 1', order([999990, 999992, 1], true).every(z => z >= 1));
check('a panel (100000) under a newer window keeps its own value', eq(order([100000, 999990]), [100000, 999990]));
check('equal tiers: the newer one higher', eq(order([999990, 999990, 999990]), [999988, 999989, 999990]));
check('never above the stacking tier (full-screen editors, toasts stay above)', Math.max.apply(null, order([999992, 999990, 100])) === 999992);
check('empty list', order([]).length === 0);

/* Esc keydown with a menu page in front of a window: an event whose target is not a Node (window,
 * from window.dispatchEvent, or none) must not throw; Esc on the page still brings the windows back */
{
  const D2: { nodeType: number; children: unknown[]; addEventListener(): void; body?: unknown; documentElement?: unknown } = { nodeType: 9, children: [], addEventListener: () => {} };
  const body = { nodeType: 1, children: [] as unknown[], parentElement: null };
  D2.body = body; D2.documentElement = { nodeType: 1 };
  const mk = (id: string, z: number, modal: boolean) => {
    const st: Record<string, [string, string]> = {};
    return {
      id, nodeType: 1, parentElement: body, isConnected: true, children: [], _z: z, previousElementSibling: null,
      classList: { contains: (c: string) => modal && c === 'lm-modal-container' }, querySelector: () => null, getClientRects: () => [1],
      style: { getPropertyValue: (k: string) => (st[k] || [''])[0], getPropertyPriority: (k: string) => (st[k] || ['', ''])[1], setProperty: (k: string, v: string, p?: string) => { st[k] = [v, p || '']; }, removeProperty: (k: string) => { delete st[k]; } },
      /* like the DOM: contains() takes a Node only */
      contains(n: { nodeType?: unknown } | null) { if (!n || typeof n !== 'object' || !n.nodeType) throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'."); return n === (this as unknown); }
    };
  };
  const win = mk('macros', 999992, true), menu = mk('overlays', 100, false);
  body.children.push(win, menu);
  let keydown: ((e: unknown) => void) | null = null;
  const c2: {
    document: typeof D2;
    MutationObserver: typeof FakeMO;
    getComputedStyle: (el: { _z: number }) => Record<string, string>;
    addEventListener: (t: string, fn: (e: unknown) => void) => void;
    window?: unknown;
    LMWinStack?: WinStackApi;
  } = {
    document: D2, MutationObserver: FakeMO,
    getComputedStyle: el => ({ display: 'block', visibility: 'visible', position: 'fixed', pointerEvents: 'auto', zIndex: String(el._z) }),
    addEventListener: (t, fn) => { if (t === 'keydown') keydown = fn; }
  };
  c2.window = c2;
  vm.createContext(c2);
  vm.runInContext(src, c2);
  const WS2 = c2.LMWinStack!;
  WS2.front(menu);
  const esc = (target: unknown) => {
    const e = { key: 'Escape', keyCode: 27, target, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { } };
    let err: unknown = null;
    try { keydown!(e); } catch (x) { err = x; }
    return { e, err };
  };
  check('menu page in front of a window', WS2._stack().length === 2 && WS2._stack()[1] === menu);
  let r = esc(c2);
  check('Esc dispatched on window: no error, left to the other handlers, the menu stays in front', !r.err && !r.e.prevented && WS2._stack()[1] === menu);
  r = esc(null);
  check('Esc without a target: no error, nothing changes', !r.err && !r.e.prevented && WS2._stack()[1] === menu);
  r = esc(body);
  check('Esc on the page: the window comes back in front', !r.err && r.e.prevented && WS2._stack().length === 1 && WS2._stack()[0] === win);
}

/* ── Esc with the Private room window (the real room code of ogario/ogario.v4.js, argv[3]) and another
 * window that closes on Esc as the module windows do (root._lmEsc + escFor): only the one in front
 * closes. The room window had no _lmEsc and closed on every Esc: under a newer window it closed
 * unseen (and that window too), over an older one the older one closed instead. The store overlays
 * (modal-chrome.js createModalOverlay: the shop hub at z 100000, Boost/Potions at 1000000) take part
 * too: over a window that closes on Esc, Esc closed that window and the shop stayed ── */
{
  const main = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
  const chk = (n: string, c: boolean, info?: unknown) => check(n + (c || info === undefined ? '' : '  [' + info + ']'), c);

  const a = main.indexOf('\nvar _lmRoomApi = '), b = main.indexOf('\nwindow._lmRoomOpen = _lmRoomOpen;');
  if (a < 0 || b < 0) { console.log('FAIL room code not found'); process.exit(1); }
  const roomSrc = main.slice(a, b + 35);
  const chromeSrc = _lmReadSource('LMexpress/modules/theme/modal-chrome.js');

  function run(ord: string[]) {
      let observer: ((recs: Array<{ type: string; addedNodes: unknown[]; removedNodes: unknown[] }>) => void) | null = null;
      const listeners: Array<{ t: string; f: (e: unknown) => void; c: boolean }> = [];
      const W: Record<string, unknown> = {};
      interface StyleStub {
          cssText: string;
          display?: string;
          setProperty(k: string, v: unknown, p?: string): void;
          getPropertyValue(k: string): string;
          getPropertyPriority(k: string): string;
          removeProperty(k: string): void;
      }
      const mkStyle = (): StyleStub => {
          const st: Record<string, [string, string]> = {};
          const s: StyleStub = {
              cssText: '',
              setProperty: (k, v, p) => { st[k] = [String(v), p || '']; },
              getPropertyValue: k => (st[k] || [''])[0],
              getPropertyPriority: k => (st[k] || ['', ''])[1],
              removeProperty: k => { delete st[k]; }
          };
          return s;
      };
      class DomEl {
          nodeType = 1;
          tagName: string;
          id = '';
          className = '';
          textContent = '';
          children: DomEl[] = [];
          parentElement: DomEl | null = null;
          style: StyleStub = mkStyle();
          _ls: Array<[string, unknown]> = [];
          _lmEsc?: boolean;
          [k: string]: unknown;
          constructor(tag: string) { this.tagName = String(tag).toUpperCase(); }
          get parentNode(): DomEl | null { return this.parentElement; }
          get isConnected(): boolean { let e: DomEl | null = this; while (e && e.parentElement) e = e.parentElement; return e === D.body; }
          get previousElementSibling(): DomEl | null { const p = this.parentElement; if (!p) return null; return p.children[p.children.indexOf(this) - 1] || null; }
          get firstElementChild(): DomEl | null { return this.children[0] || null; }
          classList = {
              add: () => { }, remove: () => { }, toggle: () => { },
              contains: (c: string) => (' ' + this.className + ' ').indexOf(' ' + c + ' ') >= 0
          };
          appendChild(c: DomEl): DomEl { if (c.parentElement) c.parentElement.removeChild(c); this.children.push(c); c.parentElement = this; if (this === D.body && observer) observer([{ type: 'childList', addedNodes: [c], removedNodes: [] }]); return c; }
          insertBefore(c: DomEl): DomEl { return this.appendChild(c); }
          removeChild(c: DomEl): DomEl { this.children = this.children.filter(x => x !== c); c.parentElement = null; if (this === D.body && observer) observer([{ type: 'childList', addedNodes: [], removedNodes: [c] }]); return c; }
          addEventListener(t: string, f: unknown) { this._ls.push([t, f]); }
          removeEventListener() { }
          setAttribute(k: string, v: unknown) { this[k] = v; }
          getAttribute() { return null; }
          querySelector(_q: string): DomEl | null { return null; }
          querySelectorAll() { return []; }
          contains(n: DomEl | null) { for (let x: DomEl | null = n; x; x = x.parentElement) if (x === this) return true; return false; }
          getClientRects() { return this.style.display === 'none' ? [] : [1]; }
          getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
          focus() { }
          select() { }
          remove() { if (this.parentElement) this.parentElement.removeChild(this); }
      }
      const D: {
          nodeType: number;
          body: DomEl;
          documentElement: DomEl;
          createElement: (tag: string) => DomEl;
          addEventListener: () => void;
          getElementById: (id: string) => DomEl | null;
      } = {
          nodeType: 9,
          body: null as unknown as DomEl,
          documentElement: null as unknown as DomEl,
          createElement: tag => new DomEl(tag),
          addEventListener: () => { },
          getElementById: id => { const f = (e: DomEl): DomEl | null => { if (e.id === id) return e; for (const c of e.children) { const r = f(c); if (r) return r; } return null; }; return f(D.body); }
      };
      D.body = new DomEl('body');
      D.documentElement = new DomEl('html');
      const css = (el: DomEl, k: string): string => { const m = new RegExp('(?:^|;)\\s*' + k + '\\s*:\\s*([^;]+)').exec(el.style.cssText || ''); return m ? m[1].trim() : ''; };
      class MO {
          constructor(cb: typeof observer) {
              this.observe = (t: unknown) => { if (t === D.body) observer = cb; };
          }
          observe: (t: unknown) => void;
          disconnect() { }
      }
      Object.assign(W, {
          document: D, console, JSON, Math, Date, Array, Object, String, Number, RegExp, encodeURIComponent,
          navigator: {}, location: { href: 'https://www.legendmod.ml/play.html', search: '' },
          localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
          setTimeout: () => 0, clearTimeout() { }, fetch: () => new Promise(() => { }),
          innerWidth: 1600, innerHeight: 900,
          MutationObserver: MO,
          getComputedStyle: (el: DomEl) => ({
              display: el.style.display || 'block', visibility: 'visible', pointerEvents: 'auto',
              position: css(el, 'position') || 'static', zIndex: el.style.getPropertyValue('z-index') || css(el, 'z-index') || 'auto'
          }),
          addEventListener: (t: string, f: (e: unknown) => void, c?: boolean) => listeners.push({ t, f, c: !!c }),
          removeEventListener: (t: string, f: (e: unknown) => void, c?: boolean) => { const i = listeners.findIndex(l => l.t === t && l.f === f && l.c === !!c); if (i >= 0) listeners.splice(i, 1); }
      });
      W.window = W;
      vm.createContext(W);
      vm.runInContext(src, W);
      vm.runInContext('function _lmMhT(k, en) { return en; }\n' + roomSrc + sourcePaths.readWorldSetters(), W);
      let docKey: ((ev: unknown) => void) | null = null;
      if (ord.some(w => ['shop', 'boost', 'detail', 'leagues'].indexOf(w) >= 0)) {
          W.$ = (sel: unknown) => {
              if (sel === D) return { off() { return this; }, on(n: string, a: (ev: unknown) => void) { if (n === 'keydown.lmModal') docKey = a; return this; } };
              const list = sel === '.lm-modal-overlay' ? D.body.children.filter(x => (' ' + x.className + ' ').indexOf(' lm-modal-overlay ') >= 0) : [sel as DomEl];
              return { toArray: () => list.slice(), last: () => ({ remove() { const x = list[list.length - 1]; if (x) x.remove(); } }), remove() { list.forEach(x => x.remove()); } };
          };
          vm.runInContext(chromeSrc, W);
      }
      const openStore = (id: string, z: number): void => {
          const lm = W.LM as { ui: { createModalOverlay(id: string, z: number): DomEl } };
          const m = lm.ui.createModalOverlay(id, z), box = new DomEl('div');
          box.className = 'lm-modal-container';
          m.appendChild(box);
          m.querySelector = q => q === '.lm-modal-container' ? box : null;
          m.style.cssText = 'position:fixed;z-index:' + z + ';';
          D.body.appendChild(m);
      };

      /* a window that closes on Esc as the module windows do (practice.js) */
      const macros = new DomEl('div');
      macros.id = 'macros';
      macros.className = 'lm-modal-container';
      macros.style.cssText = 'position:fixed;z-index:999992;';
      macros._lmEsc = true;
      const ws = W.LMWinStack as WinStackApi;
      const openMacros = (): void => {
          D.body.appendChild(macros);
          (W.addEventListener as (t: string, fn: (e: { key: string; preventDefault(): void; stopImmediatePropagation(): void }) => void, c: boolean) => void)('keydown', function (e) {
              if (!macros.isConnected || e.key !== 'Escape') return;
              if (W.LMWinStack && !ws.escFor(macros, e)) return;
              e.preventDefault(); e.stopImmediatePropagation(); D.body.removeChild(macros);
          }, true);
      };
      for (const w of ord) {
          if (w === 'room') (W._lmRoomOpen as (m: string) => void)('rejoin');
          else if (w === 'shop') openStore('lm-main-shop-modal', 100000);
          else if (w === 'boost') openStore('lm-boost-modal', 1000000);
          /* the "?" detail of Premium Potions (potions-store.js) over its modal: both above 999992 */
          else if (w === 'detail') openStore('lm-potion-detail-modal', 1000010);
          /* the Leaderboards modal (leagues-modal.js): an overlay of the windows' tier, without _lmEsc */
          else if (w === 'leagues') {
              const m = new DomEl('div'), box = new DomEl('div');
              m.id = 'lm-leagues-modal'; m.className = 'lm-modal-overlay'; box.className = 'lm-modal-container';
              m.appendChild(box);
              m.querySelector = q => q === '.lm-modal-container' ? box : null;
              m.style.cssText = 'position:fixed;z-index:999990;';
              D.body.appendChild(m);
          }
          /* a tap brings the shop hub back to the front */
          else if (w === 'touchshop') ws.front(D.getElementById('lm-main-shop-modal'));
          else openMacros();
      }
      const esc = (): void => {
          const e = { type: 'keydown', key: 'Escape', keyCode: 27, target: D.body, _stop: false,
              preventDefault() { }, stopPropagation() { }, stopImmediatePropagation() { this._stop = true; } };
          for (const l of listeners.slice()) { if (l.t !== 'keydown' || !l.c || !listeners.includes(l)) continue; l.f(e); if (e._stop) break; }
          if (!e._stop && docKey) docKey({ which: 27, key: 'Escape', originalEvent: e });
      };
      const state = () => ({
          macros: macros.isConnected, room: !!D.getElementById('lm-room-modal'),
          shop: !!D.getElementById('lm-main-shop-modal'), boost: !!D.getElementById('lm-boost-modal'),
          detail: !!D.getElementById('lm-potion-detail-modal'), leagues: !!D.getElementById('lm-leagues-modal')
      });
      const before = state();
      esc();
      const one = state();
      esc();
      return { before, one, two: state(), keyListeners: listeners.filter(l => l.t === 'keydown').length };
  }

  let r = run(['macros', 'room']);
  chk('Custom Macros, then the room window over it (a dropped room connection opens it): both open', r.before.macros && r.before.room);
  chk('one Esc closes the room window in front, Custom Macros under it stays', !r.one.room && r.one.macros, JSON.stringify(r.one));
  chk('a second Esc closes Custom Macros', !r.two.room && !r.two.macros, JSON.stringify(r.two));

  r = run(['room', 'macros']);
  chk('the room window, then Custom Macros over it: both open', r.before.macros && r.before.room);
  chk('one Esc closes Custom Macros in front, the room window under it stays', r.one.room && !r.one.macros, JSON.stringify(r.one));
  chk('a second Esc closes the room window, and its Esc listener is gone', !r.two.room && !r.two.macros && r.keyListeners === 2, JSON.stringify(r.two) + ' listeners ' + r.keyListeners);

  r = run(['room']);
  chk('the room window alone still closes on Esc', r.before.room && !r.one.room);

  r = run(['macros', 'shop']);
  chk('Custom Macros, then the shop hub over it: one Esc closes the shop, Custom Macros stays; a second one closes it',
      r.before.shop && !r.one.shop && r.one.macros && !r.two.macros, JSON.stringify(r));
  r = run(['macros', 'boost']);
  chk('Custom Macros, then a Boost modal (z 1000000) over it: one Esc closes the Boost modal, Custom Macros stays',
      r.before.boost && !r.one.boost && r.one.macros, JSON.stringify(r));
  r = run(['shop', 'macros']);
  chk('the shop hub, then Custom Macros over it: one Esc closes Custom Macros, the shop stays', r.before.shop && r.one.shop && !r.one.macros, JSON.stringify(r));
  r = run(['shop', 'boost']);
  chk('the shop hub, then a Boost modal: Esc closes the Boost modal first, then the shop', !r.one.boost && r.one.shop && !r.two.shop, JSON.stringify(r));
  r = run(['shop']);
  chk('the shop hub alone still closes on Esc', r.before.shop && !r.one.shop);
  r = run(['boost']);
  chk('a store modal above the windows tier alone closes on Esc', r.before.boost && !r.one.boost, JSON.stringify(r));
  /* two overlays above 999992 (_lmEscTop): each one counted the other as in front, and Esc closed nothing */
  r = run(['boost', 'detail']);
  chk('a store modal, then its detail over it (both above 999992): Esc closes the detail, then the modal',
      r.before.detail && r.before.boost && !r.one.detail && r.one.boost && !r.two.boost, JSON.stringify(r));
  r = run(['macros', 'boost', 'detail']);
  chk('Custom Macros under a store modal and its detail: Esc closes the detail, then the modal; Custom Macros stays',
      !r.one.detail && r.one.boost && r.one.macros && !r.two.boost && r.two.macros, JSON.stringify(r));
  /* the Esc handler of the overlays asked only the newest overlay */
  r = run(['shop', 'leagues']);
  chk('the shop hub, then the Leaderboards over it: Esc closes the Leaderboards first, then the shop',
      !r.one.leagues && r.one.shop && !r.two.shop, JSON.stringify(r));
  r = run(['shop', 'leagues', 'touchshop']);
  chk('the shop hub tapped back in front of the Leaderboards: Esc closes the shop, then the Leaderboards',
      r.before.shop && r.before.leagues && !r.one.shop && r.one.leagues && !r.two.leagues, JSON.stringify(r));
}

/* the room window's real code (ogario/ogario.v4.js rebuilt, argv[3]) in a small DOM with a fake broker:
 * every request waits in pending until flush() (or release(i)) answers it; status[path] sets its status */
const roomMain = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const roomSrcAll = roomMain.slice(roomMain.indexOf('\nvar _lmRoomApi = '), roomMain.indexOf('\nwindow._lmRoomOpen = _lmRoomOpen;') + 35);
class RoomEl {
  tagName: string;
  style: { cssText: string; display?: string } = { cssText: '' };
  children: RoomEl[] = [];
  _l: Record<string, Array<(ev: unknown) => void>> = {};
  attrs: Record<string, string> = {};
  parentNode: RoomEl | null = null;
  id = '';
  className = '';
  value = '';
  textContent = '';
  disabled = false;
  constructor(tag: string, all: RoomEl[]) { this.tagName = tag.toUpperCase(); all.push(this); }
  appendChild(c: RoomEl) { this.children.push(c); c.parentNode = this; return c; }
  insertBefore(c: RoomEl) { return this.appendChild(c); }
  removeChild(c: RoomEl) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
  get firstChild() { return this.children[0] || null; }
  addEventListener(t: string, f: (ev: unknown) => void) { (this._l[t] = this._l[t] || []).push(f); }
  removeEventListener() { }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k]; }
  querySelectorAll() { return []; }
  focus() { }
  fire(t: string) { (this._l[t] || []).forEach((f) => f({ type: t, stopPropagation() { }, preventDefault() { }, key: '', keyCode: 0 })); }
}
interface RoomWin {
  localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
  document: { documentElement: RoomEl; body: RoomEl; getElementById(id: string): RoomEl | null };
  fetch: unknown;
  legendmod: { ws: string; socket: { readyState: number } | null };
  window?: unknown; core?: { connect(u: string): void };
  LM?: { boot: { initState?: string; requiredFailed?: string } };
  _lmGamemodeSeq?: number;
  _lmRoomState?: { code: string; pass: string; idleMin: number; lost: boolean };
  _lmRoomOpen?: (m: string) => void;
  _lmRoomOwnedCode?: () => string;
  [k: string]: unknown;
}
function roomEnv() {
  const all: RoomEl[] = [];
  const body = new RoomEl('body', all);
  const attached = (e: RoomEl | null): boolean => { for (let x: RoomEl | null = e; x; x = x.parentNode) if (x === body) return true; return false; };
  const store: Record<string, string> = {};
  const D = { readyState: 'complete', body, documentElement: new RoomEl('html', all), createElement: (t: string) => new RoomEl(t, all), getElementById: (id: string) => all.find((e) => e.id === id && attached(e)) || null, querySelectorAll: () => [], addEventListener() { } };
  /* the broker: create -> room AAAAAA closing after 10 idle minutes, with an owner key; join -> the asked code (an id: CCCCCC); list -> one public room */
  let pending: Array<{ path: string; go: () => void }> = [];
  const closed: string[] = [], connects: string[] = [];
  const status: Record<string, number> = {};
  const fakeFetch = (url: string, opt: { body?: string }) => new Promise((res) => {
    const q = (opt.body ? JSON.parse(opt.body) : {}) as { code?: string; ownerKey?: string };
    const path = String(url).replace(/^.*\//, '');
    if (path === 'close') { closed.push(q.code + ':' + q.ownerKey); pending.push({ path, go: () => res({ status: 204, text: () => Promise.resolve('') }) }); return; }
    const data = path === 'create' ? { code: 'AAAAAA', url: 'wss://api.legendmod.ml/el-room/AAAAAA?t=tk1', mode: 'ffa', expiresIdleMin: 10, ownerKey: 'k'.repeat(20) }
      : path === 'list' ? { rooms: [{ id: 'r1', name: 'Pub', mode: 'ffa', players: 1, maxPlayers: 8 }] }
        : { url: 'wss://api.legendmod.ml/el-room/' + (q.code || 'CCCCCC') + '?t=tk2', mode: 'ffa', name: 'friend' };
    const st = status[path] || 200;
    pending.push({ path, go: () => res({ status: st, text: () => Promise.resolve(st === 200 ? JSON.stringify(data) : '{}') }) });
  });
  const W: RoomWin = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: D, fetch: fakeFetch, legendmod: { ws: '', socket: null }, addEventListener() { }, removeEventListener() { }, navigator: {},
    setTimeout, clearTimeout, console, JSON, Date, Math, Object, Array, String, Number, Promise, RegExp, Error
  };
  W.window = W;
  W.core = { connect: (u) => { connects.push(u); W.legendmod.ws = u; W.legendmod.socket = { readyState: 1 }; } };
  vm.createContext(W);
  /* + the game mode's writer a room join goes through (world-state.js lmSetGameMode, STATE-5) */
  vm.runInContext('function _lmMhT(k, en) { return en; }\n' + roomSrcAll + sourcePaths.readWorldSetters(), W);
  const tick = () => new Promise((r) => setImmediate(r));
  const flush = async () => { for (let i = 0; i < 5; i++) { const p = pending; pending = []; p.forEach((f) => f.go()); await tick(); } };
  /* answer only the first (last: the newest) waiting request of that path (requests made meanwhile stay waiting) */
  const release = async (path: string, last?: boolean) => {
    let i = -1;
    pending.forEach((p, k) => { if (p.path === path && (i < 0 || last)) i = k; });
    if (i >= 0) pending.splice(i, 1)[0].go();
    for (let k = 0; k < 4; k++) await tick();
  };
  const byId = (id: string) => D.getElementById(id)!;
  const byClass = (c: string) => all.filter((e) => e.className === c && attached(e));
  return { W, D, body, all, store, closed, connects, status, flush, release, byId, byClass, S: W._lmRoomState!, waiting: () => pending.length };
}
type RoomEnvT = ReturnType<typeof roomEnv>;

/* ── the room window after a create and a join with the fake broker: EN-2 the idle-close minutes of a
 * created room belong to that room only (joining another one showed room A's minutes for room B); a
 * Rejoin of the same room keeps them. EN-3 in a friend's room the owner can still close the room this
 * device created (Close room was hidden, a new room got 409) ── */
const roomsDone = (async () => {
  const { W, S, store, closed, flush, byId } = roomEnv();
  W._lmRoomOpen!('create');
  byId('lm-room-create').fire('click');
  await flush();
  check('room AAAAAA created: its window shows its idle-close minutes (10)', S.code === 'AAAAAA' && S.idleMin === 10);
  W.legendmod.socket!.readyState = 3;
  W._lmRoomOpen!('rejoin');
  byId('lm-room-rejoin').fire('click');
  await flush();
  check('EN-2: a Rejoin of the same room keeps its idle-close minutes', S.code === 'AAAAAA' && S.idleMin === 10);
  W._lmRoomOpen!('join');
  byId('lm-room-code').value = 'BBBBBB';
  byId('lm-room-join').fire('click');
  await flush();
  check('EN-2: joining another room (BBBBBB) clears room AAAAAA\'s idle-close minutes', S.code === 'BBBBBB' && S.idleMin === 0);
  W._lmRoomOpen!('create');
  check('EN-3: in a friend\'s room the window offers Close room for "Your room AAAAAA"',
    byId('lm-room-own').style.display === '' && byId('lm-room-ownname').style.display === '' && /AAAAAA/.test(byId('lm-room-ownname').textContent));
  byId('lm-room-closeroom').fire('click');
  byId('lm-room-closeyes').fire('click');
  await flush();
  check('EN-3: ...Close room closes AAAAAA with its owner key, the player stays in BBBBBB, and the key is dropped',
    closed.join() === 'AAAAAA:' + 'k'.repeat(20) && S.code === 'BBBBBB' && W._lmRoomOwnedCode!() === '' && !store.lmRoomOwnerKeys);

  /* ── #80 AS: a broker reply belongs to the room window that asked. Only a window that is still open,
   * the attached room window of the same page root, with boot not failed, connects; an ordinary
   * connection change meanwhile keeps it. A late create keeps its owner key only. ── */
  const start: Record<string, (e: RoomEnvT) => void> = {
    create: (e) => { e.W._lmRoomOpen!('create'); e.byId('lm-room-create').fire('click'); },
    join: (e) => { e.W._lmRoomOpen!('join'); e.byId('lm-room-code').value = 'BBBBBB'; e.byId('lm-room-join').fire('click'); },
    rejoin: (e) => { e.S.code = 'DDDDDD'; e.S.pass = ''; e.S.lost = true; e.W._lmRoomOpen!('rejoin'); e.byId('lm-room-rejoin').fire('click'); }
  };
  const cond: Record<string, ((e: RoomEnvT) => void) | null> = {
    healthy: null,
    closed: (e) => e.byId('lm-room-close').fire('click'),
    replaced: (e) => e.W._lmRoomOpen!('list'),
    rootReplaced: (e) => { e.D.documentElement = new RoomEl('html', e.all); },
    initFailed: (e) => { e.W.LM = { boot: { initState: 'failed' } }; },
    requiredFailed: (e) => { e.W.LM = { boot: { requiredFailed: 'x.js' } }; },
    detached: (e) => { const m = e.byId('lm-room-modal'); e.body.removeChild(m); },
    generation: (e) => { e.W._lmGamemodeSeq = (e.W._lmGamemodeSeq || 0) + 7; e.W.legendmod.ws = 'wss://other.example'; }
  };
  const want: Record<string, string> = { create: 'AAAAAA', join: 'BBBBBB', rejoin: 'DDDDDD' };
  const groups: string[] = [];
  for (const op of Object.keys(start)) for (const c of Object.keys(cond)) {
    const e = roomEnv();
    start[op](e);
    const f = cond[c];
    if (f) f(e);
    await e.flush();
    const live = c === 'healthy' || c === 'generation';
    let ok = live ? e.connects.length === 1 && e.connects[0].indexOf('/el-room/' + want[op] + '?') > 0 && e.S.code === want[op] && e.store.lmLastRoom === want[op]
      : e.connects.length === 0 && e.store.lmLastRoom === undefined && e.S.code === (op === 'rejoin' ? 'DDDDDD' : '');
    if (op === 'create') ok = ok && e.W._lmRoomOwnedCode!() === 'AAAAAA' && e.S.idleMin === (live ? 10 : 0);
    else ok = ok && e.W._lmRoomOwnedCode!() === '';
    if (!ok) groups.push(op + '/' + c + ' (' + e.connects.length + ' connects, code ' + e.S.code + ')');
  }
  check('AS: create, join and rejoin x 8 conditions: only a live window connects, a late create keeps only its owner key' + (groups.length ? ': ' + groups.join(', ') : ''), groups.length === 0);
  {
    /* the public list: a late list builds no rows; a live list joins once, a stale public join connects nowhere */
    const e = roomEnv();
    e.W._lmRoomOpen!('list');
    const oldList = e.byId('lm-room-list'), before = oldList.children.slice();
    e.W._lmRoomOpen!('join');
    await e.flush();
    check('AS: a list reply for a replaced window builds no rows or Join handlers', e.byClass('lm-room-ljoin').length === 0 && oldList.children.length === before.length && oldList.children.every((c, i) => c === before[i]));
    for (const c of ['healthy', 'replaced', 'closed']) {
      const g = roomEnv();
      g.W._lmRoomOpen!('list');
      await g.flush();
      const bj = g.byClass('lm-room-ljoin')[0];
      if (bj) bj.fire('click');
      const f = cond[c];
      if (f) f(g);
      await g.flush();
      check('AS: public room join, ' + c + ': ' + (c === 'healthy' ? 'connects once' : 'no connection'), !!bj && g.connects.length === (c === 'healthy' ? 1 : 0) && (c !== 'healthy' || g.S.code === 'CCCCCC'));
    }
  }
  {
    /* two windows, the replies in reverse order: only the newest window connects; the created room's key stays */
    const e = roomEnv();
    start.join(e); start.create(e);
    await e.release('create'); await e.release('join');
    check('AS: join then create (replies reversed): one connect, to the newest window\'s room AAAAAA', e.connects.length === 1 && e.S.code === 'AAAAAA' && e.W._lmRoomOwnedCode!() === 'AAAAAA');
    const g = roomEnv();
    start.create(g); start.join(g);
    await g.release('join'); await g.release('create');
    check('AS: create then join (replies reversed): one connect, to BBBBBB; the late create keeps its owner key', g.connects.length === 1 && g.S.code === 'BBBBBB' && g.store.lmLastRoom === 'BBBBBB' && g.W._lmRoomOwnedCode!() === 'AAAAAA');
    /* the late create's room can be closed from the next window, also when that window closes before the reply */
    const h = roomEnv();
    start.create(h); cond.closed!(h);
    await h.flush();
    h.W._lmRoomOpen!('create');
    h.byId('lm-room-closeroom').fire('click');
    h.byId('lm-room-closeyes').fire('click');
    h.byId('lm-room-close').fire('click');
    await h.flush();
    check('AS: a late create\'s key closes its room from the next window; the close reply still drops the key', h.connects.length === 0 && h.closed.join() === 'AAAAAA:' + 'k'.repeat(20) && h.W._lmRoomOwnedCode!() === '' && !h.store.lmRoomOwnerKeys);
  }
  {
    /* broker errors: no connect or key, the error is shown and the buttons work again; a late error leaves the new window alone */
    const errs: string[] = [];
    for (const op of ['create', 'join']) for (const st of [403, 409, 503, 504]) {
      const e = roomEnv();
      e.status[op] = st;
      start[op](e);
      await e.flush();
      const msg = e.byId('lm-room-msg'), b = e.byId(op === 'create' ? 'lm-room-create' : 'lm-room-join');
      if (!(e.connects.length === 0 && e.W._lmRoomOwnedCode!() === '' && msg.textContent !== '' && msg.textContent !== 'Connecting…' && !b.disabled)) errs.push(op + ' ' + st);
      const g = roomEnv();
      g.status[op] = st;
      start[op](g);
      g.W._lmRoomOpen!('list');
      const msg2 = g.byId('lm-room-msg');
      await g.flush();
      if (!(g.connects.length === 0 && msg2.textContent === '')) errs.push('late ' + op + ' ' + st);
    }
    check('AS: broker errors 403/409/503/504 (create, join; live and late): no connection or key, a live window shows the error' + (errs.length ? ': ' + errs.join(', ') : ''), errs.length === 0);
  }

  /* ── #80 AT: a Join or Connect of another server (not empty) cancels the room window's pending
   * connection request and keeps the window; the automatic starts (origin 'lm-launch': auto-join.js
   * joinSIPonstart1, connectto(token, 'lm-launch')) keep it. The real Join / Connect handlers of
   * app-ui-bindings.js (setUI), connectto of server-search.js and joinSIPonstart1 of auto-join.js run on a small jQuery. ── */
  const cut = (file: string, re: RegExp): string => { const m = re.exec(_lmReadSource(_lmResolvePath(file)).replace(/\r\n/g, '\n')); return m ? m[0] : ''; };
  const menuSrc = ['supersedeRoomRequest', 'connect', 'join'].map((n) => n === 'supersedeRoomRequest'
    ? cut('LMexpress/engine/core/app/app-ui-bindings.js', /\n( *)function supersedeRoomRequest\([\s\S]*?\n\1\}\n/)
    : cut('LMexpress/engine/core/app/app-ui-bindings.js', new RegExp('\\n( *)\\$\\(document\\)\\.on\\("click", "#server-' + n + '"[\\s\\S]*?\\n\\1\\}\\);'))).join('\n');
  const launchSrc = cut('LMexpress/modules/server/server-search.js', /\n( *)function connectto\(message2, origin\) \{[\s\S]*?\n\1\}\n/) +
    cut('LMexpress/modules/server/auto-join.js', /\n( *)function joinSIPonstart1\(\) \{[\s\S]*?\n\1\}\n/);
  check('AT: the Join / Connect handlers, connectto and joinSIPonstart1 found', /supersedeRoomRequest/.test(menuSrc) && /#server-connect/.test(menuSrc) && /#server-join/.test(menuSrc) && /lm-launch/.test(launchSrc));
  /* the page's menu: the real handlers on a jQuery with .on / .val / .click / .trigger(type, extra args) */
  const menu = (e: RoomEnvT) => {
    const h: Record<string, (ev: unknown, ...a: unknown[]) => void> = {};
    const dom: Record<string, string> = { '#server-token': '', '#server-ws': '' };
    const app = { joins: [] as unknown[], conns: [] as unknown[], gameServerJoin(v: unknown) { this.joins.push(v); }, gameServerConnect(v: unknown) { this.conns.push(v); } };
    const ev = { type: 'click', preventDefault() { }, stopPropagation() { } };
    e.W.$ = (sel: unknown) => ({
      on: (_t: string, s: string, f: (ev: unknown, ...a: unknown[]) => void) => { h[s] = f; },
      val: (v?: string) => { if (v === undefined) return dom[String(sel)]; dom[String(sel)] = v; return undefined; },
      click: () => { if (h[String(sel)]) h[String(sel)](ev); },
      trigger: (t: string, args?: unknown[]) => { if (t === 'click' && h[String(sel)]) h[String(sel)](ev, ...(args || [])); }
    });
    e.W.app = app;
    e.W.toastr = { error() { } };
    e.W.xT = String;
    e.W.getParameterByName = () => 'live-arena-sip1.agar.io';
    e.W.launch = {};   /* auto-join.js: its LM.launch (the launch link; getParameterByName above answers) */
    /* master-client.js: the owner of #server-token (STATE-8: master.setServerToken) */
    e.W._lmMaster_config = true;
    e.W.LMagarioheaders = {};
    vm.runInContext(_lmReadSource(_lmResolvePath('LMexpress/engine/master/master-client.js')) + sourcePaths.readWorldSetters(), e.W);
    vm.runInContext(menuSrc + '\n' + launchSrc + '\nwindow._atConnectto = connectto; window._atSip = joinSIPonstart1;', e.W);
    const press = (which: 'join' | 'connect', value: string, origin?: string) => {
      dom[which === 'join' ? '#server-token' : '#server-ws'] = value;
      const f = h['#server-' + which];
      if (origin) f(ev, origin); else f(ev);
    };
    return { app, press, connectto: e.W._atConnectto as (t: string, o?: string) => void, sip: e.W._atSip as () => void };
  };
  {
    const bad: string[] = [];
    const acts: Record<string, (m: ReturnType<typeof menu>) => void> = {
      manualJoin: (m) => m.press('join', 'live-arena-x'), manualConnect: (m) => m.press('connect', 'wss://x.example'),
      launchJoin: (m) => m.press('join', 'live-arena-x', 'lm-launch'), launchConnect: (m) => m.press('connect', 'wss://x.example', 'lm-launch')
    };
    for (const op of Object.keys(start)) for (const a of Object.keys(acts)) {
      const e = roomEnv(), m = menu(e);
      start[op](e);
      const md = e.byId('lm-room-modal');
      acts[a](m);
      const manual = /^manual/.test(a);
      const busyAfter = e.byId(op === 'create' ? 'lm-room-create' : op === 'join' ? 'lm-room-join' : 'lm-room-rejoin').disabled;
      await e.flush();
      const calls = m.app.joins.length + m.app.conns.length;
      let ok = calls === 1 && e.byId('lm-room-modal') === md && e.connects.length === (manual ? 0 : 1);
      if (manual) ok = ok && !busyAfter && e.byId('lm-room-msg').textContent === '' && e.store.lmLastRoom === undefined;
      if (op === 'create') ok = ok && e.W._lmRoomOwnedCode!() === 'AAAAAA';
      if (!ok) bad.push(op + '/' + a + ' (' + e.connects.length + ' room connects, ' + calls + ' menu calls)');
    }
    check('AT: create, join, rejoin x manual / launch Join and Connect: a manual one cancels the pending room request (window kept, buttons back), a launch keeps it; the menu action runs once' + (bad.length ? ': ' + bad.join(', ') : ''), bad.length === 0);
  }
  {
    /* the same window asks again after a cancel: only the newer request connects, also when the old reply comes last */
    for (const first of ['join', 'create']) {
      const e = roomEnv(), m = menu(e);
      start[first](e);
      m.press('join', 'live-arena-x');
      if (first === 'create') e.byId('lm-room-tab-join').fire('click');
      e.byId('lm-room-code').value = 'EEEEEE';
      e.byId('lm-room-join').fire('click');
      await e.release('join', true);
      const busyNewDone = e.byId('lm-room-join').disabled;
      await e.flush();
      check('AT: ' + first + ', manual Join, then a newer join in the same window (old reply last): one connect, to EEEEEE' + (first === 'create' ? '; the late create keeps its owner key' : ''),
        e.connects.length === 1 && e.S.code === 'EEEEEE' && !busyNewDone && !e.byId('lm-room-join').disabled && (first !== 'create' || e.W._lmRoomOwnedCode!() === 'AAAAAA'));
    }
  }
  {
    /* the public list and Close room are not connection requests: a manual choice leaves them running */
    const e = roomEnv(), m = menu(e);
    e.W._lmRoomOpen!('list');
    m.press('join', 'live-arena-x');
    const listBusy = e.byId('lm-room-refresh').disabled;
    await e.flush();
    const bj = e.byClass('lm-room-ljoin')[0];
    if (bj) bj.fire('click');
    m.press('connect', 'wss://x.example');
    await e.flush();
    check('AT: a manual choice leaves the public list loading; a later public join is cancelled by a manual Connect', listBusy && !!bj && e.connects.length === 0 && !e.byId('lm-room-refresh').disabled);
    const g = roomEnv(), mg = menu(g);
    start.create(g);
    await g.flush();
    g.W._lmRoomOpen!('create');
    g.byId('lm-room-closeroom').fire('click');
    g.byId('lm-room-closeyes').fire('click');
    mg.press('join', 'live-arena-x');
    const closeBusy = g.byId('lm-room-closeyes').disabled;
    await g.flush();
    check('AT: a manual choice while Close room runs: the close goes on and its reply drops the owner key', closeBusy && g.closed.length === 1 && g.W._lmRoomOwnedCode!() === '' && !g.store.lmRoomOwnerKeys);
  }
  {
    /* the real launch paths and connectto; empty destinations cancel nothing */
    const e = roomEnv(), m = menu(e);
    start.join(e); m.sip(); await e.flush();
    check('AT: joinSIPonstart1 passes lm-launch to the Join handler: the pending room request stays and connects', m.app.joins.length === 1 && m.app.joins[0] === 'sip1' && e.connects.length === 1);
    const g = roomEnv(), mg = menu(g);
    start.join(g); mg.connectto('live-arena-y'); await g.flush();
    const k = roomEnv(), mk = menu(k);
    start.join(k); mk.connectto('live-arena-y', 'lm-launch'); await k.flush();
    check('AT: connectto (a search result) cancels the pending room request; connectto(token, \'lm-launch\') keeps it', mg.app.joins.length === 1 && g.connects.length === 0 && mk.app.joins.length === 1 && k.connects.length === 1);
    const empties: string[] = [];
    for (const which of ['join', 'connect'] as const) for (const v of ['', '   ']) {
      const x = roomEnv(), mx = menu(x);
      start.join(x); mx.press(which, v); await x.flush();
      if (!(mx.app.joins.length + mx.app.conns.length === 1 && x.connects.length === 1)) empties.push(which + ' "' + v + '"');
    }
    check('AT: an empty Join / Connect still calls the menu action and cancels nothing' + (empties.length ? ': ' + empties.join(', ') : ''), empties.length === 0);
  }
})().catch((e: unknown) => { check('the room window checks ran to the end', false); console.log((e as Error) && (e as Error).stack); });

roomsDone.then(() => {
  console.log(fail ? fail + ' FAILED' : 'all ok');
  process.exit(fail ? 1 : 0);
});
