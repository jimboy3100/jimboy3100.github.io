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

console.log(fail ? fail + ' FAILED' : 'all library guard checks passed');
process.exit(fail ? 1 : 0);
