/* Test browsers send no Player Monitor presence (lib/nopresence.js): the page script every Chrome test
 * harness installs drops the "update_details" messages to wss://api.legendmod.ml/lm-ws (nick, server,
 * playing) and passes everything else (lm-ws search and pong, other sockets, the game's binary packets).
 * And they reach no live server at all (lib/offline.js): every Chrome test starts its browser with the
 * offline guard's flags, and the page script opens a non-local WebSocket as a dead local one.
 * node developers/tests/nopresence.js   (no browser, well under a second) */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import nopresence = require('./lib/nopresence');
import offline = require('./lib/offline');

const { execFileSync } = cp;
const here = __dirname;

interface FakeSocketInstance {
    url: string;
    send?(d: unknown): void;
}
interface FakeSocketCtor {
    new (url: string): FakeSocketInstance;
    prototype: { send?: (this: FakeSocketInstance, d: unknown) => void };
}
interface RealSocketCtor {
    new (url: string): { url: string };
    OPEN: number;
}
interface OfflineWindow {
    WebSocket: RealSocketCtor;
    location: { href: string };
    __lmOfflineWs: (u: string) => number;
}

let failed = 0;
const check = (name: string, ok: boolean, more?: string): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !more ? '' : ': ' + more)); if (!ok) failed++; };

/* the real page script, run on a WebSocket whose send records what reaches the network */
const sent: Array<[string, unknown]> = [];
const FakeSocket = function (this: FakeSocketInstance, url: string) { this.url = url; } as unknown as FakeSocketCtor;
FakeSocket.prototype.send = function (this: FakeSocketInstance, d: unknown): void { sent.push([this.url, d]); };
const ctx = vm.createContext({ WebSocket: FakeSocket, JSON });
vm.runInContext(nopresence.source, ctx);
const ws = (url: string, d: unknown): number => { sent.length = 0; new FakeSocket(url).send!(d); return sent.length; };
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
    const at = src.search(/addScriptToEvaluateOnNewDocument['"]\s*,\s*\{\s*source:\s*(?:\(\s*)?require\(['"]\.\/(?:lib\/)?nopresence['"]\)(?:\s*\))?\.source\s*\}/);
    const nav = at >= 0 ? src.slice(at).search(/['"]Page\.navigate['"]/) : -1;
    check(f + ' installs it before navigating', at >= 0 && nav > 0);
}

/* the offline guard (lib/offline.js): its page script on a WebSocket that records the URL it really opens */
const opened: string[] = [], refused: string[] = [];
const RealSocket = function (this: { url: string }, url: string) { this.url = url; opened.push(url); } as unknown as RealSocketCtor;
RealSocket.OPEN = 1;
const win: OfflineWindow = { WebSocket: RealSocket, location: { href: 'https://www.legendmod.ml/play.html' }, __lmOfflineWs: (u) => refused.push(u) };
vm.runInContext(offline.PAGE_SOURCE, vm.createContext(Object.assign(win, { window: win, URL })));
const open = (url: string): [string, boolean] => { opened.length = 0; const w = new win.WebSocket(url); return [opened[0], w instanceof RealSocket]; };
for (const u of ['wss://ffa.legendmod.ml:8080', 'wss://api.legendmod.ml/lm-ws', 'wss://chat.delt.io/ws', 'ws://188.245.107.158:5001', 'wss://live-arena-1.agar.io:443'])
    check('offline guard: ' + u + ' opens the dead local socket instead', open(u)[0] === 'ws://127.0.0.1:9/lm-offline' && refused[refused.length - 1] === u);
check('offline guard: local sockets open as they are', open('ws://127.0.0.1:8090/x')[0] === 'ws://127.0.0.1:8090/x' && open('ws://localhost:5001')[0] === 'ws://localhost:5001');
check('offline guard: a URL that does not parse goes on as it is (WebSocket throws its SyntaxError)', open('wss://ffa.legendmod.ml:8080gendmod.ml/el-teams')[0] === 'wss://ffa.legendmod.ml:8080gendmod.ml/el-teams');
check('offline guard: the socket is still a WebSocket (instanceof, constants)', open('wss://ffa.legendmod.ml:8080')[1] && win.WebSocket.OPEN === 1);
const args = offline.chromeArgs().join(' ');
check('offline guard: Chrome flags send everything but local hosts and the CDNs to a dead proxy and resolve no other host',
    /--proxy-server=http:\/\/lm-offline\.invalid:9/.test(args) && /--host-resolver-rules=MAP \* ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127\.0\.0\.1/.test(args) &&
    !/legendmod|delt\.io|agar\.io|miniclip/.test(args), args);
const onlineArgs = execFileSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./lib/offline').chromeArgs()))"], { cwd: here, env: Object.assign({}, process.env, { LM_TEST_ONLINE: '1' }), encoding: 'utf8' });
check('offline guard: LM_TEST_ONLINE=1 turns it off', onlineArgs === '[]', onlineArgs);
/* every file of developers/ that starts a Chrome (it names a DevTools port or --dump-dom) passes the guard's
 * flags in the argument list of each Chrome it starts, and one that navigates installs the guard first */
const devDir = path.resolve(here, '..');
const LAUNCH = /--remote-debugging-port|--dump-dom/;
const SELF = new Set([__filename, path.join(here, 'lib', 'offline.js')].map((p) => path.resolve(p)));
const launchers: string[] = [];
(function walk(dir: string): void {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'node_modules' && !(dir === here && e.name === 'out')) walk(p); }
        else if (/\.(c|m)?js$/.test(e.name) && !SELF.has(path.resolve(p)) && LAUNCH.test(fs.readFileSync(p, 'utf8'))) launchers.push(p);
    }
})(devDir);
/* the text from an opening bracket at i to its match (strings, template strings and comments skipped) */
function bracketed(src: string, i: number): string {
    const open = src[i];
    const closeMap: Record<string, string> = { '[': ']', '(': ')', '{': '}' };
    const close = closeMap[open];
    let depth = 0;
    for (let j = i; j < src.length; j++) {
        const c = src[j];
        if (c === '"' || c === "'" || c === '`') { for (j++; j < src.length && src[j] !== c; j++) if (src[j] === '\\') j++; continue; }
        if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); if (j < 0) break; continue; }
        if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 1; if (j <= 0) break; continue; }
        if (c === open) depth++;
        else if (c === close && --depth === 0) return src.slice(i, j + 1);
    }
    return '';
}
const GUARD_ARGS = /\.\.\.(guard\.args|require\(['"][^'"]*offline(\.js)?['"]\)\.chromeArgs\(\)|offline\.chromeArgs\(\))/;
check('the Chrome launchers of developers/ are found', launchers.length >= 10, launchers.length + ' files');
for (const p of launchers) {
    const f = path.relative(here, p).replace(/\\/g, '/');
    const src = fs.readFileSync(p, 'utf8');
    /* each Chrome start: spawn / execFile(Sync)(<binary>, <args>) whose args name --headless or a launch flag */
    const starts: string[] = [];
    const call = /\b(spawn|spawnSync|execFile|execFileSync)\(\s*([^,()[\]]+?|[\w.]+\(\))\s*,\s*/g;
    let m: RegExpExecArray | null;
    while ((m = call.exec(src))) {
        const at = m.index + m[0].length;
        let argText = '';
        if (src[at] === '[') argText = bracketed(src, at);
        else {
            /* a variable: its array literal and what is pushed onto it */
            const id = (/^[A-Za-z_$][\w$]*/.exec(src.slice(at)) || [''])[0];
            if (!id) continue;
            const decl = new RegExp('\\b' + id + '\\s*=\\s*\\[').exec(src);
            if (decl) argText += bracketed(src, decl.index + decl[0].length - 1);
            const push = new RegExp('\\b' + id + '\\.push\\(', 'g');
            let q: RegExpExecArray | null;
            while ((q = push.exec(src))) argText += bracketed(src, q.index + q[0].length - 1);
        }
        if (/--headless|--remote-debugging-port|--dump-dom/.test(argText)) starts.push(argText);
    }
    check(f + ' starts its Chrome with the offline guard (in the argument list of each start)',
        starts.length > 0 && starts.every((a) => GUARD_ARGS.test(a)), starts.length ? 'a start without the guard flags' : 'no Chrome start found');
    const usesGuard = /\.\.\.guard\.args/.test(starts.join(' '));
    if (usesGuard) check(f + ': its guard is lib/offline.js', /\bguard\s*=\s*(require\(['"][^'"]*offline(\.js)?['"]\)|offline)\.guard\(/.test(src));
    const nav = src.search(/['"]Page\.navigate['"]/);
    if (nav >= 0) {
        const inst = src.search(/\bguard\.install\(/);
        check(f + ' installs the offline guard before it navigates', inst >= 0 && inst < nav, inst < 0 ? 'no guard.install' : 'guard.install after the first Page.navigate');
    }
}

console.log(failed ? failed + ' FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
