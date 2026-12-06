/* Library guard checks: the guard at the top of ogario/ogario.v4.js runs with jQuery but without
 * perfect-scrollbar, Switchery and toastr (as when Chrome refuses document.write scripts on a slow
 * connection). Calls must not throw, the real files must be requested with a normal script tag, and
 * the remembered calls must be replayed once they arrive. node developers/tests/libguard.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import fakedom = require('./lib/fakedom');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource('ogario/ogario.v4.js');
const start = src.indexOf('/* Library guard.');
const end = src.indexOf('/* Suppress noisy ad-SDK console spam');
if (start < 0 || end < 0) { console.log('guard not found'); process.exit(1); }
const guard = src.slice(start, end);

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface TagMock {
  id?: string;
  src?: string;
  charset?: string;
  async?: boolean;
  textContent?: string;
  onload: ((ev: { type: string }) => void) | null;
  onerror: ((ev: { type: string }) => void) | null;
}
interface MakeWin {
  jQuery: unknown;
  OgVer: number | string;
  console: { warn(): void; log(): void };
  toastr?: { info(m: string): void; success(): void; warning(): void; error(): void; options?: Record<string, unknown> };
  Switchery?: new (el: unknown, opts?: unknown) => unknown;
  _lmLibGuardLoad?: (src: string, cb: (ok: boolean) => void) => void;
}
function make(present: { perfectScrollbar?: boolean; toastr?: boolean; Switchery?: boolean }) {
  const appended: TagMock[] = [];
  const fn: Record<string, ((...args: unknown[]) => unknown) & { _lmStandIn?: boolean }> = {};
  if (present.perfectScrollbar) fn.perfectScrollbar = function () { return this; };
  ['colorpicker', 'rangeslider', 'tooltip', 'popover', 'modal'].forEach(n => { fn[n] = function () { return this; }; });
  const jq = Object.assign(function () { return { length: 0 }; }, { fn });
  const win: MakeWin = { jQuery: jq, OgVer: 3.6, console: { warn() { }, log() { } } };
  if (present.toastr) win.toastr = { info() { }, success() { }, warning() { }, error() { } };
  if (present.Switchery) win.Switchery = function () { } as unknown as NonNullable<MakeWin['Switchery']>;
  const doc = { head: { appendChild(s: TagMock) { appended.push(s); } }, createElement: () => ({}) };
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
    t.win.toastr!.info('hello');
    new t.win.Switchery!({ id: 'cb' }, { size: 'small' });
  } catch (_e) { threw = true; }
  check('missing plugins: calls do not throw', !threw);
  const files = t.appended.map(s => s.src || '');
  check('real files requested', files.some(f => /perfect-scrollbar\.jquery\.min\.js\?v=3\.6$/.test(f)) && files.some(f => /toastr\.min\.js/.test(f)) && files.some(f => /switchery\.min\.js/.test(f)));
  check('loaded with a normal non-blocking tag, utf-8', t.appended.filter(s => s.src).every(s => s.charset === 'utf-8' && s.async === false));
  /* the real perfect-scrollbar arrives */
  const seen: Array<[string, unknown]> = [];
  t.jq.fn.perfectScrollbar = function (this: { id: string }, a: unknown) { seen.push([this.id, a]); return this; };
  t.appended.find(s => /perfect-scrollbar/.test(s.src || ''))!.onload!({ type: 'load' });
  check('remembered perfectScrollbar calls replayed in order', seen.length === 2 && seen[0][0] === 'chat-box' && (seen[0][1] as { suppressScrollX: boolean }).suppressScrollX === true && seen[1][1] === 'update');
  /* the real toastr arrives */
  const shown: string[] = [];
  t.win.toastr = { info(m) { shown.push(m); }, success() { }, warning() { }, error() { }, options: {} };
  t.appended.find(s => /toastr/.test(s.src || ''))!.onload!({ type: 'load' });
  check('queued toasts shown when toastr arrives', shown.length === 1 && shown[0] === 'hello');
  /* a failed reload leaves the stand-in working */
  t.appended.find(s => /switchery/.test(s.src || ''))!.onload!({ type: 'error' });
  let threw2 = false;
  try { new t.win.Switchery!({ id: 'cb2' }); } catch (_e) { threw2 = true; }
  check('failed reload: stand-in keeps working', !threw2);
}

/* perfect-scrollbar missing: the boxes scroll natively until it arrives (classes on the jQuery
 * object, one style element), and lose the native scrollbar when the real plugin runs */
{
  const t = make({ toastr: true, Switchery: true });
  const box = () => {
    const c = new Set<string>();
    return {
      c,
      toggleClass(n: string, on: boolean) { if (on) c.add(n); else c.delete(n); return this; },
      addClass(n: string) { n.split(' ').forEach(x => c.add(x)); return this; },
      removeClass(n: string) { n.split(' ').forEach(x => c.delete(x)); return this; }
    };
  };
  const css = t.appended.find(s => s.id === 'lm-ps-native-css');
  check('missing perfect-scrollbar: native scroll rule added once', !!css && /.lm-ps-native{overflow:auto/.test(css.textContent || '') && /.lm-ps-native-y{overflow-x:hidden}/.test(css.textContent || '') && t.appended.filter(s => s.id === 'lm-ps-native-css').length === 1);
  const a = box(), b = box();
  t.jq.fn.perfectScrollbar.call(a, { suppressScrollX: true });
  t.jq.fn.perfectScrollbar.call(b);
  t.jq.fn.perfectScrollbar.call(b, 'update');
  check('stand-in: boxes scroll natively (no horizontal scroll with suppressScrollX)', a.c.has('lm-ps-native') && a.c.has('lm-ps-native-y') && b.c.has('lm-ps-native') && !b.c.has('lm-ps-native-y'));
  const d = box();
  t.jq.fn.perfectScrollbar.call(d);
  t.jq.fn.perfectScrollbar.call(d, 'destroy');
  check('stand-in: destroy ends the native scrolling', !d.c.has('lm-ps-native'));
  const order: boolean[] = [];
  t.jq.fn.perfectScrollbar = function (this: { c: Set<string> }) { order.push(this.c.has('lm-ps-native')); return this; };
  t.appended.find(s => /perfect-scrollbar/.test(s.src || ''))!.onload!({ type: 'load' });
  check('real plugin: the native scrollbar goes before the plugin runs (no second scrollbar)', !a.c.has('lm-ps-native') && !a.c.has('lm-ps-native-y') && !b.c.has('lm-ps-native') && order.length === 5 && order.every(x => x === false));
}
{
  const t = make({ toastr: true, Switchery: true });
  const c = new Set<string>(), el = { toggleClass(n: string, on: boolean) { if (on) c.add(n); else c.delete(n); return this; }, addClass(n: string) { c.add(n); return this; }, removeClass(n: string) { c.delete(n); return this; } };
  t.jq.fn.perfectScrollbar.call(el, { suppressScrollX: true });
  t.appended.find(s => /perfect-scrollbar/.test(s.src || ''))!.onload!({ type: 'error' });
  check('perfect-scrollbar never loads: the box keeps scrolling natively', c.has('lm-ps-native') && c.has('lm-ps-native-y'));
}

/* protobuf.min.js did not load: world/native-proto.js (with proto.decoder.js before it)
 * and the core scripts around it (agar-actions.js before, app/xp-panel.js and app/video-skins.js after)
 * still run to their end, so what they define exists (buffers, video skins, boosts...) */
{
  const anyFn = (): unknown => { const f = function () { return p; }; const p: unknown = new Proxy(f, { get: (_t, k) => k === Symbol.toPrimitive ? () => '' : (k === 'then' ? undefined : p), apply: () => p, construct: () => p as object }); return p; };
  const ctx: Record<string, unknown> = { console: { log() { }, warn() { }, error() { }, info() { } }, setTimeout() { }, setInterval() { }, clearTimeout() { }, atob: (x: string) => Buffer.from(x, 'base64').toString('binary'), Uint8Array, DataView, ArrayBuffer, Float32Array, Math, JSON, Date, Promise, Object, Array, String, Number, Error, RegExp, Map, Set, WeakMap };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.$ = anyFn(); ctx.jQuery = ctx.$; ctx.document = anyFn();
  ctx.localStorage = { getItem: () => null, setItem() { } }; ctx.navigator = { userAgent: '' };
  ctx.location = { href: 'https://www.legendmod.ml/play.html', hostname: 'www.legendmod.ml' };
  ctx.WebSocket = function () { }; ctx.UIDcontroller = function () { };
  vm.createContext(ctx);
  const run = (rel: string): Error | null => { try { vm.runInContext(fs.readFileSync(_lmResolvePath(rel), 'utf8'), ctx, { filename: rel }); return null; } catch (e) { return e as Error; } };
  run('LMexpress/proto.decoder.js');
  for (const rel of ['agar-config/agar-actions.js', 'world/native-proto.js', 'app/xp-panel.js', 'app/video-skins.js']) {
    const err = run('LMexpress/engine/core/' + rel);
    check('no protobuf: ' + rel + ' runs to its end' + (err ? ' (' + err.message + ')' : ''), !err);
  }
  check('no protobuf: what follows the schema is defined, mesega is not', ctx.mesega === undefined && ['buffers', 'connectionBots', 'getOfficialAgarXpState', 'buyConfiguredBoost', 'videoSkinPlayer'].every((n) => ctx[n] !== undefined));
}

/* The 3D HUD tilt (app/app-visual-controls.js, setTweenMaxEffect) runs without TweenMax.min.js: the
 * Web Animations API rotates the five HUD boxes toward the mouse (2 s Expo.easeOut, perspective 500,
 * origin center center -400) and back to flat (0.5 s), with one body mousemove listener */
{
  interface TiltCall { kf: Array<Record<string, string>>; opt: Record<string, unknown>; anim: { cancelled: number; onfinish: (() => void) | null } }
  const tiltEnv = (on: boolean, withAnimate: boolean) => {
    const settings: Record<string, unknown> = { tweenMaxEffect: on };
    const app: Record<string, unknown> = {};
    const rafs: Array<() => void> = [];
    const env = fakedom.makeEnv({}, {
      application: app, defaultmapsettings: settings,
      _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
      requestAnimationFrame: (f: () => void) => { rafs.push(f); return rafs.length; }, cancelAnimationFrame() { }
    });
    const calls: TiltCall[][] = [];
    const hud = [0, 1, 2, 3, 4].map(i => {
      const el = fakedom.makeEl(env.doc);
      calls[i] = [];
      if (withAnimate) {
        el.animate = (kf: Array<Record<string, string>>, opt: Record<string, unknown>) => {
          const anim = { cancelled: 0, onfinish: null, cancel() { anim.cancelled++; }, effect: { getComputedTiming: () => ({ progress: 1 }) } };
          calls[i].push({ kf, opt, anim });
          return anim;
        };
      }
      return el;
    });
    env.doc.querySelectorAll = () => hud;
    env.run(fs.readFileSync(_lmResolvePath('LMexpress/engine/core/app/app-visual-controls.js'), 'utf8'));
    const toggle = () => { const f = app.setTweenMaxEffect; if (typeof f !== 'function') throw new Error('no setTweenMaxEffect'); f.call(app); };
    const move = (pageX: number, pageY: number) => { (env.doc.body._ls.mousemove || []).slice().forEach(f => f({ pageX, pageY })); rafs.splice(0).forEach(f => f()); };
    return { env, settings, calls, toggle, move };
  };
  const tf = (ry: number, rx: number) => 'perspective(500px) rotateY(' + ry + 'deg) rotateX(' + rx + 'deg)';
  const t = tiltEnv(true, true);
  t.toggle();
  t.toggle();
  check('tilt on: one body mousemove listener', t.env.doc.body.listenerCount('mousemove') === 1);
  t.move(640, 360);
  const ry = 0.03 * (640 / 1280 * 100 - 100), rx = -0.03 * (360 / 720 * 100 - 100);
  check('tilt without TweenMax: each HUD box gets the rotation (2 s Expo.easeOut, added to its own transform)', t.calls.every(c => c.length === 2 && c[0].kf.length === 2 && c[0].kf[0].transform === tf(0, 0) && c[0].kf[1].transform === tf(ry, rx) &&
    c[0].opt.duration === 2000 && c[0].opt.easing === 'cubic-bezier(0.19, 1, 0.22, 1)' && c[0].opt.composite === 'add' && c[0].opt.fill === 'forwards'));
  check('tilt: origin center center -400 for the same 2 s, replacing', t.calls.every(c => c[1].kf.every(k => k.transformOrigin === '50% 50% -400px') && c[1].opt.duration === 2000 && c[1].opt.fill === 'forwards' && c[1].opt.composite === undefined));
  t.settings.tweenMaxEffect = false;
  t.toggle();
  check('tilt off: 0.5 s back to flat from the current rotation, listener removed', t.env.doc.body.listenerCount('mousemove') === 0 && t.calls.every(c => c.length === 4 && c[0].anim.cancelled === 1 && c[1].anim.cancelled === 1 &&
    c[2].kf[0].transform === tf(ry, rx) && c[2].kf[1].transform === tf(0, 0) && c[2].opt.duration === 500 && c[2].opt.easing === 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' && c[3].opt.duration === 500));
  t.calls.forEach(c => { const f = c[2].anim.onfinish; if (f) f(); });
  check('tilt off: at its end the HUD gets its own transform and origin back', t.calls.every(c => c[2].anim.cancelled === 1 && c[3].anim.cancelled === 1));
  t.move(100, 100);
  check('tilt off: mouse moves animate nothing', t.calls.every(c => c.length === 4));

  const n = tiltEnv(true, false);
  let threw: unknown = null;
  try { n.toggle(); n.move(640, 360); n.settings.tweenMaxEffect = false; n.toggle(); } catch (e) { threw = e; }
  check('no element.animate: the tilt does nothing and does not throw', !threw);

  const g = tiltEnv(false, true);
  g.toggle();
  check('tilt never on: turning it off touches no HUD box', g.calls.every(c => c.length === 0));
}

/* Shared fallback completion is terminal and releases all waiters. */
{
  const t = make({ perfectScrollbar: true, toastr: true, Switchery: true });
  const result: Array<[string, boolean]> = [], load = t.win._lmLibGuardLoad!;
  load('fixture.js', ok => {
    result.push(['first', ok]);
    load('fixture.js', value => result.push(['nested', value]));
  });
  load('fixture.js', ok => result.push(['second', ok]));
  const tag = t.appended[0], late = tag.onload!;
  late({ type: 'load' }); late({ type: 'error' });
  load('fixture.js', ok => result.push(['late', ok]));
  check('fallback: shared result is terminal, reentrant and late callers receive it once',
    JSON.stringify(result) === JSON.stringify([['first', true], ['nested', true], ['second', true], ['late', true]]) &&
    t.appended.length === 1 && tag.onload === null && tag.onerror === null);
  load('failed.js', ok => result.push(['failure', ok]));
  const bad = t.appended[1], stale = bad.onerror!;
  stale({ type: 'error' }); stale({ type: 'load' });
  load('failed.js', ok => result.push(['late failure', ok]));
  check('fallback: failure cached, late event cannot reverse it or create another script',
    result.at(-2)![1] === false && result.at(-1)![1] === false && t.appended.length === 2);
}
{
  const t = make({});
  const toast = t.appended.find(s => /toastr/.test(s.src || ''))!, finishToast = toast.onerror!;
  const switchTag = t.appended.find(s => /switchery/.test(s.src || ''))!, finishSwitch = switchTag.onerror!;
  t.win.toastr!.info('before failure');
  const Standby = t.win.Switchery!;
  new Standby({ parentNode: {} });
  finishToast({ type: 'error' }); finishSwitch({ type: 'error' });
  for (let i = 0; i < 100; i++) { t.win.toastr!.info('after failure'); new Standby({ parentNode: {} }); }
  let shown = 0, made = 0;
  t.win.toastr = { info() { shown++; }, success() {}, warning() {}, error() {} };
  t.win.Switchery = function () { made++; } as unknown as NonNullable<MakeWin['Switchery']>;
  finishToast({ type: 'load' }); finishSwitch({ type: 'load' });
  check('fallback: failed toastr and Switchery do not replay retained callbacks on late load',
    shown === 0 && made === 0 && toast.onload === null && switchTag.onload === null);
}

/* #80 Appendix AY: pre-settlement acquisition failures, reentrancy, and native scrollbar CSS resilience */
{
  const warns: string[] = [];
  const win: { OgVer: number; console: { warn(...a: unknown[]): void; log(): void }; _lmLibGuardLoad?: (src: string, cb: (ok: boolean) => void) => void } = { OgVer: 3.6, console: { warn(...a) { warns.push(a.join(' ')); }, log() { } } };
  const doc = {
    head: { appendChild() { throw new Error('append boom'); } },
    createElement(tag: string) {
      if (tag === 'script') throw new Error('create boom');
      return {};
    }
  };
  const ctx = { window: win, document: doc, console: win.console, Object, Array };
  vm.createContext(ctx);
  vm.runInContext(guard, ctx);
  const res: boolean[] = [];
  ctx.window._lmLibGuardLoad!('broken.js', ok => res.push(ok));
  ctx.window._lmLibGuardLoad!('broken.js', ok => res.push(ok));
  check('AY2: createElement(script) throwing settles waiters cleanly without throwing',
    res.length === 2 && res[0] === false && res[1] === false && warns.some(w => /Could not load broken\.js/.test(w)));

  const reRes: Array<[string, boolean]> = [];
  let createdCount = 0;
  const win2: { OgVer: number; console: { warn(): void; log(): void }; _lmLibGuardLoad?: (src: string, cb: (ok: boolean) => void) => void } = { OgVer: 3.6, console: { warn() { }, log() { } } };
  const doc2 = {
    head: { appendChild() { } },
    createElement() {
      createdCount++;
      if (createdCount === 1) win2._lmLibGuardLoad!('re.js', ok => reRes.push(['re', ok]));
      return {
        set src(_: string) { throw new Error('src blocked'); },
        set onload(_: unknown) { },
        set onerror(_: unknown) { }
      };
    }
  };
  const ctx2 = { window: win2, document: doc2, console: win2.console, Object, Array };
  vm.createContext(ctx2);
  vm.runInContext(guard, ctx2);
  ctx2.window._lmLibGuardLoad!('re.js', ok => reRes.push(['outer', ok]));
  check('AY2: reentrant load during failing acquisition delivers false to both callbacks',
    JSON.stringify(reRes) === JSON.stringify([['outer', false], ['re', false]]));

  const styleWarns: string[] = [], appended3: TagMock[] = [];
  const fn3: Record<string, () => unknown> = {};
  ['colorpicker', 'rangeslider', 'tooltip', 'popover', 'modal'].forEach(n => { fn3[n] = function (this: unknown) { return this; }; });
  const jq3 = Object.assign(() => ({ length: 0 }), { fn: fn3 });
  const win3: MakeWin = { jQuery: jq3, OgVer: 3.6, console: { warn(...a: unknown[]) { styleWarns.push(a.join(' ')); }, log() { } } };
  const doc3 = {
    head: { appendChild(s: TagMock) { appended3.push(s); } },
    createElement(tag: string) {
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
  interface FeatureLoader {
    script: (src: string, ordered: unknown, onload: () => void, onerror: () => void) => { remove?: () => void; onload?: unknown; onerror?: unknown };
    load(id: string, src: string): Promise<void>;
    isLoaded(id: string): boolean;
  }
  const flSrc = fs.readFileSync(_lmResolvePath('LMexpress/engine/core/loader/feature-loaders.js'), 'utf8');
  const flStart = flSrc.indexOf('/* Feature scripts: one load path');
  const flEnd = flSrc.indexOf('})();', flStart);
  const block = flSrc.slice(flStart, flEnd + 5);
  const makeLoader = (scriptImpl: FeatureLoader['script']): FeatureLoader => {
    const L = { script: scriptImpl } as unknown as FeatureLoader;
    const ctx = {
      window: { _lmLoader: L, OgVer: '3.6', window: null as unknown },
      L, Promise, Error, Object
    };
    ctx.window.window = ctx.window;
    vm.createContext(ctx);
    vm.runInContext('var L = window._lmLoader;\n' + block, ctx);
    return L;
  };

  /* 1) L.script throws synchronously -> returns rejected Promise (not sync throw), retry works */
  let tries = 0;
  const L1 = makeLoader((_src, _ordered, onload) => {
    tries++;
    if (tries === 1) throw new Error('append boom');
    const el = {};
    Promise.resolve().then(() => onload());
    return el;
  });
  let threwSync = false, rej1 = false;
  try {
    await L1.load('f1', 'https://example.test/a.js').catch(() => { rej1 = true; });
  } catch (_e) { threwSync = true; }
  await L1.load('f1', 'https://example.test/a.js');
  check('AY4: throwing L.script returns rejected promise and allows clean retry',
    !threwSync && rej1 && L1.isLoaded('f1') && tries === 2);

  /* 2) Synchronous reentrant L.load inside L.script coalesces onto live promise + frozen el settles */
  let finishCb: (() => void) | null = null;
  let L2!: FeatureLoader;
  let reentrantPromise: Promise<void> | null = null;
  const frozenEl = Object.defineProperty({}, 'onload', {
    get() { return null; },
    set(v) { if (v === null) throw new Error('frozen'); }
  }) as { remove?: () => void };
  Object.defineProperty(frozenEl, 'onerror', { get() { return null; }, set() { } });
  L2 = makeLoader((srcUrl, _ordered, onload) => {
    finishCb = onload;
    reentrantPromise = L2.load('f2', srcUrl);
    return frozenEl;
  });
  const p2 = L2.load('f2', 'https://example.test/b.js');
  check('AY4: synchronous reentrant L.load returns valid coalesced Promise',
    reentrantPromise === p2 && (reentrantPromise as unknown) instanceof Promise);
  finishCb!();
  await p2;
  check('AY4: frozen script onload cleanup does not block Promise settlement', L2.isLoaded('f2'));

  /* 3) Throwing prevEl.remove() during retry rejects without sync throw + sync onload clears handlers */
  let attempt = 0;
  const syncEl: { onload: unknown; onerror: unknown } = { onload: 'stale', onerror: 'stale' };
  const L3 = makeLoader((_src, _ordered, onload, onerror) => {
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
  } catch (_e) { syncThrew = true; }
  await L3.load('f3', 'https://example.test/c.js');
  check('AY4: throwing prevEl.remove() rejects cleanly and sync completion clears element handlers',
    !syncThrew && rejRemove && L3.isLoaded('f3') && syncEl.onload === null && syncEl.onerror === null);

  /* #80 AY7.2: the guard running again (a second loader, an older cached copy) keeps the first run's
   * download owner (its waiters and results); jQuery that arrives after the first run still gets the
   * stand-ins; the console ad filter wraps each method once */
  {
    const appended: TagMock[] = [];
    const fn: Record<string, ((...args: unknown[]) => unknown) & { _lmStandIn?: boolean }> = {};
    ['colorpicker', 'rangeslider', 'tooltip', 'popover', 'modal'].forEach(n => { fn[n] = function () { return this; }; });
    const jq = Object.assign(function () { return { length: 0 }; }, { fn });
    const win: MakeWin = { jQuery: undefined, OgVer: 3.6, console: { warn() { }, log() { } } };
    win.toastr = { info() { }, success() { }, warning() { }, error() { } };
    win.Switchery = function () { } as unknown as NonNullable<MakeWin['Switchery']>;
    const doc = { head: { appendChild(s: TagMock) { appended.push(s); } }, createElement: () => ({}) };
    const ctx = { window: win, document: doc, console: win.console, Object, Array };
    vm.createContext(ctx);
    vm.runInContext(guard, ctx);
    const first = win._lmLibGuardLoad!;
    const got: unknown[] = [];
    first('extra.js', ok => got.push(ok));
    win.jQuery = jq;
    vm.runInContext(guard, ctx);
    win._lmLibGuardLoad!('extra.js', ok => got.push(ok));
    const extraTags = appended.filter(s => /extra\.js/.test(s.src || ''));
    check('AY7.2: running the guard again keeps the first download owner (one request, both waiters)', win._lmLibGuardLoad === first && extraTags.length === 1);
    check('AY7.2: jQuery that arrives after the first run gets the perfectScrollbar stand-in', !!jq.fn.perfectScrollbar && jq.fn.perfectScrollbar._lmStandIn === true);
    extraTags[0].onload!({ type: 'load' });
    win._lmLibGuardLoad!('extra.js', ok => got.push(ok));
    vm.runInContext(guard, ctx);
    const psTags = appended.filter(s => /perfect-scrollbar/.test(s.src || ''));
    check('AY7.2: waiters of both runs and a later caller get the one result; a third run requests nothing again', JSON.stringify(got) === '[true,true,true]' && psTags.length === 1 && win._lmLibGuardLoad === first);
    const adStart = src.indexOf('/* Suppress noisy ad-SDK console spam'), adEnd = src.indexOf('/* LMEvents:');
    const said: string[] = [];
    const con: Record<string, (...a: unknown[]) => void> = {};
    ['log', 'warn', 'info', 'debug'].forEach(m => { con[m] = (...a: unknown[]) => { said.push(m + ':' + a.join(' ')); }; });
    const actx = { console: con };
    vm.createContext(actx);
    vm.runInContext(src.slice(adStart, adEnd), actx);
    const once = con.log;
    vm.runInContext(src.slice(adStart, adEnd), actx);
    con.log('adinplay banner');
    con.log('hello');
    check('AY7.2: the console ad filter wraps once when the file runs again, and still filters', adStart > 0 && adEnd > adStart && con.log === once && said.join() === 'log:hello');
  }

  /* STATE-1 lmStateCell (lib-guard.js, after LMEvents): the same value is a no-op, each change
   * raises the generation, an invalid value or a step not in the table is refused and counted,
   * and the event is emitted once per change, only while LMEvents has a listener for it */
  {
    interface CellOpts { validate?: (next: unknown, prev: unknown) => boolean; table?: unknown[][]; event?: string; counter?: string }
    interface Cell {
      name: string; generation: number; why: string; at: number;
      get(): unknown; set(v: unknown, why?: string): boolean;
      onChange(fn: (v: unknown, prev: unknown, why: string) => void): () => void;
    }
    interface EvBus { on(n: string, f: (d: Record<string, unknown>) => void): unknown; off(n: string, f: (d: Record<string, unknown>) => void): unknown; _has(n: string): boolean; emit(n: string, d: unknown): void }
    interface CellCtx { window?: CellCtx; console: { warn(...a: unknown[]): void }; lmCounters: { inc(n: string, by?: number): void }; LMEvents?: EvBus; lmStateCell?: (n: string, v: unknown, o?: CellOpts) => Cell; Object: ObjectConstructor; Date: DateConstructor;
      /* STATE-2 below */
      lmStateTable?: (n: string, rows: string[][], o: TableOpts) => Table; _lmCountersStrict?: boolean }
    const evStart = src.indexOf('/* LMEvents:'), cellEnd = src.indexOf('var legendmod = window.legendmod');
    check('STATE-1: lmStateCell follows LMEvents in lib-guard.js', evStart > 0 && cellEnd > evStart);
    const block = src.slice(evStart, cellEnd);
    const mk = (bus?: EvBus) => {
      const counted: Record<string, number> = {}, warns: string[] = [];
      const ctx: CellCtx = {
        console: { warn: (...a: unknown[]) => { warns.push(a.join(' ')); } },
        lmCounters: { inc(n: string, by?: number) { counted[n] = (counted[n] || 0) + (by === undefined ? 1 : by); } },
        Object, Date
      };
      ctx.window = ctx;
      if (bus) ctx.LMEvents = Object.assign(bus, { _lm: 1 });
      vm.createContext(ctx);
      vm.runInContext(block, ctx);
      return { ctx, cell: ctx.lmStateCell!, E: ctx.LMEvents!, counted, warns };
    };

    const a = mk(), c = a.cell('test', 'idle');
    const changes: string[] = [];
    const stop = c.onChange((v, prev, why) => { changes.push(prev + '>' + v + ':' + why); });
    check('STATE-1: a new cell holds its initial value, generation 0, why "initial"',
      typeof a.cell === 'function' && c.get() === 'idle' && c.generation === 0 && c.why === 'initial' && typeof c.at === 'number' && c.name === 'test');
    const same = c.set('idle', 'again');
    check('STATE-1: setting the same value is a no-op (not applied, same generation and why, no listener call)',
      same === false && c.generation === 0 && c.why === 'initial' && changes.length === 0 && !Object.keys(a.counted).length);
    const s1 = c.set('run', 'start'), g1 = c.generation, s2 = c.set('stop', 'end'), g2 = c.generation;
    check('STATE-1: the generation rises by one on each change; why, get and onChange follow',
      s1 === true && s2 === true && g1 === 1 && g2 === 2 && c.get() === 'stop' && c.why === 'end' && changes.join() === 'idle>run:start,run>stop:end');
    stop();
    c.set('idle', 'reset');
    check('STATE-1: a removed onChange listener is not called again', changes.length === 2 && c.generation === 3);
    let generationWritable = true;
    try { (c as { generation: number }).generation = 99; generationWritable = c.generation === 99; } catch (e) { generationWritable = false; }
    check('STATE-1: the cell is frozen (its generation cannot be written from outside)', Object.isFrozen(c) && !generationWritable && c.generation === 3);

    const n = a.cell('count', 0, { validate: (v) => { if (v === 'boom') throw new Error('boom'); return typeof v === 'number' && v >= 0; } });
    const bad1 = n.set(-1, 'minus'), bad2 = n.set('boom', 'throws'), good = n.set(5, 'ok');
    check('STATE-1: an invalid value (validate false or throwing) is refused, counted in lmCounters, warned once; the value stays',
      bad1 === false && bad2 === false && good === true && n.get() === 5 && n.generation === 1 && n.why === 'ok' &&
      a.counted.stateCellRefused === 2 && a.warns.filter(w => /state count: invalid value/.test(w)).length === 1);

    const t = a.cell('conn', 'idle', { table: [['*', 'connect', 'connecting'], ['connecting', 'open', 'live'], ['live', 'close', 'idle']], counter: 'illegalConnTransitions' });
    const st1 = t.set('live', 'open'), st2 = t.set('connecting', 'connect'), st3 = t.set('live', 'wrong why'), st4 = t.set('live', 'open'), st5 = t.set('idle', 'close');
    check('STATE-1: table mode applies the listed steps and refuses the others, counted under the counter named',
      st1 === false && st2 === true && st3 === false && st4 === true && st5 === true && t.get() === 'idle' && t.generation === 3 &&
      a.counted.illegalConnTransitions === 2 && a.counted.stateCellRefused === 2);

    const fired: Record<string, unknown>[] = [];
    const listen = (d: Record<string, unknown>): void => { fired.push(d); };
    const ev = a.cell('mode', 'a', { event: 'stateTest' });
    ev.set('b', 'quiet');
    a.E.on('stateTest', listen);
    ev.set('c', 'heard'); ev.set('c', 'same'); ev.set('d', 'heard again');
    a.E.off('stateTest', listen);
    ev.set('e', 'quiet again');
    const d0 = fired[0] || {};
    check('STATE-1: the event fires once per change and only while it has a listener (no-op and unlistened changes emit nothing)',
      fired.length === 2 && d0.cell === 'mode' && d0.value === 'c' && d0.from === 'b' && d0.why === 'heard' && d0.generation === 2 &&
      d0.context === 'live' && Object.isFrozen(d0) && (fired[1] || {}).generation === 3 && ev.generation === 4);
    const objVal = { x: 1 }, ob = a.cell('obj', null as unknown, { event: 'stateObj' }), seenObj: Record<string, unknown>[] = [];
    a.E.on('stateObj', d => { seenObj.push(d); });
    ob.set(objVal, 'object');
    check('STATE-1: an object value is not passed to the event (LMEvents freezes its data), the cell value stays unfrozen',
      seenObj.length === 1 && seenObj[0].value === undefined && seenObj[0].from === null && !Object.isFrozen(objVal) && ob.get() === objVal);

    let emits = 0, hasAsked = 0, listened = false;
    const spy: EvBus = { on() { return spy; }, off() { return spy; }, _has() { hasAsked++; return listened; }, emit() { emits++; } };
    const b = mk(spy), sc = b.cell('spy', 0, { event: 'spyEvent' });
    sc.set(1, 'nobody');
    listened = true;
    sc.set(2, 'someone'); sc.set(2, 'same');
    check('STATE-1: emit is not called while the event has no listener (_has asked first), once per change while it has one',
      hasAsked === 2 && emits === 1);

    /* STATE-2 lmStateTable (lib-guard.js, after lmStateCell): the state stays on each object (get /
     * set), '*' rows, a step to the same state a no-op or (sameRows) a row that applies, an illegal
     * step refused or (apply, lenient()) applied, counted under the domain's counter, passed to
     * illegal(), warned once per pair (devOnly: in developer mode only), onlyFrom, a wildcard and
     * pattern of the domain's own, and the event only while listened */
    interface Obj { st?: string; why?: string; n: number }
    interface TableOpts {
      get(o: Obj): string; set(o: Obj, s: string, why: string): void; sameRows?: boolean; apply?: boolean; lenient?: () => boolean;
      counter: string; pair(o: Obj, from: string, to: string, why: string): string; illegal?: (o: Obj, pair: string) => void;
      warn(o: Obj, pair: string, why: string, applied: boolean): string; warned?: (o: Obj) => Record<string, boolean>; devOnly?: boolean;
      wildcard?: string; is?: (p: string, st: string) => boolean; event?: string;
    }
    interface Table { name: string; generation: number; to(o: Obj, next: string, why: string, onlyFrom?: string): boolean; ok(from: string, why: string, next: string): boolean }
    const tb = mk(), tctx = tb.ctx;
    check('STATE-2: lmStateTable follows lmStateCell in lib-guard.js', typeof tctx.lmStateTable === 'function' && src.indexOf('function lmStateTable(') > src.indexOf('function lmStateCell('));
    const makeTable = (n: string, r: string[][], o: TableOpts): Table => {
      if (!tctx.lmStateTable) throw new Error('lmStateTable not found in lib-guard.js');
      return tctx.lmStateTable(n, r, o);
    };
    const rows = [['*', 'connect', 'connecting'], ['connecting', 'open', 'live'], ['live', 'close', 'idle'], ['*', 'disconnect', 'idle']];
    const sets: string[] = [], illegal: string[] = [];
    let lenient = false;
    const base = (extra: Partial<TableOpts>): TableOpts => Object.assign({
      get: (o: Obj) => o.st || 'idle',
      set: (o: Obj, s: string, why: string) => { o.st = s; o.why = why; sets.push(o.n + ':' + s); },
      counter: 'illegalConnTransitions',
      pair: (_o: Obj, from: string, to: string) => from + ' > ' + to,
      illegal: (o: Obj, pair: string) => { illegal.push(o.n + ' ' + pair); },
      warn: (_o: Obj, pair: string, why: string, applied: boolean) => 'conn ' + pair + ' (' + why + ') ' + (applied ? 'applied' : 'refused')
    }, extra);
    const conn = makeTable('conn', rows, base({ sameRows: true, lenient: () => lenient }));
    const a1: Obj = { n: 1 }, a2: Obj = { n: 2 };
    const c1 = conn.to(a1, 'connecting', 'connect'), c2 = conn.to(a1, 'connecting', 'connect'), c3 = conn.to(a2, 'idle', 'disconnect');
    check('STATE-2: the state stays on each object; a \'*\' row and (sameRows) a step to the same state with its row apply again',
      c1 && c2 && c3 && a1.st === 'connecting' && a2.st === 'idle' && sets.join() === '1:connecting,1:connecting,2:idle' && conn.generation === 3 && conn.name === 'conn');
    const r1 = conn.to(a1, 'idle', 'close'), r2 = conn.to(a1, 'idle', 'close'), r3 = conn.to(a2, 'idle', 'open');
    check('STATE-2: an illegal step is refused, counted under the domain\'s counter on each try, passed to illegal(), warned once per pair',
      !r1 && !r2 && !r3 && a1.st === 'connecting' && tb.counted.illegalConnTransitions === 3 && illegal.join() === '1 connecting > idle,1 connecting > idle,2 idle > idle' &&
      tb.warns.filter((w) => w === 'conn connecting > idle (close) refused').length === 1 && tb.warns.filter((w) => /^conn idle > idle/.test(w)).length === 1);
    lenient = true;
    const l1 = conn.to(a1, 'live', 'wrong'), w0 = tb.warns.length;
    lenient = false;
    const l2 = conn.to(a1, 'connecting', 'wrong');
    check('STATE-2: lenient() true applies an illegal step (counted, warned "applied"); false again refuses it',
      l1 && !l2 && a1.st === 'live' && tb.counted.illegalConnTransitions === 5 && tb.warns.indexOf('conn connecting > live (wrong) applied') >= 0 && tb.warns.length === w0 + 1);
    const o1 = conn.to(a1, 'idle', 'close', 'connecting'), o2 = conn.to(a1, 'idle', 'close', 'live');
    check('STATE-2: onlyFrom applies a step only from that state (otherwise nothing, not counted)', !o1 && o2 && a1.st === 'idle' && tb.counted.illegalConnTransitions === 5);
    check('STATE-2: ok() says whether a step is legal; with sameRows a step to the same state needs its row',
      conn.ok('idle', 'connect', 'connecting') && conn.ok('live', 'close', 'idle') && !conn.ok('live', 'open', 'idle') && !conn.ok('live', 'close', 'live'));

    sets.length = 0;
    const perObj: Record<string, boolean> = {};
    const unit = makeTable('unit', [['-1', 'connect', 'connecting'], ['connecting', 'open', '~']], base({
      counter: 'mbIllegalUnitStep', devOnly: true, wildcard: '-1', warned: () => perObj,
      is: (p: string, st: string) => p === st || (p === '~' && st !== 'failed')
    }));
    const u1: Obj = { n: 3, st: 'live' };
    const q1 = unit.to(u1, 'live', 'anything'), q2 = unit.to(u1, 'connecting', 'connect'), q3 = unit.to(u1, 'live', 'open'), q4 = unit.to(u1, 'failed', 'open');
    check('STATE-2: without sameRows a step to the same state is a no-op (false, not written, not counted); the domain\'s wildcard and pattern match',
      !q1 && q2 && q3 && !q4 && sets.join() === '3:connecting,3:live' && unit.ok('failed', 'x', 'failed') && tb.counted.mbIllegalUnitStep === 1);
    check('STATE-2: devOnly: an illegal step is not warned outside developer mode', !Object.keys(perObj).length && !tb.warns.some((w) => /live > failed/.test(w)));
    tctx._lmCountersStrict = true;
    unit.to(u1, 'failed', 'open');
    tctx._lmCountersStrict = false;
    check('STATE-2: devOnly: warned in developer mode (window._lmCountersStrict), into the record warned() gives',
      perObj['live > failed'] === true && tb.warns.filter((w) => w === 'conn live > failed (open) refused').length === 1 && tb.counted.mbIllegalUnitStep === 2);

    sets.length = 0;
    const tile = makeTable('tile', [['none', 'new', 'connecting']], base({ counter: 'illegalTileSteps', apply: true, event: 'tileTest' }));
    const fired2: Record<string, unknown>[] = [];
    const listen2 = (d: Record<string, unknown>): void => { fired2.push(d); };
    const t1: Obj = { n: 4, st: 'none' };
    tile.to(t1, 'connecting', 'new');
    tb.E.on('tileTest', listen2);
    const ap = tile.to(t1, 'failed', 'gone');
    tile.to(t1, 'failed', 'gone');
    tb.E.off('tileTest', listen2);
    tile.to(t1, 'live', 'back');
    const f0 = fired2[0] || {};
    check('STATE-2: apply: an illegal step is counted and still applied; the event fires once per applied step, only while listened',
      ap && t1.st === 'live' && tb.counted.illegalTileSteps === 2 && sets.join() === '4:connecting,4:failed,4:live' && fired2.length === 1 &&
      f0.cell === 'tile' && f0.value === 'failed' && f0.from === 'connecting' && f0.why === 'gone' && f0.generation === 2 && tile.generation === 3);
  }

  console.log(fail ? fail + ' FAILED' : 'all library guard checks passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
