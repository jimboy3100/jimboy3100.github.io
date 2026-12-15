/* Music FX end-to-end check and measurement (#243 MFX-R05; modules/musicfx.js). Not part of the game.
 *
 *   node developers/bench/musicfx.js [--repo DIR] [--label NAME] [--out FILE] [--warm MS] [--measure MS] [--quick]
 *
 * One headless Chrome under the repository's offline guard (developers/tests/lib/offline.js) plays play.html
 * with every www.legendmod.ml file served from --repo (as developers/tests/lib/bench-client.js does). The
 * station is a local stand-in: every radio.enzonic.com request is answered by this driver (Fetch.fulfillRequest)
 * and never reaches the network: /api/now-playing with a 45 s track, /audio/lm-bench-synth.m4a with a WAV this
 * driver synthesises (a 120 BPM kick, pad chords and off-beat noise; no music file is read or kept). Nothing
 * else is answered: no game server, relay or other host is reachable.
 *
 * The real client does the work: Music FX switched on by its switch, its own <audio> element, analyser and
 * pooled ring points, application.sendAgileCommand(17, ...) (captured here, not sent), the receive path of a
 * teammate through application.readAgileCommand with a verified identity, as the Agile relay delivers it.
 *  1. desktop (1600x900, PixiJS as the page picks it, unthrottled frames as bench-client.js): the bench scenes
 *     b400-f10000-s16-fullmap-ids (Full Map, 16 tiles) and b1000-f10000-s6 (6 multibox players), each Music FX
 *     off, on, on, off (A B B A, lib/bench-scene.js LMBenchDense.run): frame p50/p95/p99/max, render p95, heap
 *     before / after the window and after a forced collection, the effect's own draw time and points, packets;
 *  2. teardown after the switch goes off: state, timers, element, audio requests, the shared AudioContext;
 *  3. Director: the Full Map scene spectated, the Spectator Director's auto camera and broadcast HUD on, a
 *     teammate's packets (those of step 1) received: its effect drawn without any audio, faded when they stop;
 *  4. Replay: a recording made of a bench scene's packets, joined through Replay Studio (window.lmReplayStudio('watch'))
 *     while the radio plays: shown and hidden, the radio plays on, watched by the maintenance tick, with nothing drawn,
 *     no analyser read and no packet; after Back to game and a bench scene the effect is drawn again (MFX-R19);
 *  5. phone (915x412 at DPR 2, mobile, touch, coarse pointer, no hover): b100-f2000-s1 with Music FX on, then off.
 * Writes developers/tests/out/musicfx-<label>.json (or --out FILE) and screenshots next to it; exit 1 when a check
 * fails. Takes about 4 minutes. A Chrome test: not for every change (AGENTS.md); take the Chrome lock first. */
'use strict';
import fs = require('fs');
import os = require('os');
import path = require('path');
import cp = require('child_process');

interface CdpParams {
    requestId?: string;
    request?: { url?: string; method?: string; headers?: Record<string, string> };
    exceptionDetails?: { text?: string; exception?: { description?: string } };
    type?: string;
    args?: { value?: unknown; description?: string }[];
    payload?: string;
    name?: string;
}
interface CdpMsg { id?: number; method?: string; sessionId?: string; params?: CdpParams; result?: Record<string, unknown>; error?: Record<string, unknown> }
interface OfflineGuard {
    args: string[];
    install(send: SendFn, opts?: { sessions?: boolean }): Promise<void>;
    event(m: CdpMsg): void;
    nonLocalSockets(): string[];
    summary(): string;
}
type SendFn = (method: string, params?: Record<string, unknown>, sessionId?: string) => Promise<Record<string, unknown> | undefined>;
interface MiniWs { send(s: string): void; close(): void; onopen: (() => void) | null; onmessage: ((ev: { data: string }) => void) | null }
type MiniWsCtor = new (url: string) => MiniWs;
interface Dist { n: number; mean: number; p50: number; p95: number; p99: number; max: number }
interface SceneRun { error?: string; fps?: number; frames?: number; frameMs?: Dist; renderMs?: Dist; backend?: string; errors?: number; heapMB?: { before: number | null; after: number | null }; world?: { own: number; unitOwn: number } }
interface MfxStats { state: string; ownPoints: number; remotePoints: number; remotes: number; frames: number; reads: number; sent: number; last: string; level: number; decoders: number; drawMs: Dist }

const offline = require('../tests/lib/offline.js') as { guard(name: string): OfflineGuard };
const testChrome = require('../tests/lib/testchrome.js') as { cleanupProfile(profile: string, opts?: { pid?: number }): boolean };
const nopresence = require('../tests/lib/nopresence.js') as { source: string };

const argv = process.argv.slice(2);
const opt = (k: string, d: string): string => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? String(argv[i + 1]) : d; };
const QUICK = argv.includes('--quick');
const repo = path.resolve(opt('--repo', path.join(__dirname, '../..')));
const label = opt('--label', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
const outFile = path.resolve(opt('--out', path.join(__dirname, '../tests/out/musicfx-' + label + '.json')));
const shotDir = path.join(path.dirname(outFile), 'musicfx-' + label);
const WARM = +opt('--warm', QUICK ? '800' : '2000'), MEASURE = +opt('--measure', QUICK ? '2500' : '6000');
const benchSrc = fs.readFileSync(path.join(repo, 'developers/tests/lib/bench-scene.js'), 'utf8');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const SCENES = {
    fullmap: { name: 'b400-f10000-s16-fullmap-ids', bodies: 400, food: 10000, sockets: 16, jelly: true, labels: true, layout: 'fullmap', sizeMul: 1, seed: 4242, socketIds: true, bots: 0, botSkins: true },
    mb6: { name: 'b1000-f10000-s6', bodies: 1000, food: 10000, sockets: 6, jelly: true, labels: true, layout: 'spread', sizeMul: 1, seed: 4242, socketIds: false, bots: 0, botSkins: true },
    spec: { name: 'b400-f10000-s16-fullmap-ids-spec', bodies: 400, food: 10000, sockets: 16, jelly: false, labels: true, layout: 'fullmap', sizeMul: 1, seed: 4242, socketIds: true, bots: 0, botSkins: true, spectate: true },
    phone: { name: 'b100-f2000-s1', bodies: 100, food: 2000, sockets: 1, jelly: true, labels: true, layout: 'spread', sizeMul: 1, seed: 4242, socketIds: false, bots: 0, botSkins: true }
};

/* ---------------- the stand-in station ---------------- */
const TRACK_MS = 45000, RATE = 44100;
const AUDIO_URL = 'https://radio.enzonic.com/audio/lm-bench-synth.m4a';
/* 8-bit mono PCM: a 120 BPM kick, pad chords changing every bar and off-beat noise (all bands of the analyser move) */
function synthWav(ms: number): Buffer {
    const n = Math.round(ms / 1000 * RATE), data = Buffer.alloc(44 + n);
    let seed = 4242;
    const rnd = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
    const beat = 0.5, chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 311.1]];
    let kickPh = 0;
    for (let i = 0; i < n; i++) {
        const t = i / RATE, tb = t % beat, th = (t + beat / 2) % beat, bar = Math.floor(t / (beat * 4)) % chords.length;
        kickPh += 2 * Math.PI * (45 + 110 * Math.exp(-tb * 28)) / RATE;
        const kick = Math.exp(-tb * 9) * Math.sin(kickPh);
        const ch = chords[bar]!, sw = 0.55 + 0.45 * Math.sin(2 * Math.PI * t / 7);
        let pad = 0;
        for (let k = 0; k < ch.length; k++) pad += Math.sin(2 * Math.PI * ch[k]! * t) + 0.5 * Math.sin(2 * Math.PI * ch[k]! * 4 * t) + 0.25 * Math.sin(2 * Math.PI * ch[k]! * 16 * t);
        const hat = th < 0.06 ? (rnd() * 2 - 1) * Math.exp(-th * 60) : 0;
        const s = 0.55 * kick + 0.12 * sw * pad + 0.3 * hat;
        data[44 + i] = Math.max(0, Math.min(255, Math.round(128 + 120 * Math.max(-1, Math.min(1, s)))));
    }
    data.write('RIFF', 0); data.writeUInt32LE(36 + n, 4); data.write('WAVE', 8); data.write('fmt ', 12);
    data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(RATE, 24);
    data.writeUInt32LE(RATE, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34); data.write('data', 36); data.writeUInt32LE(n, 40);
    return data;
}
const WAV = synthWav(TRACK_MS);
const stationT0 = Date.now();
const station = { nowPlaying: 0, audio: 0, audioBytes: 0, other: 0, audioAfterStop: 0 };
function nowPlaying(): string {
    const now = Date.now(), k = Math.floor((now - stationT0) / TRACK_MS), pos = (now - stationT0) % TRACK_MS;
    return JSON.stringify({ serverTime: now, now: {
        slug: 'lm-bench-synth-' + (k % 2 ? 'b' : 'a'), title: 'Bench synth ' + (k % 2 ? 'B' : 'A'), artist: { name: 'Legend Mod bench', channelUrl: 'https://www.legendmod.ml/' },
        permission: 'Local test signal', streamUrl: AUDIO_URL, positionMs: pos, durationMs: TRACK_MS, endsAt: stationT0 + (k + 1) * TRACK_MS
    } });
}
/* the answer to a station request: { code, headers, body } */
function stationAnswer(url: URL, headers: Record<string, string>): { code: number; headers: { name: string; value: string }[]; body: Buffer } {
    const base = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Cache-Control', value: 'no-store' }];
    if (url.pathname === '/api/now-playing') { station.nowPlaying++; return { code: 200, headers: base.concat([{ name: 'Content-Type', value: 'application/json' }]), body: Buffer.from(nowPlaying()) }; }
    if (url.pathname === '/audio/lm-bench-synth.m4a') {
        station.audio++;
        const range = /bytes=(\d+)-(\d*)/.exec(headers['Range'] || headers['range'] || '');
        const a = range ? Math.min(+range[1]!, WAV.length - 1) : 0, z = range && range[2] ? Math.min(+range[2], WAV.length - 1) : WAV.length - 1;
        const body = WAV.subarray(a, z + 1);
        station.audioBytes += body.length;
        const h = base.concat([{ name: 'Content-Type', value: 'audio/wav' }, { name: 'Accept-Ranges', value: 'bytes' }, { name: 'Content-Length', value: String(body.length) }]);
        if (range) h.push({ name: 'Content-Range', value: 'bytes ' + a + '-' + z + '/' + WAV.length });
        return { code: range ? 206 : 200, headers: h, body };
    }
    station.other++;
    return { code: 404, headers: base, body: Buffer.from('') };
}

/* ---------------- one page ---------------- */
interface Page {
    name: string; ws: MiniWs; send: SendFn; guard: OfflineGuard; errors: string[]; mfxConsole: string[];
    hosts: Map<string, number>; eval(expr: string): Promise<unknown>;
}
async function page(name: string, wsUrl: string, ua: string, mobile: boolean): Promise<Page> {
    const WsCtor = (globalThis as unknown as { WebSocket?: MiniWsCtor }).WebSocket;
    if (typeof WsCtor !== 'function') throw new Error('Node 22+ is required (global WebSocket)');
    const guard = offline.guard('musicfx-' + name);
    const ws = new WsCtor(wsUrl);
    await new Promise<void>((r) => { ws.onopen = () => r(); });
    let id = 0;
    const pend = new Map<number, (v: Record<string, unknown> | undefined) => void>();
    const send: SendFn = (method, params, sessionId) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify(sessionId ? { id: i, method, params: params || {}, sessionId } : { id: i, method, params: params || {} })); });
    const p: Page = { name, ws, send, guard, errors: [], mfxConsole: [], hosts: new Map(), eval: async () => undefined };
    ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as CdpMsg;
        if (m.id && pend.has(m.id)) { pend.get(m.id)!(m.result || m.error); pend.delete(m.id); return; }
        guard.event(m);
        const pr = m.params;
        if (!pr) return;
        if (m.method === 'Network.requestWillBeSent' && pr.request && pr.request.url) { try { const h = new URL(pr.request.url).host; p.hosts.set(h, (p.hosts.get(h) || 0) + 1); } catch (_e) { } }
        if (m.method === 'Fetch.requestPaused' && pr.request && pr.request.url && pr.requestId) {
            const u = new URL(pr.request.url);
            if (u.hostname === 'radio.enzonic.com') {
                const a = stationAnswer(u, pr.request.headers || {});
                if (u.pathname.indexOf('/audio/') === 0 && stopAt) station.audioAfterStop++;
                send('Fetch.fulfillRequest', { requestId: pr.requestId, responseCode: a.code, responseHeaders: a.headers, body: a.body.toString('base64') });
                return;
            }
            let rel = decodeURIComponent(u.pathname.replace(/^\//, ''));
            if (rel === '') rel = 'index.html';
            const file = path.join(repo, rel);
            if (fs.existsSync(file) && fs.statSync(file).isFile()) {
                send('Fetch.fulfillRequest', { requestId: pr.requestId, responseCode: 200,
                    responseHeaders: [{ name: 'Content-Type', value: TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Cache-Control', value: 'no-store' }],
                    body: fs.readFileSync(file).toString('base64') });
            } else send('Fetch.continueRequest', { requestId: pr.requestId });
        } else if (m.method === 'Runtime.exceptionThrown' && pr.exceptionDetails) {
            const d = pr.exceptionDetails;
            p.errors.push('EXC ' + String((d.exception && d.exception.description) || d.text || '').split('\n').slice(0, 2).join(' | ').slice(0, 260));
        } else if (m.method === 'Runtime.consoleAPICalled' && (pr.type === 'error' || pr.type === 'warning') && pr.args) {
            const t = pr.args.map((x) => (x.value !== undefined ? String(x.value) : (x.description || ''))).join(' ');
            if (/music ?fx|musicfx|LMMusicFx|enzonic|AudioContext|MediaElementSource/i.test(t)) p.mfxConsole.push(pr.type.toUpperCase() + ' ' + t.slice(0, 260));
        }
    };
    p.eval = async (expr: string): Promise<unknown> => {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }) as { exceptionDetails?: { text?: string; exception?: { description?: string } }; result?: { value?: unknown } } | undefined;
        if (r && r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || 'evaluate failed');
        return r && r.result ? r.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Emulation.setUserAgentOverride', { userAgent: ua.replace('HeadlessChrome', 'Chrome'), acceptLanguage: 'en-US' });
    if (mobile) {
        await send('Emulation.setDeviceMetricsOverride', { width: 915, height: 412, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
        await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }] });
    } else await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('lmLangAsked')) localStorage.setItem('lmLangAsked', '1'); } catch (e) { }" });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: nopresence.source });
    /* the station's element, kept for the teardown check (Music FX keeps it private) */
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { var _p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (String(this.src).indexOf('https://radio.enzonic.com/') === 0) window.__mfxEl = this; return _p.apply(this, arguments); }; } catch (e) { }" });
    await guard.install(send, { sessions: true });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*://jimboy3100.github.io/*' }, { urlPattern: '*://www.legendmod.ml/*' }, { urlPattern: '*://legendmod.ml/*' }, { urlPattern: '*://radio.enzonic.com/*' }] });
    return p;
}
let stopAt = 0;
async function boot(p: Page): Promise<Record<string, unknown>> {
    await p.send('Page.navigate', { url: 'https://www.legendmod.ml/play.html' });
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
        await sleep(500);
        try { ready = !!await p.eval('!!(window.legendmod && window.drawRender && window.drawRender.canvas && window.application && window.jQuery && jQuery("#og-options").children().length && window.LMMusicFx)'); } catch (_e) { }
    }
    if (!ready) throw new Error(p.name + ': the game did not start');
    await sleep(4000);
    await p.eval(benchSrc + '\n;true');
    /* the packets Music FX would send on the Agile relay: kept here (no relay in this run) */
    await p.eval('(function () { var a = window.application, orig = a.sendAgileCommand; window.__mfxSent = []; a.sendAgileCommand = function (c, pl) { if (c === 17) { window.__mfxSent.push([Math.round(performance.now()), String(pl)]); return true; } return orig.apply(this, arguments); }; return true; })()');
    return JSON.parse(String(await p.eval('JSON.stringify({ state: LMMusicFx.state(), sw: !!document.getElementById("musicFx"), panel: !!document.getElementById("lm-musicfx-panel"), isMobile: typeof isMobile !== "undefined" ? isMobile : null, director: !!(window.LMDirector && LMDirector.setAuto), backend: window.LMBenchDense ? LMBenchDense.detectBackend(window.drawRender) : "" })'))) as Record<string, unknown>;
}
/* the switch, as the player clicks it (its change handler starts or stops the radio) */
async function setMusicFx(p: Page, on: boolean): Promise<string> {
    /* a real click (its native change event reaches Music FX's listener; jQuery's trigger would not) */
    await p.eval('(function () { var on = ' + on + ', sw = document.getElementById("musicFx"); if (sw && sw.checked !== on) sw.click(); else if (sw) sw.dispatchEvent(new Event("change", { bubbles: true })); if (defaultmapsettings.musicFx !== on) { defaultmapsettings.musicFx = on; if (on) LMMusicFx.start(); else LMMusicFx.stop(); } return true; })()');
    let st = '';
    for (let i = 0; i < 60; i++) {
        await sleep(250);
        st = String(await p.eval('LMMusicFx.state()'));
        if (on ? st === 'playing' : st === 'off') break;
    }
    return st;
}
const stats = async (p: Page): Promise<MfxStats> => JSON.parse(String(await p.eval('JSON.stringify(LMMusicFx.stats())'))) as MfxStats;
async function settledHeapMB(p: Page): Promise<number> {
    await p.send('HeapProfiler.collectGarbage');
    const h = await p.send('Runtime.getHeapUsage') as { usedSize?: number } | undefined;
    return h && h.usedSize ? +(h.usedSize / 1048576).toFixed(2) : -1;
}
async function runScene(p: Page, scene: object, warm: number, measure: number): Promise<SceneRun> {
    await p.eval('window.__run = null; LMBenchDense.run(' + JSON.stringify(scene) + ', ' + JSON.stringify({ warmMs: warm, measureMs: measure }) + ').then(function (r) { window.__run = JSON.stringify(r); }, function (e) { window.__run = JSON.stringify({ error: String(e) }); }); true');
    for (const until = Date.now() + warm + measure + 30000; Date.now() < until;) {
        const v = await p.eval('window.__run');
        if (v) return JSON.parse(String(v)) as SceneRun;
        await sleep(300);
    }
    return { error: 'timeout' };
}
const pick = (r: SceneRun): Record<string, unknown> => r.error ? { error: r.error } : {
    backend: r.backend, frames: r.frames, fps: r.fps, frameMs: r.frameMs, renderP95: r.renderMs && r.renderMs.p95, heapMB: r.heapMB, errors: r.errors, own: r.world && r.world.own, unitOwn: r.world && r.world.unitOwn
};
async function shot(p: Page, file: string): Promise<void> {
    const r = await p.send('Page.captureScreenshot', { format: 'png' }) as { data?: string } | undefined;
    if (r && r.data) { fs.mkdirSync(shotDir, { recursive: true }); fs.writeFileSync(path.join(shotDir, file), Buffer.from(r.data, 'base64')); }
}
const median = (a: number[]): number => { const s = a.slice().sort((x, y) => x - y); return s.length ? +(s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2).toFixed(3) : NaN; };

/* ---------------- 4. Replay ---------------- */
type CheckFn = (name: string, ok: boolean, info?: unknown) => void;
interface ReplayLook { sess: string; active: boolean; state: string; frames: number; reads: number; captured: number; timers: Record<string, boolean>; t: number; paused: boolean; rs: { driving?: boolean; playing?: boolean; pos?: number } | null }
async function replayStep(p: Page, check: CheckFn): Promise<Record<string, unknown>> {
    const look = async (): Promise<ReplayLook> => JSON.parse(String(await p.eval('(function () { var s = LMMusicFx.stats(), e = window.__mfxEl, rs = window.LMReplayStudio; return JSON.stringify({ sess: typeof lmSessionType === "function" ? lmSessionType() : "", active: !!LMMusicFx.active, state: s.state, frames: s.frames, reads: s.reads, captured: window.__mfxSent.length, timers: LMMusicFx._test.timers(), t: e ? +e.currentTime.toFixed(2) : -1, paused: e ? e.paused : true, rs: rs && rs.state ? rs.state() : null }); })()'))) as ReplayLook;
    const hide = (h: boolean): Promise<unknown> => p.eval('(function () { ' + (h ? 'Object.defineProperty(document, "hidden", { configurable: true, get: function () { return true; } });' : 'Reflect.deleteProperty(document, "hidden");') + ' document.dispatchEvent(new Event("visibilitychange")); return true; })()');
    const until = async (expr: string, ms: number): Promise<boolean> => { for (const end = Date.now() + ms; Date.now() < end;) { if (await p.eval(expr)) return true; await sleep(200); } return false; };
    const res: Record<string, unknown> = {};
    /* the recording: the packets a small bench scene hands to legendmod.handleMessage (the layer the recorder of
     * packet-dispatcher.js keeps), copied, under a key of their own */
    await p.eval('(function () { var LM = legendmod, own = Object.prototype.hasOwnProperty.call(LM, "handleMessage"), orig = LM.handleMessage, rec = []; window.__mfxRec = rec; LM.handleMessage = function (dv) { if (rec.length < 6000 && dv && dv.byteLength) rec.push(new DataView(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength))); return orig.apply(this, arguments); }; window.__mfxRecStop = function () { if (own) LM.handleMessage = orig; else delete LM.handleMessage; }; return true; })()');
    const recRun = await runScene(p, SCENES.phone, 500, 2500);
    res['recording'] = JSON.parse(String(await p.eval('(function () { window.__mfxRecStop(); var k = "lm-bench-mfx-replay"; window.RecordedProtocol = window.RecordedProtocol || {}; window.RecordedProtocolArenas = window.RecordedProtocolArenas || []; window.RecordedArenasSpecifications = window.RecordedArenasSpecifications || {}; window.RecordedProtocol[k] = window.__mfxRec; if (window.RecordedProtocolArenas.indexOf(k) < 0) window.RecordedProtocolArenas.push(k); window.RecordedArenasSpecifications[k] = [Date.now(), ":ffa", "EU", "Bench"]; return JSON.stringify({ key: k, packets: window.__mfxRec.length }); })()')));
    check('replay: a recording of a bench scene', !recRun.error && Number((res['recording'] as Record<string, unknown>)['packets']) > 50, res['recording']);
    /* the radio plays, then the recording is joined as Replay Studio joins it (Death recap, a link) */
    const st = await setMusicFx(p, true);
    await sleep(1500);
    const live = await look();
    res['live'] = live;
    check('replay: radio playing and effect active before the replay', st === 'playing' && live.active && live.timers['tick'] === true, live);
    /* the page's own entry (feature-loaders.js lmReplayStudio: loads Replay Studio on demand, then runs it) */
    await p.eval('(window.lmReplayStudio("watch", ["lm-bench-mfx-replay", 0]), true)');
    const entered = await until('typeof lmSessionType === "function" && lmSessionType() === "replay" && !!(window.LMReplayStudio && LMReplayStudio.state().driving)', 20000);
    await sleep(1500);
    const a = await look();
    await sleep(2500);
    const b = await look();
    res['replayShown'] = { entered, a, b };
    check('replay shown: in a replay, the radio plays on, nothing drawn, read or sent, the tick kept', entered && b.sess === 'replay' && !b.active && b.state === 'playing' && !b.paused && b.t > a.t && b.frames === a.frames && b.reads === a.reads && b.captured === a.captured && b.timers['tick'] === true, res['replayShown']);
    /* hidden: the sampler stops, the tick still watches the playback */
    await hide(true);
    await sleep(500);
    const h0 = await look();
    await sleep(4000);
    const h1 = await look();
    res['replayHidden'] = { h0, h1 };
    check('replay hidden: no sampler, the tick watches, the radio plays on, nothing read or sent', h1.sess === 'replay' && !h1.timers['sampler'] && h1.timers['tick'] === true && h1.state === 'playing' && h1.t > h0.t && h1.reads === h0.reads && h1.captured === h0.captured && h1.frames === h0.frames, res['replayHidden']);
    /* Back to game (hidden), then a game again: the effect comes back with no restart. Back to game ends the
     * session and joins the previous server, which this offline run cannot reach; the replay is left as that
     * join leaves it (replay-runtime.js lmReplayLeave, called by ws-replay.js when a live server is joined) */
    await p.eval('(LMReplayStudio.core.backToGame(), lmReplayLeave(legendmod), true)');
    const runP = runScene(p, SCENES.phone, 500, 4000);
    const back = await until('typeof lmSessionType === "function" && lmSessionType() !== "replay" && LMMusicFx.active === true', 8000);
    const x0 = await look();
    await hide(false);
    const r = await runP;
    const x1 = await look();
    res['back'] = { back, x0, x1, run: pick(r) };
    check('replay left: active again while hidden, then drawn, sampled and sent when shown, no restart', back && x0.active && x1.state === 'playing' && x1.frames > x0.frames && x1.reads > x0.reads && x1.captured > x0.captured && x1.timers['sampler'] === true && !r.error, res['back']);
    const off = await setMusicFx(p, false);
    const td = await look();
    res['stop'] = { off, td };
    check('replay: the switch off after it leaves no timer', off === 'off' && !td.timers['tick'] && !td.timers['sampler'] && !td.timers['retry'] && !td.timers['next'], res['stop']);
    return res;
}

function chromePath(): string {
    if (process.env['CHROME_PATH'] && fs.existsSync(process.env['CHROME_PATH'])) return process.env['CHROME_PATH'];
    for (const b of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA']])
        if (b) { const f = path.join(b, 'Google/Chrome/Application/chrome.exe'); if (fs.existsSync(f)) return f; }
    for (const f of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) if (fs.existsSync(f)) return f;
    throw new Error('Chrome not found (set CHROME_PATH)');
}

async function main(): Promise<number> {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-mfx-'));
    const guard0 = offline.guard('musicfx');
    const flags = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
        '--window-size=1600,900', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--lang=en-US',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
        '--disable-gpu-vsync', '--disable-frame-rate-limit', ...guard0.args, 'about:blank'];
    const proc = cp.spawn(chromePath(), flags, { stdio: 'ignore' });
    let exited = false;
    proc.on('exit', () => { exited = true; });
    const pages: Page[] = [];
    const sha = (() => { try { return cp.execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_e) { return ''; } })();
    const out: Record<string, unknown> = { at: new Date().toISOString(), sha, node: process.version, cpu: os.cpus()[0] ? os.cpus()[0]!.model : '', threads: os.cpus().length, memGB: +(os.totalmem() / 1073741824).toFixed(1), platform: process.platform + ' ' + os.release(), warmMs: WARM, measureMs: MEASURE, station: 'local stand-in (synthesised WAV, ' + TRACK_MS / 1000 + ' s track)' };
    const checks: { name: string; ok: boolean; info?: unknown }[] = [];
    const check = (name: string, ok: boolean, info?: unknown): void => { checks.push(info === undefined ? { name, ok } : { name, ok, info }); console.log((ok ? 'ok   ' : 'FAIL ') + name + (info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 300))); };
    try {
        const pf = path.join(profile, 'DevToolsActivePort');
        let port = 0;
        for (let i = 0; i < 150 && !port; i++) { try { port = +fs.readFileSync(pf, 'utf8').split(/\r?\n/)[0]!; } catch (_e) { } if (!port) await sleep(200); }
        const ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json() as { 'User-Agent'?: string; Browser?: string; webSocketDebuggerUrl?: string };
        out['chrome'] = ver.Browser || '';
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json() as { type: string; webSocketDebuggerUrl: string }[];
        const D = await page('desktop', list.find((t) => t.type === 'page')!.webSocketDebuggerUrl, ver['User-Agent'] || '', false);
        pages.push(D);
        out['bootDesktop'] = await boot(D);
        console.log('desktop ready ' + JSON.stringify(out['bootDesktop']));

        /* 1. Full Map and Multibox, Music FX off / on / on / off */
        const meas: Record<string, unknown> = {};
        const payloads: string[] = [];
        for (const key of ['fullmap', 'mb6'] as const) {
            const sc = SCENES[key], rows: Record<string, unknown>[] = [];
            for (const on of [false, true, true, false]) {
                const st = await setMusicFx(D, on);
                if (on && st !== 'playing') throw new Error('the radio did not play: ' + st);
                await D.eval('window.__mfxSent.length = 0; true');
                const s0 = await stats(D), t0 = Date.now();
                const r = await runScene(D, sc, WARM, MEASURE);
                const s1 = await stats(D), secs = (Date.now() - t0) / 1000;
                const sent = JSON.parse(String(await D.eval('JSON.stringify(window.__mfxSent)'))) as [number, string][];
                if (on) for (const x of sent) if (x[1].length === 30 && payloads.length < 64) payloads.push(x[1]);
                const gaps = sent.slice(1).map((x, i) => x[0] - sent[i]![0]);
                const row: Record<string, unknown> = { musicFx: on, state: s1.state, ...pick(r), settledHeapMB: await settledHeapMB(D),
                    mfx: { framesDrawn: s1.frames - s0.frames, ownPoints: s1.ownPoints, drawMs: on ? s1.drawMs : null, reads: s1.reads - s0.reads, level: +s1.level.toFixed(3),
                        packets: sent.length, perSec: +(sent.length / secs).toFixed(2), minGapMs: gaps.length ? Math.min(...gaps) : null, masks: [...new Set(sent.map((x) => x[1].slice(1, 3)))] } };
                rows.push(row);
                if (on && rows.filter((x) => x['musicFx']).length === 1) await shot(D, key + '-on.png');
                console.log(sc.name + ' ' + (on ? 'on ' : 'off') + ' ' + JSON.stringify(row).slice(0, 400));
            }
            const off = rows.filter((x) => !x['musicFx']), onR = rows.filter((x) => x['musicFx']);
            const fm = (rs: Record<string, unknown>[], k: keyof Dist): number => median(rs.map((x) => { const f = x['frameMs'] as Dist | undefined; return f ? f[k] : NaN; }));
            const hm = (rs: Record<string, unknown>[]): number => median(rs.map((x) => Number(x['settledHeapMB'])));
            const summary = { off: { p50: fm(off, 'p50'), p95: fm(off, 'p95'), p99: fm(off, 'p99'), max: fm(off, 'max'), settledHeapMB: hm(off) }, on: { p50: fm(onR, 'p50'), p95: fm(onR, 'p95'), p99: fm(onR, 'p99'), max: fm(onR, 'max'), settledHeapMB: hm(onR) } };
            meas[sc.name] = { rows, summary };
            const onRows = onR.map((x) => x['mfx'] as { ownPoints: number; framesDrawn: number; packets: number; masks: string[] });
            check(sc.name + ': effect drawn on own cells', onRows.every((m) => m.ownPoints > 0 && m.framesDrawn > 0), onRows.map((m) => m.ownPoints));
            check(sc.name + ': nothing drawn or sent while off', off.every((x) => { const m = x['mfx'] as { framesDrawn: number; packets: number }; return m.framesDrawn === 0 && m.packets === 0; }));
            check(sc.name + ': packets 3.5-4.2/s, gap >= 200 ms', onR.every((x) => { const m = x['mfx'] as { perSec: number; minGapMs: number | null }; return m.perSec >= 3.5 && m.perSec <= 4.2 && (m.minGapMs === null || m.minGapMs >= 200); }), onR.map((x) => x['mfx']));
            check(sc.name + ': no scene errors', rows.every((x) => !x['error'] && !x['errors']));
            if (key === 'mb6') check(sc.name + ': slot mask names the multibox players', onRows.some((m) => m.masks.some((h) => parseInt(h, 16) > 1)), onRows.map((m) => m.masks));
        }
        out['measure'] = meas;

        /* 2. teardown: the switch off (the last run above was off: check what stayed) */
        stopAt = Date.now();
        const a0 = station.audio;
        await sleep(3000);
        const td = JSON.parse(String(await D.eval('(function () { var e = window.__mfxEl, c = window.application && application._lmEnsureAudioCtx ? application._lmEnsureAudioCtx(false) : null, s = LMMusicFx.stats(); var f0 = s.frames; return JSON.stringify({ state: LMMusicFx.state(), active: LMMusicFx.active, timers: LMMusicFx._test.timers(), el: e ? { paused: e.paused, src: e.getAttribute("src"), networkState: e.networkState, readyState: e.readyState } : null, ctx: c ? c.state : null, frames: f0, sent: s.sent }); })()'))) as Record<string, unknown>;
        await sleep(1000);
        const framesAfter = (await stats(D)).frames;
        td['framesLater'] = framesAfter;
        td['audioRequestsAfterStop'] = station.audio - a0;
        out['teardown'] = td;
        const tm = td['timers'] as Record<string, boolean>, el = td['el'] as { paused: boolean; src: string | null; networkState: number } | null;
        check('teardown: state off, inactive, no timer or listener', td['state'] === 'off' && td['active'] === false && !tm['tick'] && !tm['sampler'] && !tm['retry'] && !tm['next'] && !tm['listening'], td);
        check('teardown: element paused and emptied, no audio request after', !!el && el.paused && !el.src && el.networkState !== 2 && station.audio - a0 === 0, el);
        check('teardown: shared AudioContext not closed', td['ctx'] !== 'closed', td['ctx']);
        check('teardown: no drawing after off', framesAfter === td['frames']);
        stopAt = 0;

        /* 3. Director: the Full Map spectated, auto camera and broadcast HUD, a teammate's packets received. The
         * teammate's record is as the relay reports a living player: its position and the mass of its cell (#243
         * MFX-R07 leaves out a nick whose cells in view weigh more than its sender reports; mass 0 drew nothing) */
        const a1 = station.audio + station.nowPlaying;
        const runP = runScene(D, SCENES.spec, 1500, 14000);
        await sleep(3000);
        out['director'] = JSON.parse(String(await D.eval('(function () { var d = window.LMDirector; var a = d && d.setAuto ? d.setAuto(true) : null, b = d && d.setBroadcast ? d.setBroadcast(true) : null; return JSON.stringify({ auto: a, broadcast: b, enabled: !!(d && d.enabled), play: !!legendmod.play, spectating: !!(legendmod.isSpectateEnabled || legendmod.isFreeSpectate) }); })()')));
        const mate = JSON.parse(String(await D.eval('(function () { var LM = legendmod, best = null, d = drawRender; for (var i = 0; i < LM.cells.length; i++) { var c = LM.cells[i]; if (!c || c.isPlayerCell || c.isFood || c.isVirus || !c.targetNick || c.size < 60) continue; var dist = Math.abs(c.x - d.camX) + Math.abs(c.y - d.camY); if (!best || dist < best.d) best = { nick: c.targetNick, d: dist, size: c.size, x: c.x, y: c.y }; } if (!best) return "null"; application.teamPlayers.push({ id: 9001, nick: best.nick, x: best.x, y: best.y, mass: Math.round(best.size * best.size / 100), alive: true, skinID: null, color: "#ffffff" }); window.__mfxIn = function (p) { var nb = new TextEncoder().encode("Mate"), pb = new TextEncoder().encode(p), b = new Uint8Array(12 + nb.length + pb.length), v = new DataView(b.buffer); v.setUint8(0, 47); v.setUint32(1, 4242, true); v.setUint32(5, 0, true); v.setUint8(9, 17); v.setUint8(10, nb.length); b.set(nb, 11); v.setUint8(11 + nb.length, pb.length); b.set(pb, 12 + nb.length); application.readAgileCommand(v, { route: "agile", altExtrasOnly: true, altColorPid: 9001, waveRelayGen: 1, waveRoomSeq: 1 }); }; return JSON.stringify(best); })()'))) as { nick: string } | null;
        out['mate'] = mate;
        check('director: auto camera and broadcast on while spectating', !!(out['director'] as Record<string, unknown>)['auto'], out['director']);
        check('director: a teammate cell in view', !!mate, mate);
        let k = 0, lastSent = 0;
        const recvSamples: Record<string, unknown>[] = [];
        for (const until = Date.now() + 4000; Date.now() < until; k++) {
            await D.eval('window.__mfxIn(' + JSON.stringify(payloads[k % Math.max(1, payloads.length)] || '') + '); true');
            lastSent = Date.now();
            if (k === 8) await shot(D, 'director-receive.png');
            await sleep(250);
            if (k % 4 === 3) recvSamples.push(JSON.parse(String(await D.eval('JSON.stringify({ remotePoints: LMMusicFx.stats().remotePoints, remotes: LMMusicFx.stats().remotes, fade: (LMMusicFx._test.remote(4242) || {}).fade })'))) as Record<string, unknown>);
        }
        const recv = await stats(D);
        /* the fade: full up to 1 s after the last packet, half at 1.3 s, gone after 1.6 s */
        await sleep(Math.max(0, 1300 - (Date.now() - lastSent)));
        const half = JSON.parse(String(await D.eval('JSON.stringify(LMMusicFx._test.remote(4242))'))) as { fade: number } | null;
        await sleep(Math.max(0, 2400 - (Date.now() - lastSent)));
        const gone = await stats(D);
        out['directorReceive'] = { sent: k, payloadsKnown: payloads.length, samples: recvSamples, drawMs: recv.drawMs, state: recv.state, fadeAt1300: half && half.fade, remotesAt2400: gone.remotes, stationRequests: station.audio + station.nowPlaying - a1 };
        check('director: the teammate effect drawn with no audio opened', recvSamples.some((s) => Number(s['remotePoints']) > 0) && station.audio + station.nowPlaying - a1 === 0 && recv.state === 'off', out['directorReceive']);
        check('director: faded after the packets stop, then gone', !!half && half.fade > 0 && half.fade < 1 && gone.remotes === 0, { half: half && half.fade, remotes: gone.remotes });
        const specRun = await runP;
        out['directorRun'] = pick(specRun);
        check('director: no scene errors', !specRun.error && !specRun.errors, out['directorRun']);
        await D.eval('(function () { var d = window.LMDirector; if (d && d.setAuto) d.setAuto(false); if (d && d.setBroadcast) d.setBroadcast(false); return true; })()');

        /* 4. Replay (#243 MFX-R19): the radio plays on through a Replay Studio session (its own join of a recording,
         * made here from the packets of a bench scene), shown and hidden; nothing drawn, read or sent there; back in a
         * game the effect is drawn again with no restart */
        out['replay'] = await replayStep(D, check);

        /* 5. phone layout */
        const bws = new (globalThis as unknown as { WebSocket: MiniWsCtor }).WebSocket(ver.webSocketDebuggerUrl || '');
        await new Promise<void>((r) => { bws.onopen = () => r(); });
        const made = await new Promise<{ targetId: string }>((r) => { bws.onmessage = (ev) => { const m = JSON.parse(ev.data) as { id?: number; result?: { targetId: string } }; if (m.id === 1 && m.result) r(m.result); }; bws.send(JSON.stringify({ id: 1, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } })); });
        bws.close();
        const P = await page('phone', 'ws://127.0.0.1:' + port + '/devtools/page/' + made.targetId, ver['User-Agent'] || '', true);
        pages.push(P);
        out['bootPhone'] = await boot(P);
        console.log('phone ready ' + JSON.stringify(out['bootPhone']));
        check('phone: phone layout (isMobile)', (out['bootPhone'] as Record<string, unknown>)['isMobile'] === true);
        const pst = await setMusicFx(P, true);
        const p0 = await stats(P);
        const pr = await runScene(P, SCENES.phone, WARM, MEASURE);
        await shot(P, 'phone-on.png');
        const p1 = await stats(P);
        const pOff = await setMusicFx(P, false);
        await sleep(1500);
        const pTd = JSON.parse(String(await P.eval('JSON.stringify({ state: LMMusicFx.state(), active: LMMusicFx.active, timers: LMMusicFx._test.timers(), el: window.__mfxEl ? { paused: window.__mfxEl.paused, src: window.__mfxEl.getAttribute("src") } : null })'))) as Record<string, unknown>;
        out['phone'] = { state: pst, run: pick(pr), ownPoints: p1.ownPoints, framesDrawn: p1.frames - p0.frames, drawMs: p1.drawMs, backend: pr.backend, afterOff: pOff, teardown: pTd };
        check('phone: effect drawn on own cells', pst === 'playing' && p1.ownPoints > 0 && p1.frames > p0.frames, { ownPoints: p1.ownPoints, frames: p1.frames - p0.frames });
        check('phone: no scene errors', !pr.error && !pr.errors);
        const ptm = pTd['timers'] as Record<string, boolean>;
        check('phone: teardown on off', pOff === 'off' && pTd['active'] === false && !ptm['sampler'] && !ptm['tick'] && !!pTd['el'] && (pTd['el'] as { paused: boolean }).paused, pTd);

        out['station'] = Object.assign({}, station);
        out['errors'] = Object.fromEntries(pages.map((p) => [p.name, { exceptions: [...new Set(p.errors)].slice(0, 20), musicFxConsole: [...new Set(p.mfxConsole)].slice(0, 20) }]));
        out['hosts'] = Object.fromEntries(pages.map((p) => [p.name, [...p.hosts]]));
        out['guard'] = pages.map((p) => p.guard.summary());
        for (const p of pages) check(p.name + ': no page exceptions or Music FX console errors', !p.errors.length && !p.mfxConsole.length, { exceptions: p.errors.slice(0, 5), console: p.mfxConsole.slice(0, 5) });
        check('offline guard: no non-local socket', pages.every((p) => !p.guard.nonLocalSockets().length), out['guard']);
        check('station: no request reached anything but the stand-in', station.other === 0, station);
        out['checks'] = checks;
        out['ok'] = checks.every((c) => c.ok);
        (out['guard'] as string[]).forEach((g) => console.log(g));
    } catch (e) {
        console.log('error ' + ((e as Error) && (e as Error).stack || String(e)));
        out['error'] = String(e);
        out['checks'] = checks;
        out['ok'] = false;
    }
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
    console.log('wrote ' + outFile + (out['ok'] ? ' (all checks passed)' : ' (FAILED)'));
    for (const p of pages) { try { p.ws.close(); } catch (_e) { } }
    try { if (!exited) proc.kill(); } catch (_e) { }
    await sleep(800);
    testChrome.cleanupProfile(profile, exited ? {} : { pid: proc.pid || 0 });
    return out['ok'] ? 0 : 1;
}
main().then((c) => process.exit(c), (e) => { console.log(String(e)); process.exit(1); });
