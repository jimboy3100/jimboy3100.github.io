/* Test browsers send no Player Monitor presence (lib/nopresence.js): the page script every Chrome test
 * harness installs drops the "update_details" messages to wss://api.legendmod.ml/lm-ws (nick, server,
 * playing) and passes everything else (lm-ws search and pong, other sockets, the game's binary packets).
 * And they reach no live server at all (lib/offline.js): every Chrome test starts its browser with the
 * offline guard's flags, and the page script opens a non-local WebSocket as a dead local one.
 * node developers/tests/nopresence.js   (no browser, well under a second) */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const here = __dirname;

let failed = 0;
const check = (name, ok, more) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !more ? '' : ': ' + more)); if (!ok) failed++; };

/* the real page script, run on a WebSocket whose send records what reaches the network */
const sent = [];
function FakeSocket(url) { this.url = url; }
FakeSocket.prototype.send = function (d) { sent.push([this.url, d]); };
const ctx = vm.createContext({ WebSocket: FakeSocket, JSON });
vm.runInContext(require('./lib/nopresence').source, ctx);
const ws = (url, d) => { sent.length = 0; new FakeSocket(url).send(d); return sent.length; };
const lm = 'wss://api.legendmod.ml/lm-ws';
const details = JSON.stringify({ id: 'lm-x', type: 'update_details', data: { nickname: 'Profile #1', server: 'live-arena-ffa.legendmod.ml:8080.agar.io&r=Private&m=5001', isPlaying: true } });

check('update_details to lm-ws is dropped', ws(lm, details) === 0);
check('update_details to lm-ws over ws:// / other case is dropped', ws('WSS://API.legendmod.ml/lm-ws/', details) === 0);
check('lm-ws server list search still sent', ws(lm, JSON.stringify({ type: 'search', data: '' })) === 1);
check('lm-ws pong still sent', ws(lm, JSON.stringify({ type: 'pong' })) === 1);
check('a nick containing "update_details" in another message still sent', ws(lm, JSON.stringify({ type: 'search', data: 'update_details' })) === 1);
check('non-JSON text to lm-ws still sent', ws(lm, 'update_details{') === 1);
check('update_details to another server still sent', ws('wss://ffa.legendmod.ml:8080', details) === 1);
check('binary game packets still sent', ws('wss://ffa.legendmod.ml:8080', new Uint8Array([254, 6, 0, 0, 0])) === 1 && ws(lm, new Uint8Array([1])) === 1);

/* every harness that opens a Legend Mod page installs it before the page loads */
const harnesses = ['smoke.js', 'lib/bench-client.js', 'agarloader.js'];
for (const f of harnesses) {
  const src = fs.readFileSync(path.join(here, f), 'utf8');
  const at = src.search(/addScriptToEvaluateOnNewDocument', \{ source: require\('\.\/(lib\/)?nopresence'\)\.source \}/);
  const nav = src.indexOf("Page.navigate'", at);
  check(f + ' installs it before navigating', at >= 0 && nav > at);
}

/* the offline guard (lib/offline.js): its page script on a WebSocket that records the URL it really opens */
const offline = require('./lib/offline');
const opened = [], refused = [];
function RealSocket(url) { this.url = url; opened.push(url); }
RealSocket.OPEN = 1;
const win = { WebSocket: RealSocket, location: { href: 'https://www.legendmod.ml/play.html' }, __lmOfflineWs: (u) => refused.push(u) };
vm.runInContext(offline.PAGE_SOURCE, vm.createContext(Object.assign(win, { window: win, URL })));
const open = (url) => { opened.length = 0; const w = new win.WebSocket(url); return [opened[0], w instanceof RealSocket]; };
for (const u of ['wss://ffa.legendmod.ml:8080', 'wss://api.legendmod.ml/lm-ws', 'wss://chat.delt.io/ws', 'ws://188.245.107.158:5001', 'wss://live-arena-1.agar.io:443'])
    check('offline guard: ' + u + ' opens the dead local socket instead', open(u)[0] === 'ws://127.0.0.1:9/lm-offline' && refused[refused.length - 1] === u);
check('offline guard: local sockets open as they are', open('ws://127.0.0.1:8090/x')[0] === 'ws://127.0.0.1:8090/x' && open('ws://localhost:5001')[0] === 'ws://localhost:5001');
check('offline guard: a URL that does not parse goes on as it is (WebSocket throws its SyntaxError)', open('wss://ffa.legendmod.ml:8080gendmod.ml/el-teams')[0] === 'wss://ffa.legendmod.ml:8080gendmod.ml/el-teams');
check('offline guard: the socket is still a WebSocket (instanceof, constants)', open('wss://ffa.legendmod.ml:8080')[1] && win.WebSocket.OPEN === 1);
const args = offline.chromeArgs().join(' ');
check('offline guard: Chrome flags send everything but local hosts and the CDNs to a dead proxy and resolve no other host',
    /--proxy-server=http:\/\/lm-offline\.invalid:9/.test(args) && /--host-resolver-rules=MAP \* ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127\.0\.0\.1/.test(args) &&
    !/legendmod|delt\.io|agar\.io|miniclip/.test(args), args);
const { execFileSync } = require('child_process');
const onlineArgs = execFileSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./lib/offline').chromeArgs()))"], { cwd: here, env: Object.assign({}, process.env, { LM_TEST_ONLINE: '1' }), encoding: 'utf8' });
check('offline guard: LM_TEST_ONLINE=1 turns it off', onlineArgs === '[]', onlineArgs);
/* every file that starts a Chrome passes the guard's flags */
const launchers = ['smoke.js', 'lib/bench-client.js', 'agarloader.js', 'glbatch.js', 'skinbanks.js', 'skinqueue.js', 'cellcolors.js', 'menuhudtaps.js', 'dlphones.js', '../audit/perceptual.js'];
for (const f of launchers) {
    const src = fs.readFileSync(path.join(here, f), 'utf8');
    check(f + ' starts its Chrome with the offline guard', /\.\.\.guard\.args|offline'\)\.chromeArgs\(\)/.test(src) && /--headless/.test(src));
}

console.log(failed ? failed + ' FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
