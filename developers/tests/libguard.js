/* Library guard checks: the guard at the top of ogario/ogario.v4.js runs with jQuery but without
 * perfect-scrollbar, Switchery and toastr (as when Chrome refuses document.write scripts on a slow
 * connection). Calls must not throw, the real files must be requested with a normal script tag, and
 * the remembered calls must be replayed once they arrive. node developers/tests/libguard.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = _lmReadSource('ogario/ogario.v4.js');
const start = src.indexOf('/* Library guard.');
const end = src.indexOf('/* Suppress noisy ad-SDK console spam');
if (start < 0 || end < 0) { console.log('guard not found'); process.exit(1); }
const guard = src.slice(start, end);

let fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

function make(present) {
  const appended = [];
  const fn = {};
  if (present.perfectScrollbar) fn.perfectScrollbar = function () { return this; };
  ['colorpicker', 'rangeslider', 'tooltip', 'popover', 'modal'].forEach(n => { fn[n] = function () { return this; }; });
  const jq = function () { return { length: 0 }; };
  jq.fn = fn;
  const win = { jQuery: jq, OgVer: 3.6, console: { warn() { }, log() { } } };
  if (present.toastr) win.toastr = { info() { }, success() { }, warning() { }, error() { } };
  if (present.Switchery) win.Switchery = function () { };
  const doc = { head: { appendChild(s) { appended.push(s); } }, createElement: () => ({}) };
  const ctx = { window: win, document: doc, console: win.console, Object, Array };
  vm.createContext(ctx);
  vm.runInContext(guard, ctx);
  return { win, jq, appended };
}

/* everything present: nothing is replaced or loaded */
{
  const t = make({ perfectScrollbar: true, toastr: true, Switchery: true });
  check('all libraries present: nothing loaded', t.appended.length === 0 && !t.jq.fn.perfectScrollbar._lmStandIn);
}

/* perfect-scrollbar, toastr and Switchery missing */
{
  const t = make({});
  const el = { id: 'chat-box' };
  let threw = false;
  try {
    t.jq.fn.perfectScrollbar.call(el, { suppressScrollX: true });
    t.jq.fn.perfectScrollbar.call(el, 'update');
    t.win.toastr.info('hello');
    new t.win.Switchery({ id: 'cb' }, { size: 'small' });
  } catch (e) { threw = true; }
  check('missing plugins: calls do not throw', !threw);
  const files = t.appended.map(s => s.src);
  check('real files requested', files.some(f => /perfect-scrollbar\.jquery\.min\.js\?v=3\.6$/.test(f)) && files.some(f => /toastr\.min\.js/.test(f)) && files.some(f => /switchery\.min\.js/.test(f)));
  check('loaded with a normal non-blocking tag, utf-8', t.appended.filter(s => s.src).every(s => s.charset === 'utf-8' && s.async === false));
  /* the real perfect-scrollbar arrives */
  const seen = [];
  t.jq.fn.perfectScrollbar = function (a) { seen.push([this.id, a]); return this; };
  t.appended.find(s => /perfect-scrollbar/.test(s.src)).onload({ type: 'load' });
  check('remembered perfectScrollbar calls replayed in order', seen.length === 2 && seen[0][0] === 'chat-box' && seen[0][1].suppressScrollX === true && seen[1][1] === 'update');
  /* the real toastr arrives */
  const shown = [];
  t.win.toastr = { info(m) { shown.push(m); }, success() { }, warning() { }, error() { }, options: {} };
  t.appended.find(s => /toastr/.test(s.src)).onload({ type: 'load' });
  check('queued toasts shown when toastr arrives', shown.length === 1 && shown[0] === 'hello');
  /* a failed reload leaves the stand-in working */
  t.appended.find(s => /switchery/.test(s.src)).onload({ type: 'error' });
  let threw2 = false;
  try { new t.win.Switchery({ id: 'cb2' }); } catch (e) { threw2 = true; }
  check('failed reload: stand-in keeps working', !threw2);
}

/* perfect-scrollbar missing: the boxes scroll natively until it arrives (classes on the jQuery
 * object, one style element), and lose the native scrollbar when the real plugin runs */
{
  const t = make({ toastr: true, Switchery: true });
  const box = () => { const c = new Set(); return { c, toggleClass(n, on) { if (on) c.add(n); else c.delete(n); return this; }, addClass(n) { n.split(' ').forEach(x => c.add(x)); return this; }, removeClass(n) { n.split(' ').forEach(x => c.delete(x)); return this; } }; };
  const css = t.appended.find(s => s.id === 'lm-ps-native-css');
  check('missing perfect-scrollbar: native scroll rule added once', !!css && /.lm-ps-native{overflow:auto/.test(css.textContent) && /.lm-ps-native-y{overflow-x:hidden}/.test(css.textContent) && t.appended.filter(s => s.id === 'lm-ps-native-css').length === 1);
  const a = box(), b = box();
  t.jq.fn.perfectScrollbar.call(a, { suppressScrollX: true });
  t.jq.fn.perfectScrollbar.call(b);
  t.jq.fn.perfectScrollbar.call(b, 'update');
  check('stand-in: boxes scroll natively (no horizontal scroll with suppressScrollX)', a.c.has('lm-ps-native') && a.c.has('lm-ps-native-y') && b.c.has('lm-ps-native') && !b.c.has('lm-ps-native-y'));
  const d = box();
  t.jq.fn.perfectScrollbar.call(d);
  t.jq.fn.perfectScrollbar.call(d, 'destroy');
  check('stand-in: destroy ends the native scrolling', !d.c.has('lm-ps-native'));
  let order = [];
  t.jq.fn.perfectScrollbar = function () { order.push(this.c.has('lm-ps-native')); return this; };
  t.appended.find(s => /perfect-scrollbar/.test(s.src || '')).onload({ type: 'load' });
  check('real plugin: the native scrollbar goes before the plugin runs (no second scrollbar)', !a.c.has('lm-ps-native') && !a.c.has('lm-ps-native-y') && !b.c.has('lm-ps-native') && order.length === 5 && order.every(x => x === false));
}
{
  const t = make({ toastr: true, Switchery: true });
  const c = new Set(), el = { toggleClass(n, on) { if (on) c.add(n); else c.delete(n); return this; }, addClass(n) { c.add(n); return this; }, removeClass(n) { n.split(' ').forEach(x => c.delete(x)); return this; } };
  t.jq.fn.perfectScrollbar.call(el, { suppressScrollX: true });
  t.appended.find(s => /perfect-scrollbar/.test(s.src || '')).onload({ type: 'error' });
  check('perfect-scrollbar never loads: the box keeps scrolling natively', c.has('lm-ps-native') && c.has('lm-ps-native-y'));
}

/* protobuf.min.js or TweenMax.min.js did not load: agar-actions.js (with proto.decoder.js before it) still
 * runs to its end, so what it defines after the protobuf schema exists (buffers, video skins, boosts...),
 * and the menu tilt does nothing instead of throwing */
{
  const anyFn = () => { const f = function () { return p; }; const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : (k === 'then' ? undefined : p), apply: () => p, construct: () => p }); return p; };
  const ctx = { console: { log() { }, warn() { }, error() { }, info() { } }, setTimeout() { }, setInterval() { }, clearTimeout() { }, atob: (x) => Buffer.from(x, 'base64').toString('binary'), Uint8Array, DataView, ArrayBuffer, Float32Array, Math, JSON, Date, Promise, Object, Array, String, Number, Error, RegExp, Map, Set, WeakMap };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.$ = anyFn(); ctx.jQuery = ctx.$; ctx.document = anyFn(); ctx.Expo = anyFn();
  ctx.localStorage = { getItem: () => null, setItem() { } }; ctx.navigator = { userAgent: '' };
  ctx.location = { href: 'https://www.legendmod.ml/play.html', hostname: 'www.legendmod.ml' };
  ctx.WebSocket = function () { }; ctx.UIDcontroller = function () { };
  vm.createContext(ctx);
  const run = (rel) => { try { vm.runInContext(fs.readFileSync(_lmResolvePath(rel), 'utf8'), ctx, { filename: rel }); return null; } catch (e) { return e; } };
  run('LMexpress/proto.decoder.js');
  const err = run('LMexpress/engine/core/agar-config/agar-actions.js');
  check('no protobuf: agar-actions.js runs to its end' + (err ? ' (' + err.message + ')' : ''), !err);
  check('no protobuf: what follows the schema is defined, mesega is not', ctx.mesega === undefined && ['buffers', 'connectionBots', 'getOfficialAgarXpState', 'buyConfiguredBoost', 'videoSkinPlayer'].every((n) => ctx[n] !== undefined));
  let tilt = null;
  try { vm.runInContext('TweenMaxLM({}, 1, 1)', ctx); } catch (e) { tilt = e; }
  check('no TweenMax: TweenMaxLM does nothing', !tilt);
}

/* Shared fallback completion is terminal and releases all waiters. */
{
  const t = make({ perfectScrollbar: true, toastr: true, Switchery: true });
  const result = [], load = t.win._lmLibGuardLoad;
  load('fixture.js', ok => {
    result.push(['first', ok]);
    load('fixture.js', value => result.push(['nested', value]));
  });
  load('fixture.js', ok => result.push(['second', ok]));
  const tag = t.appended[0], late = tag.onload;
  late({ type: 'load' }); late({ type: 'error' });
  load('fixture.js', ok => result.push(['late', ok]));
  check('fallback: shared result is terminal, reentrant and late callers receive it once',
    JSON.stringify(result) === JSON.stringify([['first', true], ['nested', true], ['second', true], ['late', true]]) &&
    t.appended.length === 1 && tag.onload === null && tag.onerror === null);
  load('failed.js', ok => result.push(['failure', ok]));
  const bad = t.appended[1], stale = bad.onerror;
  stale({type:'error'}); stale({type:'load'});
  load('failed.js', ok => result.push(['late failure', ok]));
  check('fallback: failure cached, late event cannot reverse it or create another script',
    result.at(-2)[1] === false && result.at(-1)[1] === false && t.appended.length === 2);
}
{
  const t = make({});
  const toast = t.appended.find(s => /toastr/.test(s.src || '')), finishToast = toast.onerror;
  const switchTag = t.appended.find(s => /switchery/.test(s.src || '')), finishSwitch = switchTag.onerror;
  t.win.toastr.info('before failure');
  const standby = t.win.Switchery;
  new standby({parentNode:{}});
  finishToast({type:'error'}); finishSwitch({type:'error'});
  for(let i=0;i<100;i++){t.win.toastr.info('after failure');new standby({parentNode:{}});}
  let shown=0, made=0;
  t.win.toastr={info(){shown++}};
  t.win.Switchery=function(){made++};
  finishToast({type:'load'}); finishSwitch({type:'load'});
  check('fallback: failed toastr and Switchery do not replay retained callbacks on late load',
    shown===0 && made===0 && toast.onload===null && switchTag.onload===null);
}

/* #80 Appendix AY: pre-settlement acquisition failures, reentrancy, and native scrollbar CSS resilience */
{
  const warns = [];
  const win = { OgVer: 3.6, console: { warn(...a) { warns.push(a.join(' ')); }, log() { } } };
  const doc = {
    head: { appendChild() { throw new Error('append boom'); } },
    createElement(tag) {
      if (tag === 'script') throw new Error('create boom');
      return {};
    }
  };
  const ctx = { window: win, document: doc, console: win.console, Object, Array };
  vm.createContext(ctx);
  vm.runInContext(guard, ctx);
  const res = [];
  ctx.window._lmLibGuardLoad('broken.js', ok => res.push(ok));
  ctx.window._lmLibGuardLoad('broken.js', ok => res.push(ok));
  check('AY2: createElement(script) throwing settles waiters cleanly without throwing',
    res.length === 2 && res[0] === false && res[1] === false && warns.some(w => /Could not load broken\.js/.test(w)));

  const reRes = [];
  let createdCount = 0;
  const win2 = { OgVer: 3.6, console: { warn() { }, log() { } } };
  const doc2 = {
    head: { appendChild() { } },
    createElement() {
      createdCount++;
      if (createdCount === 1) win2._lmLibGuardLoad('re.js', ok => reRes.push(['re', ok]));
      return {
        set src(_) { throw new Error('src blocked'); },
        set onload(_) { },
        set onerror(_) { }
      };
    }
  };
  const ctx2 = { window: win2, document: doc2, console: win2.console, Object, Array };
  vm.createContext(ctx2);
  vm.runInContext(guard, ctx2);
  ctx2.window._lmLibGuardLoad('re.js', ok => reRes.push(['outer', ok]));
  check('AY2: reentrant load during failing acquisition delivers false to both callbacks',
    JSON.stringify(reRes) === JSON.stringify([['outer', false], ['re', false]]));

  const styleWarns = [], appended3 = [];
  const fn3 = {};
  ['colorpicker', 'rangeslider', 'tooltip', 'popover', 'modal'].forEach(n => { fn3[n] = function () { return this; }; });
  const jq3 = Object.assign(() => ({ length: 0 }), { fn: fn3 });
  const win3 = { jQuery: jq3, OgVer: 3.6, console: { warn(...a) { styleWarns.push(a.join(' ')); }, log() { } } };
  const doc3 = {
    head: { appendChild(s) { appended3.push(s); } },
    createElement(tag) {
      if (tag === 'style') throw new Error('csp style');
      return {};
    }
  };
  const ctx3 = { window: win3, document: doc3, console: win3.console, Object, Array };
  vm.createContext(ctx3);
  vm.runInContext(guard, ctx3);
  check('AY2: throwing native scrollbar style still installs toastr, Switchery, and loads plugin',
    styleWarns.some(w => /Native scrollbar style could not be installed/.test(w)) &&
    !!win3.toastr && !!win3.Switchery && appended3.some(s => /perfect-scrollbar/.test(s.src || '')));
}

(async () => {
  const flSrc = fs.readFileSync(_lmResolvePath('LMexpress/engine/core/loader/feature-loaders.js'), 'utf8');
  const flStart = flSrc.indexOf('/* Feature scripts: one load path');
  const flEnd = flSrc.indexOf('if (!L.load) return;', flStart);
  const block = flSrc.slice(flStart, flEnd);
  const makeLoader = (scriptImpl) => {
    const L = { script: scriptImpl };
    const ctx = {
      window: { _lmLoader: L, OgVer: '3.6' },
      L, Promise, Error, Object
    };
    ctx.window.window = ctx.window;
    vm.createContext(ctx);
    vm.runInContext('var L = window._lmLoader;\n' + block, ctx);
    return L;
  };

  /* 1) L.script throws synchronously -> returns rejected Promise (not sync throw), retry works */
  let tries = 0;
  const L1 = makeLoader((src, ordered, onload) => {
    tries++;
    if (tries === 1) throw new Error('append boom');
    const el = {};
    Promise.resolve().then(() => onload());
    return el;
  });
  let threwSync = false, rej1 = false;
  try {
    await L1.load('f1', 'https://example.test/a.js').catch(() => { rej1 = true; });
  } catch (e) { threwSync = true; }
  await L1.load('f1', 'https://example.test/a.js');
  check('AY4: throwing L.script returns rejected promise and allows clean retry',
    !threwSync && rej1 && L1.isLoaded('f1') && tries === 2);

  /* 2) Synchronous reentrant L.load inside L.script coalesces onto live promise + frozen el settles */
  let finishCb = null;
  let L2 = null;
  let reentrantPromise = null;
  const frozenEl = Object.defineProperty({}, 'onload', {
    get() { return null; },
    set(v) { if (v === null) throw new Error('frozen'); }
  });
  Object.defineProperty(frozenEl, 'onerror', { get() { return null; }, set() { } });
  L2 = makeLoader((src, ordered, onload) => {
    finishCb = onload;
    reentrantPromise = L2.load('f2', src);
    return frozenEl;
  });
  const p2 = L2.load('f2', 'https://example.test/b.js');
  check('AY4: synchronous reentrant L.load returns valid coalesced Promise',
    reentrantPromise === p2 && reentrantPromise instanceof Promise);
  finishCb();
  await p2;
  check('AY4: frozen script onload cleanup does not block Promise settlement', L2.isLoaded('f2'));

  /* 3) Throwing prevEl.remove() during retry rejects without sync throw + sync onload clears handlers */
  let attempt = 0;
  const syncEl = { onload: 'stale', onerror: 'stale' };
  const L3 = makeLoader((src, ordered, onload, onerror) => {
    attempt++;
    if (attempt === 1) {
      queueMicrotask(() => onerror());
      return { remove() { throw new Error('remove boom'); } };
    }
    onload();
    return syncEl;
  });
  await L3.load('f3', 'https://example.test/c.js').catch(() => { });
  let rejRemove = false, syncThrew = false;
  try {
    await L3.load('f3', 'https://example.test/c.js').catch(() => { rejRemove = true; });
  } catch (e) { syncThrew = true; }
  await L3.load('f3', 'https://example.test/c.js');
  check('AY4: throwing prevEl.remove() rejects cleanly and sync completion clears element handlers',
    !syncThrew && rejRemove && L3.isLoaded('f3') && syncEl.onload === null && syncEl.onerror === null);

  console.log(fail ? fail + ' FAILED' : 'all library guard checks passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
