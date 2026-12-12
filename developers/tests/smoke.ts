// Smoke test: load play.html in headless Chrome with every request to
// jimboy3100.github.io / www.legendmod.ml served from the local repo.
// Usage: node smoke.js <repoDir> <outDir> [seconds] [url] [mobile]
// Env: SMOKE_LANG (browser language, default en-US), SMOKE_STORAGE (JSON of localStorage values set
// before the page runs), SMOKE_FIRSTRUN=1 (show the one-time language window; hidden otherwise).
// SMOKE_VIEWPORT=WxH (mobile only): another phone screen than the default 915x412, e.g. 640x360 or 412x915.
// SMOKE_SWAP='rel/path.js=C:/other/file.js;...': serve those repo files from other files (e.g. the previous
// version, to see a new probe fail there) without touching the checkout.
// SMOKE_BLOCK='fonts.googleapis.com,...': requests to those hosts fail at once, as if the host could not be
// reached (a test of the page's own styles does not then wait on a slow third-party stylesheet).
// SMOKE_PROBE_LIMIT=N: the probe may take N seconds; then result.json keeps the results so far
// (window.__lmProbeRes), timedOut names the probe that was running (console.debug('[lm-probe]', name)) and the exit code is 4.
// SMOKE_URL: the start page when no [url] argument is given (run.js passes its env on), e.g.
// https://www.legendmod.ml/play.html?renderer=canvas.
// SMOKE_CHROME_FLAGS='--disable-webgl --force-device-scale-factor=2': more Chrome command line flags
// (separated by spaces, each --name or --name=value), e.g. a device without WebGL or WebGL2.
// SMOKE_DPR=N (mobile only): the emulated device pixel ratio (default 2.6).
// SMOKE_REDUCED_MOTION=1: the page sees prefers-reduced-motion: reduce.
// result.json render: what draws the game (backend 'pixi-webgl', 'pixi-webgpu', 'pixi-canvas' or 'canvas'
// (the Canvas2D painters without PixiJS), as render-pixi-init.js _lmPixiBackendLabel decides it; 'webgl'
// only for a custom WebGL context, none since #74 R) when the probe starts and at the
// end, the frame counts by reason (GLW_IDS), whether the overlay canvas is on the page (overlayOnPage:
// never, PixiJS shows it), and every '[LM PixiJS]' console note (pixiFails: those of _lmPixiFail).
// Needs Node 22+ (global fetch and WebSocket) and Chrome/Chromium.
// Chrome: env CHROME_PATH, otherwise the usual install locations are tried.
// If <outDir>/probe.js exists it is evaluated in the page after [seconds]. A probe can send real mouse
// clicks / touch taps, touch swipes and pinches, key presses and screenshots of its own (<name>.png) with
// window.__lmInput (see Runtime.bindingCalled below).
// A machine-readable summary is written to <outDir>/result.json.
// On every exit (also a timeout, an error or a failed start) Chrome is ended with all its child processes
// and <outDir>/profile is removed; SMOKE_KEEP_PROFILE=1 keeps the profile (run.js --keep).
'use strict';
import cp = require('child_process');
import fs = require('fs');
import path = require('path');
import testChrome = require('./lib/testchrome');
/* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
import offline = require('./lib/offline');
import type NopresenceMod = require('./lib/nopresence');
const { spawn } = cp;
const guard = offline.guard('smoke');

interface MinimalWebSocket {
  onmessage: ((ev: { data: string }) => void) | null;
  onopen: (() => void) | null;
  send(data: string): void;
  close(): void;
}
interface MinimalWebSocketCtor {
  new (url: string): MinimalWebSocket;
}
interface CdpStackFrame {
  url: string;
  lineNumber: number;
}
interface CdpConsoleArg {
  value?: unknown;
  description?: string;
  type: string;
}
interface CdpExceptionDetails {
  text?: string;
  url?: string;
  lineNumber?: number;
  exception?: { description?: string };
}
interface CdpMessage {
  id?: number;
  method?: string;
  sessionId?: string;
  result?: Record<string, unknown>;
  error?: Record<string, unknown>;
  params?: {
    requestId?: string;
    request?: { url?: string };
    type?: string;
    args?: CdpConsoleArg[];
    stackTrace?: { callFrames: CdpStackFrame[] };
    exceptionDetails?: CdpExceptionDetails;
    name?: string;
    payload?: string;
    entry?: { level?: string; source?: string; text?: string; url?: string };
    url?: string;
    sessionId?: string;
    waitingForDebugger?: boolean;
  };
}
interface LmInputPayload {
  id?: unknown;
  type?: unknown;
  x?: unknown;
  y?: unknown;
  button?: unknown;
  alt?: unknown;
  ctrl?: unknown;
  shift?: unknown;
  key?: unknown;
  code?: unknown;
  keyCode?: unknown;
  text?: unknown;
  name?: unknown;
  width?: unknown;
  height?: unknown;
  dpr?: unknown;
  mobile?: unknown;
  path?: unknown;
  delay?: unknown;
  fail?: unknown;
  phase?: unknown;
  points?: unknown;
  dy?: unknown;
  scale?: unknown;
}
interface TimedOutState {
  probe: string;
  probeSecs: number;
  secs: number;
}

/* absolute at once: Chrome takes --user-data-dir=<outDir>/profile relative to its own start folder,
 * so a relative <outDir> gave 'chrome did not start (code 21)' (run.js passes absolute paths) */
const repo = process.argv[2] ? path.resolve(process.argv[2]) : '';
const out = process.argv[3] ? path.resolve(process.argv[3]) : '';
const secs = Number(process.argv[4] || 25);
const startUrl = process.argv[5] || process.env['SMOKE_URL'] || 'https://www.legendmod.ml/play.html';
const extraFlags = String(process.env['SMOKE_CHROME_FLAGS'] || '').split(/\s+/).filter(Boolean);
const badFlag = extraFlags.find(f => !/^--[a-z0-9][a-z0-9-]*(=\S*)?$/i.test(f));
if (badFlag) { console.log('SMOKE_CHROME_FLAGS: not a Chrome flag: ' + badFlag); process.exit(1); }
const mobile = process.argv[6] === 'mobile';
const swaps: Record<string, string> = {};
String(process.env['SMOKE_SWAP'] || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) swaps[p.slice(0, i).trim().replace(/^\//, '')] = p.slice(i + 1).trim(); });
/* routes set by a probe (__lmInput type 'route'): a repository file served late (delay ms) or failed */
const routes: Record<string, { delay: number; fail: boolean }> = {};
const blocked = String(process.env['SMOKE_BLOCK'] || '').split(',').map(h => h.trim().toLowerCase()).filter(h => /^[a-z0-9.-]+$/.test(h));
if (!repo || !out) { console.log('usage: node smoke.js <repoDir> <outDir> [seconds] [url] [mobile]'); process.exit(1); }
const WsCtor = (globalThis as unknown as { WebSocket?: MinimalWebSocketCtor }).WebSocket;
if (typeof fetch !== 'function' || typeof WsCtor !== 'function') { console.log('Node 22+ is required (global fetch and WebSocket)'); process.exit(1); }
function findChrome(): string | undefined {
  if (process.env['CHROME_PATH']) return process.env['CHROME_PATH'];
  const cands: string[] = [];
  if (process.platform === 'win32') {
    for (const base of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA'], 'C:/Program Files', 'C:/Program Files (x86)']) {
      if (base) cands.push(path.join(base, 'Google/Chrome/Application/chrome.exe'), path.join(base, 'Chromium/Application/chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    cands.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else {
    const dirs = (process.env['PATH'] || '').split(path.delimiter).concat(['/usr/bin', '/usr/local/bin', '/snap/bin']);
    for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) for (const d of dirs) if (d) cands.push(path.join(d, n));
  }
  return cands.find(f => { try { return fs.statSync(f).isFile(); } catch (_e) { return false; } });
}
const chrome = findChrome();
if (!chrome) { console.log('chrome not found: set CHROME_PATH'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const profile = path.join(out, 'profile');
/* --remote-debugging-port=0: Chrome takes a free port and writes it to DevToolsActivePort in this
 * run's own profile, so runs in parallel never talk to each other's Chrome (a random fixed port
 * could belong to another run's browser, whose pages load another checkout) */
const portFile = path.join(profile, 'DevToolsActivePort');
try { fs.rmSync(portFile, { force: true }); } catch (_e) { console.log('chrome did not start: the profile is in use by another Chrome (' + profile + ')'); process.exit(2); }

const types: Record<string, string> = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
  '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };

const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
  '--no-first-run', '--no-default-browser-check', '--window-size=1600,900', '--autoplay-policy=no-user-gesture-required',
  /* the browser language: English unless SMOKE_LANG says otherwise (the mod follows it when no language is chosen) */
  '--lang=' + (process.env['SMOKE_LANG'] || 'en-US'),
  ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] : []),
  ...guard.args, ...extraFlags, 'about:blank'], { stdio: 'ignore' });
proc.on('error', e => { console.log('chrome failed to start:', e.message); finish(2); });
let procExit: number | null = null;
proc.on('exit', c => { procExit = c; });
/* every way out ends this run's Chrome: proc.kill() ended only the browser process, and on Windows its
 * GPU, network, renderer and crashpad processes kept running and kept the profile (and its folder) */
let ws: MinimalWebSocket | null = null, finishing = false;
function finish(code: number): never {
  if (finishing) return process.exit(code);
  finishing = true;
  try { if (ws) ws.close(); } catch (_e) { }
  testChrome.cleanupProfile(profile, { pid: procExit === null ? proc.pid : 0, keep: process.env['SMOKE_KEEP_PROFILE'] === '1' });
  process.exit(code);
}
/* Ctrl+C, or the console closed */
(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const).forEach(s => { try { process.on(s, () => { console.log('smoke run stopped (' + s + ')'); finish(130); }); } catch (_e) { } });

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
let id = 0; const pending = new Map<number, (res: Record<string, unknown> | undefined) => void>(); const errors: string[] = []; const logs: string[] = [];
let served = 0; const missing: string[] = []; let probeValue: unknown;
const pixiNotes: string[] = [];
let renderAtProbe: unknown = null, renderAtEnd: unknown = null;
/* what draws the game now (result.json render; the label logic of render-pixi-init.js _lmPixiBackendLabel) */
const RENDER_EXPR = '(function () { try { var d = window.drawRender; if (!d) return null;' +
  ' var P = d._lmPixi || null;' +
  ' var act = !!(P && typeof d._lmPixiActive === "function" && d._lmPixiActive());' +
  ' var kind = P ? (typeof d._lmPixiBackendOf === "function" ? d._lmPixiBackendOf(P) : (P.backend || P.kind || "")) : "";' +
  ' var why = {}, n = d._lmGlWhyN, ids = d.GLW_IDS || []; if (n) for (var i = 0; i < n.length; i++) if (n[i]) why[ids[i] || ("#" + i)] = n[i];' +
  /* query: the page's own renderer choice (?renderer= or an old localStorage.lmRenderer: render-backend-pref.js
   * lmRenderBackendPref), '' none, null not read yet */
  ' var Q = typeof _lmRenderBackend === "object" && _lmRenderBackend ? _lmRenderBackend.page : undefined;' +
  ' return { backend: act ? "pixi-" + kind : (d.gl ? "webgl" : "canvas"), pixiState: P ? P.state || null : null, pixiKind: kind || null,' +
  ' rendererName: P && P.renderer && typeof P.renderer.name === "string" ? P.renderer.name : null, pixiErr: P && P.err ? String(P.err) : null,' +
  ' pixiOff: !!d._lmPixiOff, pixiStep: d._lmPixiStep || 0, gl2: d._lmGl2Has === undefined ? null : !!d._lmGl2Has,' +
  ' query: Q === undefined ? null : Q, dpr: window.devicePixelRatio, view: [innerWidth, innerHeight], overlayOnPage: !!(d.overlayCanvas && d.overlayCanvas.isConnected), why: why }; }' +
  ' catch (e) { return { error: String(e && e.message || e) }; } })()';
/* every repository file the page loaded (result.json servedPaths: runtime evidence for developers/audit/network.js) */
const servedPaths = new Set<string>();
/* console.debug('[lm-probe]', name) from the probe (run.js) starts the probe of that name ('' after
 * the last one): its time goes to probeTimes and <outDir>/progress.json names the running one */
let probeStart = 0, probeNow = { name: '', at: 0 }, timedOut: TimedOutState | null = null;
const probeTimes: Record<string, number> = {};
function probeMark(name: string): void {
  const now = Date.now();
  if (probeNow.name) probeTimes[probeNow.name] = Math.round((now - probeNow.at) / 100) / 10;
  probeNow = { name: name, at: now };
  try { fs.writeFileSync(path.join(out, 'progress.json'), JSON.stringify({ probe: name, at: now, start: probeStart, times: probeTimes })); } catch (_e) { }
}

(async () => {
  const chromeExe = chrome;
  void chromeExe;
  /* DevToolsActivePort: line 1 the port, line 2 the browser's own /devtools/browser/<id> path */
  let port = 0, browserPath = '', ver: { 'User-Agent'?: string; webSocketDebuggerUrl?: string } | undefined;
  for (let i = 0; i < 150 && !port && procExit === null; i++) {
    try { const l = fs.readFileSync(portFile, 'utf8').split(/\r?\n/); if (Number(l[0]) > 0 && l[1]) { port = Number(l[0]); browserPath = l[1].trim(); } } catch (_e) { }
    if (!port) await sleep(200);
  }
  if (!port) { console.log('chrome did not start' + (procExit !== null ? ' (it exited, code ' + procExit + ')' : ': no DevToolsActivePort in ' + profile)); finish(2); }
  /* a deadline, not a count of tries: on a loaded machine Chrome can write its port file well before
   * it answers on it (10 s of tries were not always enough) */
  for (const until = Date.now() + 30000; Date.now() < until && procExit === null;) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json() as { 'User-Agent'?: string; webSocketDebuggerUrl?: string }; break; } catch (_e) { await sleep(200); } }
  if (!ver) { console.log('chrome did not start: no answer on DevTools port ' + port); finish(2); }
  /* the browser on that port must be the one this run started, not another run's */
  if (!String(ver.webSocketDebuggerUrl || '').endsWith(browserPath)) { console.log('chrome did not start: DevTools port ' + port + ' belongs to another Chrome (' + ver.webSocketDebuggerUrl + ', expected ' + browserPath + ')'); finish(2); }
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json() as { type?: string; webSocketDebuggerUrl?: string }[];
  const page = targets.find(t => t.type === 'page');
  if (!page || !page.webSocketDebuggerUrl) { console.log('chrome did not start: no page target on DevTools port ' + port); finish(2); }
  const sock = new WsCtor(page.webSocketDebuggerUrl);
  ws = sock;
  const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown> | undefined> => new Promise(res => { const i = ++id; pending.set(i, res); sock.send(JSON.stringify(sessionId ? { id: i, method, params, sessionId } : { id: i, method, params })); });
  sock.onmessage = async (ev) => {
    const m = JSON.parse(ev.data) as CdpMessage;
    if (m.id && pending.has(m.id)) { const fn = pending.get(m.id); if (fn) fn(m.result || m.error); pending.delete(m.id); return; }
    guard.event(m);
    const params = m.params;
    if (!params) return;
    if (m.method === 'Fetch.requestPaused' && params.request && params.request.url && params.requestId) {
      const u = new URL(params.request.url);
      if (blocked.includes(u.hostname.toLowerCase())) { send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'ConnectionRefused' }); return; }
      let rel = decodeURIComponent(u.pathname.replace(/^\//, ''));
      if (rel === '') rel = 'index.html';
      const swap = swaps[rel];
      const route = routes[rel];
      if (route && route.fail) { send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'ConnectionRefused' }); return; }
      if (route && route.delay > 0) await sleep(route.delay);
      const file = swap || path.join(repo, rel);
      if ((u.hostname === 'jimboy3100.github.io' || u.hostname === 'www.legendmod.ml' || u.hostname === 'legendmod.ml') && fs.existsSync(file) && fs.statSync(file).isFile()) {
        served++;
        if (!swap) servedPaths.add(rel);
        let buf = fs.readFileSync(file);
        if (process.env['JQMIGRATE'] && rel.endsWith('lib/jquery-3.8.0.min.js')) buf = Buffer.concat([buf, Buffer.from('\n'), fs.readFileSync(process.env['JQMIGRATE'])]);
        const body = buf.toString('base64');
        const ct = types[path.extname(file).toLowerCase()] || 'application/octet-stream';
        send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: ct }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Cache-Control', value: 'no-store' }], body });
      } else {
        if (u.hostname === 'jimboy3100.github.io' || u.hostname === 'www.legendmod.ml') missing.push(u.pathname);
        send('Fetch.continueRequest', { requestId: params.requestId });
      }
    } else if (m.method === 'Runtime.exceptionThrown' && params.exceptionDetails) {
      const d = params.exceptionDetails;
      errors.push('EXC ' + ((d.exception && d.exception.description) || d.text || '').split('\n').slice(0, 3).join(' | ') + ' @' + (d.url || '').replace(/^https:\/\/[^/]+\//, '') + ':' + d.lineNumber);
    } else if (m.method === 'Runtime.consoleAPICalled' && params.type === 'debug' && params.args && params.args[0] && params.args[0].value === '[lm-probe]') {
      probeMark(String((params.args[1] && params.args[1].value) || ''));
    } else if (m.method === 'Runtime.consoleAPICalled' && params.type === 'warning' && params.args && params.args[0] && String(params.args[0].value || '').indexOf('JQMIGRATE') === 0) {
      const fr = params.stackTrace && params.stackTrace.callFrames.find(c => c.url.indexOf('jquery-3.8.0') < 0);
      errors.push('MIGRATE ' + String(params.args[0].value).slice(0, 200) + (fr ? ' @' + fr.url.replace(/^https:\/\/[^/]+\//, '') + ':' + fr.lineNumber : ''));
    } else if (m.method === 'Runtime.consoleAPICalled' && params.args && params.args[0] && String(params.args[0].value || '').indexOf('[LM PixiJS]') === 0 && params.type !== 'error') {
      /* the renderer's own notes (render-pixi-init.js: '[LM PixiJS] not available, ...' is _lmPixiFail) */
      pixiNotes.push(params.args.map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ').slice(0, 300));
    } else if (m.method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'assert') && params.args) {
      const txt = params.args.map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
      const fr = params.stackTrace && params.stackTrace.callFrames[0];
      errors.push('CONSOLE.ERROR ' + txt.slice(0, 300) + (fr ? ' @' + fr.url.replace(/^https:\/\/[^/]+\//, '') + ':' + fr.lineNumber : ''));
    } else if (m.method === 'Runtime.bindingCalled' && params.name === '__lmInput') {
      /* a probe asks for a real click or tap (trusted input, like a player's): window.__lmInput(JSON
       * { id, type: 'click' | 'tap', x, y }) in viewport pixels, or a real key press on the focused
       * element: { id, type: 'key', key, code, keyCode, shift }; window.__lmInputDone(id) is called after.
       * Also: { type: 'shot', name } (a screenshot to <outDir>/<name>.png), { type: 'viewport', width, height, dpr, mobile }
       * (another screen; mobile: touch and coarse pointer) { type: 'route', path, delay, fail } (a repository file served late or failed) and
       * { type: 'touch', phase, points: [{ x, y, id }] } (one phase of a multi-touch sequence).
       * A key with text: '3' types it. Held input: type 'keydown' / 'keyup' (one half of a key press; ctrl / alt / shift modifiers, also on mouse buttons),
       * 'move' { x, y }, 'mousedown' / 'mouseup' { x, y, button: 'left' | 'middle' | 'right' | 'back' | 'forward' } */
      let q: LmInputPayload | null = null;
      try { q = JSON.parse(params.payload || '') as LmInputPayload; } catch (_e) { }
      if (!q) return;
      const x = Number(q.x) || 0, y = Number(q.y) || 0;
      const BTN: Record<string, number> = { left: 1, right: 2, middle: 4, back: 8, forward: 16 };
      const btnKey = typeof q.button === 'string' && BTN[q.button] ? q.button : 'left';
      /* modifiers held with the input (a mouse button with Shift: Shift + left click) */
      const mods = (q.alt ? 1 : 0) | (q.ctrl ? 2 : 0) | (q.shift ? 8 : 0);
      if (q.type === 'shot') {
        /* a screenshot now: <outDir>/<name>.png (letters, digits, - and _ only) */
        const nm = String(q.name || 'shot').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
        const sh = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(15000)]) as { data?: string } | undefined;
        if (sh && sh.data) fs.writeFileSync(path.join(out, nm + '.png'), Buffer.from(sh.data, 'base64'));
      } else if (q.type === 'viewport') {
        /* another screen: width x height at dpr; mobile: touch, coarse pointer and no hover (a phone), else a desktop */
        const mob = !!q.mobile, w = Number(q.width) || 915, h = Number(q.height) || 412;
        await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(q.dpr) > 0 ? Number(q.dpr) : 1, mobile: mob,
          screenOrientation: { type: w >= h ? 'landscapePrimary' : 'portraitPrimary', angle: w >= h ? 90 : 0 } });
        await send('Emulation.setTouchEmulationEnabled', { enabled: mob, maxTouchPoints: mob ? 5 : 0 });
        await send('Emulation.setEmulatedMedia', { features: mob ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }]
          : [{ name: 'pointer', value: 'fine' }, { name: 'any-pointer', value: 'fine' }, { name: 'hover', value: 'hover' }, { name: 'any-hover', value: 'hover' }] });
      } else if (q.type === 'route') {
        /* a repository path (as served, e.g. LMexpress/modules/shop/shop.js) served after delay ms, or failed; delay 0 and no fail: normal again */
        const rp = String(q.path || '').replace(/^\//, '');
        if (rp) { if (q.fail || Number(q.delay) > 0) routes[rp] = { delay: Number(q.delay) || 0, fail: !!q.fail }; else delete routes[rp]; }
      } else if (q.type === 'key' || q.type === 'keydown' || q.type === 'keyup') {
        const k = { key: String(q.key || ''), code: String(q.code || q.key || ''), windowsVirtualKeyCode: Number(q.keyCode) || 0, nativeVirtualKeyCode: Number(q.keyCode) || 0, modifiers: mods };
        /* text: the key also types it into the focused field (a rawKeyDown types nothing) */
        if (q.type !== 'keyup') await send('Input.dispatchKeyEvent', Object.assign(q.text ? { type: 'keyDown', text: String(q.text), unmodifiedText: String(q.text) } : { type: 'rawKeyDown' }, k));
        if (q.type !== 'keydown') await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, k));
      } else if (q.type === 'move') {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      } else if (q.type === 'mousedown') {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: btnKey, buttons: BTN[btnKey], clickCount: 1, modifiers: mods });
      } else if (q.type === 'mouseup') {
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: btnKey, buttons: 0, clickCount: 1, modifiers: mods });
      } else if (q.type === 'touch') {
        /* a touch phase with several fingers (touchStart / touchMove / touchEnd / touchCancel), points [{ x, y, id }]:
         * a real multi-touch sequence, a finger held, or a touch that never ends */
        const ph = String(q.phase || ''), pts = Array.isArray(q.points) ? q.points as { x?: unknown; y?: unknown; id?: unknown }[] : [];
        if (/^touch(Start|Move|End|Cancel)$/.test(ph)) await send('Input.dispatchTouchEvent', { type: ph, touchPoints: pts.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0, id: Number(p.id) || 0 })) });
      } else if (q.type === 'tap') {
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else if (q.type === 'swipe' || q.type === 'pinch') {
        /* a touch gesture at x, y as trusted touch events (start, 10 moves 16 ms apart, end; the browser's own
         * synthesizeScrollGesture sent no touchmove in headless phone emulation): 'swipe' moves one finger up by dy
         * pixels (the content scrolls down), 'pinch' moves two fingers 60 px apart to scale times that (above 1: apart) */
        const steps = 10, dy = Number(q.dy) || 0, sc = Number(q.scale) > 0 ? Number(q.scale) : 1.5;
        const at = (k: number) => q.type === 'swipe' ? [{ x, y: y - dy * k / steps, id: 1 }]
          : [{ x: x - 30 * (1 + (sc - 1) * k / steps), y, id: 1 }, { x: x + 30 * (1 + (sc - 1) * k / steps), y, id: 2 }];
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
        for (let k = 1; k <= steps; k++) { await sleep(16); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(k) }); }
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      }
      send('Runtime.evaluate', { expression: 'window.__lmInputDone && window.__lmInputDone(' + JSON.stringify(String(q.id)) + ')' });
    } else if (m.method === 'Log.entryAdded' && params.entry && params.entry.level === 'error') {
      logs.push('LOG ' + params.entry.source + ' ' + (params.entry.text || '').slice(0, 200) + ' ' + (params.entry.url || ''));
    }
  };
  await new Promise<void>(r => { sock.onopen = r; });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Runtime.addBinding', { name: '__lmInput' });
  await send('Emulation.setUserAgentOverride', { userAgent: ver['User-Agent'] || '', acceptLanguage: process.env['SMOKE_LANG'] || 'en-US' });
  await send('Emulation.setLocaleOverride', { locale: process.env['SMOKE_LANG'] || 'en-US' });
  /* SMOKE_STORAGE='{"key":"value"}': localStorage set before the page's scripts run (only where it is empty) */
  if (process.env['SMOKE_STORAGE']) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { var o = ' + process.env['SMOKE_STORAGE'] + '; for (var k in o) if (localStorage.getItem(k) == null) localStorage.setItem(k, o[k]); } catch (e) { }' });
  /* like --no-first-run: the one-time language window stays away unless SMOKE_FIRSTRUN asks for it */
  if (!process.env['SMOKE_FIRSTRUN']) await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('lmLangAsked')) localStorage.setItem('lmLangAsked', '1'); } catch (e) { }" });
  /* no Player Monitor entry for this test browser (lib/nopresence.js) */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: (require('./lib/nopresence') as typeof NopresenceMod).source });
  await guard.install(send, { sessions: true });
  /* window.__lmScriptsDone[src]: every script element that has loaded or failed (a probe or run.js
   * waits for the module scripts the game adds after it started, a readiness signal of their own);
   * window.__lmScriptsAtDcl: the same at DOMContentLoaded, the scripts play.html's loading screen counted */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { var d = window.__lmScriptsDone = {}, f = function (e) { var t = e.target; if (t && t.tagName === 'SCRIPT' && t.src) d[t.src] = e.type; }; document.addEventListener('load', f, true); document.addEventListener('error', f, true); document.addEventListener('DOMContentLoaded', function () { window.__lmScriptsAtDcl = Object.assign({}, d); }, true); } catch (e) { }" });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*://jimboy3100.github.io/*' }, { urlPattern: '*://www.legendmod.ml/*' }, { urlPattern: '*://legendmod.ml/*' }]
    .concat(blocked.map(h => ({ urlPattern: '*://' + h + '/*' }))) });
  if (mobile) {
    const vp = /^(\d{3,4})x(\d{3,4})$/.exec(process.env['SMOKE_VIEWPORT'] || '');
    await send('Emulation.setDeviceMetricsOverride', { width: vp ? +vp[1] : 915, height: vp ? +vp[2] : 412, deviceScaleFactor: Number(process.env['SMOKE_DPR']) > 0 ? Number(process.env['SMOKE_DPR']) : 2.6, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  /* the emulated media: a phone's coarse pointer without hover; SMOKE_REDUCED_MOTION=1: prefers-reduced-motion */
  const media = (mobile ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }] : [])
    .concat(process.env['SMOKE_REDUCED_MOTION'] === '1' ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : []);
  if (media.length) await send('Emulation.setEmulatedMedia', { features: media });
  await send('Page.navigate', { url: startUrl });
  await sleep(secs * 1000);
  const renderNow = async (): Promise<unknown> => {
    const r = await Promise.race([send('Runtime.evaluate', { expression: RENDER_EXPR, returnByValue: true }), sleep(10000)]) as { result?: { value?: unknown } } | undefined;
    return r && r.result ? r.result.value : null;
  };
  renderAtProbe = await renderNow();
  // run optional probe expression
  const probeFile = path.join(out, 'probe.js');
  if (fs.existsSync(probeFile)) {
    probeStart = Date.now();
    /* SMOKE_PROBE_LIMIT (seconds, 0 = none): the probes stop there; the results so far
     * (window.__lmProbeRes, run.js) are kept and the probe that was running is named */
    const lim = Number(process.env['SMOKE_PROBE_LIMIT']) || 0;
    const ev = send('Runtime.evaluate', { expression: fs.readFileSync(probeFile, 'utf8'), awaitPromise: true, returnByValue: true });
    const r = await (lim > 0 ? Promise.race([ev, sleep(lim * 1000).then(() => 'timeout' as const)]) : ev);
    if (r === 'timeout') {
      const now = probeNow;
      timedOut = { probe: now.name, probeSecs: now.name ? Math.round((Date.now() - now.at) / 1000) : 0, secs: Math.round((Date.now() - probeStart) / 1000) };
      console.log('PROBE TIMEOUT after ' + timedOut.secs + ' s' + (now.name ? ', in ' + now.name + ' (for ' + timedOut.probeSecs + ' s)' : ''));
      const pr = await Promise.race([send('Runtime.evaluate', { expression: 'JSON.stringify(window.__lmProbeRes || null)', returnByValue: true }), sleep(10000)]) as { result?: { value?: unknown } } | undefined;
      probeValue = pr && pr.result && typeof pr.result.value === 'string' && pr.result.value !== 'null' ? pr.result.value : null;
    } else {
      const evRes = r as { result?: { value?: unknown }; exceptionDetails?: CdpExceptionDetails } | undefined;
      probeValue = evRes && evRes.result && evRes.result.value !== undefined ? evRes.result.value : evRes;
      /* a probe that threw: its Error comes back by value as {}, which said nothing; give its message */
      if (evRes && evRes.exceptionDetails) {
        const x = evRes.exceptionDetails;
        probeValue = { probeError: String((x.exception && x.exception.description) || x.text || 'exception').slice(0, 1000), line: x.lineNumber };
      }
      console.log('PROBE:', JSON.stringify(probeValue).slice(0, 4000));
      await sleep(1500);
    }
  }
  renderAtEnd = await renderNow();
  const shot = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(15000)]) as { data?: string } | undefined;
  if (shot && shot.data) fs.writeFileSync(path.join(out, 'shot.png'), Buffer.from(shot.data, 'base64'));
  console.log('served from repo:', served, ' missing on disk:', [...new Set(missing)].slice(0, 15).join(', '));
  console.log('errors:', errors.length);
  [...new Set(errors)].forEach(e => console.log('  ' + e));
  console.log(guard.summary());
  console.log('render:', JSON.stringify(renderAtEnd), ' PixiJS notes:', pixiNotes.length);
  console.log('log errors:', logs.length);
  [...new Set(logs)].slice(0, 25).forEach(e => console.log('  ' + e));
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ served, servedPaths: [...servedPaths].sort(), missing: [...new Set(missing)], errors: [...new Set(errors)], errorCount: errors.length,
    logErrors: [...new Set(logs)], logErrorCount: logs.length, offline: { on: !guard.online, nonLocalSockets: guard.nonLocalSockets() }, probe: probeValue === undefined ? null : probeValue, probeTimes, timedOut,
    render: { atProbe: renderAtProbe, atEnd: renderAtEnd, pixiNotes, pixiFails: pixiNotes.filter(t => t.indexOf('[LM PixiJS] not available') === 0).length, flags: extraFlags, url: startUrl } }, null, 2));
  finish(timedOut ? 4 : 0);
})().catch((e: unknown) => { console.log('harness error', e); finish(3); });
