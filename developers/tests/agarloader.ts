/* Legend Express loaders on agar.io in headless Chrome: the userscript (LMexpress/LMexpress.user.js)
 * and the extension (LMexpress/extension/content.js) run at document start in a windows-1252
 * agar.io page, stop it and write the Legend page over it. The Legend page must really be written
 * (window.stop() at document start made the browser ignore that write: a white page) and agar.io's
 * own scripts must not run. Skipped when Chrome is not found.
 * node developers/tests/agarloader.js [repoDir] */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import path = require('path');
import os = require('os');
import offline = require('./lib/offline');
import type NopresenceMod = require('./lib/nopresence');
const { spawn } = cp;

interface MinimalWebSocket {
  onmessage: ((ev: { data: string }) => void) | null;
  onopen: (() => void) | null;
  send(data: string): void;
  close(): void;
}
interface MinimalWebSocketCtor {
  new (url: string): MinimalWebSocket;
}
interface CdpMessage {
  id?: number;
  method?: string;
  sessionId?: string;
  result?: { value?: string };
  error?: Record<string, unknown>;
  params?: {
    requestId?: string;
    resourceType?: string;
    request?: { url?: string };
  };
}
interface RouteSpec {
  status?: number;
  contentType?: string;
  body?: string;
}
interface RunLoaderOpts {
  url?: string;
  waitMs?: number;
  legendHtml?: string;
  routes?: Record<string, RouteSpec>;
  afterEval?: string;
}
interface LoaderState {
  legend: boolean;
  script: number;
  init: string;
  vanilla: number;
  at: string;
  boot: { states?: Array<[string, ...unknown[]]>; loader?: string };
  bootObj: { initState?: string; requiredFailed?: string } | null;
  initAttr: string | null;
  initReason: string | null;
  conn: number;
  render: number;
  inlineInit: number;
  batch2: number;
  laterRan: number;
  requestedPaths?: string[];
  reload?: LoaderState;
}

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));

function findChrome(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const c: string[] = [];
  for (const b of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) if (b) c.push(path.join(b, 'Google/Chrome/Application/chrome.exe'));
  c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  return c.find(f => { try { return fs.statSync(f).isFile(); } catch (_e) { return false; } });
}
const chrome = findChrome();
const WsCtor = (globalThis as unknown as { WebSocket?: MinimalWebSocketCtor }).WebSocket;
if (!chrome || typeof fetch !== 'function' || typeof WsCtor !== 'function') { console.log('skipped: Chrome or Node 22+ not found'); process.exit(0); }

const read = (rel: string): string => fs.readFileSync(path.join(repo, rel), 'utf8');
/* the loaders' own APIs, done with a plain XMLHttpRequest */
const extensionSrc = 'var chrome = { runtime: { getManifest: function () { return { version: "9.9.9" }; }, lastError: null,' +
  ' sendMessage: function (m, cb) { var x = new XMLHttpRequest(); x.open("GET", m.url); x.onload = function () { cb({ data: x.responseText }); }; x.send(); } },' +
  ' storage: { local: { get: function (d, cb) { setTimeout(function () { cb({ enabled: true }); }, 30); }, set: function () { } } } };\n' +
  read('LMexpress/extension/texts.js') + '\n' + read('LMexpress/extension/content.js');
const loaders: Record<'userscript' | 'extension' | 'extension+writer', string> = {
  userscript: 'var GM_info = { script: { version: "9.9.9" } }; function GM_registerMenuCommand() { }' +
    'function GM_xmlhttpRequest(o) { var x = new XMLHttpRequest(); x.open(o.method, o.url);' +
    ' x.onload = function () { o.onload({ status: x.status, finalUrl: x.responseURL, responseText: x.responseText }); };' +
    ' x.onerror = function (e) { o.onerror(e); }; x.send(); }\n' + read('LMexpress/LMexpress.user.js'),
  extension: extensionSrc,
  /* the extension with writer.js (it writes the pages from agar.io's own world, as Firefox needs) */
  'extension+writer': read('LMexpress/extension/writer.js') + '\n' + extensionSrc
};
/* agar.io's page: its scripts mark window.__vanilla; long enough that it is still being parsed */
const agarPage = '<!DOCTYPE html><html><head><meta charset="windows-1252"><title>Agar.io</title></head><body>' +
  '<script>window.__vanilla = 1;</script>' + '<p>agar.io</p>'.repeat(20000) + '<script>window.__vanilla = 2;</script></body></html>';
const legendPage = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div id="lm-ok">Legend</div>' +
  '<!-- /LMexpress/LMexpress.js ' + '.'.repeat(1000) + ' -->' +
  '<script>window.__lmScript = 1;</script><script>function init(v) { window.__lmInit = v; window.LM = { boot: { initState: "ready" } }; }</script></body></html>';

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
let fail = 0;
const check = (n: string, c: boolean, d?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (!c && d ? ' :: ' + d : '')); if (!c) fail++; };

async function runLoader(name: 'userscript' | 'extension' | 'extension+writer', optsOrUrl?: string | RunLoaderOpts): Promise<LoaderState> {
  const opts: RunLoaderOpts = typeof optsOrUrl === 'string' ? { url: optsOrUrl } : (optsOrUrl || {});
  const url = opts.url || '';
  const port = 9800 + Math.floor(Math.random() * 150);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-agarloader-'));
  /* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
  const guard = offline.guard('agarloader ' + name + (url ? ' ' + url : ''));
  const proc = spawn(chrome!, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
  let ws: MinimalWebSocket | null = null;
  const requestedPaths: string[] = [];
  try {
    let ok = false;
    for (let i = 0; i < 300 && !ok; i++) { try { await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); ok = true; } catch (_e) { await sleep(200); } }
    if (!ok) throw new Error('chrome did not start');
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json() as { type?: string; webSocketDebuggerUrl?: string }[];
    const page = targets.find(t => t.type === 'page');
    if (!page || !page.webSocketDebuggerUrl) throw new Error('no page target');
    const sock = new WsCtor!(page.webSocketDebuggerUrl);
    ws = sock;
    let id = 0; const pending = new Map<number, (res: Record<string, unknown> | undefined) => void>();
    const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown> | undefined> => new Promise(res => { const i = ++id; pending.set(i, res); sock.send(JSON.stringify(sessionId ? { id: i, method, params, sessionId } : { id: i, method, params })); });
    sock.onmessage = ev => {
      const m = JSON.parse(ev.data) as CdpMessage;
      if (m.id && pending.has(m.id)) { const fn = pending.get(m.id); if (fn) fn((m.result || m.error) as Record<string, unknown> | undefined); pending.delete(m.id); return; }
      guard.event(m);
      if (m.method !== 'Fetch.requestPaused' || !m.params || !m.params.request || !m.params.request.url || !m.params.requestId) return;
      const u = new URL(m.params.request.url);
      if (u.hostname === 'www.legendmod.ml') requestedPaths.push(u.pathname);
      const route = opts.routes && u.hostname === 'www.legendmod.ml' && Object.prototype.hasOwnProperty.call(opts.routes, u.pathname)
        ? opts.routes[u.pathname] : null;
      if (route) {
        const code = route.status || 200;
        const ctype = route.contentType || 'application/javascript';
        const body = route.body || '';
        send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: code,
          responseHeaders: [{ name: 'Content-Type', value: ctype }, { name: 'Access-Control-Allow-Origin', value: '*' }],
          body: Buffer.from(body, ctype.startsWith('text/html') ? 'latin1' : 'utf8').toString('base64') });
        return;
      }
      const body = u.hostname === 'agar.io' && m.params.resourceType === 'Document' ? agarPage
        : u.hostname === 'www.legendmod.ml' && u.pathname === '/play.html' ? (opts.legendHtml || legendPage) : null;
      send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: body == null ? 404 : 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html' }, { name: 'Access-Control-Allow-Origin', value: '*' }],
        body: Buffer.from(body || '', 'latin1').toString('base64') });
    };
    await new Promise<void>(r => { sock.onopen = r; });
    await send('Page.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: '*://agar.io/*' }, { urlPattern: '*://www.legendmod.ml/*' }] });
    /* no Player Monitor entry for this test browser (lib/nopresence.js) */
    await send('Page.addScriptToEvaluateOnNewDocument', { source: (require('./lib/nopresence') as typeof NopresenceMod).source });
    await guard.install(send, { sessions: true });
    /* like a document-start userscript / content script: run as soon as agar.io's <html> exists, while its page is parsed */
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'if (location.hostname === "agar.io") { var __o = new MutationObserver(function () {' +
      ' if (!document.documentElement) return; __o.disconnect();' +
      ' (0, eval)(' + JSON.stringify(loaders[name]) + '); }); __o.observe(document, { childList: true }); }' });
    const state = async (): Promise<LoaderState> => {
      const res = await send('Runtime.evaluate', { returnByValue: true, expression:
        'JSON.stringify({ legend: !!document.getElementById("lm-ok"), script: window.__lmScript || 0, init: window.__lmInit || "", vanilla: window.__vanilla || 0, at: location.href, boot: JSON.parse(sessionStorage.getItem("lmx-boot") || "{}"), bootObj: window.LM && window.LM.boot ? window.LM.boot : null, initAttr: document.documentElement ? document.documentElement.getAttribute("data-lmx-init") : null, initReason: document.documentElement ? document.documentElement.getAttribute("data-lmx-init-reason") : null, conn: window.__connectCalls || 0, render: window.__renderInitCalls || 0, inlineInit: window.__inlineInitCalls || 0, batch2: window.__batch2Loaded || 0, laterRan: window.__laterReqRan || 0 })' }) as { result?: { value?: string } } | undefined;
      return JSON.parse(res && res.result && res.result.value || '{}') as LoaderState;
    };
    await send('Page.navigate', { url: url || 'https://agar.io/' });
    await sleep(opts.waitMs || 4000);
    if (opts.afterEval) {
      await send('Runtime.evaluate', { returnByValue: true, expression: opts.afterEval });
      await sleep(500);
    }
    const r = await state();
    r.requestedPaths = requestedPaths;
    /* agar.io/normal: a reload of the agar.io/ it went to stays without the mod */
    if (url) { await send('Page.reload'); await sleep(3000); r.reload = await state(); }
    sock.close();
    return r;
  } finally {
    if (ws) console.log(guard.summary());
    proc.kill();
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) { }
  }
}

(async () => {
  for (const name of ['userscript', 'extension', 'extension+writer'] as const) {
    const r = await runLoader(name);
    check(name + ': the Legend page is written over agar.io (no white page)', r.legend);
    check(name + ': its scripts run and get the init call', r.script === 1 && r.init === '9.9.9');
    check(name + ': agar.io\'s own scripts do not run', r.vanilla === 0);
    check(name + ': its stages end READY (the init call\'s readiness signal)', (r.boot.states || []).map(x => x[0]).pop() === 'READY' && r.boot.loader === name.split('+')[0], JSON.stringify(r.boot));
  }
  /* agar.io/normal: agar.io's own page at agar.io/, not written over by the loader */
  const n = await runLoader('userscript', 'https://agar.io/normal');
  check('userscript agar.io/normal: agar.io runs in its own page at agar.io/ (its scripts ran, nothing written)', n.at === 'https://agar.io/' && n.vanilla === 2 && !n.legend);
  check('userscript agar.io/normal: a reload of it stays without the mod', !!n.reload && n.reload.at === 'https://agar.io/' && n.reload.vanilla === 2 && !n.reload.legend);

  /* #81 c13/c14 real headless-Chrome browser regression checks (run sequentially: 1 Chrome at a time) */
  const lmValidMark = '<!-- /LMexpress/LMexpress.js ' + '.'.repeat(1000) + ' -->';
  const stubPrefix = '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<script>window.LM = window.LM || { boot: { initState: "waiting" } }; window.legendmod = window.LM;' +
    'window.application = { init: function () {}, getDefaultSettings: function () {}, connect: function () { window.__connectCalls = (window.__connectCalls || 0) + 1; } };' +
    'window.drawRender = { init: function () { window.__renderInitCalls = (window.__renderInitCalls || 0) + 1; } };</script></head><body><div id="lm-ok">Legend</div>' +
    lmValidMark;

  /* c13 Case A: early required script fails (404) while later same-batch required script arrives -> no inline init, no new batches, no READY, no connect/render */
  const caseA = await runLoader('extension+writer', {
    waitMs: 3000,
    legendHtml: stubPrefix +
      '<script src="https://www.legendmod.ml/LMexpress/t81/req-fail.js"></script>' +
      '<script src="https://www.legendmod.ml/LMexpress/t81/req-later.js"></script>' +
      '<script>window.__inlineInitCalls = (window.__inlineInitCalls || 0) + 1; if (typeof window.init === "function") window.init("9.9.9");</script>' +
      '<script src="https://www.legendmod.ml/LMexpress/t81/batch2-req.js"></script>' +
      '<script>if (window.LM && window.LM.boot && window.LM.boot.initState !== "failed") { window.application.connect(); window.drawRender.init(); }</script>' +
      '</body></html>',
    routes: {
      '/LMexpress/t81/req-fail.js': { status: 404 },
      '/LMexpress/t81/req-later.js': { status: 200, body: 'window.__laterReqRan = 1;' },
      '/LMexpress/t81/batch2-req.js': { status: 200, body: 'window.__batch2Loaded = 1;' }
    }
  });
  check('#81 c13 Chrome Case A: same-batch required script 404 blocks inline init, later batch, READY, and connect/render',
    caseA.legend && caseA.inlineInit === 0 && caseA.batch2 === 0 &&
    !(caseA.requestedPaths || []).includes('/LMexpress/t81/batch2-req.js') &&
    (caseA.boot.states || []).map(x => x[0]).pop() === 'FAILED' &&
    !!caseA.bootObj && caseA.bootObj.initState === 'failed' &&
    caseA.conn === 0 && caseA.render === 0, JSON.stringify(caseA));

  /* c14 Case B: missing later required marker (<template> hides marker 1) aborts BEFORE requesting earlier script 0 */
  const caseB = await runLoader('extension+writer', {
    waitMs: 2500,
    legendHtml: '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<script src="https://www.legendmod.ml/LMexpress/t81/early-abort.js"></script></head><body><div id="lm-ok">Legend</div>' +
      lmValidMark +
      '<template><script src="https://www.legendmod.ml/LMexpress/t81/late-hidden.js"></script></template>' +
      '<script>window.__inlineInitCalls = 1;</script></body></html>',
    routes: {
      '/LMexpress/t81/early-abort.js': { status: 200, body: 'window.__lmScript = 1;' },
      '/LMexpress/t81/late-hidden.js': { status: 200, body: '' }
    }
  });
  check('#81 c14 Chrome Case B: missing later required marker aborts upfront without requesting earlier script',
    caseB.legend && !(caseB.requestedPaths || []).includes('/LMexpress/t81/early-abort.js') &&
    caseB.inlineInit === 0 && caseB.script === 0 &&
    !!caseB.bootObj && caseB.bootObj.initState === 'failed' &&
    /late-hidden\.js/.test(caseB.bootObj.requiredFailed || '') &&
    caseB.initReason === 'required module failed' &&
    (caseB.boot.states || []).map(x => x[0]).pop() === 'FAILED', JSON.stringify(caseB));

  /* c13 Case C: terminal barrier stage="stalled" stops ordered loader before batch 2 / inline init / connect */
  const caseC = await runLoader('userscript', {
    waitMs: 3000,
    legendHtml: stubPrefix +
      '<script src="https://www.legendmod.ml/LMexpress/t81/stall-first.js"></script>' +
      '<script>window.__inlineInitCalls = (window.__inlineInitCalls || 0) + 1; window.application.connect(); window.drawRender.init();</script>' +
      '<script src="https://www.legendmod.ml/LMexpress/t81/after-stall.js"></script>' +
      '</body></html>',
    routes: {
      '/LMexpress/t81/stall-first.js': { status: 200, body: 'window._lmBootStatus = { stage: "stalled", failed: 0, executionFailed: 0, optionalFailed: 0, reason: "stalled" };' },
      '/LMexpress/t81/after-stall.js': { status: 200, body: 'window.__batch2Loaded = 1;' }
    }
  });
  check('#81 c13 Chrome Case C: terminal barrier stage=stalled halts inline init, later batch, READY, and connect/render',
    caseC.legend && caseC.inlineInit === 0 && caseC.batch2 === 0 &&
    !(caseC.requestedPaths || []).includes('/LMexpress/t81/after-stall.js') &&
    (caseC.boot.states || []).map(x => x[0]).pop() !== 'READY' &&
    caseC.conn === 0 && caseC.render === 0, JSON.stringify(caseC));

  /* c13 Case D: uncaught required script exception (executionFailed=1) with static entrypoint thelegendmodproject + ogario.v4.js never invokes connect/init */
  const caseD = await runLoader('extension+writer', {
    waitMs: 3000,
    legendHtml: stubPrefix +
      '<script>' +
      'window._lmMergeDescriptors = function (t, s) { return Object.assign(t, s); };' +
      'window.Settings = { init: function () {} };' +
      'window.hotkeysSetup = { init: function () {}, _lmHotkeysInitState: "loaded" };' +
      /* window.core as lib-guard.js creates it before the engine files: core-init.js takes it (#80 A10) */
      'window.core = {};' +
      'window.ogarhusettings = function () {};' +
      'window._lmInitInputHandlers = function () { window._lmInputHandlersBound = true; };' +
      'window._lmEngineBootReady = true; window._lmStaticInitPending = true;' +
      'window.LM.init = function () { this._lmCursorInitState = "bound"; };' +
      'window._lmBootStatus = { stage: "loading", failed: 0, executionFailed: 0, optionalFailed: 0, reason: "" };' +
      'window.addEventListener("error", function (ev) {' +
      '  if (ev && ev.filename && /\\/LMexpress\\/t81\\/throws\\.js/.test(ev.filename)) {' +
      '    window._lmBootStatus.executionFailed = 1;' +
      '    window._lmBootStatus.stage = "failed";' +
      '    window._lmBootStatus.reason = "required-script-execution-failed";' +
      '  }' +
      '});' +
      '</script>' +
      '<script src="https://www.legendmod.ml/LMexpress/engine/core/boot/core-init.js"></script>' +
      '<script src="https://www.legendmod.ml/LMexpress/t81/throws.js" crossorigin="anonymous"></script>' +
      '<script>window.__inlineInitCalls = 1; if (window.thelegendmodproject) window.thelegendmodproject();</script>' +
      '</body></html>',
    routes: {
      '/LMexpress/engine/core/boot/core-init.js': { status: 200, body: read('LMexpress/engine/core/boot/core-init.js') },
      '/LMexpress/engine/ogario.v4.js': { status: 200, body: read('LMexpress/engine/ogario.v4.js') },
      '/LMexpress/t81/throws.js': { status: 200, body: 'throw new Error("t81 required script execution failure");' }
    },
    afterEval: '(function () {' +
      'if (window.thelegendmodproject) window.thelegendmodproject();' +
      'var s = document.createElement("script"); s.src = "https://www.legendmod.ml/LMexpress/engine/ogario.v4.js";' +
      '(document.head || document.documentElement).appendChild(s);' +
      '})()'
  });
  check('#81 c13 Chrome Case D: uncaught required script failure (executionFailed=1) blocks static entrypoint and ogario.v4.js',
    caseD.legend && caseD.inlineInit === 0 &&
    (caseD.requestedPaths || []).includes('/LMexpress/engine/ogario.v4.js') &&
    !(caseD.requestedPaths || []).some(p => p.startsWith('/LMexpress/engine/core/') && p !== '/LMexpress/engine/core/boot/core-init.js') &&
    !!caseD.bootObj && caseD.bootObj.initState === 'failed' &&
    caseD.conn === 0 && caseD.render === 0 &&
    (caseD.boot.states || []).map(x => x[0]).pop() !== 'READY', JSON.stringify(caseD));

  console.log(fail ? fail + ' agar.io loader checks FAILED' : 'all agar.io loader checks passed');
  process.exit(fail ? 1 : 0);
})().catch((e: unknown) => { console.log('FAIL harness', e instanceof Error ? e.message : String(e)); process.exit(1); });
