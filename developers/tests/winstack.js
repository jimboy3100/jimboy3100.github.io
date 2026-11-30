/* Window stacking order (ogario/modules/winstack.js), run in a vm with a tiny document stub.
 * node developers/tests/winstack.js [winstack.js] [ogario.v4.js] */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('winstack.js')));

let fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

const listeners = [];
const doc = { body: { children: [] }, addEventListener: (t, f, c) => listeners.push([t, c]) };
const winListeners = [];
const ctx = { document: doc, MutationObserver: function () { this.observe = () => {}; }, addEventListener: (t, f, c) => winListeners.push([t, c]) };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(src, ctx);
const WS = ctx.LMWinStack;
check('LMWinStack loaded once', !!WS && typeof WS.front === 'function' && ctx._lmWinStackLoaded === true);
vm.runInContext(src, ctx);
check('a second load adds no listener', listeners.filter(l => l[0] === 'pointerdown').length === 1 && listeners[0][1] === true &&
  listeners.filter(l => l[0] === 'focusin').length === 1 && winListeners.filter(l => l[0] === 'keydown' && l[1] === true).length === 1);

const order = WS._core.order;
const eq = (a, b) => JSON.stringify(Array.from(a)) === JSON.stringify(b);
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
  const D2 = { nodeType: 9, children: [], addEventListener: () => {} };
  const body = { nodeType: 1, children: [], parentElement: null };
  D2.body = body; D2.documentElement = { nodeType: 1 };
  const mk = (id, z, modal) => {
    const st = {};
    return { id, nodeType: 1, parentElement: body, isConnected: true, children: [], _z: z, previousElementSibling: null,
      classList: { contains: c => modal && c === 'lm-modal-container' }, querySelector: () => null, getClientRects: () => [1],
      style: { getPropertyValue: k => (st[k] || [''])[0], getPropertyPriority: k => (st[k] || ['', ''])[1], setProperty: (k, v, p) => { st[k] = [v, p || '']; }, removeProperty: k => { delete st[k]; } },
      /* like the DOM: contains() takes a Node only */
      contains(n) { if (!n || typeof n !== 'object' || !n.nodeType) throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'."); return n === this; } };
  };
  const win = mk('macros', 999992, true), menu = mk('overlays', 100, false);
  body.children.push(win, menu);
  let keydown = null;
  const c2 = { document: D2, MutationObserver: function () { this.observe = () => {}; },
    getComputedStyle: el => ({ display: 'block', visibility: 'visible', position: 'fixed', pointerEvents: 'auto', zIndex: String(el._z) }),
    addEventListener: (t, fn) => { if (t === 'keydown') keydown = fn; } };
  c2.window = c2;
  vm.createContext(c2);
  vm.runInContext(src, c2);
  const WS2 = c2.LMWinStack;
  WS2.front(menu);
  const esc = target => { const e = { key: 'Escape', keyCode: 27, target, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { } };
    let err = null; try { keydown(e); } catch (x) { err = x; } return { e, err }; };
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
  const chk = (n, c, info) => check(n + (c || info === undefined ? '' : '  [' + info + ']'), c);

  const a = main.indexOf('\nvar _lmRoomApi = '), b = main.indexOf('\nwindow._lmRoomOpen = _lmRoomOpen;');
  if (a < 0 || b < 0) { console.log('FAIL room code not found'); process.exit(1); }
  const roomSrc = main.slice(a, b + 35);
  const chromeSrc = _lmReadSource('LMexpress/modules/theme/modal-chrome.js');

  function run(order) {
      let observer = null;
      const listeners = [];
      const W = {};
      const mkStyle = () => {
          const st = {}, s = { cssText: '' };
          s.setProperty = (k, v, p) => { st[k] = [String(v), p || '']; };
          s.getPropertyValue = k => (st[k] || [''])[0];
          s.getPropertyPriority = k => (st[k] || ['', ''])[1];
          s.removeProperty = k => { delete st[k]; };
          return s;
      };
      const D = { nodeType: 9 };
      const mkEl = tag => {
          const el = {
              nodeType: 1, tagName: String(tag).toUpperCase(), id: '', className: '', textContent: '', children: [], parentElement: null, style: mkStyle(), _ls: [],
              get parentNode() { return this.parentElement; },
              get isConnected() { let e = this; while (e.parentElement) e = e.parentElement; return e === D.body; },
              get previousElementSibling() { const p = this.parentElement; if (!p) return null; return p.children[p.children.indexOf(this) - 1] || null; },
              get firstElementChild() { return this.children[0] || null; },
              classList: { add() { }, remove() { }, toggle() { }, contains: c => (' ' + el.className + ' ').indexOf(' ' + c + ' ') >= 0 },
              appendChild(c) { if (c.parentElement) c.parentElement.removeChild(c); this.children.push(c); c.parentElement = this; if (this === D.body && observer) observer([{ type: 'childList', addedNodes: [c], removedNodes: [] }]); return c; },
              insertBefore(c) { return this.appendChild(c); },
              removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentElement = null; if (this === D.body && observer) observer([{ type: 'childList', addedNodes: [], removedNodes: [c] }]); return c; },
              addEventListener(t, f) { this._ls.push([t, f]); }, removeEventListener() { },
              setAttribute(k, v) { this[k] = v; }, getAttribute() { return null; },
              querySelector() { return null; }, querySelectorAll() { return []; },
              contains(n) { for (; n; n = n.parentElement) if (n === this) return true; return false; },
              getClientRects() { return this.style.display === 'none' ? [] : [1]; },
              getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
              focus() { }, select() { }, remove() { if (this.parentElement) this.parentElement.removeChild(this); }
          };
          return el;
      };
      D.createElement = mkEl;
      D.body = mkEl('body');
      D.documentElement = mkEl('html');
      D.addEventListener = () => { };
      D.getElementById = id => { const f = e => { if (e.id === id) return e; for (const c of e.children) { const r = f(c); if (r) return r; } return null; }; return f(D.body); };
      const css = (el, k) => { const m = new RegExp('(?:^|;)\\s*' + k + '\\s*:\\s*([^;]+)').exec(el.style.cssText || ''); return m ? m[1].trim() : ''; };
      Object.assign(W, {
          document: D, console, JSON, Math, Date, Array, Object, String, Number, RegExp, encodeURIComponent,
          navigator: {}, location: { href: 'https://www.legendmod.ml/play.html', search: '' },
          localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
          setTimeout: () => 0, clearTimeout() { }, fetch: () => new Promise(() => { }),
          innerWidth: 1600, innerHeight: 900,
          MutationObserver: function (cb) { this.observe = t => { if (t === D.body) observer = cb; }; this.disconnect = () => { }; },
          getComputedStyle: el => ({ display: el.style.display || 'block', visibility: 'visible', pointerEvents: 'auto',
              position: css(el, 'position') || 'static', zIndex: el.style.getPropertyValue('z-index') || css(el, 'z-index') || 'auto' }),
          addEventListener: (t, f, c) => listeners.push({ t, f, c: !!c }),
          removeEventListener: (t, f, c) => { const i = listeners.findIndex(l => l.t === t && l.f === f && l.c === !!c); if (i >= 0) listeners.splice(i, 1); }
      });
      W.window = W;
      vm.createContext(W);
      vm.runInContext(src, W);
      vm.runInContext('function _lmMhT(k, en) { return en; }\n' + roomSrc, W);
      /* modal-chrome.js with a jQuery stand-in: its keydown.lmModal handler on document runs after the
       * window's capture listeners when none of them stopped the Esc (only with a store overlay: the room
       * code runs without jQuery here) */
      let docKey = null;
      if (order.some(w => ['shop', 'boost', 'detail', 'leagues'].indexOf(w) >= 0)) {
          W.$ = sel => {
              if (sel === D) return { off() { return this; }, on(n, a, b) { if (n === 'keydown.lmModal') docKey = a; return this; } };
              const list = sel === '.lm-modal-overlay' ? D.body.children.filter(x => (' ' + x.className + ' ').indexOf(' lm-modal-overlay ') >= 0) : [sel];
              return { toArray: () => list.slice(), last: () => ({ remove() { const x = list[list.length - 1]; if (x) x.remove(); } }), remove() { list.forEach(x => x.remove()); } };
          };
          vm.runInContext(chromeSrc, W);
      }
      const openStore = (id, z) => {
          const m = W.LM.ui.createModalOverlay(id, z), box = mkEl('div');
          box.className = 'lm-modal-container';
          m.appendChild(box);
          m.querySelector = q => q === '.lm-modal-container' ? box : null;
          m.style.cssText = 'position:fixed;z-index:' + z + ';';
          D.body.appendChild(m);
      };

      /* a window that closes on Esc as the module windows do (practice.js) */
      const macros = mkEl('div');
      macros.id = 'macros';
      macros.className = 'lm-modal-container';
      macros.style.cssText = 'position:fixed;z-index:999992;';
      macros._lmEsc = true;
      const openMacros = () => {
          D.body.appendChild(macros);
          W.addEventListener('keydown', function (e) {
              if (!macros.isConnected || e.key !== 'Escape') return;
              if (W.LMWinStack && !W.LMWinStack.escFor(macros, e)) return;
              e.preventDefault(); e.stopImmediatePropagation(); D.body.removeChild(macros);
          }, true);
      };
      for (const w of order) {
          if (w === 'room') W._lmRoomOpen('rejoin');
          else if (w === 'shop') openStore('lm-main-shop-modal', 100000);
          else if (w === 'boost') openStore('lm-boost-modal', 1000000);
          /* the "?" detail of Premium Potions (potions-store.js) over its modal: both above 999992 */
          else if (w === 'detail') openStore('lm-potion-detail-modal', 1000010);
          /* the Leaderboards modal (leagues-modal.js): an overlay of the windows' tier, without _lmEsc */
          else if (w === 'leagues') {
              const m = mkEl('div'), box = mkEl('div');
              m.id = 'lm-leagues-modal'; m.className = 'lm-modal-overlay'; box.className = 'lm-modal-container';
              m.appendChild(box);
              m.querySelector = q => q === '.lm-modal-container' ? box : null;
              m.style.cssText = 'position:fixed;z-index:999990;';
              D.body.appendChild(m);
          }
          /* a tap brings the shop hub back to the front */
          else if (w === 'touchshop') W.LMWinStack.front(D.getElementById('lm-main-shop-modal'));
          else openMacros();
      }
      const esc = () => {
          const e = { type: 'keydown', key: 'Escape', keyCode: 27, target: D.body, _stop: false,
              preventDefault() { }, stopPropagation() { }, stopImmediatePropagation() { this._stop = true; } };
          for (const l of listeners.slice()) { if (l.t !== 'keydown' || !l.c || !listeners.includes(l)) continue; l.f(e); if (e._stop) break; }
          if (!e._stop && docKey) docKey({ which: 27, key: 'Escape', originalEvent: e });
      };
      const state = () => ({ macros: macros.isConnected, room: !!D.getElementById('lm-room-modal'),
          shop: !!D.getElementById('lm-main-shop-modal'), boost: !!D.getElementById('lm-boost-modal'),
          detail: !!D.getElementById('lm-potion-detail-modal'), leagues: !!D.getElementById('lm-leagues-modal') });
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

/* ── the room window after a create and a join (the real room code of ogario/ogario.v4.js, argv[3]) with a
 * fake broker: EN-2 the idle-close minutes of a created room belong to that room only (joining another one
 * showed room A's minutes for room B); a Rejoin of the same room keeps them. EN-3 in a friend's room the
 * owner can still close the room this device created (Close room was hidden, a new room got 409) ── */
const roomsDone = (async () => {
  const main = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
  const a = main.indexOf('\nvar _lmRoomApi = '), b = main.indexOf('\nwindow._lmRoomOpen = _lmRoomOpen;');
  const roomSrc = main.slice(a, b + 35);
  const all = [];
  class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.style = { cssText: '' }; this.children = []; this._l = {}; this.attrs = {}; this.parentNode = null; this.id = ''; this.value = ''; this.textContent = ''; all.push(this); }
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
    insertBefore(c) { return this.appendChild(c); }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
    get firstChild() { return this.children[0] || null; }
    addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }
    removeEventListener() { }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k]; }
    querySelectorAll() { return []; }
    focus() { }
    fire(t) { (this._l[t] || []).forEach((f) => f({ type: t, stopPropagation() { }, preventDefault() { }, key: '', keyCode: 0 })); }
  }
  const body = new El('body');
  const attached = (e) => { for (; e; e = e.parentNode) if (e === body) return true; return false; };
  const store = {};
  const D = { readyState: 'complete', body, createElement: (t) => new El(t), getElementById: (id) => all.find((e) => e.id === id && attached(e)) || null, querySelectorAll: () => [], addEventListener() { } };
  /* the broker: create -> room AAAAAA closing after 10 idle minutes, with an owner key; join -> the asked code */
  let pending = [];
  const closed = [];
  const fetch = (url, opt) => new Promise((res) => {
    const q = opt.body ? JSON.parse(opt.body) : {};
    if (/close$/.test(url)) { closed.push(q.code + ':' + q.ownerKey); pending.push(() => res({ status: 204, text: () => Promise.resolve('') })); return; }
    const data = /create$/.test(url) ? { code: 'AAAAAA', url: 'wss://api.legendmod.ml/el-room/AAAAAA?t=tk1', mode: 'ffa', expiresIdleMin: 10, ownerKey: 'k'.repeat(20) }
      : { url: 'wss://api.legendmod.ml/el-room/' + (q.code || 'CCCCCC') + '?t=tk2', mode: 'ffa', name: 'friend' };
    pending.push(() => res({ status: 200, text: () => Promise.resolve(JSON.stringify(data)) }));
  });
  const W = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: D, fetch, legendmod: { ws: '', socket: null }, addEventListener() { }, removeEventListener() { }, navigator: {},
    setTimeout, clearTimeout, console, JSON, Date, Math, Object, Array, String, Number, Promise, RegExp, Error
  };
  W.window = W;
  W.core = { connect: (u) => { W.legendmod.ws = u; W.legendmod.socket = { readyState: 1 }; } };
  vm.createContext(W);
  vm.runInContext('function _lmMhT(k, en) { return en; }\n' + roomSrc, W);
  const flush = async () => { for (let i = 0; i < 5; i++) { const p = pending; pending = []; p.forEach((f) => f()); await new Promise((r) => setImmediate(r)); } };
  const byId = (id) => D.getElementById(id);
  const S = W._lmRoomState;
  W._lmRoomOpen('create');
  byId('lm-room-create').fire('click');
  await flush();
  check('room AAAAAA created: its window shows its idle-close minutes (10)', S.code === 'AAAAAA' && S.idleMin === 10);
  W.legendmod.socket.readyState = 3;
  W._lmRoomOpen('rejoin');
  byId('lm-room-rejoin').fire('click');
  await flush();
  check('EN-2: a Rejoin of the same room keeps its idle-close minutes', S.code === 'AAAAAA' && S.idleMin === 10);
  W._lmRoomOpen('join');
  byId('lm-room-code').value = 'BBBBBB';
  byId('lm-room-join').fire('click');
  await flush();
  check('EN-2: joining another room (BBBBBB) clears room AAAAAA\'s idle-close minutes', S.code === 'BBBBBB' && S.idleMin === 0);
  W._lmRoomOpen('create');
  check('EN-3: in a friend\'s room the window offers Close room for "Your room AAAAAA"',
    byId('lm-room-own').style.display === '' && byId('lm-room-ownname').style.display === '' && /AAAAAA/.test(byId('lm-room-ownname').textContent));
  byId('lm-room-closeroom').fire('click');
  byId('lm-room-closeyes').fire('click');
  await flush();
  check('EN-3: ...Close room closes AAAAAA with its owner key, the player stays in BBBBBB, and the key is dropped',
    closed.join() === 'AAAAAA:' + 'k'.repeat(20) && S.code === 'BBBBBB' && W._lmRoomOwnedCode() === '' && !store.lmRoomOwnerKeys);
})().catch((e) => { check('the room window checks ran to the end', false); console.log(e && e.stack); });

roomsDone.then(() => {
  console.log(fail ? fail + ' FAILED' : 'all ok');
  process.exit(fail ? 1 : 0);
});
