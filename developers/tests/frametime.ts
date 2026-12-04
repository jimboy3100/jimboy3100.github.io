/* FPS and frame time on the stats line: the stats switch showStatsFPS shows 'FPS: 60' by default;
 * the option "Frame time in the FPS counter" (showStatsFrameTime, off by default, Settings > Stats,
 * dimmed while the FPS is off) shows the frame time in its place (e.g. 16.7 ms). A saved value of
 * it loads; settings saved without it keep the FPS; the Lab's key lmLab is left as it is. Uses the
 * real code of ogario/ogario.v4.js.
 * node developers/tests/frametime.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface DefaultMapSettings {
    showStatsFPS: boolean;
    showStatsFrameTime: boolean;
    showMass?: boolean;
    showStatsJitter?: boolean;
    [k: string]: unknown;
}

/* the shipped gameplay defaults */
const defs = vm.runInNewContext('(function(){' + cut('var defaultmapsettings = {', '\nvar ') + '; return defaultmapsettings; })()', { window: {}, navigator: { userAgent: '' } }) as DefaultMapSettings;
check('the stats item is on by default', defs.showStatsFPS === true);
check('frame time option: off by default (FPS shown)', defs.showStatsFrameTime === false);
check('Settings > Stats: a switch next to FPS', /"showStatsFPS", "showStatsFrameTime"[^\]]*\], "statsGroup"\)/.test(main));
check('dimmed while FPS is off', /showStatsFPS: \['showStatsFrameTime'[,\]]/.test(main));

function makeStorage() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, _map: m };
}
function load(stored: Record<string, unknown> | null, lab?: Record<string, unknown>) {
    const ls = makeStorage();
    if (stored) ls.setItem('ogarioSettings', JSON.stringify(stored));
    if (lab !== undefined) ls.setItem('lmLab', JSON.stringify(lab));
    const ms: DefaultMapSettings = Object.assign({}, defs);
    const ctx = {
        window: { localStorage: ls }, JSON, Object,
        defaultmapsettings: ms, defaultSettings: {}, ogario: {},
        readLocalStorageJSON: (k: string, d: unknown): unknown => { try { const v = ls.getItem(k); return v === null ? d : JSON.parse(v); } catch (_e) { return d; } },
        lmSettingValue: (k: string, v: unknown): unknown => (typeof v === typeof defs[k] ? v : undefined),
        lmStoredObjectView: vm.runInNewContext('(' + cut('function lmStoredObjectView(', '\n}') + '\n})'), lmFoldVideoVolume: () => false, lmFoldLegacySettings: () => false, lmRenderBackendNote: () => false, lmHudAdoptOld: () => false, lmEndPerfMode: () => false, lmSettingsUserView: () => ms, lmSettingsCommit: () => { }, _lmSettingsSeen: null
    };
    vm.createContext(ctx);
    const app = vm.runInContext('({\n' + cut('        loadSettings() {', '        exportSettings() {') + '\n})', ctx) as { loadSettings(): void };
    app.loadSettings();
    return { ms, ls };
}
let r = load({ showStatsFrameTime: true, showStatsFPS: false }, { v: 1, on: { frameTime: true } });
check('saved frame time value loads, other values too', r.ms.showStatsFrameTime === true && r.ms.showStatsFPS === false);
check('the Lab key is left as it is (the Lab is back)', r.ls.getItem('lmLab') === JSON.stringify({ v: 1, on: { frameTime: true } }));
r = load({ showMass: true });
check('settings saved without the option (never touched): FPS', r.ms.showStatsFrameTime === false && r.ms.showMass === true);
r = load(null);
check('no saved settings: FPS', r.ms.showStatsFrameTime === false && r.ms.showStatsFPS === true);

/* the stats line text (the real lines) */
const line = cut("                    if (defaultmapsettings.showStatsFrameTime)", '                    var activeSpect');
const stats = (on: boolean, fps: number): string => vm.runInNewContext('var t = ""; ' + line + '; t', { defaultmapsettings: { showStatsFrameTime: on }, drawRender: { fps } }) as string;
check('default: FPS: 60', stats(false, 60) === 'FPS: 60');
check('default: FPS: 144', stats(false, 144) === 'FPS: 144');
check('default before the first second is counted: FPS: 0', stats(false, 0) === 'FPS: 0');
check('frame time: 60 frames a second: 16.7 ms', stats(true, 60) === '16.7 ms');
check('frame time: 144 frames a second: 6.9 ms', stats(true, 144) === '6.9 ms');
check('frame time: 30 frames a second: 33.3 ms', stats(true, 30) === '33.3 ms');
check('frame time before the first second is counted: -- ms', stats(true, 0) === '-- ms');

/* countFps (the real method) counts the frames also with the FPS stat off: the merge timer beat
 * hint (anti.js celltimer) and the commander animation (60 / fps) read drawRender.fps */
{
    const cf = cut('        countFps(fake) {', "        //'renderFrame'").trim().replace(/,$/, '');
    let clock = 1000;
    const dr = vm.runInNewContext('({ fps: 0, renderedFrames: 0, fpsLastRequest: null, renderingDelay: 5, ' + cf + ' })', { defaultmapsettings: { showStatsFPS: false }, Date: { now: () => clock } }) as {
        fps: number; renderingDelay: number; countFps(): void;
    };
    for (let i = 0; i < 50; i++) { dr.countFps(); clock += 20; }
    dr.countFps();
    check('countFps counts with the FPS stat off (50 frames a second: fps 50)', dr.fps === 50 && dr.renderingDelay === 0);
}

/* the removed ping jitter option: the ping after the FPS is the plain value, an old saved
 * showStatsJitter is ignored, and the pong handler keeps no ping history any more */
/* #74 INV31-B: the ping reads the unit you control, resolved once per stats refresh (the real
 * controlledUnit line) before the stats line is built */
const pingLine = cut('                var controlledUnit = ', '\n') + '\n' + cut('                    var activeSpect', '                    /* [MB slot/players]');
const ping = (ms: Record<string, unknown>, p: number, ws?: string): string => vm.runInNewContext('var t = "FPS: 60"; ' + pingLine + '; t', { defaultmapsettings: ms, drawRender: { ping: p, _lmPingHist: [10, 90, 10, 90] }, window: {}, getActiveSpect: () => null, LM: { ws: ws || 'wss://live-arena-1.agar.io:443' } }) as string;
check('stats line: PING after the FPS, no +/- even with an old saved showStatsJitter', ping({ showStatsJitter: true }, 45) === 'FPS: 60 | PING: 45');
check('stats line: no PING before the first pong', ping({}, 0) === 'FPS: 60');
check('ping jitter: no default and no Settings > Stats switch', !('showStatsJitter' in defs) && !/showStatsJitter/.test(main));
r = load({ showStatsJitter: true, showMass: true });
check('ping jitter: an old saved value loads quietly and is not kept', !('showStatsJitter' in r.ms) && r.ms.showMass === true);
/* case 31 calls _lmProtoPong (#80 C4) with its pongField: the real case and the real method */
const pongCase = cut('                case 31:\n                    this._lmProtoPong(', '                    break;');
const pong = cut('        _lmProtoPong(pong) {', '        /* #80 C4: live configuration change');
/* the real method on LM, then the real case 31 called on LM with the packet R */
const pongRun = 'LM._lmProtoPong = ({' + pong.replace(/,\s*$/, '') + '})._lmProtoPong; (function (r) {' + pongCase.replace('case 31:', '') + '}).call(LM, R)';
/* the handler runs as a method of the main connection (unpackageMessage), with the real ping
 * table of world/native-proto.js. AP-03: a pong with a pingId is matched to its ping; one without is
 * taken only while exactly one ping waits, marked approximate (~ on the stats line) */
const actSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'native-proto.js'), 'utf8');
const tbl = actSrc.slice(actSrc.indexOf('function lmNativePingSent('), actSrc.indexOf('window.lmNativePongRtt = lmNativePongRtt;'));
interface PongDr {
    ping?: number;
    pingApprox?: boolean;
    pingAt?: number;
}
const runPong = (pongField: Record<string, unknown>, waiting: number[]): PongDr => {
  const dr: PongDr = {}, lm = { ws: 'wss://live-arena-1.agar.io:443', _connectSeq: 1, socket: {} };
  const win = { agarpingstarted: Date.now() - 40, legendmod: lm };
  const c: {
      window: typeof win; drawRender: PongDr; Date: DateConstructor; performance: typeof performance;
      Object: ObjectConstructor; Math: Math; Number: NumberConstructor;
      LM: typeof lm; R: { uncompressedData: { pongField: Record<string, unknown> } };
      lmNativePingSent?: (lmArg: unknown, id: number, at: number) => void;
  } = { window: win, drawRender: dr, Date, performance, Object, Math, Number, LM: lm, R: { uncompressedData: { pongField } } };
  vm.createContext(c);
  vm.runInContext(tbl + ';window.lmNativePongRtt = lmNativePongRtt;', c);
  const now = performance.now();
  waiting.forEach((id, i) => c.lmNativePingSent!(lm, id, now - 40 - i));
  vm.runInContext(pongRun, c);
  return dr;
};
const dr = runPong({ pingId: 7 }, [7]);
check('pong with its pingId: the matched round trip, keeps no history', !!dr.ping && dr.ping >= 40 && dr.ping < 1000 && dr.pingApprox === false && !!dr.pingAt && dr.pingAt > 0 && !('_lmPingHist' in dr));
const drA = runPong({}, [7]);
check('pong without id, one ping waiting: approximate ping', !!drA.ping && drA.ping >= 40 && drA.ping < 1000 && drA.pingApprox === true);
check('pong without id, two pings waiting: no ping', !('ping' in runPong({}, [7, 8])));
check('pong without id, no ping waiting: no ping (no estimate from the last ping time)', !('ping' in runPong({}, [])));
check('stats line: ~ before an approximate ping', vm.runInNewContext('var t = "FPS: 60"; ' + pingLine + '; t', { defaultmapsettings: {}, drawRender: { ping: 45, pingApprox: true }, window: {}, getActiveSpect: () => null, LM: { ws: 'wss://live-arena-1.agar.io:443' } }) === 'FPS: 60 | PING: ~45');
/* a stale ping: ReqPing goes out every 3000 ms (the agar.io adapter's pingInterval,
 * core/protocols/agario.js), so a value measured (pingAt) more than 9000 ms ago, three pongs
 * missed in a row, gets a ? */
const NOW = 600000; /* the page clock 10 minutes after load (the test process just started) */
const pingAt = (d: PongDr, spect?: { ping: number }): string => vm.runInNewContext('var t = "FPS: 60"; ' + pingLine + '; t', { defaultmapsettings: {}, drawRender: d, window: { multiboxPlayerEnabled: spect ? 2 : 0 }, spects: [], getActiveSpect: () => spect || null, performance: { now: () => NOW }, LM: { ws: 'wss://live-arena-1.agar.io:443' } }) as string;
const agarioSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'protocols', 'agario.js'), 'utf8');
check('stale ping threshold: three ReqPing intervals', /conn\.pingInterval = setInterval\(ReqPing, 3000\)/.test(agarioSrc) && /performance\.now\(\) - drawRender\.pingAt > 9000/.test(pingLine));
check('stats line: a fresh ping as it is', pingAt({ ping: 45, pingAt: NOW - 2000 }) === 'FPS: 60 | PING: 45');
check('stats line: a ping just under the threshold as it is', pingAt({ ping: 45, pingAt: NOW - 8500 }) === 'FPS: 60 | PING: 45');
check('stats line: a ping older than 9 s gets ?', pingAt({ ping: 45, pingAt: NOW - 9500 }) === 'FPS: 60 | PING: 45?');
check('stats line: approximate and stale: ~ and ?', pingAt({ ping: 45, pingApprox: true, pingAt: NOW - 20000 }) === 'FPS: 60 | PING: ~45?');
check('stats line: approximate and fresh: ~ only', pingAt({ ping: 45, pingApprox: true, pingAt: NOW - 100 }) === 'FPS: 60 | PING: ~45');
check('stats line: no measurement time yet: as before', pingAt({ ping: 45 }) === 'FPS: 60 | PING: 45' && pingAt({ ping: 0, pingAt: NOW - 20000 }) === 'FPS: 60');
check('stats line: a multibox unit own ping is not marked by the main ping time', pingAt({ ping: 45, pingAt: NOW - 20000 }, { ping: 60 }) === 'FPS: 60 | PING: 60');
/* replay playback (the replay socket, Replay Studio): the recorded pongs answer pings sent long
 * before (the stats line read PING: 31349), so it shows no ping, and a recorded pong leaves the
 * live ping as it was */
check('replay playing: no PING on the stats line', ping({}, 31349, 'wss://imsolo.pro.replay:2000') === 'FPS: 60');
check('live server again: the PING is back', ping({}, 45, 'wss://live-arena-1.agar.io:443') === 'FPS: 60 | PING: 45');
/* the main connection (window.legendmod) with a round trip of 31349 ms: kept on the replay socket only */
const recordedPong = (ws: string): { ping: number } => {
    const d = { ping: 45 }, lm = { ws };
    vm.runInNewContext(pongRun, { window: { legendmod: lm, lmNativePongRtt: () => 31349 }, drawRender: d, performance, Math, LM: lm, R: { uncompressedData: { pongField: {} } } });
    return d;
};
check('replay playing: a recorded pong keeps the live ping', recordedPong('wss://imsolo.pro.replay:2000').ping === 45 && recordedPong('wss://live-arena-1.agar.io:443').ping === 31349);

console.log(fail ? fail + ' FAILED' : 'all frame time checks passed');
process.exit(fail ? 1 : 0);
